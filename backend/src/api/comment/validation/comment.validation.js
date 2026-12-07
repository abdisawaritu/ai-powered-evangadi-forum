import { body, param, query } from "express-validator";
import { validationErrorHandler } from "../../../middleware/validation-handler.js";

export const getCommentsValidation = [
  query("answerId")
    .notEmpty()
    .withMessage("answerId is required")
    .bail()
    .isInt({ min: 1 })
    .withMessage("answerId must be a positive integer")
    .toInt(),
  query("sortBy")
    .optional()
    .isIn(["newest", "oldest"])
    .withMessage("sortBy must be one of newest, oldest"),
  validationErrorHandler,
];

export const createCommentValidation = [
  body("answerId")
    .notEmpty()
    .withMessage("answerId is required")
    .bail()
    .isInt({ min: 1 })
    .withMessage("answerId must be a positive integer")
    .toInt(),
  body("content")
    .isString()
    .withMessage("Comment content must be a string")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("Comment content cannot be empty"),
  validationErrorHandler,
];

export const commentIdValidation = [
  param("commentId")
    .isInt({ min: 1 })
    .withMessage("commentId must be a positive integer")
    .toInt(),
  validationErrorHandler,
];

export const updateCommentValidation = [
  body("content")
    .isString()
    .withMessage("Comment content must be a string")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("Comment content cannot be empty"),
  validationErrorHandler,
];