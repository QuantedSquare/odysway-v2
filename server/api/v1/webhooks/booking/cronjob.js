import { defineEventHandler, getHeader, createError } from 'h3'
import axios from 'axios'

export default defineEventHandler(async (event) => {
  // Get all booked_dates with is_option == true and expiracy_date < today
  const cronSecret = process.env.CRON_SECRET
  const headerSecret = getHeader(event, 'x-cron-secret')
  if (!headerSecret || headerSecret !== cronSecret) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }
  console.log('Cronjob started')
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const { data, error } = await supabase
    .from('booked_dates')
    .select('*')
    .eq('deleted', false)
    .eq('is_option', true)
    .lt('expiracy_date', today.toISOString())

  if (error) {
    console.error(error)
    return
  }

  if (data && data.length > 0) {
    for (const row of data) {
      // Safety: if the deal is already paid in ActiveCampaign, preserve the row and remove the option flag.
      let customFields = null
      let deal = null
      let contact = null

      if (row.deal_id) {
        try {
          customFields = await activecampaign.getDealCustomFields(row.deal_id)
          const dealRes = await activecampaign.getDealById(row.deal_id)
          deal = dealRes?.deal
          if (deal?.contact) {
            const contactRes = await activecampaign.getClientById(deal.contact)
            contact = contactRes?.contact
          }
        }
        catch (err) {
          // Deal supprimé dans AC sans que le webhook « deal supprimé » soit
          // arrivé : la réservation restait active et ce 404 revenait chaque
          // nuit. Sans paiement enregistré sur la ligne, on applique ce que le
          // webhook aurait fait (soft delete, restaurable depuis la corbeille).
          if (activecampaign.estIntrouvable(err)) {
            if (row.transaction_id) {
              console.warn(`[cron] option expirée ${row.id} : deal ${row.deal_id} introuvable dans AC mais transaction ${row.transaction_id} enregistrée, ligne conservée`)
              continue
            }
            try {
              await dealSupprime.retirer(row.deal_id, { source: 'cron_option_expiree_deal_introuvable' })
              console.log(`[cron] option expirée ${row.id} : deal ${row.deal_id} introuvable dans AC, réservation supprimée (soft)`)
            }
            catch (removeErr) {
              console.error('[cron] retrait du deal introuvable échoué', row.deal_id, removeErr?.message || removeErr)
            }
            continue
          }
          // If we can't verify alreadyPaid, do not delete.
          console.error('Error fetching ActiveCampaign data for expired option', row.deal_id, err?.message || err)
          continue
        }

        const alreadyPaid = Number(customFields?.alreadyPaid || 0)
        if (alreadyPaid > 0) {
          const bookedPlaces = Number(+customFields?.nbTravelers || +row.booked_places || 0)
          const { error: updateBookedError } = await supabase
            .from('booked_dates')
            .update({ is_option: false, expiracy_date: null, booked_places: bookedPlaces })
            .eq('id', row.id)

          if (updateBookedError) {
            console.error('Error removing option on booked_date', row.id, updateBookedError)
            continue
          }

          const recompute = await booking.recomputeBookedSeatAndStatus(row.travel_date_id)
          if (recompute?.error) {
            console.error('Error recomputing travel_date', row.travel_date_id, recompute.error)
          }

          // We intentionally do NOT delete the row in this case.
          continue
        }
      }

      // Not paid (or no deal_id): convert to prospect (clear option, reset booked_places to 0).
      const { error: updateError } = await supabase
        .from('booked_dates')
        .update({ is_option: false, expiracy_date: null, booked_places: 0 })
        .eq('id', row.id)
      if (updateError) {
        console.error('Error converting expired option to prospect', row.id, updateError)
        continue
      }

      const recompute = await booking.recomputeBookedSeatAndStatus(row.travel_date_id)
      if (recompute?.error) {
        console.error('Error recomputing travel_date', row.travel_date_id, recompute.error)
      }

      // Choix d'Odysway (12/10/2026) : à l'expiration de l'option, le deal ne
      // change PAS de colonne. Les commerciaux le déplacent eux-mêmes selon leur
      // séquence de relance ; le passage automatique en « A recontacter »
      // (étape 22, RES-05, 25/09/2026) les obligeait à le redéplacer à la main.
      // Un déplacement vers l'étape 1 avait déjà été retiré le 10/11/2025.
      // Seuls l'étape du tunnel (« Option expirée ») et une note signalent les
      // places libérées, pour un prospect encore à « A posé une option » (27)
      // ou un inscrit en portage pas encore payé (87, 88 : son option ne change
      // pas son étape).
      if (row.deal_id && pipelines.optionASignaler(deal)) {
        try {
          await activecampaign.updateDeal(row.deal_id, { currentStep: 'Option expirée' })
          await activecampaign.addNote(row.deal_id, {
            note: { note: `Option expirée le ${String(row.expiracy_date).slice(0, 10).split('-').reverse().join('/')} : ${row.booked_places} place(s) libérée(s) sur la date. ${String(deal.group) === pipelines.PIPELINE.portage ? 'Inscrit' : 'Prospect'} à recontacter.` },
          })
        }
        catch (err) {
          console.error('Error flagging expired option on deal', row.deal_id, err?.message)
        }
      }

      // Slack notification for expired option removal (best-effort)
      if (row.deal_id) {
        try {
          if (!customFields) customFields = await activecampaign.getDealCustomFields(row.deal_id)
          if (!deal) {
            const dealRes = await activecampaign.getDealById(row.deal_id)
            deal = dealRes?.deal
          }
          if (!contact && deal?.contact) {
            const contactRes = await activecampaign.getClientById(deal.contact)
            contact = contactRes?.contact
          }

          axios({
            url: process.env.SLACK_URL_POSE_OPTION,
            method: 'post',
            data: {
              blocks: [
                {
                  type: 'section',
                  text: {
                    type: 'mrkdwn',
                    text: `:white_check_mark: <https://odysway90522.activehosted.com/app/deals/${row.deal_id}| Option Expirée-${deal?.title || customFields?.slug}-${contact?.firstName || ''}${contact?.lastName || ''}-pax ${customFields?.nbTravelers || ''}'>`,
                  },
                },
              ],
            },
          })
        }
        catch (err) {
          console.error('Error notifying slack for expired option', row.deal_id, err)
        }
      }
    }
  }

  if (data) {
    console.log('Expired options processed:', data.length)
  }
})
