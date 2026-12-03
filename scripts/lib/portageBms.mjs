// Entrées/sorties communes aux scripts de reprise des dates portage (Lot 7a).
// Règles pures : shared/portage.js. Lancer depuis la racine du dépôt :
//   node --env-file=.env scripts/<script>.mjs [--appliquer] [--rapport chemin.md]
// Sans --appliquer, rien n'est écrit (Sanity, Supabase, AC) : lectures seules.

import { createClient } from '@sanity/client'
import { writeFileSync } from 'node:fs'
import supabase from '../../server/utils/supabase.js'
import { PROJECTION_VOYAGE_DATE } from '../../shared/portage.js'

export { supabase }

export const args = (() => {
  const argv = process.argv.slice(2)
  const valeur = (nom) => {
    const i = argv.indexOf(nom)
    return i === -1 ? null : argv[i + 1] ?? null
  }
  return {
    appliquer: argv.includes('--appliquer'),
    rapport: valeur('--rapport'),
    slugs: argv.filter((a, i) => argv[i - 1] === '--slug'),
  }
})()

// Lecture des documents publiés ; le jeton ne sert qu'à écrire (--appliquer)
// et à trouver un brouillon en cours (qui écraserait la référence à sa publication).
export const sanity = createClient({
  projectId: process.env.NUXT_PUBLIC_SANITY_PROJECT_ID || 'nu6yntji',
  dataset: process.env.NUXT_PUBLIC_SANITY_DATASET || 'production',
  apiVersion: '2025-01-01',
  useCdn: false,
  token: process.env.SANITY_WRITE_TOKEN || undefined,
})

const PUBLIE = '!(_id in path("drafts.**"))'

export const lireVoyages = async ({ slugs = [], portageSeul = false } = {}) => {
  const filtres = ['_type == "voyage"', PUBLIE]
  if (slugs.length) filtres.push('slug.current in $slugs')
  if (portageSeul) filtres.push('portage == true')
  return sanity.fetch(`*[${filtres.join(' && ')}]{ _id, ${PROJECTION_VOYAGE_DATE.slice(1)}`, { slugs })
}

export const brouillonExiste = async (id) => {
  if (!process.env.SANITY_WRITE_TOKEN) return null
  return Boolean(await sanity.fetch('defined(*[_id == $id][0]._id)', { id: `drafts.${id}` }))
}

/** `porteur_ids` existe-t-il (migration 20261203190000 appliquée) ? */
export const colonnePorteursPresente = async () => {
  const { error } = await supabase.from('travel_dates').select('porteur_ids').limit(1)
  return !error
}

export const lireDates = async (slugs, { avecPorteurs }) => {
  const colonnes = ['id', 'travel_slug', 'departure_date', 'return_date', 'travel_type_prefix', 'bms_reference', 'departure_id', 'is_test', 'published']
  if (avecPorteurs) colonnes.push('porteur_ids')
  const { data, error } = await supabase
    .from('travel_dates')
    .select(colonnes.join(', '))
    .in('travel_slug', slugs)
    .eq('deleted', false)
    .order('departure_date')
  if (error) throw new Error(`travel_dates : ${error.message}`)
  return data.map(d => ({ ...d, porteur_ids: d.porteur_ids ?? [] }))
}

// --- ActiveCampaign (titres des dossiers de départ, pipeline 4) -------------

const acDisponible = () => Boolean(process.env.ACTIVE_CAMPAIGN_URL && process.env.ACTIVE_CAMPAIGN_API_KEY)

const ac = async (chemin, options = {}) => {
  const res = await fetch(`${process.env.ACTIVE_CAMPAIGN_URL}${chemin}`, {
    ...options,
    headers: { 'Api-Token': process.env.ACTIVE_CAMPAIGN_API_KEY, 'Content-Type': 'application/json' },
  })
  if (!res.ok) throw new Error(`AC ${options.method || 'GET'} ${chemin} : ${res.status}`)
  return res.json()
}

/** Titre AC du deal, `null` si AC n'est pas configuré ou le deal introuvable. */
export const titreDeal = async (dealId) => {
  if (!acDisponible() || !dealId) return null
  try {
    return (await ac(`/deals/${dealId}`))?.deal?.title ?? null
  }
  catch (err) {
    return `‹ illisible : ${err.message} ›`
  }
}

export const renommerDeal = (dealId, title) => ac(`/deals/${dealId}`, { method: 'PUT', body: JSON.stringify({ deal: { title } }) })

// Suffixe de dates du titre d'un dossier de départ (createDepartureDeal) :
// « | DD/MM - DD/MM/YYYY ».
const jjmm = d => `${d.slice(8, 10)}/${d.slice(5, 7)}`
export const suffixeDates = date => `${jjmm(date.departure_date)} - ${jjmm(date.return_date)}/${date.return_date.slice(0, 4)}`

// --- Rapport -----------------------------------------------------------------

export const rapport = []
export const ecrire = (ligne = '') => {
  rapport.push(ligne)
  console.log(ligne)
}
export const cellule = v => (v === null || v === undefined || v === '' ? '∅' : Array.isArray(v) ? (v.length ? v.join(', ') : '[]') : String(v)).replace(/\|/g, '\\|')
export const terminer = () => {
  if (args.rapport) {
    writeFileSync(args.rapport, `${rapport.join('\n')}\n`)
    console.log(`\nRapport écrit : ${args.rapport}`)
  }
}
