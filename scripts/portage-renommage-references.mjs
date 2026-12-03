// Portage, Lot 7a (E3) : renomme les références BMS des voyages portage au
// format « Portage - Nom du porteur - Destination » (shared/portage.js,
// referencePortage) dans :
//   1. Sanity, `voyage.bmsReference` (document publié, et brouillon s'il existe) ;
//   2. Supabase, `travel_dates.bms_reference` des dates non supprimées ;
//   3. AC, titre des dossiers de départ (pipeline 4, `travel_dates.departure_id`).
//
// DRY-RUN PAR DÉFAUT : n'écrit rien sans --appliquer (après validation d'Alex).
// Idempotent : une valeur déjà à jour n'est pas réécrite.
// Les liens de réservation et de paiement passent par `travel_dates.id` /
// `date_id`, jamais par la référence : rien ne casse.
//
//   node --env-file=.env scripts/portage-renommage-references.mjs [--slug <slug>]… [--rapport rapport.md] [--appliquer]

import { estVoyagePortage, referenceDatePortage, titreDossierDepart, PREFIXE_PORTAGE } from '../shared/portage.js'
import {
  args, supabase, sanity, lireVoyages, brouillonExiste, colonnePorteursPresente, lireDates,
  titreDeal, renommerDeal, suffixeDates, ecrire, cellule, terminer,
} from './lib/portageBms.mjs'

const TESTS = new Set(['linda-test', 'alex-et-yuzu-au-japon'])

const main = async () => {
  const voyages = (await lireVoyages({ slugs: args.slugs, portageSeul: true })).filter(estVoyagePortage)
  const dates = voyages.length ? await lireDates(voyages.map(v => v.slug), { avecPorteurs: await colonnePorteursPresente() }) : []
  const actions = []

  ecrire(`# Renommage des références BMS portage — ${args.appliquer ? 'APPLICATION' : 'dry-run (rien n\'est écrit)'}`)
  ecrire()
  ecrire(`Relevé du ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. ${voyages.length} voyage(s) portage publié(s) (portage + sur-mesure seul).`)
  ecrire()
  ecrire('| Voyage | Porteur(s) Sanity | Destination | `bmsReference` avant | Référence cible |')
  ecrire('|---|---|---|---|---|')
  for (const v of voyages) {
    const cible = referenceDatePortage(v)
    const noms = (v.porteurs ?? []).filter(Boolean).map(p => p.nom)
    ecrire(`| \`${v.slug}\`${TESTS.has(v.slug) ? ' (test)' : ''} | ${cellule(noms)} | ${cellule(v.destination)} | ${cellule(v.bmsReference)} | ${cible ? `**${cible}**` : '⚠ à compléter : porteur non relié dans Sanity'} |`)
    if (cible && cible !== v.bmsReference) actions.push({ type: 'sanity', voyage: v, cible })
  }

  ecrire()
  ecrire('## Dates (`travel_dates.bms_reference`) et dossiers de départ (pipeline 4)')
  ecrire()
  ecrire('| Voyage | Départ | Date (id) | `bms_reference` avant → après | Dossier de départ | Titre AC avant → après |')
  ecrire('|---|---|---|---|---|---|')
  for (const d of dates) {
    const v = voyages.find(x => x.slug === d.travel_slug)
    const cible = referenceDatePortage(v)
    const ref = cible && cible !== d.bms_reference ? `${cellule(d.bms_reference)} → **${cible}**` : `${cellule(d.bms_reference)} (inchangée)`
    if (cible && cible !== d.bms_reference) actions.push({ type: 'date', date: d, cible })

    let titre = '—'
    if (d.departure_id) {
      const avant = await titreDeal(d.departure_id)
      const apres = cible ? `${titreDossierDepart(PREFIXE_PORTAGE, cible)} | ${suffixeDates(d)}` : null
      if (avant === null) titre = `AC non lu → ${cellule(apres)}`
      else if (apres && apres !== avant) {
        titre = `${cellule(avant)} → **${cellule(apres)}**`
        actions.push({ type: 'ac', dealId: d.departure_id, apres })
      }
      else titre = `${cellule(avant)} (inchangé)`
    }
    ecrire(`| \`${d.travel_slug}\` | ${d.departure_date} | \`${d.id}\` | ${ref} | ${d.departure_id ?? '—'} | ${titre} |`)
  }

  ecrire()
  ecrire(`**${actions.length} écriture(s) ${args.appliquer ? 'à appliquer' : 'prévue(s)'}** : `
    + `${actions.filter(a => a.type === 'sanity').length} voyage(s) Sanity, `
    + `${actions.filter(a => a.type === 'date').length} date(s), `
    + `${actions.filter(a => a.type === 'ac').length} titre(s) AC.`)

  if (!args.appliquer) {
    ecrire()
    ecrire('Dry-run : relancer avec `--appliquer` après validation.')
    return terminer()
  }
  if (!process.env.SANITY_WRITE_TOKEN && actions.some(a => a.type === 'sanity')) throw new Error('SANITY_WRITE_TOKEN requis pour écrire dans Sanity')

  for (const a of actions) {
    if (a.type === 'sanity') {
      const tx = sanity.transaction().patch(a.voyage._id, p => p.set({ bmsReference: a.cible }))
      if (await brouillonExiste(a.voyage._id)) tx.patch(`drafts.${a.voyage._id}`, p => p.set({ bmsReference: a.cible }))
      await tx.commit()
    }
    else if (a.type === 'date') {
      const { error } = await supabase.from('travel_dates').update({ bms_reference: a.cible }).eq('id', a.date.id).eq('deleted', false)
      if (error) throw new Error(`date ${a.date.id} : ${error.message}`)
    }
    else if (a.type === 'ac') {
      await renommerDeal(a.dealId, a.apres)
    }
    ecrire(`- écrit : ${a.type} ${a.voyage?.slug ?? a.date?.id ?? a.dealId}`)
  }
  terminer()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
