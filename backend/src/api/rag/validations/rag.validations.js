// validating the the given document ID is a valid positive integer, the search query is a non empty string and set a limit
import{param, query} from 'express-validator';

// convert documentID into a number from a string and make sure it is a number
// document ID, q, limit
export const searchDocumentValidations = [
//ensuring our documnet ID is a positive integer and convert it from string to number
    param('documentID').trim().isInt({min:1}).withMessage('please insert a positive documentID').toInt(),

    //Ensure search text is present, non empty and within bounded length
    query('q').trim().notEmpty().withMessage('Search query(q) is required').isString().withMessage('Search query must be a string').isLength({max:600}).withMessage('The search query must not exceed 600 characters.'),

    query('limit').optional().trim().isInt({min:1, max : 20}).withMessage('limit must be an integer between 1 and 20').toInt(),
]

// delete rag document
import { validationErrorHandler } from "../../../middleware/validation-handler.js";

const documentIdParamValidation = [
  param("documentId")
    .isInt({ min: 1 })
    .withMessage("documentId must be a positive integer"),
  validationErrorHandler,
];

export const getDocumentMetadataValidation = documentIdParamValidation;
export const deleteDocumentValidation = documentIdParamValidation;