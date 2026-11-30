// entry point of the semantic search
import { Router } from "express";
import { searchDocumentController } from '../controller/rag.controller.js';
import { searchDocumentValidation } from '../validations/rag.validation.js';
import { validationHandler } from '../../../middleware/validation-handler.js';

// import { authenticateUser } from '../../../middleware/authentication.js';

const router = Router();

// GET /api/rag/documents/:documentId/search?q=...&limit=...
router.get(
  '/documents/:documentId/search',
  // authenticateUser,
  searchDocumentValidation,
  validationHandler,
  searchDocumentController
);

export default router;
import express from "express";
import { authenticateUser } from "../../../middleware/authentication.js";
import { createDocumentMulterErrorHandler } from "../rag.upload.config.js";
import { createDocumentController, listDocumentsController } from "../controller/rag.controller.js";
import {
  createDocumentController,
  getDocumentMetadataController,
} from "../controller/rag.controller.js";
import { getDocumentMetadataValidation } from "../validations/rag.validation.js";

const router = express.Router();

router.post(
  "/documents",
  authenticateUser,
  createDocumentMulterErrorHandler,
  createDocumentController,
);


router.get("/documents",authenticateUser,listDocumentsController)
router.get(
  "/documents/:documentId/metadata",
  authenticateUser,
  getDocumentMetadataValidation,
  getDocumentMetadataController,
);

export default router;
