import { generateTextContent } from '../../../services/gemini.service.js';
/**
 * Generates an AI answer grounded strictly in the provided RAG text chunks.
 *
 * @param {Object} params
 * @param {string} params.query - User question
 * @param {Array<{ chunkId: number, chunkIndex: number, excerpt: string }>} params.chunks - Context chunks
 * @returns {Promise<string>} Grounded markdown answer with citations
 */
export const answerFromRagChunksService = async ({ query, chunks }) => {
};