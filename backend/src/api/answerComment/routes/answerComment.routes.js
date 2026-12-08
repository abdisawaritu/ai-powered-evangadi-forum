import express from "express";
import { authenticateUser } from "../../../middleware/authentication.js";
import {
  createAnswerCommentController,
  deleteAnswerCommentController,
  getAnswerCommentsController,
  updateAnswerCommentController,
} from "../controller/answerComment.controller.js";
import {
  createAnswerCommentValidation,
  deleteAnswerCommentValidation,
  getAnswerCommentsValidation,
  updateAnswerCommentValidation,
} from "../validations/answerComment.validation.js";

const router = express.Router({ mergeParams: true });

router.get("/", getAnswerCommentsValidation, getAnswerCommentsController);
router.post(
  "/",
  authenticateUser,
  createAnswerCommentValidation,
  createAnswerCommentController,
);
router.patch(
  "/:commentId",
  authenticateUser,
  updateAnswerCommentValidation,
  updateAnswerCommentController,
);
router.delete(
  "/:commentId",
  authenticateUser,
  deleteAnswerCommentValidation,
  deleteAnswerCommentController,
);

export default router;
