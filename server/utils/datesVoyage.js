import { createClient } from '@sanity/client'
import supabase from './supabase'
import {
  PROJECTION_VOYAGE_DATE,
  champsDateVoyage,
  majDatesFutures,
} from '#shared/portage.js'

// Colonnes de `travel_dates` qui suivent le voyage Sanity (Lot 7a du portage) :
// `travel_type_prefix` (règle prefixeTypeVoyage), `porteur_ids` (refs
// `voyage.porteurs`) et, pour une date portage, `bms_reference`
// (« Portage - Porteur - Destination »). Règles pures : shared/portage.js.
//
// Appelants : add-date.post.js (aussi appelé par le pont Ulysse `creerDate`),
// [slug]/date/[dateId].put.js, webhooks/sanity/revalidate.post.ts.

/**
 * Lecture du voyage PUBLIÉ (client sans jeton ni CDN, comme estVoyagePortage).
 *
 * À remplacer par `contextePortage(slug)` (server/utils/portage.js, Lot 1b)
 * une fois fusionné, s'il expose aussi `availabilityTypes`, `bmsReference`,
 * les ids des porteurs et la destination : ce sont les seuls champs lus ici.
 *
 * @returns {Promise<{ voyage: object|null, erreur: string|null }>}
 */
const lireVoyage = async (slug) => {
  if (!slug) return { voyage: null, erreur: null }
  try {
    const config = useRuntimeConfig()
    const client = createClient({
      projectId: config.public.sanity.projectId,
      dataset: config.public.sanity.dataset,
      apiVersion: config.public.sanity.apiVersion,
      useCdn: false,
    })
    const voyage = await client.fetch(
      `*[_type == "voyage" && slug.current == $slug && !(_id in path("drafts.**"))][0]${PROJECTION_VOYAGE_DATE}`,
      { slug },
    )
    return { voyage: voyage ?? null, erreur: null }
  }
  catch (err) {
    const erreur = err instanceof Error ? err.message : String(err)
    console.error(`[datesVoyage] lecture Sanity impossible pour ${slug}:`, erreur)
    return { voyage: null, erreur }
  }
}

/**
 * Champs à écrire sur une date du voyage `slug`. `{}` si le voyage est
 * introuvable ou Sanity injoignable : la date est créée quand même, et
 * departures.js complète préfixe et référence au premier paiement.
 * @param {{ avecReference?: boolean }} options - `bms_reference` aussi (création, rattachement)
 */
const champsDate = async (slug, options = {}) => {
  const { voyage } = await lireVoyage(slug)
  return champsDateVoyage(voyage, options)
}

/**
 * Tant que la migration 20261203190000_travel_dates_porteur_ids n'est pas
 * appliquée, PostgREST refuse la colonne : on rejoue sans elle plutôt que de
 * bloquer la création ou la modification d'une date.
 */
const colonneAbsente = error => Boolean(error?.message?.includes('porteur_ids'))

const sansPorteurs = (champs) => {
  const reste = { ...champs }
  delete reste.porteur_ids
  return reste
}

/**
 * Exécute `ecrire(champs)` (insert/update Supabase) et rejoue sans
 * `porteur_ids` si la colonne n'existe pas encore.
 */
const ecrireAvecRepli = async (champs, ecrire) => {
  const res = await ecrire(champs)
  if (res?.error && 'porteur_ids' in champs && colonneAbsente(res.error)) {
    console.warn('[datesVoyage] colonne travel_dates.porteur_ids absente : migration à appliquer')
    return ecrire(sansPorteurs(champs))
  }
  return res
}

// Date du jour à Paris, 'YYYY-MM-DD'.
const aujourdhuiParis = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())

const ACTEUR_SANITY = { email: 'webhook-sanity', name: 'Webhook Sanity' }

/**
 * Le voyage a changé dans Sanity : recalcule préfixe et porteurs de ses dates
 * FUTURES non supprimées (seulement celles qui diffèrent). Ne lève jamais.
 * @param {{ attenteMs?: number }} options - délai avant lecture (latence Sanity après mutation)
 */
const recalculerDatesFutures = async (slug, { attenteMs = 0 } = {}) => {
  try {
    if (attenteMs) await new Promise(resolve => setTimeout(resolve, attenteMs))
    const { voyage, erreur } = await lireVoyage(slug)
    if (erreur) return { slug, statut: 'sanity-injoignable', erreur }
    if (!voyage) return { slug, statut: 'voyage-introuvable', majs: 0 }

    let avecPorteurs = true
    let res = await supabase
      .from('travel_dates')
      .select('id, departure_date, deleted, travel_type_prefix, porteur_ids')
      .eq('travel_slug', slug)
      .eq('deleted', false)
    if (res.error && colonneAbsente(res.error)) {
      avecPorteurs = false
      res = await supabase
        .from('travel_dates')
        .select('id, departure_date, deleted, travel_type_prefix')
        .eq('travel_slug', slug)
        .eq('deleted', false)
    }
    if (res.error) return { slug, statut: 'erreur', erreur: res.error.message }

    const dates = avecPorteurs ? res.data : res.data.map(d => ({ ...d, porteur_ids: [] }))
    let majs = majDatesFutures(dates, voyage, aujourdhuiParis())
    if (!avecPorteurs) majs = majs.filter(m => m.avant.travel_type_prefix !== m.apres.travel_type_prefix)
    if (!majs.length) return { slug, statut: 'a-jour', majs: 0 }

    // Même voyage : toutes les dates reçoivent les mêmes valeurs.
    const apres = avecPorteurs ? majs[0].apres : sansPorteurs(majs[0].apres)
    const { error } = await supabase
      .from('travel_dates')
      .update(apres)
      .in('id', majs.map(m => m.id))
      .eq('deleted', false)
    if (error) return { slug, statut: 'erreur', erreur: error.message }

    for (const m of majs) {
      const changes = {}
      for (const cle of Object.keys(apres)) {
        if (JSON.stringify(m.avant[cle]) !== JSON.stringify(apres[cle])) changes[cle] = { old: m.avant[cle], new: apres[cle] }
      }
      await logDateActivity(m.id, ACTEUR_SANITY, 'updated', changes)
    }
    console.log(`[datesVoyage] ${slug} : ${majs.length} date(s) future(s) recalculée(s)`, apres)
    return { slug, statut: 'recalcule', majs: majs.length, apres }
  }
  catch (err) {
    const erreur = err instanceof Error ? err.message : String(err)
    console.error(`[datesVoyage] recalcul impossible pour ${slug}:`, erreur)
    return { slug, statut: 'erreur', erreur }
  }
}

export default { lireVoyage, champsDate, ecrireAvecRepli, recalculerDatesFutures }
