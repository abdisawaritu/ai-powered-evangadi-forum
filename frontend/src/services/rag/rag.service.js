import { apiClient } from "../core/api.client.js";

/**
 * Reads the backend error message from a failed request. With
 * `responseType: "blob"` the error body is a Blob, so it is read as text and
 * parsed as JSON first.
 * @param {unknown} error
 * @param {string} fallback Message used when the server gives none.
 * @returns {Promise<Error>}
 */
async function handleRagError(error, fallback) {
  if (!error.response) {
    if (error.code === "ECONNABORTED") {
      return new Error("Request timed out. Please try again.");
    }
    return new Error(
      "Unable to connect to server. Please check your internet connection.",
    );
  }

  let body = error.response.data;
  if (body instanceof Blob) {
    try {
      body = JSON.parse(await body.text());
    } catch {
      body = null;
    }
  }

  const normalizedError = new Error(body?.msg || body?.message || fallback);
  normalizedError.status = error.response.status;
  return normalizedError;
}

/**
 * Downloads a document's PDF with the auth header and returns a blob URL for
 * an iframe. The endpoint needs the Bearer token, so the iframe cannot load it
 * directly.
 *
 * The caller owns the returned URL and must call `URL.revokeObjectURL(url)`
 * when it is no longer shown.
 * @param {number|string} documentId
 * @returns {Promise<string>} Object URL of the PDF.
 */
async function fetchPdfObjectUrl(documentId) {
  try {
    const response = await apiClient.get(
      `/api/rag/documents/${documentId}/file`,
      { responseType: "blob", timeout: 30000 },
    );
    const pdf = new Blob([response.data], { type: "application/pdf" });
    return URL.createObjectURL(pdf);
  } catch (error) {
    throw await handleRagError(error, "Could not load the PDF preview.");
  }
}

export const ragService = { fetchPdfObjectUrl };
export { fetchPdfObjectUrl };
