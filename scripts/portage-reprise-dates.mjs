// Portage, Lot 7a (F4) : reprise des dates des voyages portage.
//
// 1. Les 5 portages réels (déjà cochés dans Sanity) : pour chaque date non
//    supprimée (passées comprises), `travel_type_prefix`, `porteur_ids` et
//    `bms_reference`, calculés depuis le voyage Sanity publié (shared/portage.js :
//    champsTypeDate, referenceDatePortage). Liste les deals en pipeline 2 posés
//    sur ces dates.
// 2. Les voyages À COCHER (décision d'Alex du 08/12/2026 : ce sont des portages,
//    mais Sanity ne le dit pas encore) : champs Sanity à poser, puis préfixe,
//    porteurs et référence de leurs dates FUTURES calculés comme si le voyage
//    était coché, et deals de ces voyages encore en pipeline 1 ou 2. TOUJOURS en
//    dry-run, même avec --appliquer : une fois le voyage coché dans Sanity, le
//    webhook pose préfixe et porteurs, puis on relance avec --slug <slug>.
//
// Le script ne déplace aucun deal : les bascules en 7 se font À LA MAIN après
// validation. Les titres des deals (noms des voyageurs) ne sont pas recopiés.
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

// Décision d'Alex du 08/12/2026 (docs/portage.md, « Cas à trancher »).
const PORTAGES_A_COCHER = [
  'immersion-armoni',
  'stage-chant-grece',
  'koh-samui-training-camp-dom',
]

// Date du jour à Paris, 'YYYY-MM-DD'.
const aujourdhui = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())

const memeValeur = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

const main = async () => {
  const slugs = args.slugs.length ? args.slugs : [...PORTAGES_REELS, ...PORTAGES_A_COCHER]
  const lus = await lireVoyages({ slugs })
  // Un voyage à cocher est simulé coché (`portage: true`) ; jamais écrit.
  const aCocher = new Set(lus.filter(v => PORTAGES_A_COCHER.includes(v.slug) && !estVoyagePortage(v)).map(v => v.slug))
  const voyages = lus.map(v => (aCocher.has(v.slug) ? { ...v, portage: true } : v))
  const avecPorteurs = await colonnePorteursPresente()
  const dates = (await lireDates(slugs, { avecPorteurs }))
    .filter(d => !aCocher.has(d.travel_slug) || d.departure_date >= aujourdhui)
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
  for (const slug of slugs.filter(x => !aCocher.has(x))) {
    const v = voyages.find(x => x.slug === slug)
    if (!v) {
      ecrire(`| \`${slug}\` | ⚠ document publié introuvable | — | — |`)
      continue
    }
    const noms = (v.porteurs ?? []).filter(Boolean).map(p => p.nom)
    ecrire(`| \`${slug}\` | ${estVoyagePortage(v) ? 'oui' : '⚠ non'} | ${noms.length ? cellule(noms) : '⚠ aucun porteur relié (Lot 1)'} | ${cellule(referenceDatePortage(v))} |`)
  }

  if (aCocher.size) {
    ecrire()
    ecrire('## Voyages à passer en portage (décision du 08/12/2026) — simulation, jamais écrite')
    ecrire()
    ecrire('Champs Sanity à poser à la main dans le Studio (document publié). Cocher `portage` fait passer la page de `/sur-mesure/<slug>` à `/portage/<slug>` (redirection 302 automatique) et envoie les nouveaux inscrits en pipeline 7. Le champ `porteurs` n\'existe qu\'une fois la PR #338 (Lot 1) déployée.')
    ecrire()
    ecrire('| Voyage | `portage` | `availabilityTypes` | `porteurs` | `bmsReference` avant → cible |')
    ecrire('|---|---|---|---|---|')
    for (const slug of slugs.filter(x => aCocher.has(x))) {
      const v = voyages.find(x => x.slug === slug)
      const lu = lus.find(x => x.slug === slug)
      const noms = (v.porteurs ?? []).filter(Boolean).map(p => p.nom)
      const types = estVoyagePortage(v) ? '`["custom"]` (ok)' : `⚠ ${cellule(lu.availabilityTypes)} → \`["custom"]\``
      const cible = referenceDatePortage(v)
      const reference = cible
        ? (cible === lu.bmsReference ? `${cellule(cible)} (inchangée)` : `${cellule(lu.bmsReference)} → **${cible}**`)
        : `${cellule(lu.bmsReference)} → « Portage - <porteur> - ${v.destination ?? '<destination>'} » (porteur à relier)`
      ecrire(`| \`${slug}\` | ${cellule(lu.portage)} → **true** | ${types} | ${noms.length ? cellule(noms) : '⚠ à relier (fiche porteur, #338)'} | ${reference} |`)
    }
  }

  ecrire()
  ecrire('## Dates (avant → après)')
  ecrire()
  if (aCocher.size) ecrire(`Voyages à cocher (*simulé*) : dates futures seulement (départ ≥ ${aujourdhui}).`)
  if (aCocher.size) ecrire()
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
    const simule = aCocher.has(d.travel_slug)
    ecrire(`| \`${d.travel_slug}\`${simule ? ' *(simulé)*' : ''} | ${d.departure_date} | \`${d.id}\` | ${col('travel_type_prefix')} | ${col('porteur_ids')} | ${col('bms_reference')} |`)
    if (diff.length) majs.push({ id: d.id, simule, champs: Object.fromEntries(diff.map(k => [k, apres[k]])) })
  }

  // Deals posés sur les dates des portages réels, par pipeline ; ceux en 2 sont
  // à basculer en 7.
  const ids = dates.filter(d => !aCocher.has(d.travel_slug)).map(d => d.id)
  const { data: reservations, error } = ids.length
    ? await supabase.from('booked_dates').select('deal_id, travel_date_id').in('travel_date_id', ids).eq('deleted', false)
    : { data: [], error: null }
  if (error) throw new Error(`booked_dates : ${error.message}`)
  const dealIds = reservations.map(r => r.deal_id)
  const { data: deals, error: errDeals } = dealIds.length
    ? await supabase.from('activecampaign_deals').select('id, pipeline_id, stage, stage_id, status, total_paid').in('id', dealIds)
    : { data: [], error: null }
  if (errDeals) throw new Error(`activecampaign_deals : ${errDeals.message}`)

  ecrire()
  ecrire('## Deals sur les dates des portages réels')
  ecrire()
  const parPipeline = deals.reduce((acc, d) => ({ ...acc, [d.pipeline_id]: (acc[d.pipeline_id] ?? 0) + 1 }), {})
  ecrire(`${deals.length} deal(s) : ${Object.entries(parPipeline).map(([p, n]) => `pipeline ${p} : ${n}`).join(', ') || 'aucun'}.`)
  const enDeux = deals.filter(d => Number(d.pipeline_id) === 2)
  ecrire()
  if (!enDeux.length) ecrire('Aucun deal en pipeline 2 sur une date portage : rien à basculer en 7.')
  else {
    ecrire('**À basculer en pipeline 7 après validation (non fait par le script) :**')
    ecrire()
    ecrire('| Deal | Étape | Statut | Payé (€) | Date |')
    ecrire('|---|---|---|---|---|')
    for (const d of enDeux) {
      const r = reservations.find(x => x.deal_id === d.id)
      ecrire(`| ${d.id} | ${cellule(d.stage)} | ${cellule(d.status)} | ${cellule(d.total_paid)} | \`${r?.travel_date_id}\` |`)
    }
  }

  // Voyages à cocher : TOUS leurs deals encore en pipeline 1 ou 2 (par slug,
  // date réservée ou non), à basculer en 7 après validation.
  if (aCocher.size) {
    const { data: aBasculer, error: errBascule } = await supabase
      .from('activecampaign_deals')
      .select('id, slug, pipeline_id, stage, status, total_paid, departure_date, created_at')
      .in('slug', [...aCocher])
      .in('pipeline_id', [1, 2])
      .order('slug')
      .order('pipeline_id')
      .order('created_at')
    if (errBascule) throw new Error(`activecampaign_deals : ${errBascule.message}`)
    const { data: resas, error: errResas } = aBasculer.length
      ? await supabase.from('booked_dates').select('deal_id, travel_date_id').in('deal_id', aBasculer.map(d => d.id)).eq('deleted', false)
      : { data: [], error: null }
    if (errResas) throw new Error(`booked_dates : ${errResas.message}`)

    ecrire()
    ecrire('## Deals des voyages à cocher encore en pipeline 1 ou 2 (à basculer en 7 après validation)')
    ecrire()
    for (const slug of [...aCocher]) {
      const liste = aBasculer.filter(d => d.slug === slug)
      const compte = st => liste.filter(d => d.status === st).length
      ecrire(`- \`${slug}\` : ${liste.length} deal(s), dont pipeline 1 : ${liste.filter(d => Number(d.pipeline_id) === 1).length}, pipeline 2 : ${liste.filter(d => Number(d.pipeline_id) === 2).length} ; Ouvert ${compte('Ouvert')}, Gagné ${compte('Gagné')}, Perdu ${compte('Perdu')}.`)
    }
    ecrire()
    ecrire('Étape cible proposée (`server/utils/pipelines.js`) : 87 si rien n\'est payé, 84 si acompte, 85 si soldé — à confirmer deal par deal, surtout pour les deals « Perdu » ou « Gagné » d\'un départ passé.')
    ecrire()
    ecrire('| Deal | Voyage | Pipeline | Étape | Statut | Payé (€) | Départ | Réservation (date) | Créé le |')
    ecrire('|---|---|---|---|---|---|---|---|---|')
    for (const d of aBasculer) {
      const r = resas.find(x => x.deal_id === d.id)
      ecrire(`| ${d.id} | \`${d.slug}\` | ${d.pipeline_id} | ${cellule(d.stage)} | ${cellule(d.status)} | ${cellule(d.total_paid)} | ${cellule(d.departure_date?.slice(0, 10))} | ${r ? `\`${r.travel_date_id}\`` : '—'} | ${cellule(d.created_at?.slice(0, 10))} |`)
    }
  }

  const reelles = majs.filter(m => !m.simule)
  ecrire()
  ecrire(`**${reelles.length} date(s) ${args.appliquer ? 'à mettre à jour' : 'seraient mises à jour'}**`
    + `${majs.length > reelles.length ? ` ; ${majs.length - reelles.length} date(s) de voyages à cocher (simulation, jamais écrites par ce script)` : ''}.`)
  if (!args.appliquer) {
    ecrire()
    ecrire('Dry-run : relancer avec `--appliquer` après validation.')
    return terminer()
  }
  for (const m of reelles) {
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
