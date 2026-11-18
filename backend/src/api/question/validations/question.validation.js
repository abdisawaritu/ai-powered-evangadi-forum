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