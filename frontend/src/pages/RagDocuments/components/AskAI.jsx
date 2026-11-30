
import { useState, useEffect, useRef, useId } from "react";
import { Sparkles, LoaderCircle } from "lucide-react";
import { queryDocument } from "../../../services/rag/rag.service.js";
import RagAnswerBody from "../../../components/RagAnswerBody/RagAnswerBody.jsx";
import styles from "./AskAI.module.css";

// Reset the AI section when the selected document
// or its processing status changes.
export default function AskAI({ activeDocument }) {
  const documentId = activeDocument?.document_id;
  const documentStatus = activeDocument?.status;

  return (
    <AskAIContent
      key={`${documentId ?? "none"}-${documentStatus ?? "none"}`}
      documentId={documentId}
      documentStatus={documentStatus}
    />
  );
}

function AskAIContent({ documentId, documentStatus }) {
  // 1. State management
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [citations, setCitations] = useState([]);
  const [isAsking, setIsAsking] = useState(false);
  const [answerError, setAnswerError] = useState("");

  // 2. Request cancellation and accessibility
  const abortControllerRef = useRef(null);
  const questionId = useId();

  // 3. Validate document readiness
  const isDocumentReady =
    Number.isInteger(documentId) &&
    documentId > 0 &&
    documentStatus === "ready";

  const canAsk =
    isDocumentReady &&
    question.trim().length > 0 &&
    !isAsking;

  // 4. Cancel outstanding requests on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // 5. Handle AI question submission
  const handleAsk = async (event) => {
    event.preventDefault();

    if (!canAsk || abortControllerRef.current) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsAsking(true);
    setAnswerError("");
    setAnswer("");
    setCitations([]);

    try {
      const data = await queryDocument(
        documentId,
        question.trim(),
        controller.signal
      );

      if (controller.signal.aborted) return;

      // Validate the expected answer
      if (
        typeof data?.answer !== "string" ||
        !data.answer.trim()
      ) {
        throw new Error("Invalid AI answer response.");
      }

      setAnswer(data.answer);

      setCitations(
        Array.isArray(data.citations)
          ? data.citations
          : []
      );
    } catch (error) {
      if (controller.signal.aborted) return;

      const message =
        error.response?.data?.message ||
        error.response?.data?.msg;

      setAnswerError(
        typeof message === "string" && message.trim()
          ? `Could not get an answer. ${message}`
          : "Could not get an answer. Please try again."
      );
    } finally {
      if (!controller.signal.aborted) {
        setIsAsking(false);
      }

      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  // 6. Render the Ask with AI section
  return (
    <section className={styles.section}>
      <h3 className={styles.title}>Ask with AI</h3>

      <p className={styles.description}>
        Answers use only retrieved excerpts from this PDF,
        with citations where possible. When the document
        includes code, the reply may show it in formatted
        blocks you can copy.
      </p>

      <form
        className={styles.form}
        onSubmit={handleAsk}
        aria-busy={isAsking}
      >
        <label
          className={styles.label}
          htmlFor={questionId}
        >
          Question
        </label>

        <textarea
          id={questionId}
          className={styles.textarea}
          rows={4}
          value={question}
          onChange={(event) =>
            setQuestion(event.target.value)
          }
          placeholder="Ask a clear question in plain language. If the document does not cover it, the model should say so."
          disabled={!isDocumentReady || isAsking}
        />

        <button
          className={styles.button}
          type="submit"
          disabled={!canAsk}
        >
          {isAsking ? (
            <LoaderCircle
              size={16}
              className={styles.spinner}
              aria-hidden="true"
            />
          ) : (
            <Sparkles size={16} aria-hidden="true" />
          )}

          {isAsking ? "Asking..." : "Ask"}
        </button>
      </form>

      {!isDocumentReady && (
        <p className={styles.statusMessage}>
          Select a ready document to ask a question.
        </p>
      )}

      {isAsking && (
        <p className={styles.statusMessage} role="status">
          Retrieving relevant passages and generating
          an answer...
        </p>
      )}

      {answerError && (
        <div className={styles.error} role="alert">
          {answerError}
        </div>
      )}

      {answer && (
        <div className={styles.answerContainer}>
          <h4 className={styles.answerTitle}>
            <Sparkles size={16} aria-hidden="true" />
            AI answer
          </h4>

          <RagAnswerBody
            answer={answer}
            citations={citations}
          />
        </div>
      )}
    </section>
  );
}
