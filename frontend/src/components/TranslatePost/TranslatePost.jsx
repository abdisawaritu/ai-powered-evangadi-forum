import { useState } from "react";
import { translatePost } from "../../services/translation/translation.service.js";
import styles from "./TranslatePost.module.css";

const LANGUAGES = [
  { code: "am", label: "Amharic" },
  { code: "om", label: "Afaan Oromo" },
  { code: "en", label: "English" },
];

export default function TranslatePost({ text }) {
  const [targetLanguage, setTargetLanguage] = useState("am");
  const [translation, setTranslation] = useState(null);
  const [showTranslation, setShowTranslation] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleTranslate() {
    if (translation?.targetLanguage === targetLanguage) {
      setShowTranslation(true);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const result = await translatePost(text, targetLanguage);
      setTranslation(result);
      setShowTranslation(true);
    }  catch (error) {
  console.error("Translation request failed:", error);

  setError(
    error.response?.data?.msg ||
    `Translation request failed (${error.response?.status || "network error"}).`,
  );

    } finally {
      setLoading(false);
    }
  }

  return (
    <section className={styles.wrapper}>
      <div className={styles.controls}>
        <label>
          Translate to{" "}
          <select
            value={targetLanguage}
            onChange={(event) => {
              setTargetLanguage(event.target.value);
              setShowTranslation(false);
            }}
            disabled={loading}
          >
            {LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </select>
        </label>

        <button type="button" onClick={handleTranslate} disabled={loading}>
          {loading ? "Translating…" : "Translate"}
        </button>

        {translation && (
          <button
            type="button"
            onClick={() => setShowTranslation((visible) => !visible)}
          >
            {showTranslation ? "Show original" : "Show translation"}
          </button>
        )}
      </div>

      {error && <p className={styles.error}>{error}</p>}

      {showTranslation && translation && (
        <div className={styles.translation} aria-live="polite">
          <p className={styles.label}>
            Machine translated ·{" "}
            {
              LANGUAGES.find(
                (language) => language.code === translation.targetLanguage,
              )?.label
            }
          </p>
          <p className={styles.text}>{translation.translatedText}</p>
        </div>
      )}
    </section>
  );
}
