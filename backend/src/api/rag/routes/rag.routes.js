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
