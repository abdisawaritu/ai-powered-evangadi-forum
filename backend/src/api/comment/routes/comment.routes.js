import { Router } from "express";
import { authenticateUser } from "../../../middleware/authentication.js";
import {
  createCommentController,
  deleteCommentController,
  getCommentsController,
  updateCommentController,
} from "../controller/comment.controller.js";
import {
  commentIdValidation,
  createCommentValidation,
  getCommentsValidation,
  updateCommentValidation,
} from "../validation/comment.validation.js";

const router = Router();

router.get(
  "/answer-comments",
  authenticateUser,
  getCommentsValidation,
  getCommentsController,
);
router.post(
  "/answer-comments",
  authenticateUser,
  createCommentValidation,
  createCommentController,
);
router.patch(
  "/answer-comments/:commentId",
  authenticateUser,
  commentIdValidation,
  updateCommentValidation,
  updateCommentController,
);
router.delete(
  "/answer-comments/:commentId",
  authenticateUser,
  commentIdValidation,
  deleteCommentController,
);

export default router;
