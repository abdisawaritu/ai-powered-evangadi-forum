import { apiClient } from "../core/api.client.js";

export async function translatePost(text, targetLanguage) {
  const response = await apiClient.post("/api/translations",
    { text, targetLanguage },
    { timeout: 30000 },
  );

  return response.data.data;
}
