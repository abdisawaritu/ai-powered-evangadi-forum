import { param, body } from "express-validator";
import { validationErrorHandler } from "../../../middleware/validation-handler.js";

export const getDocumentMetadataValidation = [
	param("documentId")
		.isInt({ min: 1 })
		.withMessage("documentId must be a positive integer"),
	validationErrorHandler,
];

/**
 * Validation schema for AI Query Grounded in RAG Document.
 * Ensures :documentId is a positive integer and query is a non-empty string.
 */
export const queryDocumentValidation = [
  param('documentId')
    .isInt({ min: 1 })
    .withMessage('documentId must be a positive integer')
    .toInt(),
  body('query')
    .trim()
    .notEmpty()
    .withMessage('Query is required')
    .isLength({ min: 1 })
    .withMessage('Query cannot be empty'),
  validationErrorHandler,
];
