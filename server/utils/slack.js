import axios from 'axios'

// Alertes Slack partagées.
//
// Il n'existait pas de helper général : huit blocs axios/$fetch ad hoc étaient
// dispersés dans stripe.js, alma.js, activecampaign.js, cronjob.js et les
// webhooks. Les deux « helpers » existants (activecampaign.optionNotification,
// funnelReporter.slackTransport) sont chacun liés à un webhook et à une forme de
// payload précise.
//
// Règles :
//   - no-op silencieux quand la variable d'env n'est pas définie (comme
//     funnelReporter), donc la fonctionnalité est inerte tant que le webhook
//     n'est pas configuré ;
//   - ne throw JAMAIS. Une panne Slack ne doit pas faire échouer un webhook de
//     paiement — c'est déjà le comportement de alma.js:28, on en fait la règle.

const isDev = process.env.NODE_ENV !== 'production'

const send = async (webhookUrl, text) => {
  if (!webhookUrl) return false
  if (isDev) {
    console.log('[slack:dev]', text)
    return false
  }
  try {
    await axios({
      url: webhookUrl,
      method: 'post',
      data: { blocks: [{ type: 'section', text: { type: 'mrkdwn', text } }] },
    })
    return true
  }
  catch (err) {
    console.error('[slack] send failed:', err.message)
    return false
  }
}

// Canal #portage-odysway : demandes de /portage, pages de l'Espace porteur,
// inscriptions aux voyages en portage. Le canal des devis tant que le webhook
// n'est pas configuré, pour ne perdre aucune alerte.
const urlPortage = () => process.env.SLACK_URL_PORTAGE || process.env.SLACK_URL_DEVIS

const siteUrl = () => (process.env.NUXT_PUBLIC_SITE_URL || 'https://odysway.com').replace(/\/$/, '')

/**
 * Un paiement est arrivé sur une réservation soft-deleted : on l'a ressuscitée.
 * Le paiement fait foi, mais l'équipe doit savoir que la réservation est
 * revenue — typiquement un deal marqué « Perdu » dont le client paie quand même.
 */
const alertPaymentOnDeletedBooking = ({
  dealId, bookedId, travelDateId, travelSlug,
  deletedAt, deletedBy, deletedReason, paymentType, provider,
}) => {
  const bms = travelSlug && travelDateId
    ? `\n<${siteUrl()}/booking-management/${travelSlug}/${travelDateId}|Ouvrir dans le BMS>`
    : ''
  return send(process.env.SLACK_URL_PAIEMENTS,
    `:warning: *Paiement sur une réservation supprimée — réservation réactivée*\n`
    + `• Deal : \`${dealId}\`  ·  booked_id : \`${bookedId}\`\n`
    + `• Paiement : ${provider} / ${paymentType}\n`
    + `• Avait été supprimée le ${deletedAt || '?'} par ${deletedBy || '?'} (raison : ${deletedReason || '?'})\n`
    + `La réservation a été remise en actif et les places recomptées.${bms}`)
}

/**
 * Un paiement a abouti sans qu'aucune ligne booked_dates ne corresponde au deal.
 * Trou préexistant : stripe.js et alma.js se contentaient d'un console.error, si
 * bien qu'un paiement pouvait être encaissé sans trace Supabase ni alerte.
 */
const alertOrphanPayment = ({ dealId, provider, paymentType, transactionId }) =>
  send(process.env.SLACK_URL_FUNNEL_ERRORS,
    `:rotating_light: *Paiement orphelin — aucune réservation en base*\n`
    + `• Deal : \`${dealId}\`\n`
    + `• Paiement : ${provider} / ${paymentType}  ·  transaction : \`${transactionId || '?'}\`\n`
    + `Aucune ligne booked_dates pour ce deal : l'argent est encaissé, la réservation est à recréer à la main.`)

/**
 * Une réservation active a été trouvée sous une date supprimée : la cascade de
 * suppression l'a manquée (échec en cours de route, cascade non transactionnelle).
 */
const alertCascadeLeak = ({ dealId, bookedId, travelDateId }) =>
  send(process.env.SLACK_URL_FUNNEL_ERRORS,
    `:broken_heart: *Fuite de cascade — réservation active sous une date supprimée*\n`
    + `• Deal : \`${dealId}\`  ·  booked_id : \`${bookedId}\`\n`
    + `• Date supprimée : \`${travelDateId}\`\n`
    + `La réservation a été déplacée vers la nouvelle date. Vérifier la cohérence de la date supprimée.`)

/**
 * Nouvelle demande de partenariat depuis /portage. Canal portage.
 */
const alertPartnershipRequest = ({ email, contactId, concept, destination, communaute, participants, besoin }) =>
  send(urlPortage(),
    `:handshake: *Nouvelle demande de partenariat*\n`
    + `• ${email}${contactId ? `  ·  contact AC \`${contactId}\`` : ''}\n`
    + `• Participants : ${participants || '—'}  ·  Communauté : ${communaute || '—'}\n`
    + `• Destination : ${destination || '—'}\n`
    + `• À déléguer : ${besoin || '—'}\n`
    + `> ${concept.replace(/[\r\n]+/g, ' ').slice(0, 600)}`)

/**
 * Le titulaire a corrigé un voyageur depuis l'Espace Voyageur. Webhook dédié
 * SLACK_URL_ESPACE, sinon le canal des paiements (lu par les opérations).
 * Signale ce qui demande une action : une personne remplacée (cession de
 * place), une assurance déjà transmise à Chapka sous l'ancien nom.
 */
const alertCorrectionVoyageur = ({ dealId, slot, avant, apres, auteur, personneChangee, assurance }) =>
  send(process.env.SLACK_URL_ESPACE || process.env.SLACK_URL_PAIEMENTS,
    `:pencil2: *Voyageur corrigé depuis l'Espace Voyageur*\n`
    + `• Deal : \`${dealId}\`  ·  Voyageur ${slot}  ·  par ${auteur}\n`
    + `• Avant : ${avant || '—'}\n`
    + `• Après : ${apres}`
    + (personneChangee ? `\n:warning: Prénom et nom changent tous les deux : probablement une autre personne (cession de place).` : '')
    + (assurance ? `\n:shield: Assurance souscrite : Chapka a reçu l'ancien nom au premier paiement, lui transmettre le nouveau.` : ''))

/**
 * Un porteur a soumis la page de son séjour depuis l'Espace porteur : un
 * brouillon attend dans le Studio. Canal portage.
 */
const alertPortagePage = ({ porteur, email, titre, miseAJour, lienStudio }) =>
  send(urlPortage(),
    `:memo: *${miseAJour ? 'Page de portage modifiée' : 'Nouvelle page de portage'} à relire*\n`
    + `• ${porteur}${email ? `  ·  ${email}` : ''}\n`
    + `• ${titre}\n`
    + `${miseAJour ? '' : 'À compléter avant publication : référence BMS, destination(s), puis « Publier la page ».\n'}`
    + `<${lienStudio}|Relire et publier dans le Studio>`)

/**
 * Un porteur propose une date pour son séjour depuis l'Espace porteur : à
 * accepter (la date se crée) ou refuser dans Ulysse › Portage. Canal portage.
 */
const alertPortageDate = ({ porteur, titre, depart, retour, participants, prix, note }) =>
  send(urlPortage(),
    `:calendar: *Date proposée par un porteur*\n`
    + `• ${porteur}  ·  ${titre}\n`
    + `• Du ${depart} au ${retour}${participants ? `  ·  ${participants}` : ''}${prix ? `  ·  ${prix} / pers. souhaité` : ''}\n`
    + `${note ? `> ${note.replace(/[\r\n]+/g, ' ').slice(0, 400)}\n` : ''}`
    + 'À accepter ou refuser dans Ulysse › Portage › Dates proposées.')

export default { send, urlPortage, alertPaymentOnDeletedBooking, alertOrphanPayment, alertCascadeLeak, alertPartnershipRequest, alertCorrectionVoyageur, alertPortagePage, alertPortageDate }
