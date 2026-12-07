import { apiClient } from "../core/api.client.js";

function handleAnswerCommentError(error, fallback) {
  const message =
    error.response?.data?.msg ||
    error.response?.data?.message ||
    error.message ||
    fallback;
  const normalizedError = new Error(message);
  normalizedError.code = error.code;

  if (error.response) {
    normalizedError.status = error.response.status;
    normalizedError.response = error.response;
  }

  return normalizedError;
}

async function getAnswerComments(answerId) {
  try {
    const response = await apiClient.get(
      `/api/answers/${answerId}/comments`,
    );
    return response.data.data;
  } catch (error) {
    throw handleAnswerCommentError(error, "Unable to load comments.");
  }
}

async function createAnswerComment(answerId, content) {
  try {
    const response = await apiClient.post(
      `/api/answers/${answerId}/comments`,
      { content },
    );
    return response.data.data;
  } catch (error) {
    throw handleAnswerCommentError(error, "Unable to post comment.");
  }
}

async function updateAnswerComment(answerId, commentId, content) {
  try {
    const response = await apiClient.patch(
      `/api/answers/${answerId}/comments/${commentId}`,
      { content },
    );
    return response.data.data;
  } catch (error) {
    throw handleAnswerCommentError(error, "Unable to update comment.");
  }
}

async function deleteAnswerComment(answerId, commentId) {
  try {
    const response = await apiClient.delete(
      `/api/answers/${answerId}/comments/${commentId}`,
    );
    return response.data;
  } catch (error) {
    throw handleAnswerCommentError(error, "Unable to delete comment.");
  }
}

export const answerCommentService = {
  getAnswerComments,
  createAnswerComment,
  updateAnswerComment,
  deleteAnswerComment,
};
export {
  getAnswerComments,
  createAnswerComment,
  updateAnswerComment,
  deleteAnswerComment,
};
