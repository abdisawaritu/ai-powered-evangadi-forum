import { generateEmbedding } from '../../../services/gemini.service.js';



// tokenization and hashing, normalization and vector cosine similarity handler
/**
 * Converts text into an L2-normalized numeric vector.
 * Uses a deterministic local hash vector so semantic search works immediately
 * before an external embedding API is connected.
 *
 * @param {string} text
 * @param {number} dimensions
 * @returns {number[]}
 */
export const embedText = async (text, dimensions = 64) => {
  const vector = new Array(dimensions).fill(0);

  // Split text into clean lowercase word tokens
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    return vector;
  }

  // Deterministic FNV-1a style hash assigns each word to a vector bucket
  for (const token of tokens) {
    let hash = 2166136261;
    for (let i = 0; i < token.length; i++) {
      hash ^= token.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const index = Math.abs(hash) % dimensions;
    vector[index] += 1;
  }

  // Compute vector magnitude (length) for L2 normalization
  const magnitude = Math.sqrt(
    vector.reduce((sum, value) => sum + value * value, 0)
  );

  if (magnitude === 0) {
    return vector;
  }

  // Scale each component so the resulting vector has length 1
  return vector.map((value) => value / magnitude);
};

/**
 * Computes cosine similarity between two normalized vectors of equal length.
 * Higher values indicate stronger semantic similarity.
 *
 * @param {number[]} vecA
 * @param {number[]} vecB
 * @returns {number}
 */
export const cosineSimilarity = (vecA, vecB) => {
  if (
    !Array.isArray(vecA) ||
    !Array.isArray(vecB) ||
    vecA.length === 0 ||
    vecA.length !== vecB.length
  ) {
    return 0;
  }

  let dotProduct = 0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
  }

  return Number(dotProduct.toFixed(4));
};


//AI Query Grounded in RAG Document
/**
 * Generates a vector embedding for a search/user query.
 *
 * @param {string} query - The query text to embed
 * @returns {Promise<number[]>} Vector array of floating point numbers
 */

export const generateQueryEmbedding = async query => {
  return await generateEmbedding(query, 'RETRIEVAL_QUERY');
};

/**
 * Generates a vector embedding for a document text chunk.
 *
 * @param {string} text - The chunk text to embed
 * @returns {Promise<number[]>} Vector array of floating point numbers
 */
export const generateDocEmbedding = async text => {
  return await generateEmbedding(text, 'RETRIEVAL_DOCUMENT');
};