import express from "express";
import { authenticateUser } from "../../../middleware/authentication.js";
import { createDocumentMulterErrorHandler } from "../rag.upload.config.js";
import {
  createDocumentController,
  listDocumentsController,
  getDocumentMetadataController,
  searchDocumentController,
  queryDocumentController,
} from "../controller/rag.controller.js";
import {
  getDocumentMetadataValidation,
  queryDocumentValidation,
} from "../validations/rag.validation.js";
import { searchDocumentValidations } from "../validations/rag.validations.js";
import { validationErrorHandler } from "../../../middleware/validation-handler.js";

const router = express.Router();

// Upload document
router.post(
  "/documents",
  authenticateUser,
  createDocumentMulterErrorHandler,
  createDocumentController,
);

// List user documents
router.get("/documents", authenticateUser, listDocumentsController);

// Get document metadata
router.get(
  "/documents/:documentId/metadata",
  authenticateUser,
  getDocumentMetadataValidation,
  getDocumentMetadataController,
);

// Search within document
router.get(
  "/documents/:documentID/search",
  authenticateUser,
  searchDocumentValidations,
  validationErrorHandler,
  searchDocumentController,
);

// AI Query Grounded in RAG Document
router.post(
  "/documents/:documentId/query",
  authenticateUser,
  queryDocumentValidation,
  queryDocumentController,
);

export default router;
