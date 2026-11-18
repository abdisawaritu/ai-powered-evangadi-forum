import { apiClient } from "../core/api.client.js";

/**
 * Turns an axios error into a user-facing Error (prefers the backend message).
 * @param {unknown} error
 * @returns {Error}
 */
function handleQuestionError(error) {
  if (!error.response) {
    if (error.code === "ECONNABORTED") {
      return new Error("Request timed out. Please try again.");
    }
    return new Error(
      "Unable to connect to server. Please check your internet connection.",
    );
  }
  const backendMessage =
    error.response.data?.msg || error.response.data?.message;
  return new Error(backendMessage || "Failed to load questions.");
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

export const questionService = { getQuestions, searchQuestionsSemantic };
export { getQuestions, searchQuestionsSemantic };
