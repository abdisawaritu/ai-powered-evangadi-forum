import express from "express";
import { authenticateUser } from "../../../middleware/authentication.js";
import { createDocumentMulterErrorHandler } from "../rag.upload.config.js";
import { createDocumentController, listDocumentsController } from "../controller/rag.controller.js";

const router = express.Router();

router.post(
  "/documents",
  authenticateUser,
  createDocumentMulterErrorHandler,
  createDocumentController,
);


router.get("/documents",authenticateUser,listDocumentsController)
export default router;
