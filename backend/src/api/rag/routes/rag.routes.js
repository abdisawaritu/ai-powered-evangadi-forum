import express from "express";
import { authenticateUser } from "../../../middleware/authentication.js";
import { createDocumentMulterErrorHandler } from "../rag.upload.config.js";
import { createDocumentController } from "../controller/rag.controller.js";

const router = express.Router();

router.post(
  "/documents",
  authenticateUser,
  createDocumentMulterErrorHandler,
  createDocumentController,
);

export default router;
