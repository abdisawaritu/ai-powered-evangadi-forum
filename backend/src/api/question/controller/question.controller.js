import { StatusCodes } from 'http-status-codes';
import {
    getQuestionsService,
    getSingleQuestionService,
} from '../service/question.service.js';
//Robel
import { generateQuestionDraftCoachService } from "../service/geminiTextCoach.service.js";

/**
 * Handles listing questions with optional filters.
 */
export const getQuestionsController = async(req, res, next) => {
    try {
        const { search, mine } = req.query;
        const userId = req.user && req.user.id;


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


/**
 * Handles retrieving a single question and its answers.
 */
export const getSingleQuestionController = async(req, res, next) => {
    try {
        const { questionHash } = req.params;

        const result = await getSingleQuestionService(questionHash);

        res.status(StatusCodes.OK).json({
            success: true,
            message: 'Question fetched successfully',
            question: result.question,
            answers: result.answers,
            answersMeta: result.answersMeta,
        });
    } catch (error) {
        next(error);
    }
};

//Robel//
/**
 * Generates AI-powered suggestions for improving a question draft.
 */
export const generateQuestionDraftCoachController = async(req, res, next) => {
    try {
        const { title, content } = req.body;

        const result = await generateQuestionDraftCoachService({
            title,
            content,
        });

        return res.status(StatusCodes.OK).json({
            success: true,
            message: 'Draft suggestions generated',
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

// murad
const {
    searchQuestionsSemanticService,
    getSimilarQuestionsService,
} = require('../services/question.service');

const RECOMMEND_THRESHOLD = 0.75;

/**
 * Controller: GET /api/questions/search
 */
const searchQuestionsSemanticController = async(req, res, next) => {
    try {
        const query = req.query.query;
        const k = req.query.k ? parseInt(req.query.k, 10) : 5;
        const threshold = req.query.threshold !== undefined ?
            parseFloat(req.query.threshold) :
            RECOMMEND_THRESHOLD;

        const data = await searchQuestionsSemanticService({ query, k, threshold });

        return res.status(200).json({
            success: true,
            message: 'Semantic search completed successfully',
            data,
            meta: {
                total: data.length,
                k,
                threshold,
                query,
                questionHash: null,
            },
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Controller: GET /api/questions/:questionHash/similar
 */
const getSimilarQuestionsController = async(req, res, next) => {
    try {
        const { questionHash } = req.params;
        const k = req.query.k ? parseInt(req.query.k, 10) : 5;
        const threshold = req.query.threshold !== undefined ?
            parseFloat(req.query.threshold) :
            RECOMMEND_THRESHOLD;

        const data = await getSimilarQuestionsService({ questionHash, k, threshold });

        return res.status(200).json({
            success: true,
            message: 'Similar questions fetched successfully',
            data,
            meta: {
                total: data.length,
                k,
                threshold,
                query: null,
                questionHash,
            },
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    searchQuestionsSemanticController,
    getSimilarQuestionsController,
};