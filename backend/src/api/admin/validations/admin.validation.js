import { body, param, query } from "express-validator";
import { validationErrorHandler } from "../../../middleware/validation-handler.js";
import { paginationQueryRules } from "../../../utils/pagination.js";

export const positiveIdValidation = [
  param("userId")
    .optional()
    .isInt({ min: 1 })
    .withMessage("User ID must be a positive integer"),
  param("questionId")
    .optional()
    .isInt({ min: 1 })
    .withMessage("Question ID must be a positive integer"),
  param("answerId")
    .optional()
    .isInt({ min: 1 })
    .withMessage("Answer ID must be a positive integer"),
  validationErrorHandler,
];

export const roleValidation = [
  param("userId")
    .isInt({ min: 1 })
    .withMessage("User ID must be a positive integer"),
  body("role")
    .isIn(["user", "moderator", "admin"])
    .withMessage("Role must be user, moderator, or admin"),
  validationErrorHandler,
];

export const accountStateValidation = [
  param("userId")
    .isInt({ min: 1 })
    .withMessage("User ID must be a positive integer"),
  body("state")
    .isIn(["active", "suspended", "banned"])
    .withMessage("Invalid account state"),
  body("suspensionDays")
    .optional()
    .isInt({ min: 1, max: 365 })
    .withMessage("Suspension days must be between 1 and 365"),
  body("reason")
    .optional()
    .isString()
    .trim()
    .isLength({ max: 255 })
    .withMessage("Reason is too long"),
  validationErrorHandler,
];

export const moderationValidation = [
  param("questionId")
    .optional()
    .isInt({ min: 1 })
    .withMessage("Question ID must be a positive integer"),
  param("answerId")
    .optional()
    .isInt({ min: 1 })
    .withMessage("Answer ID must be a positive integer"),
  body("action")
    .isIn(["visible", "hidden", "deleted"])
    .withMessage("Invalid moderation action"),
  body("note")
    .optional()
    .isString()
    .trim()
    .isLength({ max: 500 })
    .withMessage("Note is too long"),
  validationErrorHandler,
];

/** `page`, `limit` and an optional `search` text for the admin lists. */
export const adminListValidation = [
  ...paginationQueryRules(),
  query("search")
    .optional()
    .isString()
    .withMessage("search must be text")
    .isLength({ max: 100 })
    .withMessage("search must be 100 characters or fewer"),
  validationErrorHandler,
];
