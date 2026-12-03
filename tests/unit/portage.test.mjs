// Règles pures du portage (shared/portage.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import portage from '../../shared/portage.js'

const {
  estVoyagePortage, estPagePortage, prefixeTypeVoyage,
  referencePortage, estReferencePortage, referenceDatePortage,
  champsTypeDate, champsDateVoyage, majDatesFutures, titreDossierDepart,
} = portage

const surMesure = { availabilityTypes: ['custom'] }

test('portage : coché ET « sur-mesure » seul', () => {
  assert.equal(estVoyagePortage({ ...surMesure, portage: true }), true)
  assert.equal(estVoyagePortage({ ...surMesure, portage: null }), false)
  assert.equal(estVoyagePortage({ availabilityTypes: ['custom', 'groupe'], portage: true }), false)
  assert.equal(estVoyagePortage(null), false)
})

test('page portage : il faut en plus la page publiée', () => {
  assert.equal(estPagePortage({ ...surMesure, portage: true, customPagePublished: true }), true)
  assert.equal(estPagePortage({ ...surMesure, portage: true, customPagePublished: false }), false)
})

test('préfixe : PORTAGE suit la même règle que la pipeline 7', () => {
  assert.equal(prefixeTypeVoyage({ ...surMesure, portage: true }), 'PORTAGE')
  // Coché portage mais vendu aussi en groupe : voyage Odysway.
  assert.equal(prefixeTypeVoyage({ availabilityTypes: ['groupe', 'custom'], portage: true }), 'GIR')
  // Sur-mesure non coché (ex. immersion-armoni le 02/12/2026).
  assert.equal(prefixeTypeVoyage({ ...surMesure, portage: null }), 'SUR-MESURE')
  assert.equal(prefixeTypeVoyage({ availabilityTypes: ['privatisation'] }), 'PRIVAT')
})

test('préfixe : voyage inconnu ou sans type', () => {
  assert.equal(prefixeTypeVoyage(null), null)
  assert.equal(prefixeTypeVoyage({}), null)
  assert.equal(prefixeTypeVoyage({ availabilityTypes: ['inconnu'] }), null)
})

// --- Lot 7a : dates portage -------------------------------------------------

const voyagePortage = {
  ...surMesure,
  portage: true,
  bmsReference: 'PORTAGE-retraite-yoga-au-maroc-nyou',
  porteurIds: ['porteur-nyou'],
  porteurs: [{ _id: 'porteur-nyou', nom: 'Nyou Martin' }],
  destination: 'Maroc',
}

test('référence portage : « Portage - Nom du porteur - Destination »', () => {
  assert.equal(referencePortage({ porteurs: [{ nom: 'Morgane Hilgers' }], destination: 'Marrakech' }), 'Portage - Morgane Hilgers - Marrakech')
  // Plusieurs porteurs : joints par « & », dans l'ordre, sans doublon.
  assert.equal(
    referencePortage({ porteurs: [{ nom: ' Anna ' }, 'Paul', { nom: 'Anna' }], destination: 'Maroc' }),
    'Portage - Anna & Paul - Maroc',
  )
  // Porteur non publié (déréférencement nul) : ignoré.
  assert.equal(referencePortage({ porteurs: [null, { nom: 'Paul' }], destination: 'Maroc' }), 'Portage - Paul - Maroc')
})

test('référence portage : rien sans porteur ni destination', () => {
  assert.equal(referencePortage({ porteurs: [], destination: 'Maroc' }), null)
  assert.equal(referencePortage({ porteurs: null, destination: 'Maroc' }), null)
  assert.equal(referencePortage({ porteurs: [{ nom: 'Paul' }], destination: '  ' }), null)
  assert.equal(referencePortage(), null)
})

test('format de référence reconnu', () => {
  assert.equal(estReferencePortage('Portage - Morgane Hilgers - Marrakech'), true)
  assert.equal(estReferencePortage('PORTAGE-benesta-in-the-city'), false)
  assert.equal(estReferencePortage('AF-MRC-PORT-1'), false)
  assert.equal(estReferencePortage('Portage -  - Maroc'), false)
  assert.equal(estReferencePortage(null), false)
})

test('référence d\'une date : garde une référence Sanity au bon format, sinon la calcule', () => {
  assert.equal(referenceDatePortage(voyagePortage), 'Portage - Nyou Martin - Maroc')
  assert.equal(
    referenceDatePortage({ ...voyagePortage, bmsReference: 'Portage - Morgane Hilgers - Marrakech' }),
    'Portage - Morgane Hilgers - Marrakech',
  )
  // Porteur pas encore relié dans Sanity : pas de référence inventée.
  assert.equal(referenceDatePortage({ ...voyagePortage, porteurs: null, porteurIds: null }), null)
  // Hors portage : la référence reste celle de departures.js.
  assert.equal(referenceDatePortage({ ...voyagePortage, availabilityTypes: ['groupe', 'custom'] }), null)
})

test('champs d\'une date : préfixe et porteurs suivent la règle portage', () => {
  assert.deepEqual(champsTypeDate(voyagePortage), { travel_type_prefix: 'PORTAGE', porteur_ids: ['porteur-nyou'] })
  // Plusieurs porteurs, dont un en double.
  assert.deepEqual(
    champsTypeDate({ ...voyagePortage, porteurIds: ['a', 'b', 'a'] }).porteur_ids,
    ['a', 'b'],
  )
  // Coché portage mais vendu en groupe : GIR, sans porteurs.
  assert.deepEqual(
    champsTypeDate({ ...voyagePortage, availabilityTypes: ['groupe', 'custom'] }),
    { travel_type_prefix: 'GIR', porteur_ids: [] },
  )
  // Voyage décoché : SUR-MESURE, porteurs retirés.
  assert.deepEqual(champsTypeDate({ ...voyagePortage, portage: false }), { travel_type_prefix: 'SUR-MESURE', porteur_ids: [] })
  // Voyage introuvable (Sanity KO, slug inconnu) : on ne touche à rien.
  assert.equal(champsTypeDate(null), null)
})

test('date créée à la main pour un voyage portage : préfixe, porteurs et référence', () => {
  assert.deepEqual(champsDateVoyage(voyagePortage, { avecReference: true }), {
    travel_type_prefix: 'PORTAGE',
    porteur_ids: ['porteur-nyou'],
    bms_reference: 'Portage - Nyou Martin - Maroc',
  })
  // Modification simple : la référence n'est pas réécrite.
  assert.deepEqual(champsDateVoyage(voyagePortage), { travel_type_prefix: 'PORTAGE', porteur_ids: ['porteur-nyou'] })
  // Porteur pas encore relié : préfixe posé, pas de référence inventée.
  assert.deepEqual(
    champsDateVoyage({ ...voyagePortage, porteurs: [], porteurIds: [] }, { avecReference: true }),
    { travel_type_prefix: 'PORTAGE', porteur_ids: [] },
  )
  // Voyage Odysway : préfixe seul (la référence reste lue au premier paiement).
  assert.deepEqual(champsDateVoyage({ availabilityTypes: ['groupe'], bmsReference: 'AS-NPL-1' }, { avecReference: true }), { travel_type_prefix: 'GIR', porteur_ids: [] })
  // Sanity injoignable ou slug inconnu : rien.
  assert.deepEqual(champsDateVoyage(null, { avecReference: true }), {})
})

test('recalcul webhook : seulement les dates futures, non supprimées, qui changent', () => {
  const dates = [
    { id: 'passee', departure_date: '2026-11-01', deleted: false, travel_type_prefix: 'SUR-MESURE', porteur_ids: [] },
    { id: 'jour-meme', departure_date: '2026-12-03', deleted: false, travel_type_prefix: null, porteur_ids: [] },
    { id: 'a-jour', departure_date: '2027-03-03', deleted: false, travel_type_prefix: 'PORTAGE', porteur_ids: ['porteur-nyou'] },
    { id: 'supprimee', departure_date: '2027-04-01', deleted: true, travel_type_prefix: null, porteur_ids: [] },
    { id: 'sans-colonne', departure_date: '2027-05-01T00:00:00', deleted: false, travel_type_prefix: 'PORTAGE' },
  ]
  const maj = majDatesFutures(dates, voyagePortage, '2026-12-03')
  assert.deepEqual(maj.map(m => m.id), ['jour-meme', 'sans-colonne'])
  assert.deepEqual(maj[0].avant, { travel_type_prefix: null, porteur_ids: [] })
  assert.deepEqual(maj[0].apres, { travel_type_prefix: 'PORTAGE', porteur_ids: ['porteur-nyou'] })
  // Idempotent : une fois écrites, plus rien à faire.
  const apres = dates.map(d => ({ ...d, ...(maj.find(m => m.id === d.id)?.apres ?? {}) }))
  assert.deepEqual(majDatesFutures(apres, voyagePortage, '2026-12-03'), [])
})

test('recalcul webhook : voyage décoché, porteurs retirés des dates futures', () => {
  const dates = [{ id: 'd', departure_date: '2027-03-03', deleted: false, travel_type_prefix: 'PORTAGE', porteur_ids: ['porteur-nyou'] }]
  const [maj] = majDatesFutures(dates, { ...voyagePortage, portage: false }, '2026-12-03')
  assert.deepEqual(maj.apres, { travel_type_prefix: 'SUR-MESURE', porteur_ids: [] })
  // Voyage introuvable : aucune écriture.
  assert.deepEqual(majDatesFutures(dates, null, '2026-12-03'), [])
})

test('titre du dossier de départ (pipeline 4)', () => {
  assert.equal(titreDossierDepart('PORTAGE', 'Portage - Nyou Martin - Maroc'), 'PORTAGE | Portage - Nyou Martin - Maroc')
  assert.equal(titreDossierDepart(null, 'Réf'), 'Réf')
})
