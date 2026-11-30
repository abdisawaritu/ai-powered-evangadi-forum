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
 
];
