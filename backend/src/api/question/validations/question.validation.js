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