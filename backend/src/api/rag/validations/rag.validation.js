import { param } from "express-validator";
import { validationErrorHandler } from "../../../middleware/validation-handler.js";

export const getDocumentMetadataValidation = [
	param("documentId")
		.isInt({ min: 1 })
		.withMessage("documentId must be a positive integer"),
	validationErrorHandler,
];
