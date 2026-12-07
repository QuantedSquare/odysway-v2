import { createError } from 'h3'

export default defineEventHandler(async (event) => {
  const { token } = getQuery(event)
  if (!token || token !== process.env.ACTIVECAMPAIGN_WEBHOOK_TOKEN) {
    return { error: 'Unauthorized' }
  }
  try {
    const body = await readBody(event)
    console.log('Deal delete webhook received', body)

    const dealId = body['deal[id]']
    if (!dealId) {
      throw createError({ statusCode: 400, message: 'Missing deal id' })
    }

    // Soft delete de la réservation (places recomptées) et de la ligne miroir.
    // Même traitement quand le cron constate un 404 sur un deal dont ce webhook
    // n'est jamais arrivé (server/utils/dealSupprime.js).
    try {
      await dealSupprime.retirer(dealId)
    }
    catch (err) {
      console.error('DealDelete webhook:', err?.message || err)
      throw createError({ statusCode: 500, message: 'Failed to soft delete deal' })
    }

    return { success: true, deletedDealId: dealId }
  }
  catch (err) {
    console.error('DealDelete webhook error:', err)
    throw createError({ statusCode: 500, message: 'Unexpected error in deal delete process' })
  }
})
