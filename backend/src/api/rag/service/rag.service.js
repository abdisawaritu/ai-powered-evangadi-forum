import { NotFoundError } from '../../../utils/errors/index.js';
import { embedText, cosineSimilarity } from './embedding.service.js';

// Fallback sample PDF excerpts for local testing before real chunk rows exist
const SAMPLE_DOCUMENTS = {
  1: {
    documentId: 1,
    title: 'Evangadi Forum Backend & RAG Notes.pdf',
    chunks: [
      {
        chunkId: 'doc1-c1',
        pageNumber: 1,
        excerpt:
          'Authentication hashes passwords with bcryptjs and signs session tokens using JWT.',
      },
      {
        chunkId: 'doc1-c2',
        pageNumber: 4,
        excerpt:
          'All SQL queries run through safeExecute with parameterized placeholders to block SQL injection.',
      },
      {
        chunkId: 'doc1-c3',
        pageNumber: 7,
        excerpt:
          'The modular backend separates routes, validations, controllers, and services.',
      },
      {
        chunkId: 'doc1-c4',
        pageNumber: 10,
        excerpt:
          'Semantic search embeds queries and chunks into vectors and ranks excerpts by cosine similarity.',
      },
    ],
  },
};

/**
 * Searches within a specific document and returns top matching excerpts.
 *
 * @param {Object} params
 * @param {number} params.documentId
 * @param {string} params.searchQuery
 * @param {number} [params.limit=5]
 */
export const searchDocumentService = async ({
  documentId,
  searchQuery,
  limit = 5,
}) => {
  // 1. Check that the requested document exists
  const document = SAMPLE_DOCUMENTS[documentId];
  if (!document) {
    throw new NotFoundError(`Document with id ${documentId} not found`);
  }

  // 2. Embed the user's search query into a vector once
  const queryVector = await embedText(searchQuery);

  // 3. Score each chunk inside this document against the query vector
  const scoredChunks = await Promise.all(
    document.chunks.map(async (chunk) => {
      const chunkVector = chunk.embedding ?? (await embedText(chunk.excerpt));
      const score = cosineSimilarity(queryVector, chunkVector);

      return {
        chunkId: chunk.chunkId,
        pageNumber: chunk.pageNumber,
        excerpt: chunk.excerpt,
        score,
      };
    })
  );

  // 4. Sort descending by similarity score and keep top `limit` excerpts
  const results = scoredChunks
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return {
    documentId: document.documentId,
    documentTitle: document.title,
    query: searchQuery,
    totalResults: results.length,
    results,
  };
};