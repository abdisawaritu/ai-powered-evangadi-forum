import { apiClient } from "../core/api.client.js";

const unwrap = (response, fallback) => response.data?.data ?? fallback;

export const adminService = {
  async getOverview() {
    return unwrap(await apiClient.get("/api/admin/overview"), null);
  },
  async getUsers() {
    return unwrap(await apiClient.get("/api/admin/users"), []);
  },
  async updateUserRole(userId, role) {
    return unwrap(
      await apiClient.patch(`/api/admin/users/${userId}/role`, { role }),
      null,
    );
  },
  async updateUserAccountState(userId, payload) {
    return unwrap(
      await apiClient.patch(
        `/api/admin/users/${userId}/account-state`,
        payload,
      ),
      null,
    );
  },
  async getQuestions() {
    return unwrap(await apiClient.get("/api/admin/questions"), []);
  },
  async getAnswers() {
    return unwrap(await apiClient.get("/api/admin/answers"), []);
  },
  async moderateQuestion(questionId, payload) {
    return unwrap(
      await apiClient.patch(
        `/api/admin/questions/${questionId}/moderation`,
        payload,
      ),
      null,
    );
  },
  async moderateAnswer(answerId, payload) {
    return unwrap(
      await apiClient.patch(
        `/api/admin/answers/${answerId}/moderation`,
        payload,
      ),
      null,
    );
  },
  async getAuditLogs(params = {}) {
    return unwrap(await apiClient.get("/api/admin/audit-logs", { params }), []);
  },
  async getReports(params = {}) {
    return unwrap(await apiClient.get("/api/admin/reports", { params }), []);
  },
  async reviewReport(reportId, payload) {
    return unwrap(
      await apiClient.patch(`/api/admin/reports/${reportId}/review`, payload),
      null,
    );
  },
  async deleteQuestion(questionId) {
    return unwrap(
      await apiClient.delete(`/api/admin/questions/${questionId}`),
      null,
    );
  },
  async deleteAnswer(answerId) {
    return unwrap(
      await apiClient.delete(`/api/admin/answers/${answerId}`),
      null,
    );
  },
};
