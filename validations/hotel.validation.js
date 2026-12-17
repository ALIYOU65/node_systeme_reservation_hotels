import joi from 'joi';

const objectIdPattern = /^[0-9a-fA-F]{24}$/;

const parseIntField = (value, helpers) => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    return Number(value.trim());
  }
  return helpers.error('alternatives.types');
};

const parseNumberField = (value, helpers) => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && /^\d+(\.\d{1,2})?$/.test(value.trim())) {
    return Number(value.trim());
  }
  return helpers.error('alternatives.types');
};

export default function hotelValidation(body, isUpdate = false) {
  const reqOrOpt = (rule) => (isUpdate ? rule.optional() : rule.required());

  const schema = joi.object({
    _id: joi.string().regex(objectIdPattern).optional().messages({
      'string.pattern.base':
        "L'ID de l'hôtel doit être un ObjectId MongoDB valide (24 caractères hexadécimaux).",
    }),
    nom: reqOrOpt(joi.string().trim().min(1)).messages({
      'any.required': 'Le nom est requis.',
      'string.empty': 'Le nom ne peut pas être vide.',
    }),
    adresse: reqOrOpt(joi.string().trim().min(1)).messages({
      'any.required': "L'adresse est requise.",
      'string.empty': "L'adresse ne peut pas être vide.",
    }),
    description: reqOrOpt(joi.string().trim().min(1)).messages({
      'any.required': 'La description est requise.',
      'string.empty': 'La description ne peut pas être vide.',
    }),
    etoiles: reqOrOpt(
      joi
        .alternatives()
        .try(
          joi.number().integer().min(1).max(5),
          joi.string().custom(parseIntField).min(1).max(5)
        )
    ).messages({
      'any.required': "Le nombre d'étoiles est requis.",
      'alternatives.types': "Le nombre d'étoiles doit être un entier entre 1 et 5.",
      'number.min': "Le nombre d'étoiles doit être entre 1 et 5.",
      'number.max': "Le nombre d'étoiles doit être entre 1 et 5.",
    }),
    prix: reqOrOpt(
      joi
        .alternatives()
        .try(joi.number().min(0), joi.string().custom(parseNumberField).min(0))
    ).messages({
      'any.required': 'Le prix est requis.',
      'alternatives.types': 'Le prix doit être un nombre ≥ 0.',
      'number.min': 'Le prix doit être un nombre ≥ 0.',
    }),
    personnel: joi.string().regex(objectIdPattern).optional().messages({
      'string.pattern.base':
        "L'ID du personnel doit être un ObjectId MongoDB valide (24 caractères hexadécimaux).",
    }),
    photos: joi.array().items(joi.string().regex(objectIdPattern)).optional().messages({
      'array.base': "photos doit être un array d'IDs.",
      'string.pattern.base': 'Chaque ID photo doit être un ObjectId valide.',
    }),
    chambres: joi.array().items(joi.string().regex(objectIdPattern)).optional().messages({
      'array.base': "chambres doit être un array d'IDs.",
      'string.pattern.base': 'Chaque ID chambre doit être un ObjectId valide.',
    }),
    avis: joi.array().items(joi.string().regex(objectIdPattern)).optional().messages({
      'array.base': "avis doit être un array d'IDs ObjectId.",
      'string.pattern.base': 'Chaque ID avis doit être un ObjectId valide.',
    }),
    validated: joi.boolean().optional().messages({
      'boolean.base': 'validated doit être un booléen.',
    }),
    rejected: joi.boolean().optional().messages({
      'boolean.base': 'rejected doit être un booléen.',
    }),
    validatedBy: isUpdate
      ? joi.string().regex(objectIdPattern).allow(null).optional().messages({
          'string.pattern.base':
            'validatedBy doit être un ObjectId MongoDB valide (24 caractères hexadécimaux).',
        })
      : joi.forbidden(),
    validatedAt: isUpdate
      ? joi.date().allow(null).optional().messages({
          'date.base': 'validatedAt doit être une date valide.',
        })
      : joi.forbidden(),
  });

  return {
    hotelCreate: schema.validate(body),
    hotelUpdate: schema.validate(body),
  };
}






// import joi from 'joi';

// export default function hotelValidation(body, isUpdate = false) {
//   const schema = joi.object({
//     _id: joi.string().regex(/^[0-9a-fA-F]{24}$/).optional().messages({
//       'string.pattern.base': 'L\'ID de l\'hôtel doit être un ObjectId MongoDB valide (24 caractères hexadécimaux).'
//     }),
//     nom: joi.string().required().messages({
//       'any.required': 'Le nom est requis.'
//     }),
//     adresse: joi.string().required().messages({
//       'any.required': 'L\'adresse est requise.'
//     }),
//     description: joi.string().required().messages({
//       'any.required': 'La description est requise.'
//     }),
//     etoiles: joi.alternatives().try(joi.number().integer().min(1).max(5), joi.string().valid().when('string', { is: joi.string().regex(/^\d+$/), then: joi.string().custom((value) => Number(value)) })) .required().messages({
//       'any.required': 'Le nombre d\'étoiles est requis.',
//       'alternatives.types': 'Le nombre d\'étoiles doit être un entier entre 1 et 5.'
//     }),
//     prix: joi.alternatives().try(joi.number().min(0), joi.string().valid().when('string', { is: joi.string().regex(/^\d+(\.\d{1,2})?$/), then: joi.string().custom((value) => Number(value)) })) .required().messages({
//       'any.required': 'Le prix est requis.',
//       'alternatives.types': 'Le prix doit être un nombre ≥ 0.'
//     }),
//     personnel: joi.string()
//       .regex(/^[0-9a-fA-F]{24}$/)
//       .optional() 
//       .messages({
//         'string.pattern.base': 'L\'ID du personnel doit être un ObjectId MongoDB valide (24 caractères hexadécimaux).'
//       }),
//     photos: joi.array().items(joi.string()).optional().messages({
//       'array.base': 'photos doit être un array d\'IDs.',
//       'any.required': 'Les photos sont optionnelles.'
//     }),
//     chambres: joi.array().items(joi.string()).optional().messages({
//       'array.base': 'chambres doit être un array d\'IDs.'
//     }),
//     avis: joi.array().items(joi.string().regex(/^[0-9a-fA-F]{24}$/)).optional().messages({
//       'array.base': 'avis doit être un array d\'IDs ObjectId.',
//       'string.pattern.base': 'Chaque ID avis doit être un ObjectId valide.'
//     }),
//     validated: joi.boolean().optional().messages({
//       'boolean.base': 'validated doit être un booléen.'
//     }),
//     validatedBy: isUpdate
//       ? joi.string().regex(/^[0-9a-fA-F]{24}$/).optional().messages({
//           'string.pattern.base': 'validatedBy doit être un ObjectId MongoDB valide (24 caractères hexadécimaux).'
//         })
//       : joi.forbidden(),  
//     validatedAt: isUpdate
//       ? joi.date().optional().messages({
//           'date.base': 'validatedAt doit être une date valide.'
//         })
//       : joi.forbidden(),  
//   });
//   return {
//     hotelCreate: schema.validate(body),
//     hotelUpdate: schema.validate(body),
//   };
// }




































