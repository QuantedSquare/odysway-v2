import { defineEventHandler, readBody, createError } from 'h3'

export default defineEventHandler(async (event) => {
  const bookingUser = requireCrmAccess(event)

  const body = await readBody(event)
  if (!body?.travel_slug) {
    throw createError({ statusCode: 400, statusMessage: 'travel_slug requis' })
  }
  if (!body?.departure_date || !body?.return_date) {
    throw createError({ statusCode: 400, statusMessage: 'departure_date et return_date requis' })
  }

  // Only allow insertable fields
  const insertData = {}
  const allowed = [
    'travel_slug',
    'published',
    'is_indiv_travel',
    'is_custom_travel',
    'departure_date',
    'return_date',
    'max_travelers',
    'min_travelers',
    'booked_seat',
    'include_flight',
    'flight_price',
    'badges',
    'starting_price',
    'early_bird',
    'last_minute',
    'status',
    'displayed_status',
    'displayed_booked_seat',
    'displayed_badges',
    'co_filling',
  ]
  for (const key of allowed) {
    if (body[key] !== undefined) insertData[key] = body[key]
  }

  // Track creation (same logic as "save")
  insertData.updated_at = new Date().toISOString()
  if (bookingUser?.email) {
    insertData.last_editor = bookingUser.email
  }

  if (!('co_filling' in insertData)) insertData.co_filling = 0
  insertData.booked_seat = Number(insertData.co_filling)
  if (!('published' in insertData)) insertData.published = false
  if (!insertData.displayed_status && insertData.status) insertData.displayed_status = insertData.status
  // if (typeof insertData.badges === 'string') {
  //   insertData.badges = insertData.badges.split(',').map(b => b.trim()).filter(Boolean)
  // }

  // Préfixe de type, porteurs et (portage) référence BMS suivent le voyage
  // Sanity publié : jamais lus du corps de la requête (shared/portage.js).
  Object.assign(insertData, await datesVoyage.champsDate(insertData.travel_slug, { avecReference: true }))

  const { data, error } = await datesVoyage.ecrireAvecRepli(insertData, champs => supabase
    .from('travel_dates')
    .insert([champs])
    .select('*')
    .single())
  if (error) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message,
    })
  }

  await logDateActivity(data.id, bookingUser, 'created', insertData)

  return data
})
