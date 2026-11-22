import { apiClient } from "../core/api.client.js";

/**
 * Turns an axios error into a user-facing Error (prefers the backend message).
 * @param {unknown} error
 * @returns {Error}
 */
function handleQuestionError(error) {
  if (!error.response) {
    const normalizedError = new Error(
      error.code === "ECONNABORTED"
        ? "Request timed out. Please try again."
        : "Unable to connect to server. Please check your internet connection.",
    );
    normalizedError.code = error.code;

    return normalizedError;
  }

  const backendMessage =
    error.response.data?.msg || error.response.data?.message;
  const normalizedError = new Error(backendMessage || "Failed to load questions.");
  normalizedError.code = error.code;
  normalizedError.status = error.response.status;
  normalizedError.response = error.response;

  return normalizedError;
}

export const ANSWER_FIT_TIMEOUT_MS = 60_000;

/**
 * Fetches one question and its answers using the backend's question-hash route.
 * @param {string} questionHash
 */
async function getQuestionByHash(questionHash) {
  try {
    const response = await apiClient.get(
      `/api/questions/${encodeURIComponent(questionHash)}`,
    );
    return response.data;
  } catch (error) {
    throw handleQuestionError(error);
  }
}

/**
 * Fetches similar questions using the stored question embedding.
 * @param {string} questionHash
 * @param {{ k?: number, threshold?: number }} [options]
 */
async function getSimilarQuestions(questionHash, { k, threshold } = {}) {
  try {
    const params = {};
    if (k != null) params.k = k;
    if (threshold != null) params.threshold = threshold;
    const response = await apiClient.get(
      `/api/questions/${encodeURIComponent(questionHash)}/similar`,
      { params },
    );
    return response.data;
  } catch (error) {
    throw handleQuestionError(error);
  }
}

/**
 * Evaluates an answer draft against a question. The backend returns a genuine
 * AI evaluation in the response envelope's `data` field.
 * @param {string} questionHash
 * @param {string} answerText
 */
async function assessAnswerFit(questionHash, answerText) {
  try {
    const response = await apiClient.post(
      `/api/questions/${encodeURIComponent(questionHash)}/answer-fit`,
      { answerText },
      { timeout: ANSWER_FIT_TIMEOUT_MS },
    );
    return response.data;
  } catch (error) {
    throw handleQuestionError(error);
  }
}

/**
 * Fetches questions (newest first), optionally filtered.
 * @param {{ search?: string, mine?: boolean }} [params]
 * @returns {Promise<Array>} Question list.
 */
async function getQuestions({ search, mine } = {}) {
  try {
    const params = {};
    if (search?.trim()) params.search = search.trim();
    if (mine) params.mine = true;
    const response = await apiClient.get("/api/questions", { params });
    return response.data.data ?? [];
  } catch (error) {
    throw handleQuestionError(error);
  }
}

/**
 * AI semantic search (vector cosine similarity). Backend requires >= 5 chars.
 * @param {string} query
 * @param {{ k?: number, threshold?: number }} [options]
 * @returns {Promise<Array>} Questions ranked by `score`.
 */
async function searchQuestionsSemantic(query, { k, threshold } = {}) {
  try {
    const params = { query: query.trim() };
    if (k != null) params.k = k;
    if (threshold != null) params.threshold = threshold;
    const response = await apiClient.get("/api/questions/search", { params });
    return response.data.data ?? [];
  } catch (error) {
    throw handleQuestionError(error);
  }
}

export const questionService = {
  getQuestions,
  getQuestionByHash,
  searchQuestionsSemantic,
  getSimilarQuestions,
  assessAnswerFit,
};
export {
  getQuestions,
  getQuestionByHash,
  searchQuestionsSemantic,
  getSimilarQuestions,
  assessAnswerFit,
};
