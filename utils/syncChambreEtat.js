import Chambre from '../models/chambre.model.js';
import Reservation from '../models/reservation.model.js';

/**
 * Synchronise chambre.etat ('Occupée' / 'Libre') selon les réservations
 * actives à la date courante (date_debut <= now < date_fin).
 */
export const syncChambreEtat = async (chambreId, now = new Date()) => {
  if (!chambreId) return null;

  const activeReservation = await Reservation.findOne({
    chambre: chambreId,
    statut: { $ne: 'Annulée' },
    date_debut: { $lte: now },
    date_fin: { $gt: now },
  }).select('_id');

  const nouvelEtat = activeReservation ? 'Occupée' : 'Libre';

  return Chambre.findByIdAndUpdate(
    chambreId,
    { etat: nouvelEtat },
    { new: true }
  );
};

/**
 * Synchronise l'état de plusieurs chambres en parallèle.
 */
export const syncChambresEtat = async (chambreIds = [], now = new Date()) => {
  const uniqueIds = [...new Set(chambreIds.map((id) => String(id)).filter(Boolean))];
  if (uniqueIds.length === 0) return;

  await Promise.all(uniqueIds.map((id) => syncChambreEtat(id, now)));
};