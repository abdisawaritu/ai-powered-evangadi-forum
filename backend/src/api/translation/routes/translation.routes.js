import { Router } from "express";
import { createTranslation } from "../controller/translation.controller.js";

// Replace this import with the JWT middleware export used by your project.
import { authenticateUser } from "../../../middleware/authentication.js";

const router = Router();

router.post("/", authenticateUser, createTranslation);

export default router;
