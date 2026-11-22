import { apiClient } from "./core/api.client.js";

/**
 * Converts API errors into user-friendly messages.
 */
function handleQuestionError(error) {
  if (!error.response) {
    const normalizedError = new Error(
      error.code === "ECONNABORTED"
        ? "The request timed out. Please try again."
        : "Unable to connect to the server. Please check your connection.",
    );
    normalizedError.code = error.code;
    return normalizedError;
  }

  const { status, data } = error.response;
  const message = data?.msg || data?.message;
  let userMessage;

  switch (status) {
    case 400:
      userMessage = message || "Please check your question details.";
      break;

    case 401:
      userMessage = "Your session has expired. Please log in again.";
      break;

    case 500:
      userMessage =
        message || "Something went wrong on the server. Please try again.";
      break;

    case 503:
      userMessage = message || "The AI service is temporarily unavailable.";
      break;

    default:
      userMessage = message || "An unexpected error occurred.";
  }

  const normalizedError = new Error(userMessage);
  normalizedError.code = error.code;
  normalizedError.status = status;
  normalizedError.response = error.response;
  return normalizedError;
}

/**
 * Gets AI feedback for a question draft.
 */
async function generateQuestionDraftCoach(draft) {
  try {
    const response = await apiClient.post("/api/questions/draft-coach", draft);

    // Supports both { data: {...} } and direct response objects.
    return response.data?.data ?? response.data;
  } catch (error) {
    throw handleQuestionError(error);
  }
}

/**
 * Creates and submits a question.
 */
async function createQuestion(question) {
  try {
    const response = await apiClient.post("/api/questions", question);

    return response.data?.data ?? response.data;
  } catch (error) {
    throw handleQuestionError(error);
  }
}

export const questionService = {
  generateQuestionDraftCoach,
  createQuestion,
};
