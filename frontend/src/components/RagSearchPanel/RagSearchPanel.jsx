import { useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { ragService } from "../../services/rag/rag.service.js";
import styles from "./RagSearchPanel.module.css";

// Backend limit for the search text (after trimming).
const MAX_QUERY_LENGTH = 2000;

/** Friendly message plus the safe backend detail (decision 4). */
function getSearchErrorMessage(error) {
  if (error?.code === "ECONNABORTED") {
    return "Search failed. The request took too long. Please try again.";
  }
  const detail =
    error?.response?.data?.msg ||
    error?.response?.data?.message ||
    error?.message ||
    "";
  return detail ? `Search failed. ${detail}` : "Search failed. Please try again.";
}

/** "Page 3", "Pages 2–3" or "Page unknown". */
function formatPageRange(start, end) {
  if (start == null) return "Page unknown";
  if (end == null || end === start) return `Page ${start}`;
  return `Pages ${start}–${end}`;
}

/**
 * Semantic search section of the Knowledge Base workspace (designs:
 * rag-preview-loading, rag-search-error). Rendered below the reader for
 * READY documents only; the page gives it `key={document_id}`, so switching
 * documents starts with an empty search.
 *
 * @param {{ document: { document_id: number, title: string } }} props
 */
export default function RagSearchPanel({ document }) {
  const documentId = document.document_id;
  const [query, setQuery] = useState("");
  // { status: "idle" } | { status: "loading" } | { status: "error", message }
  // | { status: "success", query, results }
  const [search, setSearch] = useState({ status: "idle" });
  const [validationError, setValidationError] = useState("");
  // Only the latest submission may update the results.
  const latestRequestRef = useRef(0);
  // Blocks a second submit (e.g. Enter in the input) while one is running;
  // the disabled button alone does not stop form submission by keyboard.
  const inFlightRef = useRef(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (inFlightRef.current) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setValidationError("Enter a search query.");
      return;
    }
    if (trimmed.length > MAX_QUERY_LENGTH) {
      setValidationError(
        `The search query can be at most ${MAX_QUERY_LENGTH.toLocaleString("en-US")} characters (currently ${trimmed.length.toLocaleString("en-US")}).`,
      );
      return;
    }
    setValidationError("");

    const requestId = latestRequestRef.current + 1;
    latestRequestRef.current = requestId;
    inFlightRef.current = true;
    setSearch({ status: "loading" });
    try {
      const response = await ragService.searchDocument(documentId, trimmed);
      const results = response?.data?.results;
      if (!Array.isArray(results)) {
        throw new Error("The server returned an unexpected search response.");
      }
      if (latestRequestRef.current !== requestId) return;
      setSearch({
        status: "success",
        query: response.data.query ?? trimmed,
        results,
      });
    } catch (error) {
      if (latestRequestRef.current !== requestId) return;
      setSearch({ status: "error", message: getSearchErrorMessage(error) });
    } finally {
      if (latestRequestRef.current === requestId) inFlightRef.current = false;
    }
  };

  const isLoading = search.status === "loading";

  return (
    <section className={styles.ragSearch} aria-labelledby="rag-search-title">
      <header className={styles.ragSearch__header}>
        <h2 className={styles.ragSearch__title} id="rag-search-title">
          Semantic search
        </h2>
        <p className={styles.ragSearch__subtitle}>
          Finds passages by meaning (embeddings), not only exact keywords.
        </p>
      </header>

      <form className={styles.ragSearch__form} onSubmit={handleSubmit} noValidate>
        <label className={styles.ragSearch__label} htmlFor="rag-search-query">
          Search query
        </label>
        <input
          id="rag-search-query"
          type="search"
          className={styles.ragSearch__input}
          placeholder="Describe the topic or phrase you are looking for"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            if (validationError) setValidationError("");
          }}
          aria-invalid={Boolean(validationError)}
          aria-describedby={validationError ? "rag-search-validation" : undefined}
        />
        {validationError && (
          <p
            className={styles.ragSearch__validation}
            id="rag-search-validation"
            role="alert"
          >
            {validationError}
          </p>
        )}
        <div>
          <button
            type="submit"
            className={styles.ragSearch__button}
            disabled={isLoading}
            aria-busy={isLoading}
          >
            <Sparkles size={16} aria-hidden />
            {isLoading ? "Searching..." : "Search"}
          </button>
        </div>
      </form>

      {search.status === "error" && (
        <div className={styles.ragSearch__error} role="alert">
          {search.message}
        </div>
      )}

      {search.status === "loading" && (
        <p className={styles.ragSearch__status} role="status">
          Searching this document...
        </p>
      )}

      {search.status === "success" &&
        (search.results.length === 0 ? (
          <p className={styles.ragSearch__empty} role="status">
            No passages in this document matched “{search.query}”. Try
            different wording.
          </p>
        ) : (
          <div className={styles.ragSearch__results}>
            <p className={styles.ragSearch__status} role="status">
              {search.results.length}{" "}
              {search.results.length === 1 ? "passage" : "passages"} found for
              “{search.query}”, most relevant first.
            </p>
            <ol className={styles.ragSearch__list}>
              {search.results.map((result) => (
                <li key={result.chunk_id} className={styles.ragSearch__card}>
                  <div className={styles.ragSearch__cardMeta}>
                    <span className={styles.ragSearch__pages}>
                      {formatPageRange(result.page_start, result.page_end)}
                    </span>
                    <span className={styles.ragSearch__score}>
                      Similarity score:{" "}
                      {Number.isFinite(result.score)
                        ? result.score.toFixed(3)
                        : "—"}
                    </span>
                  </div>
                  <p className={styles.ragSearch__excerpt}>{result.excerpt}</p>
                </li>
              ))}
            </ol>
          </div>
        ))}
    </section>
  );
}
