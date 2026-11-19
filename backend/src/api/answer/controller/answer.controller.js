import { StatusCodes } from 'http-status-codes';
import {
    createAnswerService,
    deleteAnswerService,
    getAnswersService,
    getSingleAnswerService,
    updateAnswerService,
} from '../service/answer.service.js';

/**
 * Handles creating a new answer.
 *
 * @param {import('express').Request} req - The Express request object.
 * @param {import('express').Response} res - The Express response object.
 * @param {import('express').NextFunction} next - The Express next function.
 * @returns {Promise<void>}
 */
export const createAnswerController = async (req, res, next) => {
    try {
        const { questionId, content } = req.body;
        const answer = await createAnswerService({
            questionId,
            content,
            userId: req.user.id,
        });
        res.status(StatusCodes.CREATED).json({
            success: true,
            message: 'Answer posted successfully.',
            data: answer,
        });
    } catch (error) {
        next(error);
    }
};

export const deleteAnswer = async (req, res, next) =>{
    try {
        // extract the answer ID
        const {id: answerId} = req.params;

        // get the user ID from the user object
        const userId = req.user.userId;

        // now call the delete function on service
        const result = await deleteAnswerService (answerId, userId);

        // now, lets send back a success response inside the try

        return res.status(StatusCodes.OK).json({
            success: true,
            message: result.message
        })
    } catch (error) {
        next(error);
    }
}


export const getAnswers = async (req, res, next) => {
  try {
    // 1. Extract the question ID from the route parameters
    const { id: questionId } = req.params;

    // 2. Call the service to fetch the answers
    const answers = await getAnswersService(questionId);

    // 3. Return the success response with the answers array
    return res.status(StatusCodes.OK).json({
      success: true,
      count: answers.length,
      data: answers
    });
  } catch (error) {
    next(error);
  }
};


export const getSingleAnswer = async (req, res, next ) =>{
    try {
        // extracting the answer ID from the route parameters

        const {id: answerId} = req.params;

        // like above, we call the function from the service and returna  single answer

        const answer = await getSingleAnswerService (answerId);

        return res.status(StatusCodes.OK).json({
            success: true,
            data : answer
        })
    } catch (error) {
        next(error);
    }
}

// wiring our updater function

export const updateAnswer = async (req, res, next) => {
  try {
    // 1. Extract the answer ID from route params
    const { id: answerId } = req.params;

    // 2. Extract the authenticated user's ID
    const userId = req.user.userId;

    // 3. Call the update service passing the body data
    const updatedAnswer = await updateAnswerService(answerId, userId, req.body);

    // 4. Return the success response
    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Answer updated successfully.",
      data: updatedAnswer
    });
  } catch (error) {
    next(error);
  }
};


export const updateAnswerController = async (req, res, next) => {
  try {
    const { answerId } = req.params;
    const userId = req.user.userId;
    const updatedAnswer = await updateAnswerService(answerId, userId, req.body);

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Answer updated successfully.",
      data: updatedAnswer
    });
  } catch (error) {
    next(error);
  }
};

// Delete Answer Controller
export const deleteAnswerController = async (req, res, next) => {
  try {
    const { answerId } = req.params;
    const userId = req.user.userId;
    const result = await deleteAnswerService(answerId, userId);

    return res.status(StatusCodes.OK).json({
      success: true,
      message: result.message
    });
  } catch (error) {
    next(error);
  }
};