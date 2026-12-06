import { GoogleGenAI } from "@google/genai";
import { ServiceUnavailableError } from "../../utils/errors/index.js";

const MODEL = process.env.GEMINI_TEXT_MODEL || "gemini-3.5-flash-lite";
const REQUEST_TIMEOUT_MS = 55_000;

const getStatus = (error) =>
  error?.status ?? error?.statusCode ?? error?.response?.status ?? null;

export async function generateChatbotReply({
  message,
  history = [],
  userName = "Forum user",
}) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    throw new ServiceUnavailableError(
      "Gemini text generation is not configured.",
    );
  }

  let ai;
  try {
    ai = new GoogleGenAI({ apiKey });
  } catch {
    throw new ServiceUnavailableError(
      "Gemini text generation could not be initialized.",
    );
  }

  const context = history
    .slice(-12)
    .map(
      (item) =>
        `${item.role === "assistant" ? "Assistant" : "User"}: ${item.content}`,
    )
    .join("\n")
    .trim();

  const prompt = `You are a helpful programming assistant inside the Evangadi AI-powered forum.

Scope:
- Explain JavaScript, React, Node.js, Express, MySQL, HTML, CSS, APIs, debugging, Git, databases, and computer science concepts.
- Give beginner-friendly, accurate, practical explanations.
- Use step-by-step guidance and short code examples when useful.
- Treat follow-up questions as part of the current conversation.
- If a question is outside programming or forum learning support, briefly redirect it back to programming topics.
- Do not invent forum questions, URLs, user names, or source citations.
- State assumptions when details are missing.

User name: ${userName}

Conversation context:
${context || "(no previous messages)"}

Latest user message:
${message}`;

  try {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        maxOutputTokens: 1200,
        httpOptions: {
          timeout: REQUEST_TIMEOUT_MS,
          retryOptions: { attempts: 1 },
        },
      },
    });

    const reply = String(response?.text || "").trim();
    if (!reply) throw new Error("Gemini returned an empty response");

    return { reply, model: MODEL };
  } catch (error) {
    const status = getStatus(error);
    console.error("Gemini chatbot request failed:", { model: MODEL, status });

    if (status === 429) {
      throw new ServiceUnavailableError(
        "Gemini is rate limited or over quota. Please try again later.",
      );
    }

    throw new ServiceUnavailableError(
      "The AI assistant is temporarily unavailable. Please try again later.",
    );
  }
}
