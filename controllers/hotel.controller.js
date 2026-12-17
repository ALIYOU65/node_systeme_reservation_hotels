import Hotel from '../models/hotel.model.js';
import Photo from '../models/photo.model.js';
import Avis from '../models/avis.model.js';
import hotelValidation from '../validations/hotel.validation.js';
import { syncChambresEtat } from '../utils/syncChambreEtat.js';
import dotenv from 'dotenv';

dotenv.config();

// Créer un hôtel (avec validation + photos + personnel)
const createHotel = async (req, res) => {
  try {
    const { error } = hotelValidation(req.body, false).hotelCreate;
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    const { nom, adresse, description, etoiles, prix, photos, chambres } = req.body;

    const hotelDoc = new Hotel({
      nom,
      adresse,
      description,
      etoiles: Number(etoiles),
      prix: Number(prix),
      personnel: req.user.id,
      photos: Array.isArray(photos) ? photos : [],
      chambres: Array.isArray(chambres) ? chambres : [],
      validated: false,
      rejected: false,
    });

    const saved = await hotelDoc.save();

    const savedWithPhotos = await Hotel.findById(saved._id)
      .populate({
        path: 'photos',
        populate: { path: 'images', select: 'url' },
      })
      .populate({
        path: 'chambres',
        populate: {
          path: 'photos',
          populate: { path: 'images', select: 'url' },
        },
      });

    return res.status(201).json(savedWithPhotos);
  } catch (error) {
    console.error('Erreur createHotel:', error);
    return res.status(500).json({
      message: 'Erreur serveur',
      error: error.message,
    });
  }
};

// Lister tous les hôtels (avec chambres, photos et avis)
const getAllHotels = async (req, res) => {
  try {
    const initialHotels = await Hotel.find().select('chambres');
    const allRoomIds = initialHotels.flatMap((h) => h.chambres || []);
    await syncChambresEtat(allRoomIds);

    const hotels = await Hotel.find()
      .populate({
        path: 'photos',
        populate: { path: 'images', select: 'url' },
      })
      .populate({
        path: 'chambres',
        populate: {
          path: 'photos',
          populate: { path: 'images', select: 'url' },
        },
      })
      .populate('avis');

    return res.status(200).json(hotels);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

// Récupérer un hôtel par ID (avec photos, chambres, avis)
const getHotelById = async (req, res) => {
  try {
    console.log('Fetch hôtel ID :', req.params.hotelId);

    const existingHotel = await Hotel.findById(req.params.hotelId).select('chambres');
    if (!existingHotel) {
      console.log('Hôtel non trouvé pour ID :', req.params.hotelId);
      return res.status(404).json({ message: 'Hôtel non trouvé' });
    }

    await syncChambresEtat(existingHotel.chambres || []);

    const hotel = await Hotel.findById(req.params.hotelId)
      .populate({
        path: 'photos',
        populate: { path: 'images', select: 'url' },
      })
      .populate({
        path: 'chambres',
        populate: {
          path: 'photos',
          populate: { path: 'images', select: 'url' },
        },
      })
      .populate({
        path: 'avis',
        populate: {
          path: 'user',
          select: 'prenom nom',
        },
      });

    console.log('Hôtel trouvé :', hotel);
    return res.status(200).json(hotel);
  } catch (error) {
    console.error('Erreur getHotelById :', error);
    return res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

// Mise à jour d’un hôtel
const updateHotel = async (req, res) => {
  try {
    const { error } = hotelValidation(req.body, true).hotelUpdate;
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    const { hotelId } = req.params;
    const allowedFields = ['nom', 'adresse', 'description', 'etoiles', 'prix', 'photos', 'chambres'];
    const updateData = {};

    for (const key of allowedFields) {
      if (req.body[key] !== undefined) {
        if (key === 'etoiles') {
          updateData[key] = Number(req.body[key]);
        } else if (key === 'prix') {
          updateData[key] = Number(req.body[key]);
        } else {
          updateData[key] = req.body[key];
        }
      }
    }

    // Repasser en attente de re-validation si un personnel modifie l'hôtel
    updateData.validated = false;
    updateData.rejected = false;

    const updated = await Hotel.findByIdAndUpdate(hotelId, updateData, {
      new: true,
      runValidators: true,
    })
      .populate({
        path: 'photos',
        populate: { path: 'images', select: 'url' },
      })
      .populate({
        path: 'chambres',
        populate: {
          path: 'photos',
          populate: { path: 'images', select: 'url' },
        },
      });

    if (!updated) return res.status(404).json({ message: 'Hôtel non trouvé' });
    return res.status(200).json(updated);
  } catch (error) {
    console.error('Erreur updateHotel:', error);
    return res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

// Suppression d’un hôtel
const deleteHotel = async (req, res) => {
  try {
    const hotelId = req.params.hotelId;
    const hotel = await Hotel.findById(hotelId);

    if (!hotel) return res.status(404).json({ message: 'Hôtel non trouvé' });

    await Hotel.findByIdAndDelete(hotelId);

    return res.status(200).json({ message: 'Hôtel supprimé' });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

// Lier des blocs photo à un hôtel
const linkPhotoBlocksToHotel = async (req, res) => {
  try {
    const { photoBlockIds } = req.body;
    const hotelId = req.params.hotelId;

    const hotel = await Hotel.findById(hotelId);
    if (!hotel) return res.status(404).json({ message: 'Hôtel non trouvé' });

    const validBlocks = await Photo.find({ _id: { $in: photoBlockIds } });
    if (validBlocks.length !== photoBlockIds.length) {
      return res.status(400).json({ message: 'Certains blocs Photo n’existent pas' });
    }

    await Hotel.findByIdAndUpdate(hotelId, { $push: { photos: { $each: photoBlockIds } } });

    const hotelWithPhotos = await Hotel.findById(hotelId).populate({
      path: 'photos',
      populate: { path: 'images', select: 'url' },
    });

    res.status(200).json({
      message: `${photoBlockIds.length} bloc(s) Photo lié(s) à l'hôtel`,
      hotel: hotelWithPhotos,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Erreur serveur', error: error.message });
  }
};

// Validation d’un hôtel par un modérateur
const validateHotel = async (req, res) => {
  try {
    const { id } = req.params;

    const updated = await Hotel.findByIdAndUpdate(
      id,
      {
        $set: {
          validated: true,
          validatedBy: req.user.id,
          validatedAt: new Date(),
        },
      },
      { new: true, runValidators: true }
    )
      .populate('validatedBy', 'nom prenom')
      .populate({
        path: 'photos',
        populate: { path: 'images', select: 'url' },
      });

    if (!updated) return res.status(404).json({ message: 'Hôtel non trouvé après la mise à jour' });

    res.status(200).json({ message: 'Hôtel validé avec succès', hotel: updated });
  } catch (error) {
    console.error('Erreur validateHotel:', error);
    res.status(500).json({ message: 'Erreur lors de la validation', error: error.message });
  }
};

// Rejeter un hôtel par un modérateur 
const rejectHotel = async (req, res) => {
  try {
    const { id } = req.params;

    const updated = await Hotel.findByIdAndUpdate(
      id,
      {
        $set: {
          validated: false,
          rejected: true,
          validatedBy: req.user.id,
          validatedAt: new Date(),
        },
      },
      { new: true, runValidators: true }
    )
      .populate('validatedBy', 'nom prenom')
      .populate({
        path: 'photos',
        populate: { path: 'images', select: 'url' },
      });

    if (!updated) {
      return res.status(404).json({ message: 'Hôtel non trouvé après la mise à jour' });
    }

    return res.status(200).json({ message: 'Hôtel refusé avec succès', hotel: updated });
  } catch (error) {
    console.error('Erreur rejectHotel:', error);
    return res.status(500).json({ message: 'Erreur lors du refus', error: error.message });
  }
};

const addAvisToHotel = async (req, res) => {
  try {
    const { id: hotelId } = req.params;
    const { note, commentaire } = req.body;

    console.log('req.user dans addAvisToHotel :', req.user);

    if (!req.user || !req.user.id) {
      return res.status(401).json({ message: 'Utilisateur non authentifié' });
    }

    if (!note || !commentaire?.trim()) {
      return res.status(400).json({ message: 'Note et commentaire requis' });
    }

    const nouvelAvis = new Avis({
      hotel: hotelId,
      user: req.user.id,
      note: Number(note),
      commentaire: commentaire.trim(),
      status: 'pending',
    });

    await nouvelAvis.save();

    await Hotel.findByIdAndUpdate(hotelId, {
      $push: { avis: nouvelAvis._id },
    });

    res.status(201).json({
      message: 'Avis envoyé ! En attente de modération.',
      avis: nouvelAvis,
    });
  } catch (err) {
    console.error('Erreur ajout avis :', err);
    res.status(500).json({
      message: "Erreur lors de l'ajout de l'avis",
      error: err.message,
    });
  }
};

// Récupérer les avis d’un hôtel
const getAvisByHotelId = async (req, res) => {
  try {
    const { id } = req.params;
    const hotel = await Hotel.findById(id).populate({
      path: 'avis',
      populate: { path: 'user', select: 'nom prenom' },
      match: { status: 'approved' },
    });

    if (!hotel) return res.status(404).json({ message: 'Hôtel non trouvé' });

    const avisList = hotel.avis || [];
    console.log(`[DEBUG] ${avisList.length} avis pour hôtel ${id}`);
    res.status(200).json(avisList);
  } catch (error) {
    console.error('[ERREUR] getAvisByHotelId :', error.message);
    res.status(500).json({ message: 'Erreur liste avis', error: error.message });
  }
};

// Récupérer les hôtels d’un personnel connecté
const getMyHotels = async (req, res) => {
  try {
    if (req.user.role !== 'PERSONNEL') {
      return res.status(403).json({ message: 'Accès refusé - rôle PERSONNEL requis' });
    }

    const initialHotels = await Hotel.find({ personnel: req.user.id }).select('chambres');
    const allRoomIds = initialHotels.flatMap((h) => h.chambres || []);
    await syncChambresEtat(allRoomIds);

    const hotels = await Hotel.find({ personnel: req.user.id })
      .populate({
        path: 'photos',
        populate: { path: 'images', select: 'url' },
      })
      .populate({
        path: 'chambres',
        populate: {
          path: 'photos',
          populate: { path: 'images', select: 'url' },
        },
      })
      .populate('avis')
      .sort({ createdAt: -1 });

    res.json(hotels);
  } catch (error) {
    console.error('Erreur getMyHotels :', error);
    res.status(500).json({ message: 'Erreur chargement hôtels', error: error.message });
  }
};

// Approuver un avis par un modérateur
const approveAvis = async (req, res) => {
  try {
    const { id } = req.params;
    const avis = await Avis.findByIdAndUpdate(id, { status: 'approved' }, { new: true }).select(
      '-__v'
    );

    if (!avis) {
      return res.status(404).json({ message: 'Avis non trouvé' });
    }

    console.log(`[DEBUG] Avis ${id} approuvé par ${req.user.id}`);

    res.status(200).json({
      message: 'Avis approuvé avec succès',
      avis: avis,
    });
  } catch (error) {
    console.error('Erreur approve avis:', error);
    res.status(500).json({
      message: "Erreur serveur lors de l'approbation",
      error: error.message,
    });
  }
};

// Rejeter un avis par un modérateur
const rejectAvis = async (req, res) => {
  try {
    const { id } = req.params;
    const avis = await Avis.findByIdAndUpdate(id, { status: 'rejected' }, { new: true }).select(
      '-__v'
    );

    if (!avis) {
      return res.status(404).json({ message: 'Avis non trouvé' });
    }

    console.log(`[DEBUG] Avis ${id} rejeté par ${req.user.id}`);

    res.status(200).json({
      message: 'Avis rejeté avec succès',
      avis: avis,
    });
  } catch (error) {
    console.error('Erreur reject avis:', error);
    res.status(500).json({ message: 'Erreur serveur lors du rejet', error: error.message });
  }
};

// Récupérer tous les avis en attente de modération
const getPendingAvis = async (req, res) => {
  try {
    console.log('[MODERATION] Récupération des avis pending...');
    const avis = await Avis.find({ status: 'pending' })
      .populate('hotel', 'nom')
      .populate('user', 'prenom nom email')
      .sort({ createdAt: -1 });

    console.log(`[MODERATION] ${avis.length} avis en attente trouvés`);
    res.status(200).json(avis);
  } catch (error) {
    console.error('Erreur getPendingAvis:', error);
    res.status(500).json({ message: 'Erreur serveur lors de la récupération des avis' });
  }
};

export {
  createHotel,
  getAllHotels,
  getHotelById,
  updateHotel,
  deleteHotel,
  linkPhotoBlocksToHotel,
  validateHotel,
  rejectHotel,
  addAvisToHotel,
  getAvisByHotelId,
  getMyHotels,
  approveAvis,
  rejectAvis,
  getPendingAvis,
};


























