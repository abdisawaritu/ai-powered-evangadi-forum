import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const model = process.env.GEMINI_TEXT_MODEL || "gemini-3.8-flash";

const LANGUAGES = {
  en: "English",
  am: "Amharic",
  om: "Afaan Oromo",
};

export function isSupportedLanguage(language) {
  return Object.hasOwn(LANGUAGES, language);
}

// export async function translateText(text, targetLanguage) {
//   const languageName = LANGUAGES[targetLanguage];

//   if (!languageName) {
//     throw new Error("Unsupported target language");
//   }

//   const prompt = `
// Translate the forum post below into ${languageName}.

// Rules:
// - Translate the natural-language text only.
// - Keep programming code, inline code, URLs, and Markdown structure unchanged.
// - Keep technical identifiers and variable names unchanged.
// - Do not add explanations or commentary.
// - Return only the translated post.

// Forum post:
// ${text}
// `.trim();

//   const response = await ai.models.generateContent({
//     model,
//     contents: prompt,
//   });

//   const translatedText = response.text?.trim();

//   if (!translatedText) {
//     throw new Error("The translation provider returned an empty response");
//   }

//   return translatedText;
// }

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isTemporaryProviderError(error) {
  const details = [
    error?.status,
    error?.error?.status,
    error?.message,
    JSON.stringify(error?.error ?? {}),
  ]
    .filter(Boolean)
    .join(" ")
    .toUpperCase();

  return (
    details.includes("503") ||
    details.includes("UNAVAILABLE") ||
    details.includes("HIGH DEMAND")
  );
}

async function generateTranslation(modelName, prompt) {
  const response = await ai.models.generateContent({
    model: modelName,
    contents: prompt,
  });

  const translatedText = response.text?.trim();

  if (!translatedText) {
    throw new Error("Gemini returned an empty translation");
  }

  return translatedText;
}

export async function translateText(text, targetLanguage) {
  const languageName = LANGUAGES[targetLanguage];

  if (!languageName) {
    throw new Error("Unsupported target language");
  }

  const prompt = `
Translate the forum post below into ${languageName}.

Rules:
- Translate natural-language text only.
- Keep programming code, inline code, URLs, and Markdown structure unchanged.
- Keep technical identifiers and variable names unchanged.
- Do not add explanations or commentary.
- Return only the translated post.

Forum post:
${text}
`.trim();

  const primaryModel = process.env.GEMINI_TEXT_MODEL || "gemini-3.8-flash";
  const fallbackModel = "gemini-3.6-flash";

  try {
    return await generateTranslation(primaryModel, prompt);
  } catch (error) {
    if (!isTemporaryProviderError(error)) throw error;

    console.warn(`${primaryModel} is temporarily unavailable; retrying once.`);
    await sleep(700);

    try {
      return await generateTranslation(primaryModel, prompt);
    } catch (retryError) {
      if (!isTemporaryProviderError(retryError)) throw retryError;

      console.warn(`Retrying with fallback model ${fallbackModel}.`);
      return await generateTranslation(fallbackModel, prompt);
    }
  }
}