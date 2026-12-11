import Reservation from '../models/reservation.model.js';
import User from '../models/user.model.js';
import Chambre from '../models/chambre.model.js';
import reservationValidation from '../validations/reservation.validation.js';
import { syncChambreEtat } from '../utils/syncChambreEtat.js';
import dotenv from 'dotenv';
import Stripe from 'stripe';

dotenv.config();

const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

// Helper : vérifie s'il existe un chevauchement de dates sur une chambre
const hasDateOverlap = async (chambreId, dateDebut, dateFin, excludeReservationId = null) => {
  const debut = new Date(dateDebut);
  const fin = new Date(dateFin);

  const filter = {
    chambre: chambreId,
    statut: { $ne: 'Annulée' },
    date_debut: { $lt: fin },
    date_fin: { $gt: debut },
  };

  if (excludeReservationId) {
    filter._id = { $ne: excludeReservationId };
  }

  return Reservation.findOne(filter);
};

// Création d'une réservation (POST /reservations – Vérif disponibilité par dates)
const createReservation = async (req, res) => {
  try {
    const { error } = reservationValidation(req.body, false).reservationCreate;
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    const { date_debut, date_fin, chambre: chambreId } = req.body;
    const clientId = req.user?.id || req.body.client;

    const debut = new Date(date_debut);
    const fin = new Date(date_fin);

    if (Number.isNaN(debut.getTime()) || Number.isNaN(fin.getTime()) || fin <= debut) {
      return res.status(400).json({ message: 'Dates de séjour invalides.' });
    }

    const client = await User.findById(clientId);
    if (!client || client.role !== 'CLIENT') {
      return res.status(404).json({ message: 'Client non trouvé ou non autorisé' });
    }

    const chambre = await Chambre.findById(chambreId).populate('hotel');
    if (!chambre) {
      return res.status(404).json({ message: 'Chambre non trouvée' });
    }

    const overlapping = await hasDateOverlap(chambreId, debut, fin);
    if (overlapping) {
      return res.status(400).json({ message: 'Chambre non disponible pour ces dates' });
    }

    const reservationDoc = new Reservation({
      date_debut: debut,
      date_fin: fin,
      statut: 'En attente',
      client: clientId,
      chambre: chambreId,
    });

    const saved = await reservationDoc.save();

    await User.findByIdAndUpdate(clientId, { $addToSet: { reservations: saved._id } });
    await Chambre.findByIdAndUpdate(chambreId, { $addToSet: { reservations: saved._id } });

    // Met à jour chambre.etat selon si le séjour est actif dès aujourd'hui
    await syncChambreEtat(chambreId);

    const savedWithDetails = await Reservation.findById(saved._id)
      .populate('client', 'nom prenom email')
      .populate({ path: 'chambre', populate: { path: 'hotel', select: 'nom adresse' } });

    return res.status(201).json(savedWithDetails);
  } catch (error) {
    console.error('[DEBUG CREATE] Erreur complète:', error);
    return res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

// Liste toutes les réservations (GET /reservations/all – Filtre auto pour CLIENT)
const getAllReservations = async (req, res) => {
  try {
    const { clientId: queryClientId, statut } = req.query;
    const query = {};

    if (req.user.role === 'CLIENT') {
      query.client = req.user.id;
    } else if (req.user.role === 'PERSONNEL' && queryClientId) {
      query.client = queryClientId;
    }

    if (statut) query.statut = statut;

    const reservations = await Reservation.find(query)
      .populate('client', 'nom prenom email')
      .populate({ path: 'chambre', populate: { path: 'hotel', select: 'nom adresse' } })
      .populate('personnel', 'nom prenom role')
      .sort({ createdAt: -1 });

    return res.status(200).json(reservations);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

// Récupère une réservation par ID (GET /reservations/:reservationId)
const getReservationById = async (req, res) => {
  try {
    const reservation = await Reservation.findById(req.params.reservationId)
      .populate('client', 'nom prenom email')
      .populate({ path: 'chambre', populate: { path: 'hotel', select: 'nom adresse' } })
      .populate('personnel', 'nom prenom');

    if (!reservation) return res.status(404).json({ message: 'Réservation non trouvée' });
    return res.status(200).json(reservation);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

// Mise à jour d'une réservation (PUT /reservations/:reservationId)
const updateReservation = async (req, res) => {
  try {
    const { error } = reservationValidation(req.body, true).reservationUpdate;
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    const reservationId = req.params.reservationId;
    const existing = await Reservation.findById(reservationId);
    if (!existing) return res.status(404).json({ message: 'Réservation non trouvée' });

    const nextDebut = req.body.date_debut ? new Date(req.body.date_debut) : existing.date_debut;
    const nextFin = req.body.date_fin ? new Date(req.body.date_fin) : existing.date_fin;
    const nextChambre = req.body.chambre || existing.chambre;
    const nextStatut = req.body.statut || existing.statut;

    if (nextStatut !== 'Annulée') {
      const overlapping = await hasDateOverlap(nextChambre, nextDebut, nextFin, reservationId);
      if (overlapping) {
        return res.status(400).json({ message: 'Chambre non disponible pour ces dates' });
      }
    }

    const updateData = { ...req.body };
    if (updateData.personnel) {
      const personnel = await User.findById(updateData.personnel);
      if (!personnel || personnel.role !== 'PERSONNEL') {
        return res.status(403).json({ message: 'Personnel non autorisé' });
      }
    }

    const updated = await Reservation.findByIdAndUpdate(reservationId, updateData, { new: true })
      .populate('client', 'nom prenom email')
      .populate({ path: 'chambre', populate: { path: 'hotel', select: 'nom adresse' } })
      .populate('personnel', 'nom prenom');

    await syncChambreEtat(existing.chambre);
    if (String(nextChambre) !== String(existing.chambre)) {
      await syncChambreEtat(nextChambre);
    }

    return res.status(200).json(updated);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

const createPaymentSessionDirect = async (req, res) => {
  try {
    const { amount, reservationId, urlSuccess, urlCancel } = req.body;

    const reservation = await Reservation.findById(reservationId);
    if (!reservation) {
      return res.status(404).json({ message: 'Réservation non trouvée' });
    }

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'eur',
            product_data: { name: 'Réservation chambre' },
            unit_amount: Math.round(Number(amount) * 100),
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      success_url: urlSuccess,
      cancel_url: urlCancel,
      metadata: { reservationId: reservationId.toString() },
    });

    reservation.paiement = reservation.paiement || {};
    reservation.paiement.stripeSessionId = session.id;
    if (session.payment_intent) {
      reservation.paiement.paymentIntentId = session.payment_intent;
    }

    await reservation.save();

    return res.status(200).json({ url: session.url });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Erreur Serveur' });
  }
};

// CONFIRMER LE PAIEMENT
const confirmReservation = async (req, res) => {
  try {
    const { paymentIntentId, reservationId } = req.body;

    const reservation = await Reservation.findById(reservationId);
    if (!reservation) {
      return res.status(404).json({ message: 'Réservation non trouvée.' });
    }

    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

    reservation.paiement = reservation.paiement || {};
    reservation.paiement.status = paymentIntent.status;
    reservation.paiement.paymentIntentId = paymentIntent.id;

    if (paymentIntent.status === 'succeeded') {
      reservation.statut = 'Payée';
      reservation.paiement.paidAt = reservation.paiement.paidAt || new Date();
    }

    await reservation.save();
    await syncChambreEtat(reservation.chambre);

    return res.status(200).json({
      message: 'Réservation mise à jour avec succès',
      reservation,
    });
  } catch (error) {
    console.error('Erreur confirmation paiement :', error);
    return res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// Suppression d'une réservation (DELETE /reservations/:reservationId – Seulement si en attente)
const deleteReservation = async (req, res) => {
  try {
    const reservationId = req.params.reservationId;
    const reservation = await Reservation.findById(reservationId);
    if (!reservation) return res.status(404).json({ message: 'Réservation non trouvée' });

    if (reservation.statut !== 'En attente') {
      return res.status(400).json({ message: "Impossible d'annuler une réservation confirmée" });
    }

    const chambreId = reservation.chambre;

    await User.findByIdAndUpdate(reservation.client, { $pull: { reservations: reservationId } });
    await Chambre.findByIdAndUpdate(chambreId, { $pull: { reservations: reservationId } });
    await Reservation.findByIdAndDelete(reservationId);

    await syncChambreEtat(chambreId);

    return res.status(200).json({ message: 'Réservation annulée' });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

// Vérif disponibilité publique (POST /reservations/:hotelId/disponibilites)
const checkDisponibilite = async (req, res) => {
  try {
    const { chambreId, dateDebut, dateFin } = req.body;
    if (!chambreId || !dateDebut || !dateFin) {
      return res.status(400).json({ message: 'ChambreId, dateDebut et dateFin requis.', disponible: false });
    }

    const debut = new Date(dateDebut);
    const fin = new Date(dateFin);

    if (Number.isNaN(debut.getTime()) || Number.isNaN(fin.getTime()) || fin <= debut) {
      return res.status(400).json({ message: 'Date de départ doit être après arrivée.', disponible: false });
    }

    const chambre = await Chambre.findById(chambreId);
    if (!chambre) {
      return res.status(404).json({ message: 'Chambre non trouvée.', disponible: false });
    }

    const overlapping = await hasDateOverlap(chambreId, debut, fin);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const disponible = !overlapping && debut >= todayStart;

    return res.json({
      disponible,
      message: disponible ? 'Libre pour ces dates' : 'Occupée ou dates invalides',
    });
  } catch (error) {
    console.error('Erreur check dispo:', error);
    return res.status(500).json({ message: 'Erreur serveur.', disponible: false });
  }
};

// Liste des réservations du client connecté
const getUserReservations = async (req, res) => {
  try {
    const userId = req.user.id;
    const reservations = await Reservation.find({ client: userId })
      .populate({
        path: 'chambre',
        select: 'type_chambre prix_nuit etat description',
        populate: { path: 'hotel', select: 'nom adresse etoiles prix' },
      })
      .populate('client', 'nom prenom email')
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({ reservations, count: reservations.length });
  } catch (error) {
    console.error('[ERREUR] getUserReservations:', error.message);
    return res.status(500).json({ error: 'Erreur chargement réservations' });
  }
};

export {
  createReservation,
  getAllReservations,
  getReservationById,
  updateReservation,
  createPaymentSessionDirect,
  deleteReservation,
  confirmReservation,
  checkDisponibilite,
  getUserReservations,
};





