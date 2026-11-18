import express from "express";
import { authenticateUser } from "../../../middleware/authentication.js";
import { validationErrorHandler } from "../../../middleware/validation-handler.js";
import {
  getQuestionsController,
  getSingleQuestionController,
} from "../controller/question.controller.js";
import {
  getQuestionsValidation,
  getSingleQuestionValidation,
} from "../validations/question.validation.js";



const router = express.Router();

/**
 * All question routes require authentication.
 */
router.use(authenticateUser);
/**
 * @route GET /api/questions
 * @desc List questions with optional keyword and author filters
 * @access Protected
 */

router.get(
  '/',
  getQuestionsValidation,
  validationErrorHandler,
  getQuestionsController,
);
/**
 * @route GET /api/questions/:questionHash
 * @desc Get single question details with all associated answers
 * @access Protected
 */
router.get(
  '/:questionHash',
  getSingleQuestionValidation,
  validationErrorHandler,
  getSingleQuestionController,
);
export default router;