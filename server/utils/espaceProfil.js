// Règles du profil voyageur de l'Espace Voyageur (pièce d'identité, régime,
// contact d'urgence, questions propres au voyage).
//
// PUR (tests/unit/espaceProfil.test.mjs).

// Puces de la maquette. `tout` exclut les autres.
const REGIMES = [
  { valeur: 'tout', libelle: 'Je mange de tout' },
  { valeur: 'vegetarien', libelle: 'Végétarien' },
  { valeur: 'vegetalien', libelle: 'Végétalien' },
  { valeur: 'sans_porc', libelle: 'Sans porc' },
  { valeur: 'sans_alcool', libelle: 'Sans alcool' },
  { valeur: 'sans_gluten', libelle: 'Sans gluten' },
  { valeur: 'sans_lactose', libelle: 'Sans lactose' },
  { valeur: 'halal', libelle: 'Halal' },
  { valeur: 'casher', libelle: 'Casher' },
]
const VALEURS_REGIMES = REGIMES.map(r => r.valeur)

// La plupart des pays exigent une pièce valable 6 mois après le retour.
const VALIDITE_MOIS_APRES_RETOUR = 6
// Copie de la pièce gardée 30 jours après le retour, puis purgée.
const CONSERVATION_SCAN_JOURS = 30

/** "20 ab 45678" → "20AB45678" ; null si vide. */
const normaliserNumero = (v) => {
  const s = String(v ?? '').toUpperCase().replace(/[\s-]/g, '')
  return s || null
}
const numeroValide = n => /^[A-Z0-9]{5,20}$/.test(n || '')

/** Régimes connus, sans doublon ; « tout » seul s'il est coché. */
const normaliserRegimes = (liste) => {
  const r = [...new Set((Array.isArray(liste) ? liste : []).filter(v => VALEURS_REGIMES.includes(v)))]
  return r.includes('tout') ? ['tout'] : r
}

const ajouterMois = (iso, mois) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + mois)
  return d.toISOString().slice(0, 10)
}

// ── Questions propres au voyage (Sanity `voyage.questionsVoyageurs`) ────────

const TYPES_QUESTION = ['choix', 'texte', 'nombre']
const CLE_QUESTION = /^[a-z][a-z0-9_]{1,39}$/
const REPONSE_TEXTE_MAX = 500
const QUESTIONS_MAX = 20

const texteNettoye = (v, max) => String(v ?? '').trim().slice(0, max)
const nombreOuNull = v => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/**
 * Questions lues dans Sanity, nettoyées : une question sans clé valide, sans
 * libellé, d'un type inconnu, en doublon, ou « choix » avec moins de deux
 * options est écartée (le Studio les refuse déjà, mais un brouillon publié
 * avant la validation reste possible).
 * @returns {Array<{ cle, libelle, aide, type, options, unite, min, max, obligatoire, reutilisable }>}
 */
const normaliserQuestions = (brut) => {
  const vues = new Set()
  const questions = []
  for (const q of Array.isArray(brut) ? brut : []) {
    const cle = String(q?.cle ?? '').trim()
    const libelle = texteNettoye(q?.libelle, 160)
    const type = q?.type
    if (!CLE_QUESTION.test(cle) || !libelle || !TYPES_QUESTION.includes(type) || vues.has(cle)) continue
    const options = type === 'choix'
      ? [...new Set((Array.isArray(q.options) ? q.options : []).map(o => texteNettoye(o, 120)).filter(Boolean))]
      : []
    if (type === 'choix' && options.length < 2) continue
    vues.add(cle)
    questions.push({
      cle,
      libelle,
      aide: texteNettoye(q.aide, 300) || null,
      type,
      options,
      unite: type === 'nombre' ? (texteNettoye(q.unite, 20) || null) : null,
      min: type === 'nombre' ? nombreOuNull(q.min) : null,
      max: type === 'nombre' ? nombreOuNull(q.max) : null,
      obligatoire: q.obligatoire === true,
      reutilisable: q.reutilisable === true,
    })
    if (questions.length === QUESTIONS_MAX) break
  }
  return questions
}

/** "42,5" → 42.5 ; null si ce n'est pas un nombre. */
const lireNombre = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const s = String(v ?? '').trim().replace(',', '.')
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null
  return Number(s)
}

/**
 * Une réponse à une question : { valeur } si elle est valable (null = vide),
 * { erreur } sinon. `valeur` est la forme rangée en base.
 */
const lireReponse = (question, brut) => {
  if (brut === null || brut === undefined || (typeof brut === 'string' && !brut.trim())) return { valeur: null }
  if (question.type === 'choix') {
    const v = String(brut).trim()
    return question.options.includes(v) ? { valeur: v } : { erreur: 'Choisissez une des réponses proposées.' }
  }
  if (question.type === 'nombre') {
    const n = lireNombre(brut)
    if (n === null) return { erreur: 'Indiquez un nombre.' }
    if (question.min !== null && n < question.min) return { erreur: `Au moins ${question.min}.` }
    if (question.max !== null && n > question.max) return { erreur: `Au plus ${question.max}.` }
    return { valeur: Math.round(n * 100) / 100 }
  }
  const t = String(brut).trim()
  if (t.length > REPONSE_TEXTE_MAX) return { erreur: `${REPONSE_TEXTE_MAX} caractères au plus.` }
  return { valeur: t }
}

/**
 * Fusionne les réponses envoyées avec celles déjà rangées.
 * - Seules les questions ACTUELLES du voyage sont lues dans `envoyees` ; une
 *   clé inconnue est ignorée.
 * - Une réponse vide efface la réponse rangée.
 * - Les réponses à des questions retirées du voyage sont gardées telles
 *   quelles (une question dépubliée puis remise retrouve ses réponses).
 * @returns {{ reponses: object, erreurs: Record<string, string> }}
 */
const fusionnerReponses = (questions, envoyees, existantes = {}) => {
  const reponses = { ...(existantes && typeof existantes === 'object' ? existantes : {}) }
  const erreurs = {}
  const source = envoyees && typeof envoyees === 'object' ? envoyees : {}
  for (const q of questions) {
    if (!Object.hasOwn(source, q.cle)) continue
    const r = lireReponse(q, source[q.cle])
    if (r.erreur) erreurs[q.cle] = r.erreur
    else if (r.valeur === null) delete reponses[q.cle]
    else reponses[q.cle] = r.valeur
  }
  return { reponses, erreurs }
}

/** La réponse rangée vaut-elle encore pour la question telle qu'elle est aujourd'hui ? */
const reponseValable = (question, valeur) => {
  if (valeur === null || valeur === undefined || valeur === '') return false
  const r = lireReponse(question, valeur)
  return !r.erreur && r.valeur !== null
}

/**
 * Réponses du profil d'un voyage précédent à recopier dans le nouveau
 * (« Reprendre mes informations ») : seulement les questions ACTUELLES marquées
 * `reutilisable`, dont la clé figure dans l'ancien profil et dont la valeur vaut
 * encore pour la question telle qu'elle est (choix toujours proposé, nombre
 * dans les bornes). Le reste est ignoré sans erreur. Une réponse déjà donnée
 * sur le nouveau profil n'est jamais écrasée.
 * @returns {object} réponses fusionnées (nouvel objet)
 */
const reponsesAReprendre = (questionsActuelles, reponsesPrecedentes, reponsesActuelles = {}) => {
  const reponses = { ...(reponsesActuelles && typeof reponsesActuelles === 'object' ? reponsesActuelles : {}) }
  const anciennes = reponsesPrecedentes && typeof reponsesPrecedentes === 'object' ? reponsesPrecedentes : {}
  for (const q of questionsActuelles || []) {
    if (!q.reutilisable || !Object.hasOwn(anciennes, q.cle)) continue
    if (reponses[q.cle] !== undefined && reponses[q.cle] !== null && reponses[q.cle] !== '') continue
    const r = lireReponse(q, anciennes[q.cle])
    if (!r.erreur && r.valeur !== null) reponses[q.cle] = r.valeur
  }
  return reponses
}

/** Clés des questions attendues sans réponse valable (choix renommé depuis = sans réponse). */
const questionsManquantes = (questions, reponses) =>
  (questions || []).filter(q => q.obligatoire && !reponseValable(q, reponses?.[q.cle])).map(q => q.cle)

/**
 * Ce qui manque au profil, et si la pièce expire trop tôt.
 *
 * `pourcentage` (jauge) : la pièce, le régime et le contact d'urgence comptent
 * chacun pour un bloc ; les questions attendues du voyage forment un 4e bloc,
 * rempli au prorata des réponses. 100 si et seulement si `complet`. La pièce
 * qui expire trop tôt reste comptée (signalée à part par `expireTropTot`).
 * @param {object|null} p ligne traveler_profiles (ou null)
 * @param {{ retour?: string|null, questions?: Array }} [voyage] questions normalisées
 */
const completude = (p, { retour = null, questions = [] } = {}) => {
  const piece = !!(p?.piece_type && p?.piece_numero_chiffre && p?.piece_expiration)
  const regime = !!(p?.regimes?.length)
  const urgence = !!(p?.urgence_nom && p?.urgence_telephone)
  const attendues = (questions || []).filter(q => q.obligatoire)
  const sansReponse = questionsManquantes(attendues, p?.reponses)
  const manques = []
  if (!piece) manques.push('piece')
  if (!regime) manques.push('regime')
  if (!urgence) manques.push('urgence')
  if (sansReponse.length) manques.push('questions')

  const blocs = [piece, regime, urgence].map(Number)
  if (attendues.length) blocs.push((attendues.length - sansReponse.length) / attendues.length)
  const somme = blocs.reduce((a, b) => a + b, 0)
  // Arrondi vers le bas : 99,9 % ne s'affiche pas « 100 % » tant qu'il manque quelque chose.
  const pourcentage = manques.length ? Math.min(99, Math.floor((somme / blocs.length) * 100)) : 100

  const limite = retour ? ajouterMois(String(retour).slice(0, 10), VALIDITE_MOIS_APRES_RETOUR) : null
  const expireTropTot = !!(piece && limite && String(p.piece_expiration).slice(0, 10) < limite)
  return {
    piece,
    regime,
    urgence,
    questions: !sansReponse.length,
    questionsManquantes: sansReponse,
    complet: manques.length === 0,
    manques,
    pourcentage,
    expireTropTot,
    validiteRequise: limite,
  }
}

/** Le résumé de complétude que les listes (dossier, « Mon profil ») transmettent. */
const resumeCompletude = c => ({
  complet: c.complet,
  manques: c.manques,
  pourcentage: c.pourcentage,
  expireTropTot: c.expireTropTot,
})

/**
 * Qui peut lire et modifier le profil d'une place : la personne elle-même si
 * elle a un compte ; sinon le titulaire du dossier pour elle (enfant, voyageur
 * sans email, et sa propre place). Un adulte invité garde ses données pour lui.
 */
const peutModifier = ({ place, clientId, role }) => {
  if (!place) return false
  if (place.user_id) return place.user_id === clientId
  return role === 'titulaire'
}

/** Ce que le navigateur reçoit : jamais le numéro, seulement sa fin. */
const vueProfil = (p, voyage) => ({
  pieceType: p?.piece_type || null,
  pieceNumeroFin: p?.piece_numero_fin || null,
  pieceExpiration: p?.piece_expiration ? String(p.piece_expiration).slice(0, 10) : null,
  piecePays: p?.piece_pays || null,
  scan: p?.scan_path ? { type: p.scan_type, taille: p.scan_taille, deposeLe: p.scan_depose_le } : null,
  regimes: p?.regimes || [],
  allergies: p?.allergies || '',
  urgenceNom: p?.urgence_nom || '',
  urgenceLien: p?.urgence_lien || '',
  urgenceTelephone: p?.urgence_telephone || '',
  telephone: p?.telephone || '',
  notes: p?.notes || '',
  reponses: p?.reponses && typeof p.reponses === 'object' ? p.reponses : {},
  misAJourLe: p?.updated_at || null,
  completude: completude(p, voyage),
})

const libelleRegime = v => REGIMES.find(r => r.valeur === v)?.libelle || v

/**
 * Réponses lisibles par l'équipe, dans l'ordre des questions du voyage : une
 * ligne par question (valeur null si sans réponse). `horsChoix` : la réponse
 * rangée ne figure plus parmi les choix (renommés depuis) — montrée telle quelle.
 */
const reponsesLisibles = (questions, reponses) => (questions || []).map((q) => {
  const valeur = reponses?.[q.cle] ?? null
  return {
    cle: q.cle,
    libelle: q.libelle,
    type: q.type,
    unite: q.unite,
    obligatoire: q.obligatoire,
    valeur,
    horsChoix: valeur !== null && !reponseValable(q, valeur),
  }
})

/**
 * Ce que l'ÉQUIPE reçoit (Ulysse) : le numéro de pièce en clair — il sert à
 * émettre les billets —, les libellés des régimes et des questions du voyage,
 * la complétude. `numero` est déchiffré par l'appelant ; `null` si absent ou
 * illisible.
 */
const vueEquipe = (p, { numero = null, numeroIllisible = false, retour = null, questions = [] } = {}) => ({
  pieceType: p?.piece_type || null,
  pieceNumero: numero,
  pieceNumeroFin: p?.piece_numero_fin || null,
  pieceNumeroIllisible: numeroIllisible,
  pieceExpiration: p?.piece_expiration ? String(p.piece_expiration).slice(0, 10) : null,
  piecePays: p?.piece_pays || null,
  scan: p?.scan_path ? { type: p.scan_type, deposeLe: p.scan_depose_le } : null,
  regimes: (p?.regimes || []).map(libelleRegime),
  allergies: p?.allergies || null,
  urgence: p?.urgence_nom || p?.urgence_telephone
    ? { nom: p.urgence_nom || null, lien: p.urgence_lien || null, telephone: p.urgence_telephone || null }
    : null,
  telephone: p?.telephone || null,
  notes: p?.notes || null,
  reponses: reponsesLisibles(questions, p?.reponses),
  misAJourLe: p?.updated_at || null,
  completude: completude(p, { retour, questions }),
})

// Signatures des fichiers acceptés : le type annoncé par le navigateur ne
// prouve rien, on lit les premiers octets.
const detecterType = (octets) => {
  const b = octets instanceof Uint8Array ? octets : new Uint8Array(octets || [])
  const debut = (...sig) => sig.every((v, i) => b[i] === v)
  if (debut(0x25, 0x50, 0x44, 0x46, 0x2D)) return { mime: 'application/pdf', ext: 'pdf' }
  if (debut(0xFF, 0xD8, 0xFF)) return { mime: 'image/jpeg', ext: 'jpg' }
  if (debut(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)) return { mime: 'image/png', ext: 'png' }
  // HEIC/HEIF (photos d'iPhone) : boîte « ftyp » à l'octet 4.
  const marque = String.fromCharCode(...b.slice(4, 12))
  if (/^ftyp(heic|heix|hevc|heim|heis|mif1|msf1)/.test(marque)) return { mime: 'image/heic', ext: 'heic' }
  return null
}

/** La copie doit-elle être purgée ? (retour + 30 jours dépassé) */
const scanAPurger = ({ retour, aujourdhui }) => {
  if (!retour) return false
  const d = new Date(`${String(retour).slice(0, 10)}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + CONSERVATION_SCAN_JOURS)
  return aujourdhui > d.toISOString().slice(0, 10)
}

export default {
  REGIMES,
  VALEURS_REGIMES,
  VALIDITE_MOIS_APRES_RETOUR,
  CONSERVATION_SCAN_JOURS,
  normaliserNumero,
  numeroValide,
  normaliserRegimes,
  TYPES_QUESTION,
  normaliserQuestions,
  lireReponse,
  fusionnerReponses,
  reponsesAReprendre,
  questionsManquantes,
  completude,
  resumeCompletude,
  reponsesLisibles,
  peutModifier,
  vueProfil,
  vueEquipe,
  detecterType,
  scanAPurger,
}
