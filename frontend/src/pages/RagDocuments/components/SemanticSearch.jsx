
import { useState, useEffect, useRef, useId } from "react";
import { Sparkles, LoaderCircle } from "lucide-react";
import { searchInDocument } from "../../../services/rag/rag.service.js";
import styles from "./SemanticSearch.module.css";

// Reset the search section when the selected document
// or its processing status changes.
export default function SemanticSearch({ activeDocument }) {
  const documentId = activeDocument?.document_id;
  const documentStatus = activeDocument?.status;

  return (
    <SemanticSearchContent
      key={`${documentId ?? "none"}-${documentStatus ?? "none"}`}
      documentId={documentId}
      documentStatus={documentStatus}
    />
  );
}

function SemanticSearchContent({ documentId, documentStatus }) {
  // 1. State management
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [hasSearched, setHasSearched] = useState(false);

  // 2. Request cancellation and accessibility
  const abortControllerRef = useRef(null);
  const inputId = useId();

  // 3. Determine whether the selected document is ready
  const isDocumentReady =
    Number.isInteger(documentId) &&
    documentId > 0 &&
    documentStatus === "ready";

  const canSearch =
    isDocumentReady &&
    searchQuery.trim().length > 0 &&
    !isSearching;

  // 4. Cancel outstanding requests when the component unmounts
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // 5. Handle semantic search
  const handleSearch = async (event) => {
    event.preventDefault();

    if (!canSearch || abortControllerRef.current) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsSearching(true);
    setSearchError("");
    setSearchResults([]);
    setHasSearched(false);

    try {
      const data = await searchInDocument(
        documentId,
        searchQuery.trim(),
        controller.signal
      );

      // Ignore a response if the request was cancelled
      if (controller.signal.aborted) return;

      // Verify that the backend returned the expected data
      if (!Array.isArray(data?.results)) {
        throw new Error("Invalid search response.");
      }

      setSearchResults(data.results);
      setHasSearched(true);
    } catch (error) {
      // Cancellation is not a search failure
      if (controller.signal.aborted) return;

      const message =
        error.response?.data?.message ||
        error.response?.data?.msg;

      setSearchError(
        typeof message === "string" && message.trim()
          ? `Search failed. ${message}`
          : "Search failed. Please try again."
      );
    } finally {
      if (!controller.signal.aborted) {
        setIsSearching(false);
      }

      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  // 6. Render the Semantic Search section
  return (
    <section className={styles.section}>
      <h3 className={styles.title}>Semantic search</h3>

      <p className={styles.description}>
        Finds passages by meaning (embeddings), not only
        exact keywords.
      </p>

      <form
        className={styles.form}
        onSubmit={handleSearch}
        aria-busy={isSearching}
      >
        <label className={styles.label} htmlFor={inputId}>
          Search query
        </label>

        <input
          id={inputId}
          className={styles.input}
          type="text"
          value={searchQuery}
          onChange={(event) =>
            setSearchQuery(event.target.value)
          }
          placeholder="Describe the topic or phrase you are looking for"
          disabled={!isDocumentReady || isSearching}
        />

        <button
          className={styles.button}
          type="submit"
          disabled={!canSearch}
        >
          {isSearching ? (
            <LoaderCircle
              size={16}
              className={styles.spinner}
              aria-hidden="true"
            />
          ) : (
            <Sparkles size={16} aria-hidden="true" />
          )}

          {isSearching ? "Searching..." : "Search"}
        </button>
      </form>

      {!isDocumentReady && (
        <p className={styles.statusMessage}>
          Select a ready document to use semantic search.
        </p>
      )}

      {searchError && (
        <div className={styles.error} role="alert">
          {searchError}
        </div>
      )}

      {isSearching && (
        <p className={styles.statusMessage} role="status">
          Searching for relevant passages...
        </p>
      )}

      {hasSearched && searchResults.length === 0 && (
        <p className={styles.statusMessage} role="status">
          No matching passages found. Try a different query.
        </p>
      )}

      {searchResults.length > 0 && (
        <div className={styles.results}>
          <h4 className={styles.resultsTitle} role="status">
            Matching passages ({searchResults.length})
          </h4>

          <ul className={styles.resultList}>
            {searchResults.map((result) => (
              <li
                key={result.chunkId}
                className={styles.resultItem}
              >
                <div className={styles.resultHeader}>
                  <span className={styles.chunkLabel}>
                    Chunk {result.chunkIndex}
                  </span>

                  <span className={styles.score}>
                    Similarity: {result.score.toFixed(2)}
                  </span>
                </div>

                <p className={styles.excerpt}>
                  {result.excerpt}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
