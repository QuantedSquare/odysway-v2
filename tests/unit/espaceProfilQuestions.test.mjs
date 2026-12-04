// Questions propres au voyage, réponses et complétude en pourcentage
// (server/utils/espaceProfil.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import espaceProfil from '../../server/utils/espaceProfil.js'

const { normaliserQuestions, lireReponse, fusionnerReponses, reponsesAReprendre, questionsManquantes, completude, resumeCompletude, vueProfil, vueEquipe, reponsesLisibles } = espaceProfil

// Questions du Népal, telles que le Studio les publie.
const NEPAL = [
  { cle: 'pointure', libelle: 'Votre pointure', type: 'nombre', unite: 'EU', min: 30, max: 50, obligatoire: true, reutilisable: true },
  { cle: 'crampons', libelle: 'Prêt de crampons', type: 'choix', options: ['Oui, prêtez-m\'en', 'Non, j\'ai les miens'], obligatoire: true },
  { cle: 'veste', libelle: 'Taille de veste', type: 'choix', options: ['XS', 'S', 'M', 'L', 'XL'], obligatoire: true, reutilisable: true },
  { cle: 'poids', libelle: 'Poids approximatif', aide: 'Pour répartir les charges des porteurs.', type: 'nombre', unite: 'kg', min: 20, max: 250, obligatoire: true, reutilisable: true },
  { cle: 'puja', libelle: 'Cérémonie puja', type: 'choix', options: ['J\'y participe', 'Je reste au lodge'], obligatoire: false },
  { cle: 'remarque', libelle: 'Autre chose à nous dire ?', type: 'texte' },
]
const questions = normaliserQuestions(NEPAL)

const PROFIL_COMPLET = {
  piece_type: 'passeport', piece_numero_chiffre: 'v1.x', piece_expiration: '2031-01-01',
  regimes: ['tout'], urgence_nom: 'Julien', urgence_telephone: '0600000000',
}

test('normaliserQuestions : nettoie et écarte les questions inutilisables', () => {
  assert.equal(questions.length, 6)
  assert.deepEqual(questions[0], { cle: 'pointure', libelle: 'Votre pointure', aide: null, type: 'nombre', options: [], unite: 'EU', min: 30, max: 50, obligatoire: true, reutilisable: true })
  assert.equal(questions[5].obligatoire, false)
  assert.equal(questions[1].reutilisable, false)
  assert.equal(questions[5].unite, null)

  const brut = [
    { cle: 'Pointure', libelle: 'Majuscule', type: 'texte' }, // clé invalide
    { cle: 'sans_libelle', libelle: '  ', type: 'texte' },
    { cle: 'type_inconnu', libelle: 'X', type: 'date' },
    { cle: 'un_choix', libelle: 'Un seul choix', type: 'choix', options: ['A', ' A ', ''] },
    { cle: 'ok', libelle: '  Question  ', type: 'choix', options: [' A ', 'B', 'A'], unite: 'kg', min: 3 },
    { cle: 'ok', libelle: 'Doublon', type: 'texte' },
  ]
  assert.deepEqual(normaliserQuestions(brut), [
    { cle: 'ok', libelle: 'Question', aide: null, type: 'choix', options: ['A', 'B'], unite: null, min: null, max: null, obligatoire: false, reutilisable: false },
  ])
  assert.deepEqual(normaliserQuestions(null), [])
  assert.deepEqual(normaliserQuestions('nimporte'), [])
})

test('lireReponse : choix, nombre, texte', () => {
  const [pointure, crampons, , , , remarque] = questions
  assert.deepEqual(lireReponse(crampons, 'Non, j\'ai les miens'), { valeur: 'Non, j\'ai les miens' })
  assert.ok(lireReponse(crampons, 'Peut-être').erreur)
  assert.deepEqual(lireReponse(pointure, '42,5'), { valeur: 42.5 })
  assert.deepEqual(lireReponse(pointure, 43), { valeur: 43 })
  assert.ok(lireReponse(pointure, 'quarante').erreur)
  assert.ok(lireReponse(pointure, '12').erreur, 'sous le minimum')
  assert.ok(lireReponse(pointure, 60).erreur, 'au-dessus du maximum')
  assert.ok(lireReponse(pointure, Number.NaN).erreur)
  assert.deepEqual(lireReponse(remarque, '  Je ronfle  '), { valeur: 'Je ronfle' })
  assert.ok(lireReponse(remarque, 'x'.repeat(501)).erreur)
  assert.deepEqual(lireReponse(remarque, '   '), { valeur: null })
  assert.deepEqual(lireReponse(pointure, null), { valeur: null })
})

test('fusionnerReponses : questions actuelles seulement, vide = effacé, anciennes gardées', () => {
  const existantes = { pointure: 41, ancienne_question: 'gardée' }
  const { reponses, erreurs } = fusionnerReponses(questions, { pointure: '', veste: 'M', inconnue: 'ignorée', poids: '68' }, existantes)
  assert.deepEqual(erreurs, {})
  assert.deepEqual(reponses, { ancienne_question: 'gardée', veste: 'M', poids: 68 })
  assert.deepEqual(existantes, { pointure: 41, ancienne_question: 'gardée' }, 'pas de mutation')

  const r = fusionnerReponses(questions, { veste: 'XXL', poids: 5, crampons: 'Non, j\'ai les miens' }, {})
  assert.deepEqual(Object.keys(r.erreurs).sort(), ['poids', 'veste'])
  assert.deepEqual(fusionnerReponses(questions, null, null), { reponses: {}, erreurs: {} })
})

test('reponsesAReprendre : questions réutilisables, par clé, si la réponse vaut encore', () => {
  // Profil d'un voyage précédent (Pérou) : mêmes clés pour certaines questions.
  const precedentes = { pointure: 42, veste: 'XXL', poids: 300, crampons: 'Non, j\'ai les miens', taille_casque: 'M' }
  assert.deepEqual(reponsesAReprendre(questions, precedentes), { pointure: 42 },
    'veste : choix retiré ; poids : hors bornes ; crampons : non réutilisable ; taille_casque : pas une question actuelle')

  // Réponse déjà donnée sur le nouveau profil : jamais écrasée.
  assert.deepEqual(reponsesAReprendre(questions, { pointure: 42, veste: 'M' }, { pointure: 44, remarque: 'x' }), { pointure: 44, veste: 'M', remarque: 'x' })
  // Une réponse vide sur le nouveau profil n'empêche pas la reprise.
  assert.deepEqual(reponsesAReprendre(questions, { veste: 'S' }, { veste: null }), { veste: 'S' })
  // Valeur reprise sous sa forme rangée (texte « 41,5 » → 41,5).
  assert.deepEqual(reponsesAReprendre(questions, { pointure: '41,5' }), { pointure: 41.5 })
  assert.deepEqual(reponsesAReprendre(questions, null, null), {})
  assert.deepEqual(reponsesAReprendre([], { pointure: 42 }), {})
  const actuelles = { remarque: 'x' }
  reponsesAReprendre(questions, { pointure: 42 }, actuelles)
  assert.deepEqual(actuelles, { remarque: 'x' }, 'pas de mutation')
})

test('questionsManquantes : attendues sans réponse valable', () => {
  assert.deepEqual(questionsManquantes(questions, {}), ['pointure', 'crampons', 'veste', 'poids'])
  // « XXL » ne figure plus parmi les choix (renommés depuis) : à reprendre.
  assert.deepEqual(questionsManquantes(questions, { pointure: 42, crampons: 'Non, j\'ai les miens', veste: 'XXL', poids: 70 }), ['veste'])
})

test('completude : manque « questions » et pourcentage par blocs', () => {
  assert.equal(completude(null).pourcentage, 0)
  assert.equal(completude(null, { questions }).pourcentage, 0)
  assert.deepEqual(completude(null, { questions }).manques, ['piece', 'regime', 'urgence', 'questions'])

  // Sans question attendue : 3 blocs.
  assert.equal(completude({ ...PROFIL_COMPLET, urgence_nom: null }).pourcentage, 66)
  assert.equal(completude(PROFIL_COMPLET).pourcentage, 100)
  assert.equal(completude(PROFIL_COMPLET).questions, true)

  // Népal : 4 blocs, les 4 questions attendues au prorata.
  const moitie = completude({ ...PROFIL_COMPLET, reponses: { pointure: 42, veste: 'M' } }, { questions })
  assert.deepEqual(moitie.manques, ['questions'])
  assert.deepEqual(moitie.questionsManquantes, ['crampons', 'poids'])
  assert.equal(moitie.complet, false)
  assert.equal(moitie.pourcentage, 87) // (3 + 0,5) / 4

  const presque = completude({ ...PROFIL_COMPLET, reponses: { pointure: 42, veste: 'M', crampons: 'Non, j\'ai les miens' } }, { questions })
  assert.equal(presque.pourcentage, 93)
  const tout = completude({ ...PROFIL_COMPLET, reponses: { pointure: 42, veste: 'M', crampons: 'Non, j\'ai les miens', poids: 70 } }, { questions })
  assert.equal(tout.complet, true)
  assert.equal(tout.pourcentage, 100)
  // Une question facultative ne compte pas.
  assert.equal(tout.questionsManquantes.length, 0)
})

test('pourcentage : jamais 100 tant qu\'il manque quelque chose', () => {
  const beaucoup = Array.from({ length: 20 }, (_, i) => ({ cle: `q${i}`, libelle: `Q${i}`, type: 'texte', obligatoire: true }))
  const reponses = Object.fromEntries(beaucoup.slice(0, 19).map(q => [q.cle, 'oui']))
  const c = completude({ ...PROFIL_COMPLET, reponses }, { questions: normaliserQuestions(beaucoup) })
  assert.equal(c.complet, false)
  assert.equal(c.pourcentage, 98) // (3 + 19/20) / 4 = 98,75 : arrondi vers le bas
})

test('resumeCompletude : ce que les listes transmettent', () => {
  assert.deepEqual(resumeCompletude(completude(null, { questions })), { complet: false, manques: ['piece', 'regime', 'urgence', 'questions'], pourcentage: 0, expireTropTot: false })
})

test('vueProfil : téléphone et réponses', () => {
  const v = vueProfil({ ...PROFIL_COMPLET, telephone: '+33 6 12 34 56 78', reponses: { veste: 'M' } }, { questions })
  assert.equal(v.telephone, '+33 6 12 34 56 78')
  assert.deepEqual(v.reponses, { veste: 'M' })
  assert.equal(v.completude.pourcentage, 81) // (3 + 1/4) / 4
  assert.deepEqual(vueProfil(null).reponses, {})
  assert.equal(vueProfil(null).telephone, '')
})

test('vueEquipe : réponses avec leurs libellés, dans l\'ordre des questions', () => {
  const v = vueEquipe({ ...PROFIL_COMPLET, telephone: '0611', reponses: { poids: 70, veste: 'XXL', retiree: 'x' } }, { questions })
  assert.equal(v.telephone, '0611')
  assert.equal(v.reponses.length, 6)
  assert.deepEqual(v.reponses[3], { cle: 'poids', libelle: 'Poids approximatif', type: 'nombre', unite: 'kg', obligatoire: true, valeur: 70, horsChoix: false })
  assert.deepEqual(v.reponses[2], { cle: 'veste', libelle: 'Taille de veste', type: 'choix', unite: null, obligatoire: true, valeur: 'XXL', horsChoix: true })
  assert.equal(v.reponses[0].valeur, null)
  assert.equal(v.reponses.some(r => r.cle === 'retiree'), false)
  assert.deepEqual(v.completude.questionsManquantes, ['pointure', 'crampons', 'veste'])
  assert.deepEqual(reponsesLisibles([], { a: 1 }), [])
})
