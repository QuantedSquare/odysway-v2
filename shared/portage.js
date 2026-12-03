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

export default { estSurMesureSeul, estVoyagePortage, estPagePortage, prefixeTypeVoyage, PREFIXE_PORTAGE }
