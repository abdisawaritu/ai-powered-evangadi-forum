import { StatusCodes } from 'http-status-codes';
import {
  getQuestionsService,
  getSingleQuestionService,
} from '../service/question.service.js';

/**
 * Handles listing questions with optional filters.
 */
export const getQuestionsController = async (req, res, next) => {
  try {
    const { search, mine } = req.query;
    const userId = req.user?.id;

    const result = await getQuestionsService({
      search,
      mine,
      userId,
    });

    res.status(StatusCodes.OK).json({
      success: true,
      message: 'Questions fetched successfully.',
      data: result.data,
      meta: result.meta,
    });
  } catch (error) {
    next(error);
  }
};