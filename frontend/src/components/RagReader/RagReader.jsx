/**
 * Reader panel of the RAG Documents page: shows the selected PDF inline.
 *
 * Selection lives in the page. This component only receives the selected
 * document (or null) and owns the PDF object URL: it creates one for a ready
 * document and revokes it when the selection changes or the page unmounts.
 */
import { useEffect, useState } from "react";
import { fetchPdfObjectUrl } from "../../services/rag/rag.service.js";
import styles from "./RagReader.module.css";

/**
 * @param {{ document: { documentId: number|string, title: string, status: string } | null }} props
 */
function RagReader({ document }) {
  const documentId = document?.documentId;
  const isReady = document?.status === "ready";

  // The result is tagged with the document it belongs to, so a result for a
  // previous selection is never shown for the current one.
  const [preview, setPreview] = useState({
    documentId: null,
    url: null,
    error: null,
  });

  useEffect(() => {
    if (!isReady || documentId == null) return undefined;

    let cancelled = false;
    let createdUrl = null;

    fetchPdfObjectUrl(documentId)
      .then((url) => {
        if (cancelled) {
          // The selection changed while downloading: drop this URL.
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setPreview({ documentId, url, error: null });
      })
      .catch((error) => {
        if (cancelled) return;
        setPreview({ documentId, url: null, error: error.message });
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [documentId, isReady]);

  if (!document) {
    return (
      <section className={styles.ragReader}>
        <div className={styles.ragReader__notice}>
          Choose a document from the library to open the reader, run semantic
          search over its text, and ask questions with AI-assisted answers
          grounded in that file.
        </div>
      </section>
    );
  }

  if (!isReady) {
    return (
      <section className={styles.ragReader}>
        <div className={styles.ragReader__notice}>
          This document is not ready for preview or AI tools. Current status:{" "}
          <strong>{document.status}</strong>.
        </div>
      </section>
    );
  }

  const current = preview.documentId === documentId ? preview : null;

  let body;
  if (current?.error) {
    body = (
      <div className={styles.ragReader__error} role="alert">
        {current.error}
      </div>
    );
  } else if (current?.url) {
    body = (
      <iframe
        className={styles.ragReader__frame}
        src={current.url}
        title={document.title}
      />
    );
  } else {
    body = (
      <div className={styles.ragReader__loading} role="status">
        Loading document preview...
      </div>
    );
  }

  return (
    <section className={styles.ragReader} aria-labelledby="rag-reader-title">
      <header className={styles.ragReader__header}>
        <h2 id="rag-reader-title" className={styles.ragReader__title}>
          Reader
        </h2>
        <p className={styles.ragReader__subtitle}>
          Inline preview of the selected PDF.
        </p>
      </header>
      {body}
    </section>
  );
}

export default RagReader;
