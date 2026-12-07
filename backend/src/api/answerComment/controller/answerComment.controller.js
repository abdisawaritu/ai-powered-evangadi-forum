import { StatusCodes } from "http-status-codes";
import {
  createAnswerCommentService,
  deleteAnswerCommentService,
  getAnswerCommentsService,
  updateAnswerCommentService,
} from "../service/answerComment.service.js";

export const getAnswerCommentsController = async (req, res, next) => {
  try {
    const comments = await getAnswerCommentsService(req.params.answerId);
    return res.status(StatusCodes.OK).json({
      success: true,
      count: comments.length,
      data: comments,
    });
  } catch (error) {
    next(error);
  }
};

export const createAnswerCommentController = async (req, res, next) => {
  try {
    const comment = await createAnswerCommentService({
      answerId: req.params.answerId,
      userId: req.user.id,
      content: req.body.content,
    });
    return res.status(StatusCodes.CREATED).json({
      success: true,
      message: "Comment posted successfully.",
      data: comment,
    });
  } catch (error) {
    next(error);
  }
};

export const updateAnswerCommentController = async (req, res, next) => {
  try {
    const comment = await updateAnswerCommentService({
      answerId: req.params.answerId,
      commentId: req.params.commentId,
      userId: req.user.id,
      content: req.body.content,
    });
    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Comment updated successfully.",
      data: comment,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteAnswerCommentController = async (req, res, next) => {
  try {
    const result = await deleteAnswerCommentService({
      answerId: req.params.answerId,
      commentId: req.params.commentId,
      userId: req.user.id,
    });
    return res.status(StatusCodes.OK).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    next(error);
  }
};
