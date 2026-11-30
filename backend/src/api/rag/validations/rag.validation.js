import { body, param, query } from 'express-validator';
import { validationErrorHandler } from '../../../middleware/validation-handler.js';

// MySQL INT upper bound (documents.document_id is INT).
const MAX_DOCUMENT_ID = 2147483647;

// Fresh chain per route (chains are not shared between routes).
const documentIdParam = () =>
  param('documentId')
    .isInt({ min: 1, max: MAX_DOCUMENT_ID })
    .withMessage('documentId must be a positive integer')
    .toInt();

export const documentIdParamValidation = [
  documentIdParam(),
  validationErrorHandler,
];

// GET /api/rag/documents/:documentId/search?query=...&k=...
export const searchInDocumentValidation = [
  documentIdParam(),
  query('query')
    .isString()
    .withMessage('query must be a string')
    .bail()
    .trim()
    .notEmpty()
    .withMessage('query is required')
    .bail()
    .isLength({ max: 2000 })
    .withMessage('query must be at most 2000 characters'),
  query('k')
    .optional()
    .isInt({ min: 1, max: 20 })
    .withMessage('k must be between 1 and 20')
    .toInt(),
  validationErrorHandler,
];

// POST /api/rag/documents/:documentId/query  { "query": "..." }
export const queryDocumentBodyValidation = [
  documentIdParam(),
  body('query')
    .isString()
    .withMessage('query must be a string')
    .bail()
    .trim()
    .notEmpty()
    .withMessage('query is required')
    .bail()
    .isLength({ max: 2000 })
    .withMessage('query must be at most 2000 characters'),
  validationErrorHandler,
];

// Aliases for backwards compatibility
export const queryDocumentValidation = queryDocumentBodyValidation;
export const getDocumentMetadataValidation = documentIdParamValidation;
