import { v2 as cloudinary } from 'cloudinary';
import dotenv from 'dotenv';

dotenv.config();

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

/**
 * Envoie un buffer mémoire (Multer memoryStorage) vers Cloudinary
 */
export const uploadBufferToCloudinary = (buffer, folder) => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
      },
      (error, result) => {
        if (error) return reject(error);
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
        });
      }
    );

    stream.end(buffer);
  });
};

/**
 * Supprime une ressource sur Cloudinary à partir de son public_id
 */
export const deleteFromCloudinary = async (publicId) => {
  if (!publicId) return;
  await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
};

/**
 * Extrait le public_id depuis une URL sécurisée Cloudinary si publicId n'est pas stocké en base
 * Exemple : https://res.cloudinary.com/<cloud>/image/upload/v123456/hotelbooking/chambres/abc.jpg
 * -> hotelbooking/chambres/abc
 */
export const extractPublicIdFromUrl = (url = '') => {
  try {
    const cleanUrl = url.split('?')[0];
    const uploadMarker = '/upload/';
    const index = cleanUrl.indexOf(uploadMarker);
    if (index === -1) return null;

    let afterUpload = cleanUrl.slice(index + uploadMarker.length);
    // Retire les paramètres éventuels de transformation avant /v123... ou le chemin
    const parts = afterUpload.split('/');
    // Supprime le segment de version s'il correspond à v123456
    if (parts.length > 0 && /^v\d+$/.test(parts[0])) {
      parts.shift();
    }
    const joined = parts.join('/');
    // Retire l'extension de fichier (.jpg, .png, .webp, etc.)
    return joined.replace(/\.[^/.]+$/, '');
  } catch {
    return null;
  }
};

export default cloudinary;
