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

// delete rag document
    async deleteDocument(documentId) {
    await apiClient.delete(
      `/api/rag/documents/${encodeURIComponent(documentId)}`,
    );
  },
};
export const ragService = { fetchPdfObjectUrl, deleteDocument };
export { fetchPdfObjectUrl };






























































const normalizeDocument = (document) => ({
  documentId: document.document_id ?? document.documentId ?? document.id,
  title: document.title,
  mimeType: document.mime_type ?? document.mimeType,
  byteSize: Number(document.byte_size ?? document.byteSize ?? 0),
  status: String(document.status || "").toLowerCase(),
  errorMessage: document.error_message ?? document.errorMessage ?? null,
  createdAt: document.created_at ?? document.createdAt,
  updatedAt: document.updated_at ?? document.updatedAt,
});

export const documentLibraryService = {
  async listDocuments() {
    const response = await apiClient.get("/api/rag/documents");
    return (response.data.data ?? []).map(normalizeDocument);
  },

  async uploadPdf(file) {
    const formData = new FormData();
    formData.append("file", file);
    const response = await apiClient.post("/api/rag/documents", formData, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 120000,
    });
    return normalizeDocument(response.data.data);
  },

  async deleteDocument(documentId) {
    await apiClient.delete(
      `/api/rag/documents/${encodeURIComponent(documentId)}`,
    );
  },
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
