import { GoogleGenAI } from '@google/genai';

/**
 * Lazily initialize the Google Gemini AI client if an API key is present.
 */
const getGenAIClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    return null;
  }
  try {
    return new GoogleGenAI({ apiKey });
  } catch (error) {
    console.warn('Failed to initialize GoogleGenAI client in vector.service:', error.message);
    return null;
  }
};

/**
 * Deterministic text embedding fallback (768-dim) for offline dev & tests.
 * Produces unit-normalized 768-dimensional vectors using unigram & bigram hashing.
 * 
 * @param {string} text - The input text to embed
 * @returns {number[]} 768-element floating point array
 */
export const generateFallbackEmbedding = (text) => {
  const dims = 768;
  const vector = new Array(dims).fill(0);
  const normalized = (text || '').toLowerCase().trim();

  for (let i = 0; i < normalized.length; i++) {
    const charCode = normalized.charCodeAt(i);
    const idx = (charCode * 31 + i * 17) % dims;
    vector[idx] += 1;
    // Word n-grams
    if (i > 0) {
      const bigramIdx = (charCode * 79 + normalized.charCodeAt(i - 1) * 37) % dims;
      vector[bigramIdx] += 1.5;
    }
  }

  // Normalize vector to unit length
  let norm = 0;
  for (let i = 0; i < dims; i++) norm += vector[i] * vector[i];
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < dims; i++) vector[i] = vector[i] / norm;
  }
  return vector;
};

/**
 * Computes cosine similarity between two numeric vectors:
 * cos(theta) = (A . B) / (||A|| * ||B||)
 * 
 * @param {number[]} vecA - Vector A
 * @param {number[]} vecB - Vector B
 * @returns {number} Similarity score between -1 and 1 (typically 0 to 1 for non-negative embeddings)
 */
export const cosineSimilarity = (vecA, vecB) => {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length !== vecB.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
};

/**
 * Generates vector embedding for given text via Gemini API or fallback.
 * 
 * @param {string} text - Content to embed
 * @param {string} taskType - 'RETRIEVAL_DOCUMENT' or 'RETRIEVAL_QUERY'
 * @returns {Promise<{vector: number[], status: 'ready' | 'failed'}>}
 */
export const generateTextEmbedding = async (
  text,
  taskType = 'RETRIEVAL_DOCUMENT'
) => {
  const ai = getGenAIClient();
  const embeddingModel =
    process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001';

  if (!ai) {
    return {
      vector: generateFallbackEmbedding(text),
      status: 'ready',
    };
  }

  try {
    const response = await ai.models.embedContent({
      model: embeddingModel,
      contents: text,
      config: {
        taskType: taskType,
      },
    });

    const values = response.embedding?.values;
    if (Array.isArray(values) && values.length > 0) {
      return { vector: values, status: 'ready' };
    }
    return {
      vector: generateFallbackEmbedding(text),
      status: 'ready',
    };
  } catch (error) {
    console.warn('Gemini embedding generation failed, using fallback:', error.message);
    return {
      vector: generateFallbackEmbedding(text),
      status: 'ready',
    };
  }
};

export default {
  generateTextEmbedding,
  generateFallbackEmbedding,
  cosineSimilarity,
};
