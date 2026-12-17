import mongoose from 'mongoose';
import Chambre from '../models/chambre.model.js';
import Hotel from '../models/hotel.model.js';
import ChambrePhoto from '../models/chambrePhoto.model.js';
import chambreValidation from '../validations/chambre.validation.js';
import { syncChambreEtat, syncChambresEtat } from '../utils/syncChambreEtat.js';
import dotenv from 'dotenv';
dotenv.config();

// Création d'une chambre (POST /chambres – Associe à un hôtel)
const createChambre = async (req, res) => {
  try {
    const { error } = chambreValidation(req.body, false).chambreCreate;
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    const hotel = await Hotel.findById(req.body.hotel);
    if (!hotel) {
      return res.status(404).json({ message: 'Hôtel non trouvé' });
    }

    const chambreDoc = new Chambre({
      type_chambre: req.body.type_chambre,
      capacite: Number(req.body.capacite),
      prix_nuit: Number(req.body.prix_nuit),
      etat: req.body.etat || 'Libre',
      description: req.body.description,
      hotel: req.body.hotel,
      photos: Array.isArray(req.body.photos) ? req.body.photos : [],
      reservations: req.body.reservations || [],
    });

    const saved = await chambreDoc.save();

    const savedWithHotel = await Chambre.findById(saved._id)
      .populate('hotel', 'nom adresse')
      .populate({
        path: 'photos',
        populate: { path: 'images', select: 'url' },
      })
      .populate({
        path: 'reservations',
        model: 'Reservation',
      });

    await Hotel.findByIdAndUpdate(req.body.hotel, { $push: { chambres: saved._id } });

    return res.status(201).json(savedWithHotel);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

const getMyChambres = async (req, res) => {
  try {
    const userId = req.user.id;
    console.log('🔍 getMyChambres - ID extrait:', userId);

    if (!userId) {
      console.error('❌ getMyChambres - Pas de userId (auth fail)');
      return res.status(401).json({ message: 'Utilisateur non authentifié' });
    }

    const hotelsPersonnel = await Hotel.find({
      personnel: new mongoose.Types.ObjectId(userId),
    }).select('_id nom');

    if (hotelsPersonnel.length === 0) {
      console.log("🔍 Pas d'hôtels pour ce personnel – Return []");
      return res.status(200).json([]);
    }

    const hotelIds = hotelsPersonnel.map((h) => h._id);
    const { hotelId } = req.query;
    let query = { hotel: { $in: hotelIds } };

    if (hotelId) {
      const validHotelId = new mongoose.Types.ObjectId(hotelId);
      if (!hotelIds.some((id) => id.equals(validHotelId))) {
        console.log('🔍 hotelId non autorisé:', hotelId);
        return res.status(403).json({ message: 'Hôtel non autorisé pour ce personnel' });
      }
      query = { hotel: validHotelId };
    }

    const initialChambres = await Chambre.find(query).select('_id');
    await syncChambresEtat(initialChambres.map((c) => c._id));

    const chambres = await Chambre.find(query)
      .populate('hotel', 'nom adresse')
      .populate({
        path: 'photos',
        populate: { path: 'images', select: 'url' },
      })
      .sort({ createdAt: -1 });

    console.log('🔍 Chambres trouvées:', chambres.length);

    return res.status(200).json(chambres);
  } catch (error) {
    console.error('❌ Erreur getMyChambres:', error.message);
    return res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

// Récupère une chambre par ID (GET /chambres/:chambreId)
const getChambreById = async (req, res) => {
  try {
    const { chambreId } = req.params;
    console.log('Fetch chambre ID :', chambreId);

    const existing = await Chambre.findById(chambreId).select('_id');
    if (!existing) return res.status(404).json({ message: 'Chambre non trouvée' });

    await syncChambreEtat(chambreId);

    const chambre = await Chambre.findById(chambreId)
      .populate('hotel', 'nom adresse')
      .populate({
        path: 'photos',
        populate: { path: 'images', select: 'url' },
      });

    console.log('Chambre trouvée avec photos :', chambre);
    return res.status(200).json(chambre);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

// Mise à jour d'une chambre (PUT /chambres/:chambreId)
const updateChambre = async (req, res) => {
  try {
    const { error } = chambreValidation(req.body, true).chambreUpdate;
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    const { chambreId } = req.params;
    const allowedFields = [
      'type_chambre',
      'capacite',
      'prix_nuit',
      'etat',
      'description',
      'hotel',
      'photos',
    ];
    const updateData = {};

    for (const key of allowedFields) {
      if (req.body[key] !== undefined) {
        if (key === 'capacite' || key === 'prix_nuit') {
          updateData[key] = Number(req.body[key]);
        } else {
          updateData[key] = req.body[key];
        }
      }
    }

    if (updateData.hotel) {
      const hotel = await Hotel.findById(updateData.hotel);
      if (!hotel) {
        return res.status(404).json({ message: 'Hôtel non trouvé' });
      }
    }

    const updated = await Chambre.findByIdAndUpdate(chambreId, updateData, {
      new: true,
      runValidators: true,
    })
      .populate('hotel', 'nom adresse')
      .populate({
        path: 'photos',
        populate: { path: 'images', select: 'url' },
      });

    if (!updated) return res.status(404).json({ message: 'Chambre non trouvée' });
    return res.status(200).json(updated);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

// Suppression d'une chambre (DELETE /chambres/:chambreId)
const deleteChambre = async (req, res) => {
  try {
    const chambreId = req.params.chambreId;
    const chambre = await Chambre.findById(chambreId);
    if (!chambre) return res.status(404).json({ message: 'Chambre non trouvée' });

    await Hotel.findByIdAndUpdate(chambre.hotel, { $pull: { chambres: chambreId } });
    await Chambre.findByIdAndDelete(chambreId);
    return res.status(200).json({ message: 'Chambre supprimée' });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

// Lien blocs ChambrePhoto à chambre (PUT /chambres/:chambreId/link-blocks)
const linkPhotoBlocksToChambre = async (req, res) => {
  try {
    const { photoBlockIds } = req.body;
    const chambreId = req.params.chambreId;
    const chambre = await Chambre.findById(chambreId);
    if (!chambre) return res.status(404).json({ message: 'Chambre non trouvée' });

    const validBlocks = await ChambrePhoto.find({ _id: { $in: photoBlockIds } });
    if (validBlocks.length !== photoBlockIds.length) {
      return res.status(400).json({ message: "Certains blocs ChambrePhoto n'existent pas" });
    }

    await Chambre.findByIdAndUpdate(chambreId, { $push: { photos: { $each: photoBlockIds } } });

    const chambreWithPhotos = await Chambre.findById(chambreId)
      .populate({
        path: 'photos',
        populate: { path: 'images', select: 'url' },
      })
      .populate('hotel', 'nom adresse');

    res.status(200).json({
      message: `${photoBlockIds.length} bloc(s) ChambrePhoto lié(s) à la chambre`,
      chambre: chambreWithPhotos,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

export {
  createChambre,
  getMyChambres,
  getChambreById,
  updateChambre,
  deleteChambre,
  linkPhotoBlocksToChambre,
};



































































































