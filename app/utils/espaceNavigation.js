import { mdiAccountMultiplePlusOutline, mdiAccountOutline, mdiFileDocumentMultipleOutline, mdiHomeOutline, mdiMapOutline, mdiShieldLockOutline } from '@mdi/js'

// Pages de l'Espace Voyageur : colonne de l'espace (EspaceRail) et menu du
// compte dans le header (EspaceMenuCompte). `menu: false` : absente du header.
export const LIENS_ESPACE = [
  { to: '/mon-espace', label: 'Tableau de bord', icon: mdiHomeOutline, exact: true },
  { to: '/mon-espace/voyages', label: 'Mes voyages', icon: mdiMapOutline },
  { to: '/mon-espace/profil', label: 'Mon profil', icon: mdiAccountOutline },
  { to: '/mon-espace/documents', label: 'Mes documents', icon: mdiFileDocumentMultipleOutline },
  { to: '/mon-espace/rattacher', label: 'Retrouver un dossier', icon: mdiAccountMultiplePlusOutline, menu: false },
  { to: '/mon-espace/securite', label: 'Connexion et sécurité', icon: mdiShieldLockOutline },
]

export const lienEspaceActif = (item, chemin) => (item.exact ? chemin === item.to : chemin.startsWith(item.to))

/** Voyages à venir dont un paiement est attendu : pastille de « Mes voyages ». */
export const dossiersARegler = moi => (moi?.dossiers || [])
  .filter(d => d.etat === 'a_venir' && ['a_regler', 'en_retard'].includes(d.paiement?.statut)).length
