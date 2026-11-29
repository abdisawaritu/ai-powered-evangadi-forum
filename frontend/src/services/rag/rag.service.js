
import { apiClient } from "../core/api.client.js";

// ============================================
// PERSON 3: SEMANTIC SEARCH AND ASK WITH AI
// ============================================

/**
 * Retrieve semantically relevant passages
 * from the selected PDF document.
 */
export const searchInDocument = async (
  documentId,
  query,
  signal
) => {
  const response = await apiClient.get(
    `/api/rag/documents/${documentId}/search`,
    {
      params: {
        query: query.trim(),
        k: 5,
      },
      timeout: 30000,
      signal,
    }
  );

  return response.data.data;
};

/**
 * Generate an AI answer grounded in the
 * selected PDF document.
 */
export const queryDocument = async (
  documentId,
  query,
  signal
) => {
  const response = await apiClient.post(
    `/api/rag/documents/${documentId}/query`,
    {
      query: query.trim(),
    },
    {
      timeout: 60000,
      signal,
    }
  );

  return response.data.data;
};
