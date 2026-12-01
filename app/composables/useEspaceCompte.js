// État du compte Espace Voyageur pour le header, présent sur TOUTES les pages.
//
// Volontairement léger : n'importe ni supabase-js ni useEspace (qui le tire),
// pour ne pas alourdir les pages publiques. Hors de l'espace, la session est lue
// telle que supabase-js l'a rangée dans le navigateur ; dans l'espace, l'état
// partagé posé par useEspace().init() fait foi. Affichage seulement : la vraie
// garde reste côté serveur (espaceAuth.js).

// Clés de rangement : celle de supabase-js (`storageKey` de useEspace) et celle
// de la démo locale (app/dev/espaceDemo.js).
const CLE_SESSION = 'odysway-espace'
const CLE_SESSION_DEMO = 'odysway-espace-demo:session'
// Prénom et nom du compte, pour l'avatar du header hors de l'espace (la
// session ne porte que l'email). Lié à l'id du compte, effacé à la déconnexion.
const CLE_AFFICHAGE = 'odysway-espace-affichage'

/** Mémorise (ou efface, sans argument) le nom affiché dans le header. */
export const memoriserAffichage = (userId, compte) => {
  try {
    if (!userId || !compte) return localStorage.removeItem(CLE_AFFICHAGE)
    localStorage.setItem(CLE_AFFICHAGE, JSON.stringify({ userId, prenom: compte.prenom || '', nom: compte.nom || '' }))
  }
  catch {
    // stockage indisponible : initiale de l'email
  }
}

const lireAffichage = (userId) => {
  try {
    const a = JSON.parse(localStorage.getItem(CLE_AFFICHAGE))
    return a?.userId && a.userId === userId ? a : null
  }
  catch {
    return null
  }
}

/** État partagé avec useEspace : une seule définition des clés useState. */
export const etatEspace = () => ({
  session: useState('espace-session', () => null),
  pret: useState('espace-pret', () => false),
  moi: useState('espace-moi', () => null),
  indisponible: useState('espace-indisponible', () => false),
})

const lireSessionRangee = (demo) => {
  try {
    const brut = demo ? sessionStorage.getItem(CLE_SESSION_DEMO) : localStorage.getItem(CLE_SESSION)
    const s = brut ? JSON.parse(brut) : null
    if (!s?.access_token || !s.user) return null
    // Jeton expiré sans moyen de le rafraîchir : plus connecté.
    if (!demo && !s.refresh_token && s.expires_at && s.expires_at * 1000 < Date.now()) return null
    return s
  }
  catch {
    return null
  }
}

export const useEspaceCompte = () => {
  const { session, pret, moi } = etatEspace()
  // Session lue dans le navigateur, avant (ou sans) l'initialisation de supabase-js.
  const sessionRangee = useState('espace-session-rangee', () => null)
  const affichage = useState('espace-affichage', () => null)
  const nuxtApp = useNuxtApp()
  const route = useRoute()

  /** À appeler au montage : le stockage n'existe pas au rendu serveur. */
  const detecter = () => {
    if (import.meta.server) return
    const demo = import.meta.dev && useRuntimeConfig().public.espace?.demo === true
    sessionRangee.value = lireSessionRangee(demo)
    affichage.value = lireAffichage((session.value || sessionRangee.value)?.user?.id)
  }

  // Une fois useEspace initialisé, sa session fait foi (déconnexion comprise).
  const sessionActive = computed(() => (pret.value ? session.value : (session.value || sessionRangee.value)))
  const connecte = computed(() => !!sessionActive.value)

  // Compte du dossier quand il est chargé (pages de l'espace), sinon mémorisé.
  const compte = computed(() => moi.value?.compte || affichage.value)
  const meta = computed(() => sessionActive.value?.user?.user_metadata || {})
  const email = computed(() => moi.value?.compte?.email || sessionActive.value?.user?.email || '')
  const prenom = computed(() => compte.value?.prenom || meta.value.given_name || String(meta.value.full_name || meta.value.name || '').split(' ')[0] || '')
  const nomComplet = computed(() => [compte.value?.prenom, compte.value?.nom].filter(Boolean).join(' ') || meta.value.full_name || meta.value.name || '')
  const initiales = computed(() => {
    const i = `${compte.value?.prenom?.[0] || ''}${compte.value?.nom?.[0] || ''}`.toUpperCase()
    return i || (prenom.value[0] || email.value[0] || '?').toUpperCase()
  })

  /**
   * Déconnexion depuis le header. useEspace (et supabase-js) n'est chargé qu'à
   * ce moment. Hors de l'espace, le visiteur reste sur sa page.
   */
  const deconnecter = async () => {
    const { useEspace } = await import('./useEspace.js')
    const espace = nuxtApp.runWithContext(() => useEspace())
    const dansEspace = route.path.startsWith('/mon-espace')
    await espace.deconnexion({ rediriger: dansEspace })
    sessionRangee.value = null
    affichage.value = null
  }

  return { connecte, email, prenom, nomComplet, initiales, moi, detecter, deconnecter }
}
