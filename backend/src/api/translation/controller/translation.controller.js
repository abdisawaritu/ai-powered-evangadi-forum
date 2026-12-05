import { isSupportedLanguage, translateText } from "../service/translation.service.js";

// 12,000 for the post body, plus a question title (255) sent with it.
const MAX_TEXT_LENGTH = 12_300;

export async function createTranslation(req, res, next) {
  try {
    const { text, targetLanguage } = req.body ?? {};

    if (typeof text !== "string" || !text.trim()) {
      return res.status(400).json({
        msg: "text is required",
      });
    }

    if (text.length > MAX_TEXT_LENGTH) {
      return res.status(400).json({
        msg: `text must be ${MAX_TEXT_LENGTH} characters or fewer`,
      });
    }

    if (!isSupportedLanguage(targetLanguage)) {
      return res.status(400).json({
        msg: "targetLanguage must be one of: en, am, om",
      });
    }

    const translatedText = await translateText(text, targetLanguage);

    return res.status(200).json({
      data: {
        translatedText,
        targetLanguage,
        machineTranslated: true,
      },
    });
  } catch (error) {
    // Use your project's existing error handler. Avoid returning provider
    // details or secrets to the browser.
    console.error("Translation failed:", error.message);

    return res.status(503).json({
      msg: "Translation is temporarily unavailable",
    });
  }
}
