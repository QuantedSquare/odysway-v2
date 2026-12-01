import { defineEventHandler, readBody } from 'h3'

// Background enrichment triggered fire-and-forget by the kickstart endpoint.
// Performs all heavy AC/Brevo operations that don't need to block the user.
export default defineEventHandler(async (event) => {
  const t0 = Date.now()
  const lap = label => console.log(`[enrich] ${label} +${Date.now() - t0}ms`)
  const config = useRuntimeConfig()
  const origin = config.public.siteURL

  // `portage` : le kickstart a créé le deal en pipeline 7, l'alerte Slack va
  // au canal portage.
  const { dealId, bookedId, dateId, portage: enPortage, ...fullPayload } = await readBody(event)
  // stage / currentStep sont déjà posés par createMinimalDeal (kickstart) et le front
  // peut les avoir fait avancer entre-temps (ex. pose d'option → stage 27). Cet
  // enrich tourne en fire-and-forget : les réécrire ici écraserait cette avancée.
  // La pipeline non plus : AC l'a déduite de l'étape à la création, et le
  // `group: '1'` du tunnel enverrait un inscrit en portage (pipeline 7) en Prospects.
  const enrichPayload = { ...fullPayload }
  delete enrichPayload.stage
  delete enrichPayload.currentStep
  delete enrichPayload.group
  const slug = fullPayload.slug

  if (!dealId || !bookedId) {
    console.error('[enrich] Missing dealId or bookedId')
    return { ok: false }
  }

  // kickstart appelle cette route sans session : elle est donc publique, et
  // elle écrit dans AC. On n'accepte que le couple qu'une réservation lie
  // réellement — le même contrat que update-with-bms, piloté par le booked_id
  // (uuid) que seul le client détient. Sans ce contrôle, n'importe qui
  // réécrivait n'importe quel deal en parcourant ses ids séquentiels.
  const { data: booked } = await supabase
    .from('booked_dates')
    .select('deal_id')
    .eq('id', bookedId)
    .maybeSingle()
  if (!booked || String(booked.deal_id) !== String(dealId)) {
    console.error(`[enrich] bookedId=${bookedId} ne correspond pas au deal ${dealId}`)
    return { ok: false }
  }

  console.log(`[enrich] START dealId=${dealId} bookedId=${bookedId}`)

  // 1. Update AC deal with all custom fields (also re-upserts contact + recalculates values)
  try {
    await activecampaign.updateDeal(dealId, enrichPayload)
    lap('updateDeal (full fields + recalculate)')
  }
  catch (err) {
    console.error('[enrich] updateDeal failed', err.message)
  }

  // 2. Brevo contact sync
  try {
    const brevoData = {
      email: fullPayload.email,
      firstName: fullPayload.firstname,
      lastName: fullPayload.lastname,
      listIds: [12],
    }
    if (fullPayload.optinNewsletter) brevoData.listIds.push(18)
    await brevo.updateContact(fullPayload.email, brevoData)
    lap('brevo.updateContact')
  }
  catch (err) {
    console.error('[enrich] brevo.updateContact failed', err.message)
  }

  // 3. Slack notification (fire-and-forget internally)
  try {
    const formatedDeal = activecampaign.transformDealForAPI(fullPayload)
    if (enPortage) formatedDeal.deal.group = pipelines.PIPELINE.portage
    const slackData = {
      ...formatedDeal,
      firstname: fullPayload.firstname,
      lastname: fullPayload.lastname,
      email: fullPayload.email,
      phone: fullPayload.phone,
    }
    activecampaign.sendSlackNotification(dealId, slackData)
    lap('sendSlackNotification fired')
  }
  catch (err) {
    console.error('[enrich] sendSlackNotification failed', err.message)
  }

  // 4. Aggregate seat count and update travel_dates status
  try {
    await booking.recomputeBookedSeatAndStatus(dateId)
    lap('updateTravelDate')
  }
  catch (err) {
    console.error('[enrich] updateTravelDate failed', err.message)
  }

  // 5. Update deal with generated links
  try {
    const paiementLink = `${origin}/checkout?type=balance&booked_id=${bookedId}`
    const linkBms = `${origin}/booking-management/${slug}/${dateId}`
    await activecampaign.updateDeal(dealId, { linkBms, paiementLink })
    lap('updateDeal (links)')
  }
  catch (err) {
    console.error('[enrich] updateDeal links failed', err.message)
  }

  lap('DONE')
  return { ok: true }
})
