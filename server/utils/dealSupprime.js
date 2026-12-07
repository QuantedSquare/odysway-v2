// Un deal supprimé dans ActiveCampaign : sa réservation et sa ligne miroir sont
// supprimées (soft) et les places de la date recomptées.
//
// Deux chemins y mènent : le webhook « deal supprimé » d'AC, et le constat d'un
// 404 sur le deal quand ce webhook n'est jamais arrivé (le cron des options
// expirées). Sans ce second chemin, une réservation orpheline relançait chaque
// nuit les mêmes 404 (constat du 07/12/2026 : 16 deals dans ce cas).
//
// Tout reste restaurable depuis la corbeille du BMS (soft delete).

const AC_USER = { email: 'activecampaign' }

/**
 * @param {number|string} dealId
 * @param {object} [opts]
 * @param {object} [opts.user]    { email } pour la piste d'audit
 * @param {string} [opts.source]  origine notée dans le journal de la date
 * @returns {Promise<{ bookedId: string|null, travelDateId: string|null }>}
 */
const retirer = async (dealId, { user = AC_USER, source = 'ac_deal_deleted' } = {}) => {
  const resultat = { bookedId: null, travelDateId: null }

  const bookedRow = await booking.retrieveBookedDateByDealId(dealId)
  if (bookedRow) {
    const travelDateId = bookedRow.travel_date_id
    resultat.bookedId = bookedRow.id
    resultat.travelDateId = travelDateId
    try {
      await booking.softDeleteBookedDateByDealId(dealId, {
        user,
        reason: softDelete.REASONS.AC_DEAL_DELETED,
      })
      await booking.recomputeBookedSeatAndStatus(travelDateId)
      await departures.cleanupDepartureDealIfEmpty(travelDateId)
      await logDateActivity(travelDateId, user, 'deal_removed', {
        deal_id: dealId, booked_id: bookedRow.id, source,
      })
    }
    catch (err) {
      console.error('Error soft-deleting booking rows for deleted deal:', dealId, err?.message || err)
    }
  }

  // Soft delete de la ligne miroir : le hard delete trouait l'historique des
  // dashboards de reporting.
  const removed = await softDelete.remove('activecampaign_deals', q => q.eq('id', dealId), {
    user,
    reason: softDelete.REASONS.AC_DEAL_DELETED,
  })
  if (removed.error) {
    throw new Error(`Soft delete du miroir échoué pour le deal ${dealId}: ${removed.error.message || removed.error}`)
  }

  return resultat
}

export default {
  retirer,
}
