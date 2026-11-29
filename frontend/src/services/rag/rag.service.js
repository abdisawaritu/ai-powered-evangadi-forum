import { apiClient } from "../../../services/core/api.client.js";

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
};
