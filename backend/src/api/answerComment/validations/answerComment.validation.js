import { body, param } from "express-validator";
import { validationErrorHandler } from "../../../middleware/validation-handler.js";

const answerIdRule = param("answerId")
  .isInt({ min: 1 })
  .withMessage("Answer ID must be a positive integer")
  .toInt();

const commentIdRule = param("commentId")
  .isInt({ min: 1 })
  .withMessage("Comment ID must be a positive integer")
  .toInt();

const contentRule = body("content")
  .isString()
  .withMessage("Comment content must be a string")
  .bail()
  .trim()
  .notEmpty()
  .withMessage("Comment content cannot be empty")
  .bail()
  .isLength({ max: 2000 })
  .withMessage("Comment content must be at most 2000 characters");

export const getAnswerCommentsValidation = [answerIdRule, validationErrorHandler];

export const createAnswerCommentValidation = [
  answerIdRule,
  contentRule,
  validationErrorHandler,
];

export const updateAnswerCommentValidation = [
  answerIdRule,
  commentIdRule,
  contentRule,
  validationErrorHandler,
];

export const deleteAnswerCommentValidation = [
  answerIdRule,
  commentIdRule,
  validationErrorHandler,
];
