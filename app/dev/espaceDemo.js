// Démo locale de l'Espace Voyageur : données de la maquette, aucun appel à
// Supabase ni à /api/v1/espace. Chargé par useEspace.js UNIQUEMENT sous
// `import.meta.dev` avec NUXT_PUBLIC_ESPACE_DEMO=true : absent de tout build.
//
// Code de connexion : 123456. Mot de passe : celui défini dans la page Sécurité
// (gardé dans sessionStorage). « Continuer avec Google » ouvre une session
// vieille de 2 heures, pour voir la reconfirmation par code avant le mot de passe.
// Changement d'email : 123456 aux deux adresses. Suppression du compte : efface
// la session, le mot de passe et le profil de Camille (place 1). Une adresse
// en @odysway.com joue un membre de l'équipe (actions refusées).
//
// Camille figure dans AC sous son nom d'usage (« Rousseau-Martin ») : l'espace
// ne la reconnaît pas parmi ses voyageurs, pour montrer « C'est moi ». « Corriger »
// passe par les vraies règles (espaceCorrection.js) ; le voyage au Maroc, passé,
// montre le verrou « contactez-nous ».

import espaceCorrection from '../../server/utils/espaceCorrection.js'
import espaceDocument from '../../server/utils/espaceDocument.js'
import espaceProfil from '../../server/utils/espaceProfil.js'
import espaceVoyageur from '../../server/utils/espaceVoyageur.js'
import { connexionRecente } from '../utils/espaceMotDePasse.js'
import { MOT_SUPPRESSION, suppressionConfirmee } from '../utils/espaceReglesCompte.js'

const CODE = '123456'
const CLE = 'odysway-espace-demo'

const lire = (cle, defaut) => {
  try {
    return JSON.parse(sessionStorage.getItem(`${CLE}:${cle}`)) ?? defaut
  }
  catch {
    return defaut
  }
}
const ecrire = (cle, valeur) => {
  try {
    sessionStorage.setItem(`${CLE}:${cle}`, JSON.stringify(valeur))
  }
  catch {
    // navigation privée : la démo repart de zéro au rechargement
  }
}

const jeton = (methode, ageMinutes = 0) => {
  const charge = { sub: 'demo', amr: [{ method: methode, timestamp: Math.floor(Date.now() / 1000) - ageMinutes * 60 }] }
  return `demo.${btoa(JSON.stringify(charge)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.demo`
}

const nouvelleSession = (email, methode, ageMinutes = 0) => ({
  access_token: jeton(methode, ageMinutes),
  user: {
    id: 'demo',
    email,
    identities: methode === 'oauth' ? [{ provider: 'email' }, { provider: 'google' }] : [{ provider: 'email' }],
    user_metadata: { mot_de_passe: !!lire('motDePasse', null) },
  },
})

const erreur = (code, message) => ({ code, message })

export const creerAuthDemo = () => {
  const abonnes = []
  const changer = (s) => {
    ecrire('session', s)
    abonnes.forEach(f => f(s ? 'SIGNED_IN' : 'SIGNED_OUT', s))
  }
  return {
    getSession: () => Promise.resolve({ data: { session: lire('session', null) } }),
    onAuthStateChange: (f) => {
      abonnes.push(f)
      return { data: { subscription: { unsubscribe: () => {} } } }
    },
    signInWithOtp: ({ email }) => Promise.resolve().then(() => {
      ecrire('emailCode', email)
      return { error: null }
    }),
    // Latence d'un vrai appel Supabase : laisse voir l'état « Vérification du code… ».
    verifyOtp: ({ email, token, type }) => new Promise(r => setTimeout(r, 1200)).then(() => {
      if (token !== CODE) return { data: {}, error: erreur('otp_expired', 'Token has expired or is invalid') }
      if (type === 'email_change') {
        // « Secure email change » : un code par adresse, le compte change au second.
        const attente = lire('changementEmail', null)
        const s = lire('session', null)
        if (!attente || !s || ![attente.ancienne, attente.nouvelle].includes(email)) {
          return { data: {}, error: erreur('otp_expired', 'Token has expired or is invalid') }
        }
        const confirmees = [...new Set([...attente.confirmees, email])]
        if (confirmees.length < 2) {
          ecrire('changementEmail', { ...attente, confirmees })
          return { data: { user: { msg: 'Confirmation link accepted' }, session: null }, error: null }
        }
        ecrire('changementEmail', null)
        const mdp = lire('motDePasse', null)
        if (mdp) ecrire('motDePasse', { ...mdp, email: attente.nouvelle })
        const ns = { ...s, user: { ...s.user, email: attente.nouvelle } }
        changer(ns)
        return { data: { session: ns, user: ns.user }, error: null }
      }
      const s = nouvelleSession(email, 'otp')
      changer(s)
      return { data: { session: s }, error: null }
    }),
    signInWithPassword: ({ email, password }) => Promise.resolve().then(() => {
      const attendu = lire('motDePasse', null)
      if (!attendu || attendu.email !== email || attendu.valeur !== password) {
        return { data: {}, error: erreur('invalid_credentials', 'Invalid login credentials') }
      }
      const s = nouvelleSession(email, 'password')
      changer(s)
      return { data: { session: s }, error: null }
    }),
    signInWithOAuth: ({ options }) => Promise.resolve().then(() => {
      changer(nouvelleSession('camille.rousseau@email.fr', 'oauth', 120))
      window.location.assign(options.redirectTo)
      return { error: null }
    }),
    updateUser: ({ password, email }) => Promise.resolve().then(() => {
      const s = lire('session', null)
      if (!s) return { data: {}, error: erreur('session_not_found', 'No session') }
      if (email) {
        if (email === 'pris@email.fr') return { data: {}, error: erreur('email_exists', 'A user with this email address has already been registered') }
        ecrire('changementEmail', { ancienne: s.user.email, nouvelle: email, confirmees: [] })
        return { data: { user: { ...s.user, new_email: email } }, error: null }
      }
      ecrire('motDePasse', { email: s.user.email, valeur: password })
      const user = { ...s.user, user_metadata: { ...s.user.user_metadata, mot_de_passe: true } }
      ecrire('session', { ...s, user })
      return { data: { user }, error: null }
    }),
    signOut: () => Promise.resolve().then(() => {
      changer(null)
      return { error: null }
    }),
  }
}

const auj = () => new Date().toISOString().slice(0, 10)
const joursAvant = date => Math.round((Date.parse(date) - Date.parse(auj())) / 86400000)

const nepal = () => ({
  id: 17037,
  role: 'titulaire',
  slug: 'trek-pays-sherpas-nepal',
  titre: 'Trek au pays des Sherpas',
  pays: 'Népal',
  depart: '2027-03-14',
  retour: '2027-03-25',
  duree: 12,
  joursAvantDepart: joursAvant('2027-03-14'),
  etat: 'a_venir',
  nbVoyageurs: 3,
  groupe: true,
  conseiller: 'Léa',
  option: null,
  paiement: { total: 2890, paye: 1170, reste: 1720, echeance: '2027-02-12', delaiJours: 30, joursAvantEcheance: joursAvant('2027-02-12'), statut: 'a_regler' },
})

const maroc = () => ({
  id: 15188,
  role: 'titulaire',
  slug: 'immersion-berberes-maroc',
  titre: 'Immersion chez les Berbères',
  pays: 'Maroc',
  depart: '2025-05-12',
  retour: '2025-05-19',
  duree: 8,
  joursAvantDepart: null,
  etat: 'passe',
  nbVoyageurs: 2,
  groupe: true,
  conseiller: 'Léa',
  option: null,
  paiement: { total: 1980, paye: 1980, reste: 0, echeance: '2025-04-12', delaiJours: 30, joursAvantEcheance: joursAvant('2025-04-12'), statut: 'solde' },
})

const voyageurs = () => lire('voyageurs', [
  { slot: 1, prenom: 'Camille', nom: 'Rousseau-Martin', dateNaissance: '1979-06-12', titulaire: false, titulaireChoisi: false, peutSeDesigner: true, moi: false, visibleGroupe: false, peutChangerVisibilite: true, invitation: null, email: null, peutInviter: true },
  { slot: 2, prenom: 'Julien', nom: 'Rousseau', dateNaissance: '1977-02-03', titulaire: false, titulaireChoisi: false, peutSeDesigner: false, moi: false, visibleGroupe: true, peutChangerVisibilite: false, invitation: 'rejoint', email: 'julien.rousseau@email.fr', peutInviter: false },
  { slot: 3, prenom: 'Inès', nom: 'Rousseau', dateNaissance: '2015-04-03', titulaire: false, titulaireChoisi: false, peutSeDesigner: true, moi: false, visibleGroupe: false, peutChangerVisibilite: true, invitation: null, email: null, peutInviter: true },
])

// « C'est moi » sur `slot`, ou null : le contact AC (Camille Rousseau) ne
// correspond à aucune place par le nom.
const designer = slot => ecrire('voyageurs', voyageurs().map((v) => {
  const moi = v.slot === slot
  return { ...v, moi, titulaire: moi, titulaireChoisi: moi, peutInviter: !moi && v.invitation !== 'rejoint' }
}))

const correction = (dossier) => {
  const verrou = espaceCorrection.verrouCorrection({ billetsAchetes: false, depart: dossier.depart, aujourdhui: auj() })
  return { possible: !verrou, verrou, message: verrou ? espaceCorrection.MESSAGES_VERROU[verrou] : null }
}

// Profils au format de la table traveler_profiles, pour réutiliser les vraies
// règles (espaceProfil.js). Julien (place 2) a son propre compte : profil
// complet, que Camille ne peut pas ouvrir.
const RETOUR = '2027-03-25'
// Questions du Népal, telles que le Studio les publierait (voyage.questionsVoyageurs),
// passées par la vraie normalisation.
const QUESTIONS = espaceProfil.normaliserQuestions([
  { cle: 'pointure', libelle: 'Votre pointure', aide: 'Pour prévoir les crampons à votre taille.', type: 'nombre', unite: 'EU', min: 30, max: 50, obligatoire: true, reutilisable: true },
  { cle: 'crampons', libelle: 'Souhaitez-vous qu\'on vous prête des crampons ?', type: 'choix', options: ['Oui, prêtez-m\'en', 'Non, j\'ai les miens'], obligatoire: true },
  { cle: 'veste', libelle: 'Taille de veste en duvet', aide: 'Fournie pour les nuits en altitude.', type: 'choix', options: ['XS', 'S', 'M', 'L', 'XL'], obligatoire: true, reutilisable: true },
  { cle: 'poids', libelle: 'Poids approximatif', aide: 'Pour répartir les charges entre les porteurs. Il ne sera communiqué qu\'au guide.', type: 'nombre', unite: 'kg', min: 20, max: 250, obligatoire: true, reutilisable: true },
  { cle: 'puja', libelle: 'Cérémonie puja au monastère de Tengboche', type: 'choix', options: ['J\'y participe', 'Je préfère rester au lodge'], obligatoire: true },
  { cle: 'remarque', libelle: 'Autre chose à signaler pour le trek ?', type: 'texte', obligatoire: false },
])
const VOYAGE = { retour: RETOUR, questions: QUESTIONS }
const profils = () => lire('profils', {
  2: { piece_type: 'passeport', piece_numero_chiffre: 'demo', piece_numero_fin: '7731', piece_expiration: '2031-05-02', regimes: ['tout'], urgence_nom: 'Camille Rousseau', urgence_telephone: '+33 6 24 55 18 03', reponses: { pointure: 44, crampons: 'Non, j\'ai les miens', veste: 'L', poids: 82, puja: 'J\'y participe' } },
})
const modifiable = slot => slot !== 2
const avecProfils = liste => liste.map((v) => {
  const c = espaceProfil.completude(profils()[v.slot] || null, VOYAGE)
  return { ...v, peutModifierProfil: modifiable(v.slot), profil: espaceProfil.resumeCompletude(c) }
})
// Documents au format de la table trip_documents, passés par les vraies règles.
const DOCS = [
  { id: 'doc-fiche', type: 'fiche_voyage', titre: 'Fiche voyage — Népal', description: 'Programme jour par jour, équipement, vaccins', mime_type: 'application/pdf', taille: 1468006, publie: true, publie_le: '2026-09-02T09:00:00Z' },
  { id: 'doc-carnet', type: 'carnet', titre: 'Carnet de séjour', description: 'Hébergements, contacts sur place', mime_type: 'application/pdf', taille: 900000, publie: true, publie_le: '2026-09-02T09:00:00Z', disponible_le: '2027-02-12' },
  { id: 'doc-assurance', type: 'assurance', titre: 'Contrat d\'assurance', description: 'Multirisque Odysway', mime_type: 'application/pdf', taille: 245760, publie: true, publie_le: '2026-09-04T09:00:00Z' },
  { id: 'doc-facture', type: 'facture', titre: 'Facture d\'acompte — 870 €', mime_type: 'application/pdf', taille: 98304, publie: true, publie_le: '2026-09-04T08:00:00Z', reserve_titulaire: true },
]
const documentsDemo = () => {
  const vus = lire('documentsVus', [])
  const auj = new Date().toISOString().slice(0, 10)
  return DOCS.map(d => espaceDocument.vueClient(d, { aujourdhui: auj, vu: vus.includes(d.id) })).sort(espaceDocument.trier)
}

// Paiements aux formats lus (paiementsDeal.js, ulysse.encaissements), passés par
// la vraie règle. Népal : carte + chèque vacances saisi dans Ulysse, plus une
// saisie pas encore reportée dans AC (non listée). Maroc : Alma + une reprise
// à confirmer, que la liste annonce sans la détailler.
const PAIEMENTS = {
  17037: {
    stripe: { disponible: true, paiements: [{ le: '2026-09-04T10:00:00Z', montant: 870, rembourse: 0, moyen: 'carte', statut: 'paye' }] },
    alma: { disponible: true, paiements: [] },
    journal: {
      disponible: true,
      lignes: [
        { montant: 300, moyen: 'cheque_vacances', origine: 'saisie', statut: 'confirme', recu_le: '2026-10-02', ac_le: '2026-10-02T14:10:00Z', archived: false },
        { montant: 150, moyen: 'cheque', origine: 'saisie', statut: 'confirme', recu_le: '2026-10-20', ac_le: null, archived: false },
      ],
    },
  },
  15188: {
    stripe: { disponible: true, paiements: [] },
    alma: { disponible: true, paiements: [{ le: '2025-01-18T09:30:00Z', montant: 1480, rembourse: 0, moyen: 'alma 3x', statut: 'paye' }] },
    journal: { disponible: true, lignes: [{ montant: 500, moyen: 'inconnu', origine: 'reprise', statut: 'a_confirmer', recu_le: null, ac_le: null, archived: false }] },
  },
}

const erreurDemo = (statusCode, statusMessage, data) => Object.assign(new Error(statusMessage), { statusCode, data: { statusMessage, data } })

export const reponseDemo = async (chemin, options = {}, session) => {
  await new Promise(r => setTimeout(r, 250))
  const corps = options.body || {}

  const equipe = /@odysway\.com$/.test(session.user.email)
  if (chemin === 'moi' && (options.method || 'GET').toUpperCase() === 'DELETE') {
    if (!connexionRecente(session.access_token)) {
      throw Object.assign(new Error('Connexion'), { statusCode: 403, data: { statusMessage: 'Pour votre sécurité, confirmez d\'abord votre identité avec un code.', data: { raison: 'connexion_ancienne' } } })
    }
    if (!suppressionConfirmee(corps)) throw erreurDemo(400, `Confirmez la suppression en cochant la case et en saisissant ${MOT_SUPPRESSION}.`)
    if (equipe) throw erreurDemo(403, 'Ce compte est celui d\'un membre de l\'équipe Odysway : il ne se supprime pas depuis l\'espace client.')
    const { 1: profilMoi, ...autres } = profils()
    ecrire('profils', autres)
    ecrire('voyageurs', voyageurs().map(v => (v.moi ? { ...v, visibleGroupe: false } : v)))
    ecrire('motDePasse', null)
    return { supprime: true, profilsEffaces: profilMoi ? 1 : 0, copiesEffacees: profilMoi?.scan_path ? 1 : 0 }
  }
  if (chemin === 'moi') {
    return { compte: { email: session.user.email, prenom: 'Camille', nom: 'Rousseau', equipe }, aujourdhui: auj(), dossiers: [nepal(), maroc()] }
  }

  const visibilite = /^dossiers\/\d+\/voyageurs\/(\d+)\/visibilite$/.exec(chemin)
  if (visibilite) {
    ecrire('voyageurs', voyageurs().map(v => (v.slot === +visibilite[1] ? { ...v, visibleGroupe: corps.visible } : v)))
    return { slot: +visibilite[1], visibleGroupe: corps.visible }
  }

  const invitation = /^dossiers\/\d+\/voyageurs\/(\d+)\/invitation$/.exec(chemin)
  if (invitation) {
    ecrire('voyageurs', voyageurs().map(v => (v.slot === +invitation[1] ? { ...v, email: corps.email, invitation: corps.email ? 'envoyee' : null } : v)))
    return { slot: +invitation[1], invitation: corps.email ? 'envoyee' : null, email: corps.email }
  }

  const titulaire = /^dossiers\/\d+\/titulaire$/.exec(chemin)
  if (titulaire) {
    designer(corps.slot)
    return { slot: corps.slot }
  }

  const identite = /^dossiers\/(\d+)\/voyageurs\/(\d+)\/identite$/.exec(chemin)
  if (identite) {
    const base = +identite[1] === 15188 ? maroc() : nepal()
    const c = correction(base)
    if (!c.possible) throw erreurDemo(409, c.message, { code: 'verrouille', verrou: c.verrou })
    const { identite: nouvelle, erreurs } = espaceCorrection.validerIdentite(corps.apres, { aujourdhui: auj() })
    if (!nouvelle) throw erreurDemo(400, 'Formulaire invalide.', { erreurs })
    const v = voyageurs().find(x => x.slot === +identite[2])
    const actuel = { prenom: v.prenom, nom: v.nom, dateNaissance: v.dateNaissance }
    if (!espaceCorrection.memeIdentite(actuel, corps.avant)) throw erreurDemo(409, 'Ce voyageur a été modifié entre-temps : rechargez la page pour voir la version à jour.', { code: 'modifie' })
    if (espaceCorrection.memeIdentite(actuel, nouvelle)) return { resultat: 'inchange', voyageur: { slot: v.slot, ...actuel } }
    if (espaceCorrection.ageEnJeu({ avant: actuel, apres: nouvelle, depart: base.depart, aujourdhui: auj() })) {
      throw erreurDemo(409, 'La date de naissance d\'un voyageur mineur peut changer le tarif : contactez-nous pour la corriger.', { code: 'age' })
    }
    ecrire('voyageurs', voyageurs().map(x => (x.slot === v.slot ? { ...x, ...nouvelle } : x)))
    return { resultat: 'corrige', voyageur: { slot: v.slot, ...nouvelle }, note: true }
  }

  const dossier = /^dossiers\/(\d+)$/.exec(chemin)
  if (dossier) {
    const base = +dossier[1] === 15188 ? maroc() : nepal()
    return {
      ...base,
      lienPaiement: base.paiement.reste > 0 ? '/checkout?type=balance&booked_id=demo&step=1' : null,
      correction: correction(base),
      carnet: null,
      paiements: espaceVoyageur.historiquePaiements(PAIEMENTS[base.id], base.paiement.paye),
      voyageurs: avecProfils(voyageurs()),
      documents: +dossier[1] === 15188 ? [] : documentsDemo(),
      compagnons: { visibles: ['Paul D.', 'Hélène M.'], autres: 4 },
    }
  }

  if (chemin === 'profils') {
    return {
      profils: voyageurs().filter(v => modifiable(v.slot)).map((v) => {
        const c = espaceProfil.completude(profils()[v.slot] || null, VOYAGE)
        return { dossier: { id: 17037, slug: 'trek-pays-sherpas-nepal', titre: 'Trek au pays des Sherpas', depart: '2027-03-14' }, slot: v.slot, prenom: v.prenom, nom: v.nom, moi: v.moi, completude: espaceProfil.resumeCompletude(c) }
      }),
    }
  }

  const profil = /^dossiers\/\d+\/voyageurs\/(\d+)(?:\/(profil|piece))?$/.exec(chemin)
  if (profil) {
    const slot = +profil[1]
    if (!modifiable(slot)) throw erreurDemo(404, 'Voyageur introuvable.')
    const v = voyageurs().find(x => x.slot === slot)
    const tous = profils()
    const ligne = tous[slot] || null
    const methode = (options.method || 'GET').toUpperCase()
    const vue = l => espaceProfil.vueProfil(l, VOYAGE)

    if (!profil[2]) {
      return {
        voyageur: { slot, prenom: v.prenom, nom: v.nom, moi: v.moi },
        dossier: { id: 17037, retour: RETOUR },
        regimesDisponibles: espaceProfil.REGIMES,
        validiteMois: espaceProfil.VALIDITE_MOIS_APRES_RETOUR,
        conservationScanJours: espaceProfil.CONSERVATION_SCAN_JOURS,
        questions: QUESTIONS,
        questionsLues: true,
        profil: vue(ligne),
        precedent: !ligne && v.moi ? { misAJourLe: '2025-05-02T10:00:00Z', pieceNumeroFin: '4521', pieceType: 'passeport' } : null,
      }
    }

    if (profil[2] === 'profil') {
      let nouvelle
      if (corps.reprendre) {
        // Profil du voyage précédent (Maroc) : seules les réponses aux questions
        // `reutilisable` de même clé, encore valables, sont reprises — ici la
        // pointure et la veste ; « XXL » ne serait pas repris, « crampons » non plus.
        const precedentes = { pointure: 38, veste: 'S', crampons: 'Non, j\'ai les miens', cheval: 'Oui' }
        nouvelle = { piece_type: 'passeport', piece_numero_chiffre: 'demo', piece_numero_fin: '4521', piece_expiration: '2029-11-30', piece_pays: 'FR', regimes: ['vegetarien', 'sans_gluten'], allergies: 'Arachides (allergie sévère)', urgence_nom: 'Julien Rousseau', urgence_lien: 'Conjoint', urgence_telephone: '+33 6 11 22 33 44', telephone: '+33 6 24 55 18 03', reponses: espaceProfil.reponsesAReprendre(QUESTIONS, precedentes, ligne?.reponses) }
      }
      else {
        const { reponses, erreurs } = espaceProfil.fusionnerReponses(QUESTIONS, corps.reponses, ligne?.reponses)
        if (Object.keys(erreurs).length) throw erreurDemo(400, 'Certaines réponses ne sont pas valables.', { erreurs })
        nouvelle = {
          ...ligne,
          reponses,
          telephone: corps.telephone || null,
          piece_type: corps.pieceType || null,
          piece_expiration: corps.pieceExpiration || null,
          piece_pays: corps.piecePays || null,
          regimes: espaceProfil.normaliserRegimes(corps.regimes),
          allergies: corps.allergies || null,
          urgence_nom: corps.urgenceNom || null,
          urgence_lien: corps.urgenceLien || null,
          urgence_telephone: corps.urgenceTelephone || null,
          notes: corps.notes || null,
        }
        if (corps.pieceNumero === null) Object.assign(nouvelle, { piece_numero_chiffre: null, piece_numero_fin: null })
        else if (corps.pieceNumero !== undefined) {
          const n = espaceProfil.normaliserNumero(corps.pieceNumero)
          if (!espaceProfil.numeroValide(n)) throw erreurDemo(400, 'Numéro de pièce invalide : 5 à 20 lettres ou chiffres.')
          Object.assign(nouvelle, { piece_numero_chiffre: 'demo', piece_numero_fin: n.slice(-4) })
        }
      }
      nouvelle.updated_at = new Date().toISOString()
      ecrire('profils', { ...tous, [slot]: nouvelle })
      return { profil: vue(nouvelle) }
    }

    // Copie de la pièce : seules ses métadonnées sont gardées en démo.
    if (methode === 'POST') {
      const fichier = corps.get?.('fichier')
      ecrire('profils', { ...tous, [slot]: { ...ligne, scan_path: 'demo', scan_type: fichier?.type || 'image/jpeg', scan_taille: fichier?.size || 0, scan_depose_le: new Date().toISOString() } })
      return { scan: { type: fichier?.type, taille: fichier?.size } }
    }
    if (methode === 'DELETE') {
      ecrire('profils', { ...tous, [slot]: { ...ligne, scan_path: null, scan_type: null, scan_taille: null, scan_depose_le: null } })
      return { supprime: true }
    }
    return { url: 'data:text/html;charset=utf-8,' + encodeURIComponent('<p style="font-family:sans-serif;padding:2em">Démo : la copie de la pièce s\'ouvrirait ici, par un lien valable 60 secondes.</p>'), expireDans: 60 }
  }

  if (chemin === 'documents') {
    return { dossiers: [{ ...nepal(), documents: documentsDemo() }, { ...maroc(), documents: [] }] }
  }
  const lienDoc = /^documents\/([\w-]+)\/lien$/.exec(chemin)
  if (lienDoc) {
    ecrire('documentsVus', [...new Set([...lire('documentsVus', []), lienDoc[1]])])
    // blob: plutôt que data: — les navigateurs refusent d'y naviguer.
    const blob = new Blob(['Démo Odysway : le vrai document se téléchargerait ici, par un lien valable 60 secondes.'], { type: 'text/plain' })
    return { url: URL.createObjectURL(blob), expireDans: 60 }
  }

  if (chemin === 'rattachement/code') return { envoye: true }
  if (chemin === 'rattachement/verifier') {
    if (corps.code !== CODE) throw Object.assign(new Error('Code'), { statusCode: 400, data: { statusMessage: 'Code incorrect ou expiré. Demandez-en un nouveau.' } })
    return { contacts: 1, dossiers: 2 }
  }

  throw erreurDemo(404, 'Dossier introuvable.')
}
