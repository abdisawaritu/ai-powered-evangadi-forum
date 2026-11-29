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