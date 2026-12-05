import express from "express";
import {
  registerController,
  loginController,
  getCurrentUserController,
} from "../controller/auth.controller.js";
import {
  registerValidation,
  loginValidation,
} from "../validations/auth.validation.js";
import { authenticateUser } from "../../../middleware/authentication.js";

const router = express.Router();

/**
 * @route POST /api/auth/register
 * @desc Register a new user
 * @access Public
 */
router.post("/register", registerValidation, registerController);

/**
 * @route POST /api/auth/login
 * @desc Authenticate user and get token
 * @access Public
 */
router.post("/login", loginValidation, loginController);

/**
 * @route GET /api/auth/me
 * @desc Get current user information
 * @access Private
 */
router.get("/me", authenticateUser, getCurrentUserController);

/**
 * @route GET /api/auth/current-user
 * @desc Get current user information (alias for /me)
 * @access Private
 */
router.get("/current-user", authenticateUser, getCurrentUserController);

export default router;
