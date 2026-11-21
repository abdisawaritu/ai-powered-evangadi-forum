import { GoogleGenAI } from "@google/genai";

const getGenAIClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    return null;
  }
  try {
    return new GoogleGenAI({ apiKey });
  } catch (error) {
    console.warn("Failed to initialize GoogleGenAI client:", error.message);
    return null;
  }
};

/**
 * Clean and parse JSON response from Gemini model output.
 */
const parseGeminiJson = (text, fallback) => {
  try {
    const cleaned = text
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();
    return JSON.parse(cleaned);
  } catch (err) {
    return fallback;
  }
};

/**
 * Heuristic fallback for question draft coaching.
 */
const fallbackQuestionTips = (title = "", content = "") => {
  const tips = [];
  const combined = `${title} ${content}`.toLowerCase();

  if (!content.includes("```")) {
    tips.push(
      "Consider adding a fenced code snippet (using ```) showing minimal reproducible code.",
    );
  }
  if (
    !combined.includes("error") &&
    !combined.includes("exception") &&
    !combined.includes("fail")
  ) {
    tips.push(
      "Include the exact error message or terminal stack trace if applicable.",
    );
  }
  if (!combined.includes("expected") && !combined.includes("tried")) {
    tips.push(
      "Specify what you expected to happen versus what actually happened, and what solutions you tried.",
    );
  }
  if (title.length < 15) {
    tips.push(
      "Make the title more descriptive by including the technology and specific issue.",
    );
  }
  if (tips.length === 0) {
    tips.push(
      "Your question looks clear and well-structured! Ensure code snippets are clean before publishing.",
    );
  }
  return tips;
};

/**
 * Generates coaching tips for question drafts.
 */
export const generateQuestionDraftCoachService = async ({
  title = "",
  content,
}) => {
  const ai = getGenAIClient();
  const textModel = process.env.GEMINI_TEXT_MODEL || "gemini-2.5-flash-lite";

  if (!ai) {
    return {
      tips: fallbackQuestionTips(title, content),
    };
  }

  const prompt = `You are an expert programming forum coach for learners and developers.
Review the following forum question draft. Provide 2-4 concise, highly practical, constructive tips to help the author improve clarity, reproducibility, and get faster answers.

Title: ${title || "(No title provided)"}
Content:
${content}

Respond strictly with valid JSON without markdown wrapping:
{
  "tips": ["tip 1", "tip 2", "tip 3"]
}`;

  try {
    const response = await ai.models.generateContent({
      model: textModel,
      contents: prompt,
    });

    const responseText = response.text || "";
    const parsed = parseGeminiJson(responseText, null);
    if (parsed && Array.isArray(parsed.tips) && parsed.tips.length > 0) {
      return { tips: parsed.tips };
    }
    return { tips: fallbackQuestionTips(title, content) };
  } catch (error) {
    console.warn("Gemini generateContent error in draft coach:", error.message);
    return { tips: fallbackQuestionTips(title, content) };
  }
};

/**
 * Heuristic fallback for answer fit evaluation.
 */
const fallbackAnswerFit = (
  questionTitle = "",
  questionContent = "",
  answerText = "",
) => {
  const qWords =
    `${questionTitle} ${questionContent}`
      .toLowerCase()
      .match(/\b[a-z]{3,}\b/g) || [];
  const aWords = answerText.toLowerCase().match(/\b[a-z]{3,}\b/g) || [];

  const commonWords = qWords.filter((w) => aWords.includes(w));
  const uniqueCommon = new Set(commonWords);

  if (uniqueCommon.size >= 5 && answerText.length >= 80) {
    return {
      level: "strong",
      note: "Your answer directly addresses the terminology and concepts mentioned in the question.",
    };
  } else if (uniqueCommon.size >= 2 || answerText.length >= 40) {
    return {
      level: "partial",
      note: "Your answer is somewhat relevant. Consider adding concrete steps or code examples to make it stronger.",
    };
  } else {
    return {
      level: "weak",
      note: "The draft answer appears vague or doesn’t clearly reference the problem described in the question.",
    };
  }
};

/**
 * Assesses how well an answer addresses a question.
 */
export const assessAnswerAgainstQuestionService = async ({
  questionTitle,
  questionContent,
  answerText,
}) => {
  const ai = getGenAIClient();
  const textModel = process.env.GEMINI_TEXT_MODEL || "gemini-2.5-flash-lite";

  if (!ai) {
    return fallbackAnswerFit(questionTitle, questionContent, answerText);
  }

  const prompt = `You are a technical forum evaluator.
Evaluate how well the following draft answer addresses the user's question.
Determine the fit level as exactly one of: "strong", "partial", or "weak".
Provide a helpful, encouraging 1-2 sentence note explaining the score.

Question Title: ${questionTitle}
Question Content:
${questionContent}

Draft Answer:
${answerText}

Respond strictly with valid JSON without markdown wrapping:
{
  "level": "strong" | "partial" | "weak",
  "note": "explanation note"
}`;

  try {
    const response = await ai.models.generateContent({
      model: textModel,
      contents: prompt,
    });

    const responseText = response.text || "";
    const parsed = parseGeminiJson(responseText, null);
    if (
      parsed &&
      ["strong", "partial", "weak"].includes(parsed.level) &&
      parsed.note
    ) {
      return {
        level: parsed.level,
        note: parsed.note,
      };
    }
    return fallbackAnswerFit(questionTitle, questionContent, answerText);
  } catch (error) {
    console.warn("Gemini generateContent error in answer fit:", error.message);
    return fallbackAnswerFit(questionTitle, questionContent, answerText);
  }
};
