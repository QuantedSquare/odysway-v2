// Règles pures du portage (séjour d'un porteur externe dont Odysway est
// l'organisateur), partagées par le site, le serveur et, à terme, l'espace
// organisateur. Aucun accès réseau ici : les lectures Sanity restent dans
// server/utils/portage.js.
//
// Un voyage est en portage quand Sanity le marque `portage` ET qu'il est
// « sur-mesure » seul. Le champ `portage` reste dans les données si l'équipe
// ajoute ensuite un autre type de disponibilité : il ne compte plus alors.

export const estSurMesureSeul = (voyage) => {
  const types = voyage?.availabilityTypes
  return Array.isArray(types) && types.length === 1 && types[0] === 'custom'
}

export const estVoyagePortage = voyage => estSurMesureSeul(voyage) && voyage?.portage === true

export const estPagePortage = voyage => estVoyagePortage(voyage) && voyage?.customPagePublished === true

// Type de voyage écrit dans `travel_dates.travel_type_prefix` et dans le titre
// du dossier de départ (pipeline 4).
const PREFIXES = {
  groupe: 'GIR',
  privatisation: 'PRIVAT',
  custom: 'SUR-MESURE',
}

export const PREFIXE_PORTAGE = 'PORTAGE'

/**
 * Préfixe de type d'un voyage Sanity (`{ availabilityTypes, portage }`).
 * PORTAGE suit la même règle que la pipeline AC 7 : un voyage coché portage
 * mais vendu aussi en groupe reste un voyage Odysway (GIR).
 * `null` quand le voyage est inconnu ou sans type.
 */
export const prefixeTypeVoyage = (voyage) => {
  if (!voyage) return null
  if (estVoyagePortage(voyage)) return PREFIXE_PORTAGE
  const premier = Array.isArray(voyage.availabilityTypes) ? voyage.availabilityTypes[0] : null
  return PREFIXES[premier] ?? null
}

// --- Dates portage dans Supabase (Lot 7a) -----------------------------------
//
// Le « voyage » attendu ci-dessous est la projection GROQ PROJECTION_VOYAGE_DATE
// (document publié) : { availabilityTypes, portage, bmsReference, porteurIds,
// porteurs: [{ _id, nom }], destination }.

/**
 * Projection Sanity commune au serveur (server/utils/datesVoyage.js) et aux
 * scripts de reprise. `porteurIds` lit les références brutes : un porteur non
 * publié reste compté (le déréférencement sans jeton le rendrait `null`).
 */
export const PROJECTION_VOYAGE_DATE = `{
  "slug": slug.current,
  title,
  availabilityTypes,
  portage,
  bmsReference,
  "porteurIds": porteurs[]._ref,
  "porteurs": porteurs[]->{ _id, nom },
  "destination": destinations[0]->title
}`

const texte = v => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '')

const nomsPorteurs = (porteurs) => {
  if (!Array.isArray(porteurs)) return []
  const noms = porteurs.map(p => texte(typeof p === 'string' ? p : p?.nom)).filter(Boolean)
  return [...new Set(noms)]
}

/**
 * Référence BMS d'un voyage en portage (mission E3) :
 * « Portage - Nom du porteur - Destination ». Plusieurs porteurs : noms joints
 * par « & », dans l'ordre du voyage (le premier est le porteur principal).
 * `null` s'il manque le porteur ou la destination.
 */
export const referencePortage = ({ porteurs, destination } = {}) => {
  const noms = nomsPorteurs(porteurs)
  const lieu = texte(destination)
  if (!noms.length || !lieu) return null
  return `Portage - ${noms.join(' & ')} - ${lieu}`
}

/** La référence suit-elle déjà le format « Portage - … - … » ? */
export const estReferencePortage = ref => /^Portage - \S.* - \S.*$/.test(texte(ref))

/**
 * Référence BMS à écrire sur une date d'un voyage portage. Une `bmsReference`
 * Sanity déjà au bon format est gardée telle quelle (l'équipe a pu choisir une
 * ville plutôt que le pays : « Portage - Morgane Hilgers - Marrakech »), sinon
 * on la calcule. `null` pour un voyage hors portage ou s'il manque de quoi la
 * calculer : la date garde alors sa référence (departures.js la complète au
 * premier paiement).
 */
export const referenceDatePortage = (voyage) => {
  if (!estVoyagePortage(voyage)) return null
  if (estReferencePortage(voyage.bmsReference)) return texte(voyage.bmsReference)
  return referencePortage({ porteurs: voyage.porteurs, destination: voyage.destination })
}

/**
 * Colonnes de `travel_dates` qui suivent le voyage Sanity : préfixe de type et
 * porteurs. `porteur_ids` reste vide hors portage (même règle que la pipeline 7).
 * `null` quand le voyage est inconnu : on ne touche alors à rien.
 */
export const champsTypeDate = (voyage) => {
  if (!voyage) return null
  const ids = estVoyagePortage(voyage) && Array.isArray(voyage.porteurIds)
    ? [...new Set(voyage.porteurIds.filter(id => typeof id === 'string' && id))]
    : []
  return { travel_type_prefix: prefixeTypeVoyage(voyage), porteur_ids: ids }
}

/**
 * Champs posés sur une date créée (`avecReference`) ou modifiée : préfixe,
 * porteurs et, pour une date portage dont la référence est calculable,
 * `bms_reference`. `{}` quand le voyage est inconnu (Sanity KO, slug orphelin).
 */
export const champsDateVoyage = (voyage, { avecReference = false } = {}) => {
  const champs = champsTypeDate(voyage)
  if (!champs) return {}
  const reference = avecReference ? referenceDatePortage(voyage) : null
  return reference ? { ...champs, bms_reference: reference } : champs
}

const memesIds = (a, b) => {
  const x = Array.isArray(a) ? a : []
  const y = Array.isArray(b) ? b : []
  return x.length === y.length && x.every((v, i) => v === y[i])
}

/**
 * Dates à réécrire quand le voyage change dans Sanity (webhook) : dates
 * FUTURES (départ >= aujourd'hui, 'YYYY-MM-DD'), non supprimées, dont le
 * préfixe ou les porteurs diffèrent. Les dates passées gardent l'histoire.
 * @returns {{ id: string, avant: object, apres: object }[]}
 */
export const majDatesFutures = (dates, voyage, aujourdhui) => {
  const cible = champsTypeDate(voyage)
  if (!cible || !Array.isArray(dates)) return []
  return dates
    .filter(d => d && !d.deleted && typeof d.departure_date === 'string' && d.departure_date.slice(0, 10) >= aujourdhui)
    .filter(d => d.travel_type_prefix !== cible.travel_type_prefix || !memesIds(d.porteur_ids, cible.porteur_ids))
    .map(d => ({
      id: d.id,
      avant: { travel_type_prefix: d.travel_type_prefix ?? null, porteur_ids: d.porteur_ids ?? [] },
      apres: { ...cible },
    }))
}

/**
 * Titre du dossier de départ (pipeline AC 4) : « PRÉFIXE | Référence »
 * (server/utils/departures.js).
 */
export const titreDossierDepart = (prefixe, reference) => (prefixe ? `${prefixe} | ${reference}` : reference)

export default {
  estSurMesureSeul,
  estVoyagePortage,
  estPagePortage,
  prefixeTypeVoyage,
  PREFIXE_PORTAGE,
  PROJECTION_VOYAGE_DATE,
  referencePortage,
  estReferencePortage,
  referenceDatePortage,
  champsTypeDate,
  champsDateVoyage,
  majDatesFutures,
  titreDossierDepart,
}
