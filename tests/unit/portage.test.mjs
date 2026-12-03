// Règles pures du portage (shared/portage.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import portage from '../../shared/portage.js'

const { estVoyagePortage, estPagePortage, prefixeTypeVoyage } = portage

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
