import { defineEventHandler, readBody, createError } from 'h3'
import { createClient } from '@sanity/client'
import plusUnRegles from '#shared/plusUn.js'

export default defineEventHandler(async (event) => {
  const { dateId, slug } = event.context.params
  if (!dateId || !slug) {
    throw createError({
      statusCode: 400,
      statusMessage: 'slug et dateId requis',
    })
  }
  const body = await readBody(event)

  const bookingUser = requireCrmAccess(event)

  // Only allow editable fields
  const updateFields = {}
  const allowed = [
    'published', 'is_indiv_travel', 'departure_date', 'return_date',
    'max_travelers', 'min_travelers', 'include_flight',
    'flight_price', 'badges', 'starting_price',
    'early_bird', 'last_minute',
    // Custom display fields
    'displayed_booked_seat',
    'displayed_status',
    'co_filling',
  ]
  for (const key of allowed) {
    if (body[key] !== undefined) updateFields[key] = body[key]
  }

  // « +1 qui fait baisser la marge » (shared/plusUn.js) : règle de vente des
  // places qui font baisser la marge du groupe, et supplément forcé (euros).
  if (body.plus_un_regle !== undefined || body.plus_un_supplement !== undefined) {
    const { valeur, erreur } = plusUnRegles.nettoyerReglage({ regle: body.plus_un_regle, supplement: body.plus_un_supplement })
    if (erreur) throw createError({ statusCode: 400, statusMessage: erreur })
    Object.assign(updateFields, valeur)
  }

  // Rattacher la date à un autre voyage (Ulysse, dates « orphelines » dont le
  // slug ne correspond à aucun voyage Sanity). Le slug cible doit exister dans
  // Sanity : une date rattachée à un slug inconnu redeviendrait orpheline.
  // Préfixe, porteurs et référence appartenaient à l'ancien voyage : on les
  // recalcule pour le nouveau (plus bas). Une référence non calculable (voyage
  // hors portage) est effacée, departures.js la relit au premier paiement.
  const rattachement = body.travel_slug !== undefined && body.travel_slug !== slug
  if (rattachement) {
    const cible = typeof body.travel_slug === 'string' ? body.travel_slug.trim() : ''
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,199}$/.test(cible)) {
      throw createError({ statusCode: 400, statusMessage: 'travel_slug invalide' })
    }
    const config = useRuntimeConfig()
    const sanityClient = createClient({
      projectId: config.public.sanity.projectId,
      dataset: config.public.sanity.dataset,
      apiVersion: config.public.sanity.apiVersion,
      useCdn: false,
    })
    const voyage = await sanityClient.fetch(
      '*[_type == "voyage" && slug.current == $slug && !(_id in path("drafts.**"))][0]{ _id }',
      { slug: cible },
    )
    if (!voyage) {
      throw createError({ statusCode: 400, statusMessage: `Aucun voyage publié dans Sanity ne porte le slug « ${cible} ».` })
    }
    updateFields.travel_slug = cible
    updateFields.bms_reference = null
    updateFields.travel_type_prefix = null
    updateFields.porteur_ids = []
  }

  if (!Object.keys(updateFields).length) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Aucun champ à mettre à jour',
    })
  }

  // Préfixe de type et porteurs suivent le voyage Sanity publié à chaque
  // modification ; la référence BMS seulement au rattachement. Sanity
  // injoignable : on garde les valeurs en place (ou effacées au rattachement).
  Object.assign(updateFields, await datesVoyage.champsDate(updateFields.travel_slug ?? slug, { avecReference: rattachement }))

  // Track "save" click: server-side timestamp + editor
  updateFields.updated_at = new Date().toISOString()
  if (bookingUser?.email) {
    updateFields.last_editor = bookingUser.email
  }

  // Fetch current values for activity diff
  const { data: current } = await supabase
    .from('travel_dates')
    // Les colonnes « +1 » ne sont lues que si on les écrit : une date sans la
    // migration garde son journal.
    .select([...allowed, ...Object.keys(updateFields).filter(k => k.startsWith('plus_un_')), 'travel_slug'].join(','))
    .eq('id', dateId)
    .eq('travel_slug', slug)
    .eq('deleted', false)
    .single()

  // Convert badges from string to array if needed
  const { data, error } = await datesVoyage.ecrireAvecRepli(updateFields, champs => supabase
    .from('travel_dates')
    .update(champs)
    .eq('id', dateId)
    .eq('travel_slug', slug)
    .eq('deleted', false)
    .select('*')
    .single())

  if (error || !data) {
    throw createError({
      statusCode: error ? 500 : 404,
      statusMessage: error ? error.message : 'Date introuvable',
    })
  }

  // Log activity with diff of changed fields
  if (current) {
    const changes = {}
    for (const key of Object.keys(updateFields)) {
      if (key === 'updated_at' || key === 'last_editor' || key === 'bms_reference' || key === 'travel_type_prefix' || key === 'porteur_ids') continue
      if (JSON.stringify(current[key]) !== JSON.stringify(updateFields[key])) {
        changes[key] = { old: current[key], new: updateFields[key] }
      }
    }
    if (Object.keys(changes).length) {
      await logDateActivity(dateId, bookingUser, 'updated', changes)
    }
  }

  // Keep automated status and booked_seat in sync
  // co_filling change requires full recalculation; threshold changes only need status recompute
  if ('co_filling' in updateFields) {
    const recomputeRes = await booking.recomputeBookedSeatAndStatus(dateId)
    if (recomputeRes?.error) {
      console.error('Booked seat recompute failed', recomputeRes.error)
    }
  }
  else {
    const statusRes = await booking.recomputeStatusOnly(dateId)
    if (statusRes?.error) {
      console.error('Status recompute failed', statusRes.error)
    }
  }
  return data
})
