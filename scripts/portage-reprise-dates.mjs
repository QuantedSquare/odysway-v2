// Portage, Lot 7a (F4) : reprise des dates des 5 portages réels.
// Pour chaque date non supprimée de ces voyages (passées comprises) :
// `travel_type_prefix`, `porteur_ids` et `bms_reference`, calculés depuis le
// voyage Sanity publié (shared/portage.js : champsTypeDate, referenceDatePortage).
// Liste aussi les deals en pipeline 2 posés sur ces dates : à basculer en 7
// À LA MAIN après validation (le script ne déplace aucun deal).
//
// DRY-RUN PAR DÉFAUT : n'écrit rien sans --appliquer (après validation d'Alex).
// Idempotent : une date déjà à jour n'est pas réécrite. Une référence non
// calculable (porteur pas encore relié dans Sanity) laisse la valeur en place.
//
//   node --env-file=.env scripts/portage-reprise-dates.mjs [--slug <slug>]… [--rapport rapport.md] [--appliquer]

import { estVoyagePortage, champsTypeDate, referenceDatePortage } from '../shared/portage.js'
import { args, supabase, lireVoyages, colonnePorteursPresente, lireDates, ecrire, cellule, terminer } from './lib/portageBms.mjs'

const PORTAGES_REELS = [
  'benesta-in-the-city',
  'retraite-yoga-au-maroc-nyou',
  'voyage-de-folie',
  'the-icon-escape-marrakech',
  'au-rythme-du-desert',
]

const memeValeur = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

const main = async () => {
  const slugs = args.slugs.length ? args.slugs : PORTAGES_REELS
  const voyages = await lireVoyages({ slugs })
  const avecPorteurs = await colonnePorteursPresente()
  const dates = await lireDates(slugs, { avecPorteurs })
  const majs = []

  ecrire(`# Reprise des dates portage — ${args.appliquer ? 'APPLICATION' : 'dry-run (rien n\'est écrit)'}`)
  ecrire()
  ecrire(`Relevé du ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC.`)
  if (!avecPorteurs) {
    ecrire()
    ecrire('> ⚠ La colonne `travel_dates.porteur_ids` n\'existe pas encore (migration `20261203190000_travel_dates_porteur_ids.sql` à appliquer) : les porteurs sont montrés mais ne seraient pas écrits.')
  }
  ecrire()
  ecrire('## Voyages')
  ecrire()
  ecrire('| Voyage | Portage (règle) | Porteur(s) Sanity | Référence cible |')
  ecrire('|---|---|---|---|')
  for (const slug of slugs) {
    const v = voyages.find(x => x.slug === slug)
    if (!v) {
      ecrire(`| \`${slug}\` | ⚠ document publié introuvable | — | — |`)
      continue
    }
    const noms = (v.porteurs ?? []).filter(Boolean).map(p => p.nom)
    ecrire(`| \`${slug}\` | ${estVoyagePortage(v) ? 'oui' : '⚠ non'} | ${noms.length ? cellule(noms) : '⚠ aucun porteur relié (Lot 1)'} | ${cellule(referenceDatePortage(v))} |`)
  }

  ecrire()
  ecrire('## Dates (avant → après)')
  ecrire()
  ecrire('| Voyage | Départ | Date (id) | Préfixe | `porteur_ids` | `bms_reference` |')
  ecrire('|---|---|---|---|---|---|')
  for (const d of dates) {
    const v = voyages.find(x => x.slug === d.travel_slug)
    const champs = champsTypeDate(v)
    if (!champs) {
      ecrire(`| \`${d.travel_slug}\` | ${d.departure_date} | \`${d.id}\` | voyage introuvable : rien | | |`)
      continue
    }
    const apres = { ...champs, bms_reference: referenceDatePortage(v) ?? d.bms_reference }
    if (!avecPorteurs) delete apres.porteur_ids
    const diff = Object.keys(apres).filter(k => !memeValeur(d[k], apres[k]))
    const col = k => (k === 'porteur_ids' && !avecPorteurs ? `colonne absente → ${cellule(champs.porteur_ids)}` : k in apres && diff.includes(k) ? `${cellule(d[k])} → **${cellule(apres[k])}**` : cellule(d[k] ?? champs[k]))
    ecrire(`| \`${d.travel_slug}\` | ${d.departure_date} | \`${d.id}\` | ${col('travel_type_prefix')} | ${col('porteur_ids')} | ${col('bms_reference')} |`)
    if (diff.length) majs.push({ id: d.id, champs: Object.fromEntries(diff.map(k => [k, apres[k]])) })
  }

  // Deals posés sur ces dates, par pipeline ; ceux en 2 sont à basculer en 7.
  const ids = dates.map(d => d.id)
  const { data: reservations, error } = ids.length
    ? await supabase.from('booked_dates').select('deal_id, travel_date_id').in('travel_date_id', ids).eq('deleted', false)
    : { data: [], error: null }
  if (error) throw new Error(`booked_dates : ${error.message}`)
  const dealIds = reservations.map(r => r.deal_id)
  const { data: deals, error: errDeals } = dealIds.length
    ? await supabase.from('activecampaign_deals').select('id, title, pipeline_id, stage, stage_id, status, total_paid').in('id', dealIds)
    : { data: [], error: null }
  if (errDeals) throw new Error(`activecampaign_deals : ${errDeals.message}`)

  ecrire()
  ecrire('## Deals sur ces dates')
  ecrire()
  const parPipeline = deals.reduce((acc, d) => ({ ...acc, [d.pipeline_id]: (acc[d.pipeline_id] ?? 0) + 1 }), {})
  ecrire(`${deals.length} deal(s) : ${Object.entries(parPipeline).map(([p, n]) => `pipeline ${p} : ${n}`).join(', ') || 'aucun'}.`)
  const enDeux = deals.filter(d => Number(d.pipeline_id) === 2)
  ecrire()
  if (!enDeux.length) ecrire('Aucun deal en pipeline 2 sur une date portage : rien à basculer en 7.')
  else {
    ecrire('**À basculer en pipeline 7 après validation (non fait par le script) :**')
    ecrire()
    ecrire('| Deal | Titre | Étape | Statut | Payé | Date |')
    ecrire('|---|---|---|---|---|---|')
    for (const d of enDeux) {
      const r = reservations.find(x => x.deal_id === d.id)
      ecrire(`| ${d.id} | ${cellule(d.title)} | ${cellule(d.stage)} | ${cellule(d.status)} | ${cellule(d.total_paid)} | \`${r?.travel_date_id}\` |`)
    }
  }

  ecrire()
  ecrire(`**${majs.length} date(s) ${args.appliquer ? 'à mettre à jour' : 'seraient mises à jour'}.**`)
  if (!args.appliquer) {
    ecrire()
    ecrire('Dry-run : relancer avec `--appliquer` après validation.')
    return terminer()
  }
  for (const m of majs) {
    const { error: errMaj } = await supabase.from('travel_dates').update(m.champs).eq('id', m.id).eq('deleted', false)
    if (errMaj) throw new Error(`date ${m.id} : ${errMaj.message}`)
    ecrire(`- écrit : ${m.id} ${JSON.stringify(m.champs)}`)
  }
  terminer()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
