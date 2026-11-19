import { body, param, query } from 'express-validator';

/**
 * Validation schema for listing questions.
 */
export const getQuestionsValidation = [
    query('search')
    .optional()
    .isString()
    .trim()
    .withMessage('Search query must be a string'),
    query('mine')
    .optional()
    .customSanitizer(value => value === true || value === 'true' || value === '1'),
];

/**
 * Validation schema for retrieving a single question.
 */
export const getSingleQuestionValidation = [
    param('questionHash')
    .trim()
    .matches(/^[a-f0-9]{16}$/)
    .withMessage('questionHash must be a valid 16-character hex string'),
];

// murad
const Joi = require('joi');

const RECOMMEND_THRESHOLD = 0.75;

// GET /api/questions/search
const searchQuestionsSemanticValidation = {
    query: Joi.object({
        query: Joi.string().trim().min(5).required().messages({
            'string.empty': 'Query cannot be empty',
            'string.min': 'Query must be at least 5 characters long',
            'any.required': 'Query is required',
        }),
        k: Joi.number().integer().min(1).max(20).default(5),
        threshold: Joi.number().min(0).max(1).default(RECOMMEND_THRESHOLD),
    }),
};

// GET /api/questions/:questionHash/similar
const getSimilarQuestionsValidation = {
    params: Joi.object({
        questionHash: Joi.string()
            .pattern(/^[0-9a-fA-F]{16}$/)
            .required()
            .messages({
                'string.pattern.base': 'questionHash must be a 16-character hexadecimal string',
                'any.required': 'questionHash is required',
            }),
    }),
    query: Joi.object({
        k: Joi.number().integer().min(1).max(20).default(5),
        threshold: Joi.number().min(0).max(1).default(RECOMMEND_THRESHOLD),
    }),
};

module.exports = {
    RECOMMEND_THRESHOLD,
    searchQuestionsSemanticValidation,
    getSimilarQuestionsValidation,
};


//Robel
/**
 * Validation schema for generating AI question draft suggestions.
 */
export const generateQuestionDraftCoachValidation = [
    body('title')
    .optional()
    .isString()
    .withMessage('Title must be a string')
    .trim(),

    body('content')
    .exists()
    .withMessage('Question content is required')
    .bail()
    .isString()
    .withMessage('Question content must be a string')
    .bail()
    .trim()
    .notEmpty()
    .withMessage('Question content cannot be empty'),
];