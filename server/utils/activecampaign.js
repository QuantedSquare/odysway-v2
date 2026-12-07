import axios from 'axios'
import dayjs from 'dayjs'
import supabase from './supabase'
import acReessais from './acReessais'

const config = useRuntimeConfig()
const isDev = config.public.environment === 'development'

const baseUrl = process.env.ACTIVE_CAMPAIGN_URL
const headers = {
  'Api-Token': process.env.ACTIVE_CAMPAIGN_API_KEY,
}

// Custom Fields Mapping
const customFieldsMapDeal = {
  1: 'forecastedClosingDate',
  2: 'departureDate',
  30: 'returnDate',
  4: 'nbTravelers',
  5: 'nbAdults',
  6: 'nbChildren',
  7: 'promoCode',
  8: 'isFlight',
  9: 'travelType',
  29: 'isCouple',
  11: 'specialRequest',
  12: 'insurance',
  13: 'insuranceCommissionPrice', // Prix assurance par pax — c'est un PRIX malgré le nom de la clé
  14: 'marginPerTraveler',
  15: 'totalMargin',
  70: 'flightMargin',
  17: 'country',
  18: 'pricePerTraveler',
  19: 'indivRoom',
  20: 'currentStep',
  21: 'paiementLink',
  22: 'slug',
  23: 'image',
  24: 'alreadyPaid',
  25: 'travelBook',
  26: 'flightTickets',
  27: 'insuranceContract',
  28: 'restTravelersToPay',
  31: 'CalendlyType',
  32: 'CalendlyDate',
  33: 'traveler1',
  34: 'traveler2',
  35: 'traveler3',
  36: 'traveler4',
  37: 'traveler5',
  38: 'traveler6',
  39: 'traveler7',
  40: 'traveler8',
  41: 'otherReasonLost',
  42: 'ReasonLost',
  43: 'flightTicketBought',
  44: 'restToPay',
  45: 'utm',
  46: 'includeFlight',
  47: 'insuranceCommissionPerTraveler', // Commision assurnace par pax
  56: 'depositPrice',
  57: 'basePricePerTraveler',
  60: 'iso',
  62: 'zoneChapka',
  59: 'indivRoomPrice',
  48: 'promoValue',
  66: 'restToPayPerTraveler',
  67: 'totalTravelPrice',
  69: 'flightPrice',
  71: 'extensionPrice',
  55: 'promoChildren',
  72: 'maxChildrenAge',
  73: 'promoTeen',
  74: 'maxTeenAge',
  75: 'nbUnderAge',
  76: 'nbTeen',
  77: 'conversionDate',
  78: 'oldCreationDate',
  79: 'oldOwner',
  80: 'source',
  81: 'forcedIndivRoom',
  82: 'paiementMethod',
  83: 'acquisitionSource',
  84: 'otherAcquisitionSource',
  85: 'promoEarlybird',
  86: 'gotEarlybird',
  88: 'agentCost',
  95: 'promoLastMinute',
  96: 'gotLastMinute',
  93: 'linkBms',
  // Voyageurs 9 à 15 et suivi de préparation / annulation, lus pour le miroir
  // (Docteur d'Ulysse). Identifiants relevés dans /dealCustomFieldMeta le 22/09/2026.
  97: 'traveler9',
  98: 'traveler10',
  99: 'traveler11',
  100: 'traveler12',
  101: 'traveler13',
  102: 'traveler14',
  103: 'traveler15',
  109: 'flightPlanReceived', // Plan de vol reçu (checkbox)
  110: 'passportReceived', // Passeport reçu (checkbox)
  111: 'dietReceived', // Régime alimentaire reçu (checkbox)
  113: 'isCapExploraction',
  114: 'cancellationFee', // Frais d'annulation (currency)
  117: 'extraMarginPerTraveler', // Marge supplémentaire par pax (extension, early check-in, etc.) — séparée de 14 marginPerTraveler qui est remplacé par le tableau BMS
}
const customFieldsMapContact = {
  1: 'birthdate',
  2: 'passId',
  3: 'adress',
  4: 'city',
  5: 'zipCode',
  6: 'calendlyType',
  7: 'calendlyDate',
  8: 'whichTravel',
  10: 'gotQuestions',
  22: 'isoContact',
}

// =================== Utility Functions ===================
const findCustomFieldValue = (fieldValues, fieldId) => {
  return fieldValues.find(i => i.customFieldId === fieldId)?.fieldValue || null
}

// Contact fieldValues use a different shape than deal customFields:
// contacts -> { field: '<id>', value: '<value>' }
// deals    -> { customFieldId: '<id>', fieldValue: '<value>' }
const findContactFieldValue = (fieldValues, fieldId) => {
  const match = fieldValues.find(i => i.field === String(fieldId))
  console.log('[findContactFieldValue]', { fieldId, found: !!match, value: match?.value ?? null, sampleEntry: fieldValues[0] })
  return match?.value || null
}

const handleCustomFields = (fields, fieldMap) =>
  fields.reduce((acc, field) => {
    const key = fieldMap[field.customFieldId]
    acc[key] = Array.isArray(field.fieldValue)
      ? field.fieldValue[0]
      : field.fieldValue
    return acc
  }, {})

const reverseCustomFieldsMap = (fields, fieldMap) => {
  // Create a reverse map: { readableKey: customFieldId }
  const reversedMap = Object.entries(fieldMap).reduce((acc, [id, key]) => {
    acc[key] = Number(id)
    return acc
  }, {})

  return Object.entries(fields)
    .map(([key, value]) => {
      if (reversedMap[key]) {
        return { customFieldId: reversedMap[key], fieldValue: value }
      }
      return null // Ignore fields that are not in the mapping
    })
    .filter(Boolean) // Remove null values
}

const transformDealForAPI = (flatDeal) => {
  const {
    contact, currency, group, owner, stage, title, value,
    firstname, lastname, email, phone,
    ...fields
  } = flatDeal
  return {
    deal: {
      contact,
      currency,
      fields: reverseCustomFieldsMap(fields, customFieldsMapDeal), // Wrap fields in an arrays
      group,
      owner,
      stage,
      title,
      value,
    },
    firstname,
    lastname,
    email,
    phone,
  }
}

// L'objet n'existe pas (ou plus) dans AC : réponse 404 d'ActiveCampaign.
const estIntrouvable = error => error?.response?.status === 404

// API Request Method
const apiRequest = async (endpoint, method = 'get', data = null) => {
  try {
    // Délai maximal, et nouvel essai d'un GET ou d'un PUT sur 502/503/504 ou
    // délai dépassé ; de toute requête sur 429 (server/utils/acReessais.js).
    const response = await acReessais.avecReessais(() => axios({
      url: `${baseUrl}${endpoint}`,
      method,
      headers,
      data,
      timeout: acReessais.DELAI_AC_MS,
    }), method)
    // console.log('===========AXIOS RESPONSE===========', response)
    return response.data
  }
  catch (error) {
    // console.log('=======API Error in activecampaign.js=======', error)
    if (estIntrouvable(error)) {
      // Un deal ou un contact supprimé dans AC : l'appelant décide (la plupart
      // le traitent). Trois lignes d'erreur par 404 noyaient les logs Vercel
      // (constat du 07/12/2026 : 16 deals supprimés, ~200 lignes par jour).
      console.warn(`[AC] 404 ${method.toUpperCase()} ${endpoint}`)
    }
    else {
      if (error.response && error.response.status === 422) {
        console.error(`VALIDATION ERROR in ${endpoint}:`, JSON.stringify(error.response.data, null, 2))
      }
      console.error(`API Error in ${endpoint}:`, error.message)
      if (error.response) {
        console.error('Response status:', error.response.status)
        console.error('Response data:', JSON.stringify(error.response.data, null, 2))
      }
    }
    // Les appelants loguent l'erreur entière : en-têtes et requête brute
    // portent le token AC.
    for (const c of [error.config, error.response?.config]) {
      if (c?.headers) c.headers['Api-Token'] = '[masqué]'
    }
    delete error.request
    if (error.response) delete error.response.request
    throw error
  }
}

// =================== CONTACT ===================
const getClientById = async id => await apiRequest(`/contacts/${id}`)

const getClientByEmail = async email => await apiRequest(`/contacts?email=${email}`)

const upsertContact = async (contactData) => {
  const response = await apiRequest('/contact/sync', 'post', contactData)
  return response.contact
}

const deleteDeal = async (dealId) => {
  try {
    await apiRequest(`/deals/${dealId}`, 'delete')
    // When deleting a deal, the API might not return a deal object
    // Just return the dealId to indicate success
    return dealId
  }
  catch (error) {
    console.error('Error deleting deal from ActiveCampaign:', error)
    // If the deal doesn't exist or is already deleted, consider it a success
    if (error.response && error.response.status === 404) {
      console.log('Deal already deleted or not found, considering as success')
      return dealId
    }
    throw error
  }
}

const getContactTags = async (contactId) => {
  try {
    const response = await apiRequest(`/contacts/${contactId}/contactTags`)
    const tagIds = (response.contactTags || []).map(t => t.tag)
    if (!tagIds.length) return []
    const tagDetails = await Promise.all(
      tagIds.map(id => apiRequest(`/tags/${id}`).then(r => r.tag?.tag).catch(() => null)),
    )
    return tagDetails.filter(Boolean)
  }
  catch (err) {
    console.error('Error fetching contact tags:', err.message)
    return []
  }
}

// Pose un tag sur le contact, en créant le tag s'il n'existe pas encore chez AC.
// POST /contactTags est idempotent : un tag déjà posé n'est pas dupliqué.
const addTagToContact = async (contactId, tagName) => {
  const { tags = [] } = await apiRequest(`/tags?search=${encodeURIComponent(tagName)}`)
  let tagId = tags.find(t => t.tag === tagName)?.id
  if (!tagId) {
    const created = await apiRequest('/tags', 'post', { tag: { tag: tagName, tagType: 'contact', description: '' } })
    tagId = created.tag.id
  }
  await apiRequest('/contactTags', 'post', { contactTag: { contact: contactId, tag: tagId } })
  return tagId
}

const addContactNote = (contactId, note) =>
  apiRequest('/notes', 'post', { note: { note, relid: contactId, reltype: 'Subscriber' } })

const upsertContactIntoSupabase = async (contactId) => {
  try {
    const acContact = await getClientById(contactId)
    const contact = acContact.contact
    const fieldValues = contact.fieldValues
    const tags = await getContactTags(contactId)
    const birthdateRaw = findContactFieldValue(fieldValues, 1)
    const contactToUpsert = {
      id: contactId,
      contact: contactId,
      created_at: contact.cdate,
      mdate: contact.mdate || null,
      updated_at: contact.mdate || null,
      firstname: contact.firstName || null,
      lastname: contact.lastName || null,
      email: contact.email,
      phone: contact.phone || null,
      birthdate: birthdateRaw ? dayjs(birthdateRaw, 'YYYY-MM-DD').toISOString() : null,
      address: findContactFieldValue(fieldValues, 3),
      city: findContactFieldValue(fieldValues, 4),
      zip_code: +findContactFieldValue(fieldValues, 5) || null,
      iso_contact: findContactFieldValue(fieldValues, 22),
      tags: tags.length ? tags : null,
    }
    console.log('===========contactToUpsert in activecampaign.js===========', contactToUpsert)
    const { error, data } = await supabase
      .from('activecampaign_clients')
      .upsert(contactToUpsert, {
        onConflict: 'contact',
        ignoreDuplicates: false,
      })
      .select()
    if (error) console.error('Supabase upsert error:', error)
    console.log('[upsertContactIntoSupabase] returning', { dataLength: data?.length, contactEmail: contact?.email })
    return { data, contact }
  }
  catch (err) {
    console.error('Contact upsert error:', err)
    // 503 quand AC est en panne passagère : la file des webhooks
    // (fileDeals.js) rejoue alors plus tard au lieu d'abandonner.
    throw createError({
      statusCode: acReessais.panneAc(err) ? 503 : 400,
      message: 'Error upserting contact',
      cause: err,
    })
  }
}

// =================== DEAL ===================
const getDealCustomFieldMeta = async () => {
  // Fetch all deal custom fields definitions
  // Pagination might be needed if you have many fields, but usually 100 is enough for a quick check
  const response = await apiRequest('/dealCustomFieldMeta?limit=100')
  return response.dealCustomFieldMeta
}

const getDealById = async id => await apiRequest(`/deals/${id}`)

const getDealCustomFields = async (dealId) => {
  // `limit` explicite : AC pagine ses listes, et un deal très rempli ne doit pas
  // perdre silencieusement ses derniers champs. 98 champs existent (09/2026).
  const response = await apiRequest(`/deals/${dealId}/dealCustomFieldData?limit=100`)
  return handleCustomFields(response.dealCustomFieldData, customFieldsMapDeal)
}

// Raw (unmapped) custom field rows. getDealCustomFields() silently drops every
// field missing from customFieldsMapDeal (they collapse onto an `undefined`
// key), which is fine for business logic but useless for the backoffice deal
// inspector, which must show everything AC actually stores on the deal.
const getDealRawCustomFieldData = async (dealId) => {
  const response = await apiRequest(`/deals/${dealId}/dealCustomFieldData?limit=100`)
  return response.dealCustomFieldData || []
}

// =================== LIST (backfill helpers) ===================
const listContacts = ({ limit = 100, offset = 0, include = '' } = {}) => {
  const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  if (include) qs.set('include', include)
  return apiRequest(`/contacts?${qs.toString()}`)
}

const listDeals = ({ limit = 100, offset = 0, include = 'dealCustomFieldData' } = {}) => {
  const qs = new URLSearchParams({ limit: String(limit), offset: String(offset), include })
  return apiRequest(`/deals?${qs.toString()}`)
}

const listStages = () => apiRequest('/dealStages?limit=100')
const listPipelines = () => apiRequest('/dealGroups?limit=100')
const listUsers = () => apiRequest('/users?limit=100')

const createDeal = async (data) => {
  // First upsert contact
  const formatedDeal = transformDealForAPI(data)
  const client = {
    contact: {
      email: data.email,
      ...(data.firstname && { firstName: data.firstname }),
      ...(data.lastname && { lastName: data.lastname }),
      ...(data.phone && { phone: `${data.phone}` }),
      fieldValues: [
        {
          field: '22', // isoContact field
          value: data.isoContact || '',
        },
      ],
    },
  }
  console.log('===========client in activecampaign.js===========', client)
  const contact = await upsertContact(client)

  const brevoData = {
    email: data.email,
    firstName: data.firstname,
    lastName: data.lastname,
    // #TODO CHECK IF THE 2 FIELDS BELLOW ARE NEEEDED
    listName: 'Optin Newsletter',
    state: 'Optin Newsletter',
    // 18: Optin Newsletter, 12: Prospect
    listIds: [12],
  }
  if (data.optinNewsletter) {
    brevoData.listIds.push(18)
  }
  try {
    brevo.updateContact(data.email, brevoData)
  }
  catch (err) {
    console.log('Error brevo update', err)
    throw createError({
      statusCode: 400,
      statusMessage: 'Error sending brevo update', err,
    })
  }

  formatedDeal.deal.contact = contact.id
  const formatedDealForSlackNotif = {
    ...formatedDeal,
    firstname: data.firstname,
    lastname: data.lastname,
    email: data.email,
    phone: data.phone,
  }
  // console.log('===========formatedDeal in activecampaign.js===========', formatedDeal)
  delete formatedDeal.optinNewsletter
  delete formatedDeal.firstname
  delete formatedDeal.lastname
  delete formatedDeal.email
  delete formatedDeal.phone
  delete formatedDeal.isoContact
  // console.log('===========formatedDeal after delete in activecampaign.js===========', formatedDeal)
  // console.log('===========formatedDeal after delete in customfields===========', formatedDeal.deal.fields)
  console.log('===========formatedDeal in deal creation in activecampaign.js===========', formatedDeal)
  const response = await apiRequest('/deals', 'post', formatedDeal)
  console.log('===========response in activecampaign.js===========', response)
  if (response.deal.id) {
    console.log('===========response.deal.id in activecampaign.js && Deal Created===========', response.deal.id)
    await sendSlackNotification(response.deal.id, formatedDealForSlackNotif)
    await recalculatTotalValues(response.deal.id)
  }
  return response.deal.id
}

const updateDeal = async (dealId, donnees) => {
  let data = donnees
  // « A posé une option » (27) est une étape des Prospects : posée sur un deal
  // en portage, elle le sortirait de la pipeline 7. Il garde alors son étape.
  if (String(data.stage) === pipelines.ETAPE.prospectOption) {
    const actuel = await getDealById(dealId).catch(() => null)
    if (!pipelines.etapeOption(actuel?.deal?.group)) {
      data = { ...data }
      delete data.stage
    }
  }
  console.log('==========DATA IN UPDATE DEAL===========', data)
  // #TODO Checker si sendinblue encore nécessaire
  //  sendinBlue.updateContact(data.email, this.handleCustomFields(data.deal.fields))
  const formatedDeal = transformDealForAPI(data)
  if (data.email) {
    const client = {
      contact: {
        email: data.email,
        firstName: data.firstname,
        lastName: data.lastname,
        phone: `${data.phone}`,
        fieldValues: data.isoContact
          ? [
              {
                field: '22', // isoContact field
                value: data.isoContact,
              },
            ]
          : [],
      },
    }
    console.log('===========client in updateDeal===========', client)
    // l'user peut s'être trompé d'infos, on update le contact
    const contact = await upsertContact(client)

    formatedDeal.deal.contact = contact.id

    delete formatedDeal.firstname
    delete formatedDeal.lastname
    delete formatedDeal.email
    delete formatedDeal.phone
  }
  const response = await apiRequest(`/deals/${dealId}`, 'put', formatedDeal)
  await recalculatTotalValues(response.deal.id)
  return response.deal.id
}

const getAllDeal = async id => await apiRequest(`/contacts/${id}/deals`)

const addNote = async (dealId, data) => await apiRequest(`/deals/${dealId}/notes`, 'post', data)

// Notes d'un deal, les plus récentes d'abord. Sert aux encaissements d'Ulysse,
// qui y cherchent leur marqueur avant d'écrire (idempotence).
const getDealNotes = async (dealId) => {
  const response = await apiRequest(`/deals/${dealId}/notes?limit=100`)
  return response?.notes || []
}

// Statut natif du deal (0 ouvert, 1 gagné, 2 perdu) : `updateDeal` ne le
// transmet pas (transformDealForAPI ne garde que contact, groupe, étape…).
const updateDealStatus = (dealId, status) => apiRequest(`/deals/${dealId}`, 'put', { deal: { status } })

// Propriétaire du deal (le commercial) : `updateDeal` le transmettrait, mais
// relancerait aussi la formule et réécrirait le contact pour rien.
const updateDealOwner = (dealId, owner) => apiRequest(`/deals/${dealId}`, 'put', { deal: { owner: String(owner) } })

const retrieveOwner = async (dealId) => {
  try {
    const res = await apiRequest(`/deals/${dealId}/owner`)
    return `${res.user.firstName} ${res.user.lastName}`
  }
  catch (err) {
    console.error('error retrieve owner', err)
  }
}

// ============ Notification slack  ============
const sendSlackNotification = (id, data) => {
  if (isDev) return
  if (id && data) {
    const dealData = data.deal
    const travelType = findCustomFieldValue(dealData.fields, 9)
    const nbTravelers = findCustomFieldValue(dealData.fields, 4)

    const emoji = travelType === 'Voyage de Groupe' ? ':rocket: ' : ':female-technologist:'
    const additionnalText = travelType === 'Voyage de Groupe' ? ' Aucune date dispo:' : ''
    const displayedUser = data.firstname || data.lastname ? `${data.firstname} ${data.lastname}` : data.email
    const displayedTravelers = nbTravelers ? `- pax ${nbTravelers} -` : ''

    // Inscription à un voyage en portage (pipeline 7) : canal portage.
    const enPortage = String(dealData.group) === pipelines.PIPELINE.portage
    axios({
      url: enPortage ? slack.urlPortage() : process.env.SLACK_URL_DEVIS,
      method: 'post',
      data:
      {
        blocks: [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `${emoji} <https://odysway90522.activehosted.com/app/deals/${id}| ${additionnalText} ${travelType} - ${displayedUser} ${displayedTravelers} ${dealData.title}>`,
            },
          },
        ],
      },
    })
  }
  return id
}

const optionNotification = (session) => {
  try {
    console.log('===========session in optionNotification===========', session)
    axios({
      url: process.env.SLACK_URL_POSE_OPTION,
      method: 'post',
      data:
      {
        blocks: [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `:open_book: <https://odysway90522.activehosted.com/app/deals/${session.dealId}|${session.title} - ${session.firstName} ${session.lastName} - pax ${session.nbTravelers}>`,
            },
          },
        ],
      },
    })
  }
  catch (err) {
    console.log('Error get client by id', err)
  }
}

const recalculatTotalValues = async (dealId) => {
  // We need to recalculte the total value of the deal and the rest to pay.
  const customFields = await getDealCustomFields(dealId)
  const { deal } = await getDealById(dealId)
  if (deal.group === '4') {
    return
  }
  const basePrice = customFields.basePricePerTraveler || 0

  const nbTravelers = customFields.nbTravelers || 0
  const nbChildren = customFields.nbChildren || 0
  // const nbTeens = customFields.nbTeen

  const promoValue = +customFields.promoValue || 0
  const promoChildren = +customFields.promoChildren || 0
  // const promoTeen = customFields.promoTeen || 0
  const promoEarlybird = customFields.gotEarlybird === 'Oui' ? +customFields.promoEarlybird : 0
  const promoLastMinute = customFields.gotLastMinute === 'Oui' ? +customFields.promoLastMinute : 0
  const indivRoomPrice = customFields.indivRoom === 'Oui' ? (customFields.indivRoomPrice || 0) : 0
  const flightPrice = customFields.includeFlight === 'Oui' ? (customFields.flightPrice || 0) : 0
  const extensionPrice = customFields.extensionPrice || 0
  // Assurance cochée sans prix saisi dans AC : le champ est absent (undefined)
  // et rendait tout le total NaN → AC refusait le PUT (422) et le webhook 500.
  const insurancePrice = (customFields.insurance && customFields.insurance !== 'Aucune Assurance') ? (+customFields.insuranceCommissionPrice || 0) : 0
  const alreadyPaid = customFields.alreadyPaid || 0
  // Supplément « +1 » de la réservation (server/utils/plusUn.js), pour le
  // groupe et non par voyageur. Illisible : on ne réécrit rien, sans quoi la
  // valeur perdrait un supplément encore dû.
  const supplementPlusUn = await plusUn.supplementDuDeal(dealId)
  if (supplementPlusUn === null) {
    console.error('[recalculatTotalValues] supplément « +1 » illisible, deal non mis à jour', { dealId })
    return
  }

  const value = (basePrice * nbTravelers)
    + indivRoomPrice * nbTravelers
    + flightPrice * nbTravelers
    + extensionPrice * nbTravelers
    + insurancePrice * nbTravelers
    - (promoValue * nbTravelers)
    - (promoChildren * nbChildren)
    - (promoEarlybird * nbTravelers)
    - (promoLastMinute * nbTravelers)
    + supplementPlusUn
  console.log('list values', basePrice, nbTravelers, indivRoomPrice, flightPrice, extensionPrice, insurancePrice, promoValue, promoChildren, promoEarlybird, promoLastMinute)
  console.log('======== totalValue:', value, '========')

  if (!Number.isFinite(value)) {
    // Un champ non numérique ne doit pas écraser la valeur du deal ni faire
    // échouer le webhook : on garde la valeur actuelle et on le trace.
    console.error('[recalculatTotalValues] valeur non numérique, deal non mis à jour', { dealId, basePrice, nbTravelers, nbChildren, indivRoomPrice, flightPrice, extensionPrice, insurancePrice })
    return
  }

  const restToPay = value - alreadyPaid

  // AC rend ses montants en texte : comparer des nombres, sinon la comparaison
  // est toujours vraie et chaque ouverture du checkout réécrivait le deal.
  const shouldUpdate = Number(customFields.restToPay) !== restToPay || Number(deal.value) !== value

  console.log('recalculatTotalValues summary', {
    dealId,
    dealValueBefore: deal.value,
    dealValueComputed: value,
    restToPayComputed: restToPay,
    restToPayPrevious: customFields.restToPay,
    alreadyPaid,
    basePricePerTraveler: basePrice,
    nbTravelers,
    nbChildren,
    includeFlight: customFields.includeFlight,
    flightPrice,
    indivRoom: customFields.indivRoom,
    indivRoomPrice,
    extensionPrice,
    insurance: customFields.insurance,
    insurancePrice,
    promoValue,
    promoChildren,
    promoEarlybird,
    promoLastMinute,
    supplementPlusUn,
    shouldUpdate,
  })

  if (shouldUpdate) {
    const formatedDeal = transformDealForAPI({
      value,
      restToPay,
      totalTravelPrice: value,
    })
    return await apiRequest(`/deals/${dealId}`, 'put', formatedDeal)
  }
}

// =================== GESTIONS DÉPARTS ===================

const createDepartureDeal = async ({ travelDate, travelTitle, stageId, contactId, totalValue = 0, totalNbTravelers = 0, linkBms = '', travelType = 'Voyage de Groupe' }) => {
  const departureFormatted = dayjs(travelDate.departure_date).format('DD/MM')
  const returnFormatted = dayjs(travelDate.return_date).format('DD/MM/YYYY')
  const title = `${travelTitle} | ${departureFormatted} - ${returnFormatted}`

  const dealPayload = {
    deal: {
      contact: String(contactId),
      currency: 'eur',
      group: '4',
      owner: '1',
      stage: String(stageId),
      title,
      value: totalValue,
      fields: reverseCustomFieldsMap(
        {
          departureDate: travelDate.departure_date,
          returnDate: travelDate.return_date,
          travelType,
          nbTravelers: totalNbTravelers,
          linkBms,
        },
        customFieldsMapDeal,
      ),
    },
  }

  const response = await apiRequest('/deals', 'post', dealPayload)
  return response.deal.id
}

const addContactToDeal = async (dealId, contactId) => {
  try {
    const response = await apiRequest(`/contactDeals`, 'post', {
      contactDeal: {
        deal: String(dealId),
        contact: String(contactId),
      },
    })
    return response
  }
  catch (err) {
    // 422 usually means the association already exists — safe to ignore
    if (err.response && err.response.status === 422) {
      console.log(`Contact ${contactId} already associated with deal ${dealId}`)
      return null
    }
    throw err
  }
}

const createMinimalDeal = async ({ email, firstname, lastname, phone, isoContact, title, stage, currency, owner, currentStep }) => {
  const t0 = Date.now()
  const contact = await upsertContact({
    contact: {
      email,
      ...(firstname && { firstName: firstname }),
      ...(lastname && { lastName: lastname }),
      ...(phone && { phone: `${phone}` }),
      fieldValues: [{ field: '22', value: isoContact || '' }],
    },
  })
  console.log(`[createMinimalDeal] upsertContact done contactId=${contact.id} +${Date.now() - t0}ms`)
  const depuis = new Date()
  try {
    const res = await apiRequest('/deals', 'post', {
      deal: {
        contact: contact.id,
        title,
        currency,
        stage,
        owner,
        value: '1',
        // Posé dès la création (et pas par l'enrich en arrière-plan) pour que la
        // colonne et l'étape AC ne puissent pas être écrasées après coup.
        ...(currentStep && { fields: reverseCustomFieldsMap({ currentStep }, customFieldsMapDeal) }),
      },
    })
    console.log(`[createMinimalDeal] POST /deals done dealId=${res.deal.id} +${Date.now() - t0}ms`)
    return res.deal.id
  }
  catch (err) {
    if (!acReessais.sansReponse(err)) throw err
    // AC a pu créer le deal sans répondre à temps : on le reprend plutôt que
    // d'échouer (le client recommencerait et laisserait un deal fantôme).
    for (let essai = 0; essai < 3; essai++) {
      await new Promise(r => setTimeout(r, 2000))
      const { deals } = await apiRequest(`/contacts/${contact.id}/deals`).catch(() => ({}))
      const deal = acReessais.dealCreeMalgreDelai(deals, { title, depuis })
      if (deal) {
        console.warn(`[createMinimalDeal] POST /deals sans réponse, deal repris dealId=${deal.id} +${Date.now() - t0}ms`)
        return deal.id
      }
    }
    throw err
  }
}

export default {
  // --- Utils ---
  estIntrouvable,
  handleCustomFields: deal => handleCustomFields(deal, customFieldsMapDeal), // A Checker
  handleContactCustomFields: contact => handleCustomFields(contact.fieldValues, customFieldsMapContact), // A Checker
  transformDealForAPI,
  // --- Clients ---
  getClientById, // OK
  getClientByEmail, // OK
  upsertContact, // OK
  upsertContactIntoSupabase,
  addTagToContact,
  addContactNote,
  // --- Deals ---
  getDealById, // OK
  getDealCustomFields, // OK
  getDealRawCustomFieldData,
  dealCustomFieldsMap: customFieldsMapDeal,
  getAllDeal, // OK
  retrieveOwner,
  createDeal, // OK
  createMinimalDeal,
  updateDeal,
  updateDealStatus,
  updateDealOwner,
  addNote,
  getDealNotes,
  recalculatTotalValues,
  deleteDeal,
  // --- Gestions Départs ---
  createDepartureDeal,
  addContactToDeal,
  // --- Notification ---
  sendSlackNotification, // OK
  optionNotification,
  getDealCustomFieldMeta,
  // --- Backfill helpers ---
  listContacts,
  listDeals,
  listStages,
  listPipelines,
  listUsers,
}
