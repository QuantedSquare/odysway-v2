// Voyages « sur-mesure » seuls : hors listings, recherche et sitemap, vendus sur
// une page accessible uniquement par lien quand elle est publiée dans Sanity.
// Un voyage en portage (séjour d'un accompagnateur externe porté par Odysway)
// en est un, avec le drapeau `portage` : sa page vit sur /portage/<slug>.
// Les règles vivent dans shared/portage.js (une seule définition pour le site
// et le serveur).

export { estSurMesureSeul, estVoyagePortage, estPagePortage } from '#shared/portage.js'
