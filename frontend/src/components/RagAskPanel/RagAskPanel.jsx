import { useRef, useState } from "react";
import { FileText, Sparkles } from "lucide-react";
import RagAnswerBody from "../RagAnswerBody/RagAnswerBody.jsx";
import { ragService } from "../../services/rag/rag.service.js";
import styles from "./RagAskPanel.module.css";

// Backend limit for the question (after trimming).
const MAX_QUESTION_LENGTH = 2000;

/** Friendly message plus the safe backend detail (decision 4). */
function getAskErrorMessage(error) {
  if (error?.code === "ECONNABORTED") {
    return "Could not get an answer. The AI took too long to respond. Please try again.";
  }
  const detail =
    error?.response?.data?.msg ||
    error?.response?.data?.message ||
    error?.message ||
    "";
  return detail
    ? `Could not get an answer. ${detail}`
    : "Could not get an answer. Please try again.";
}

/** "Page 3", "Pages 1–3" or "Page unknown" (backend page_start/page_end). */
function formatPageRange(start, end) {
  if (start == null) return "Page unknown";
  if (end == null || end === start) return `Page ${start}`;
  return `Pages ${start}–${end}`;
}

/**
 * "Ask with AI" section of the Knowledge Base workspace (designs:
 * rag-preview-loading, rag-ask-error). Calls POST /query and renders
 * `data.answer` with RagAnswerBody plus one chip per `data.citations[]`
 * entry ({ ref, chunk_index, chunk_id, page_start, page_end, page? }). The
 * `[n]` markers in the answer refer to `ref`. Clicking a chip asks the reader
 * to open `page` (the page holding the cited text), else `page_start`.
 *
 * @param {{
 *   document: { document_id: number, title: string },
 *   onOpenPage: (page: number) => void,
 * }} props
 */
export default function RagAskPanel({ document, onOpenPage }) {
  const documentId = document.document_id;
  const [question, setQuestion] = useState("");
  // { status: "idle" } | { status: "loading" } | { status: "error", message }
  // | { status: "answered", question, answer, citations }
  const [ask, setAsk] = useState({ status: "idle" });
  const [validationError, setValidationError] = useState("");
  const latestRequestRef = useRef(0);
  // Blocks Enter/second submits while a request is running.
  const inFlightRef = useRef(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (inFlightRef.current) return;
    const trimmed = question.trim();
    if (!trimmed) {
      setValidationError("Enter a question.");
      return;
    }
    if (trimmed.length > MAX_QUESTION_LENGTH) {
      setValidationError(
        `The question can be at most ${MAX_QUESTION_LENGTH.toLocaleString("en-US")} characters (currently ${trimmed.length.toLocaleString("en-US")}).`,
      );
      return;
    }
    setValidationError("");

    const requestId = latestRequestRef.current + 1;
    latestRequestRef.current = requestId;
    inFlightRef.current = true;
    setAsk({ status: "loading" });
    try {
      const response = await ragService.queryDocument(documentId, trimmed);
      const answer = response?.data?.answer;
      const citations = response?.data?.citations;
      if (typeof answer !== "string" || !answer.trim() || !Array.isArray(citations)) {
        throw new Error("The server returned an unexpected answer.");
      }
      if (latestRequestRef.current !== requestId) return;
      setAsk({ status: "answered", question: trimmed, answer, citations });
    } catch (error) {
      if (latestRequestRef.current !== requestId) return;
      setAsk({ status: "error", message: getAskErrorMessage(error) });
    } finally {
      if (latestRequestRef.current === requestId) inFlightRef.current = false;
    }
  };

  const isLoading = ask.status === "loading";

  return (
    <section className={styles.ragAsk} aria-labelledby="rag-ask-title">
      <header className={styles.ragAsk__header}>
        <h2 className={styles.ragAsk__title} id="rag-ask-title">
          Ask with AI
        </h2>
        <p className={styles.ragAsk__subtitle}>
          Answers use only retrieved excerpts from this PDF, with citations
          where possible. When the document includes code, the reply may show
          it in formatted blocks you can copy.
        </p>
      </header>

      <form className={styles.ragAsk__form} onSubmit={handleSubmit} noValidate>
        <label className={styles.ragAsk__label} htmlFor="rag-ask-question">
          Question
        </label>
        <textarea
          id="rag-ask-question"
          className={styles.ragAsk__textarea}
          placeholder="Ask a clear question in plain language. If the document does not cover it, the model should say so."
          rows={3}
          value={question}
          onChange={(event) => {
            setQuestion(event.target.value);
            if (validationError) setValidationError("");
          }}
          aria-invalid={Boolean(validationError)}
          aria-describedby={validationError ? "rag-ask-validation" : undefined}
        />
        {validationError && (
          <p
            className={styles.ragAsk__validation}
            id="rag-ask-validation"
            role="alert"
          >
            {validationError}
          </p>
        )}
        <div>
          <button
            type="submit"
            className={styles.ragAsk__button}
            disabled={isLoading}
            aria-busy={isLoading}
          >
            <Sparkles size={16} aria-hidden />
            {isLoading ? "Asking..." : "Ask"}
          </button>
        </div>
      </form>

      {ask.status === "error" && (
        <div className={styles.ragAsk__error} role="alert">
          {ask.message}
        </div>
      )}

      {ask.status === "loading" && (
        <p className={styles.ragAsk__status} role="status">
          Generating an answer from this document...
        </p>
      )}

      {ask.status === "answered" && (
        <div
          className={`${styles.ragAsk__answer} ${
            ask.citations.length === 0 ? styles["ragAsk__answer--noSources"] : ""
          }`}
          role="status"
        >
          <p className={styles.ragAsk__answerLabel}>Answer</p>
          <RagAnswerBody>{ask.answer}</RagAnswerBody>

          {ask.citations.length > 0 ? (
            <div className={styles.ragAsk__sources}>
              <p className={styles.ragAsk__sourcesLabel}>Sources</p>
              <ul className={styles.ragAsk__chips}>
                {ask.citations.map((citation) => {
                  const pages = formatPageRange(
                    citation.page_start,
                    citation.page_end,
                  );
                  return (
                    <li key={`${citation.ref}-${citation.chunk_id}`}>
                      {citation.page_start == null ? (
                        <span className={styles.ragAsk__chip}>
                          [{citation.ref}] {pages}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className={`${styles.ragAsk__chip} ${styles["ragAsk__chip--link"]}`}
                          onClick={() =>
                            onOpenPage(citation.page ?? citation.page_start)
                          }
                          title={`Open page ${citation.page ?? citation.page_start} in the reader`}
                        >
                          <FileText size={13} aria-hidden />[{citation.ref}]{" "}
                          {pages}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <p className={styles.ragAsk__noSources}>
              No sources were cited: the document does not appear to cover
              this question.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
