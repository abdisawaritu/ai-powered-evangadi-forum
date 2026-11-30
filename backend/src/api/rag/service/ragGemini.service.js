import { generateTextContent } from '../../../services/gemini.service.js';

/**
 * Generates an AI answer grounded strictly in the provided RAG text chunks.
 *
 * @param {Object} params
 * @param {string} params.query - User query/question
 * @param {Array<Object>} params.chunks - Context chunks
 * @returns {Promise<string>} Grounded answer
 */
export const answerFromRagChunksService = async ({ query, chunks }) => {
    if (!chunks || chunks.length === 0) {
    return 'I could not find relevant context in this document to answer your question. Please try rephrasing or asking something directly mentioned in the document.';
  }

   // Format context excerpts with citations
  const contextText = chunks
    .map(
      (c, idx) =>
        `[ref ${idx + 1}] (Section ${c.chunkIndex + 1}):\n${c.excerpt}`,
    )
    .join('\n\n---\n\n');

};