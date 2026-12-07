import { StatusCodes } from "http-status-codes";
import {
  createCommentService,
  deleteCommentService,
  getCommentsService,
  updateCommentService,
} from "../service/comment.service.js";

export const getCommentsController = async (req, res, next) => {
  try {
    const { answerId, sortBy } = req.query;
    const comments = await getCommentsService(answerId, sortBy);
    return res.status(StatusCodes.OK).json({ comments });
  } catch (error) {
    return next(error);
  }
};

export const createCommentController = async (req, res, next) => {
  try {
    const { answerId, content } = req.body;
    const comment = await createCommentService({
      answerId,
      content,
      userId: req.user.id,
    });
    return res.status(StatusCodes.CREATED).json(comment);
  } catch (error) {
    return next(error);
  }
};

export const updateCommentController = async (req, res, next) => {
  try {
    const comment = await updateCommentService(
      req.params.commentId,
      req.user.id,
      req.body.content,
    );
    return res.status(StatusCodes.OK).json(comment);
  } catch (error) {
    return next(error);
  }
};

export const deleteCommentController = async (req, res, next) => {
  try {
    const result = await deleteCommentService(
      req.params.commentId,
      req.user.id,
    );
    return res.status(StatusCodes.OK).json(result);
  } catch (error) {
    return next(error);
  }
};