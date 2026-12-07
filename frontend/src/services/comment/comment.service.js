import { apiClient } from "../core/api.client.js";


export const commentServices = {
    async listByAnswer(answerId, sortBy = "newest") {
      const params = new URLSearchParams({ answerId, sortBy });
      const response = await apiClient.get(`/api/answerss/answer-comments?${params}`);
      return response.data;
    },
    async createComment(answerId, content) {
       const response = await apiClient.post("/api/answerss/answer-comments", {
            answerId,
            content
        });
        return response.data;
    },
    async updateComment(commentId, content) {
      const response = await apiClient.patch(
        `/api/answerss/answer-comments/${commentId}`,
        { content },
      );
      return response.data;
    },
    async deleteComment(commentId) {
      const response = await apiClient.delete(
        `/api/answerss/answer-comments/${commentId}`,
      );
      return response.data;
    },
}