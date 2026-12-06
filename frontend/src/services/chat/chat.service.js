import { apiClient } from "../core/api.client.js";

const handleError = (error) => {
  if (!error.response)
    return new Error("Unable to reach the assistant right now.");
  return new Error(
    error.response?.data?.msg ||
      error.response?.data?.message ||
      "Assistant request failed.",
  );
};

export const chatService = {
  async sendMessage({ message, sessionId = null }) {
    try {
      const response = await apiClient.post(
        "/api/chat",
        { message, sessionId },
        { timeout: 60_000 },
      );
      return response.data?.data || {};
    } catch (error) {
      throw handleError(error);
    }
  },

  async getSessions({ includeArchived = false } = {}) {
    try {
      const response = await apiClient.get("/api/chat/sessions", {
        params: { includeArchived },
      });
      const rows = response.data?.data ?? [];
      return Array.isArray(rows) ? rows : [];
    } catch (error) {
      throw handleError(error);
    }
  },

  async getMessages(sessionId) {
    try {
      const response = await apiClient.get(
        `/api/chat/sessions/${encodeURIComponent(sessionId)}/messages`,
      );
      const rows = response.data?.data ?? [];
      return Array.isArray(rows) ? rows : [];
    } catch (error) {
      throw handleError(error);
    }
  },

  async updateSession(sessionId, payload) {
    try {
      const response = await apiClient.patch(
        `/api/chat/sessions/${encodeURIComponent(sessionId)}`,
        payload,
      );
      return response.data?.data ?? null;
    } catch (error) {
      throw handleError(error);
    }
  },

  async deleteSession(sessionId) {
    try {
      const response = await apiClient.delete(
        `/api/chat/sessions/${encodeURIComponent(sessionId)}`,
      );
      return response.data?.data ?? null;
    } catch (error) {
      throw handleError(error);
    }
  },
};
