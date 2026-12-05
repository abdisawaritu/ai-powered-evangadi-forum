/**
 * Knowledge Base (/rag-documents): private PDF library.
 * Design: frontend/ui-designs/rag-documents/. Guide: frontend/docs/RAG_FRONTEND_IMPLEMENTATION_GUIDE.md.
 *
 * Phase 2: intro card, library list (loading / empty / error / populated),
 * selection and the right-panel states. Phase 3: PDF upload (auto-selects the
 * new document, ready or failed). Phase 4: delete with inline confirmation.
 * Phase 5: PDF reader for ready documents. Phase 6: semantic search below the
 * reader. Phase 7: Ask with AI below search; citation chips open their page
 * in the reader.
 */
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import RagLibrary from "../../components/RagLibrary/RagLibrary.jsx";
import RagReader from "../../components/RagReader/RagReader.jsx";
import RagSearchPanel from "../../components/RagSearchPanel/RagSearchPanel.jsx";
import RagAskPanel from "../../components/RagAskPanel/RagAskPanel.jsx";
import { ragService } from "../../services/rag/rag.service.js";
import styles from "./RagDocuments.module.css";

/** Safe, specific detail from the backend (`{ msg }`) or the network layer. */
function getErrorDetail(error) {
  return (
    error?.response?.data?.msg ||
    error?.response?.data?.message ||
    error?.message ||
    ""
  );
}

/** Friendly upload failure text plus the safe backend detail. */
function getUploadErrorMessage(error) {
  if (error?.code === "ECONNABORTED") {
    return "Upload failed. The server took too long to process the PDF. Please try again.";
  }
  const detail = getErrorDetail(error);
  return detail
    ? `Upload failed. ${detail}`
    : "Upload failed. Please try again.";
}

export default function RagDocuments() {
  // null = first request in flight; afterwards { status: "success", documents }
  // or { status: "error", detail }. Reloads keep the current list on screen.
  const [requestState, setRequestState] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  // Incremented to re-fetch the list (e.g. after an upload).
  const [reloadKey, setReloadKey] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  // Synchronous guards against double submits before React re-renders.
  const uploadInFlightRef = useRef(false);
  const deleteInFlightRef = useRef(false);
  const [searchParams] = useSearchParams();

  /**
   * Upload, then select the new document (ready or failed) and refresh the
   * list. Resolves "" on success or the error message to show.
   */
  const handleUpload = async (file) => {
    if (uploadInFlightRef.current) return "An upload is already in progress.";
    uploadInFlightRef.current = true;
    setIsUploading(true);
    try {
      const response = await ragService.uploadDocument(file);
      const uploaded = response?.data;
      if (!uploaded || uploaded.document_id == null) {
        throw new Error("The server returned an unexpected upload response.");
      }
      // Show it immediately (newest first); the reload confirms the list.
      setRequestState((previous) => ({
        status: "success",
        documents: [
          uploaded,
          ...(previous?.status === "success"
            ? previous.documents.filter(
                (document) => document.document_id !== uploaded.document_id,
              )
            : []),
        ],
      }));
      setSelectedId(uploaded.document_id);
      setReloadKey((key) => key + 1);
      return "";
    } catch (error) {
      return getUploadErrorMessage(error);
    } finally {
      uploadInFlightRef.current = false;
      setIsUploading(false);
    }
  };

  /** Remove a document from the list and clear it if it was selected. */
  const removeFromList = (documentId) => {
    setRequestState((previous) =>
      previous?.status === "success"
        ? {
            ...previous,
            documents: previous.documents.filter(
              (document) => document.document_id !== documentId,
            ),
          }
        : previous,
    );
    setSelectedId((current) => (current === documentId ? null : current));
  };

  /**
   * Delete after the inline confirmation, then refresh the list.
   * Resolves "" on success or the error message to show.
   */
  const handleDelete = async (documentId) => {
    if (deleteInFlightRef.current) return "A delete is already in progress.";
    deleteInFlightRef.current = true;
    try {
      await ragService.deleteDocument(documentId);
      removeFromList(documentId);
      setReloadKey((key) => key + 1);
      return "";
    } catch (error) {
      if (error?.response?.status === 404) {
        // Already gone (e.g. deleted in another tab): sync the list.
        removeFromList(documentId);
        setReloadKey((key) => key + 1);
        return "";
      }
      const detail = getErrorDetail(error);
      return detail
        ? `Could not delete the document. ${detail}`
        : "Could not delete the document. Please try again.";
    } finally {
      deleteInFlightRef.current = false;
    }
  };

  useEffect(() => {
    let isCurrentRequest = true;

    const loadDocuments = async () => {
      try {
        const response = await ragService.getDocuments();
        if (!Array.isArray(response?.data)) {
          throw new Error("The server returned an unexpected document list.");
        }
        if (isCurrentRequest) {
          setRequestState({ status: "success", documents: response.data });
        }
      } catch (error) {
        if (isCurrentRequest) {
          setRequestState({ status: "error", detail: getErrorDetail(error) });
        }
      }
    };

    void loadDocuments();

    return () => {
      isCurrentRequest = false;
    };
  }, [reloadKey]);

  // Auto-select the document ID from the query parameter, if present.
  useEffect(() => {
    const documentId = searchParams.get("document");
    if (documentId && requestState?.status === "success") {
      setSelectedId(documentId);
    }
  }, [requestState, searchParams]);

  const libraryStatus = requestState === null ? "loading" : requestState.status;
  const documents =
    requestState?.status === "success" ? requestState.documents : [];
  const selectedDocument =
    documents.find((document) => document.document_id === selectedId) ?? null;

  useEffect(() => {
    const requestedId = Number(searchParams.get("document"));
    if (
      Number.isInteger(requestedId) &&
      requestedId > 0 &&
      documents.some((document) => document.document_id === requestedId)
    ) {
      setSelectedId(requestedId);
    }
  }, [searchParams, requestState]);

  return (
    <div className={styles.ragDocuments}>
      <section
        className={styles.ragDocuments__hero}
        aria-labelledby="rag-documents-title"
      >
        <p className={styles.ragDocuments__eyebrow}>Knowledge base</p>
        <h1 className={styles.ragDocuments__title} id="rag-documents-title">
          Private PDF library
        </h1>
        <p className={styles.ragDocuments__description}>
          Upload study or reference PDFs to your own workspace. Each file is
          indexed for semantic search and optional AI answers that cite passages
          from that document only. File size limits apply on the server; other
          users never see your uploads.
        </p>
      </section>

      {requestState?.status === "error" && (
        <div className={styles.ragDocuments__errorBanner} role="alert">
          Could not load documents.
          {requestState.detail ? ` ${requestState.detail}` : ""}
        </div>
      )}

      <div className={styles.ragDocuments__columns}>
        <RagLibrary
          status={libraryStatus}
          documents={documents}
          selectedId={selectedDocument ? selectedId : null}
          onSelect={setSelectedId}
          isUploading={isUploading}
          onUpload={handleUpload}
          onDelete={handleDelete}
        />

        <section
          className={styles.ragDocuments__workspace}
          aria-label="Document workspace"
        >
          <WorkspacePanel document={selectedDocument} />
        </section>
      </div>
    </div>
  );
}

/** Right-panel content for the current selection. */
function WorkspacePanel({ document }) {
  if (!document) {
    return (
      <div className={styles.ragDocuments__notice}>
        Choose a document from the library to open the reader, run semantic
        search over its text, and ask questions with AI-assisted answers
        grounded in that file.
      </div>
    );
  }

  if (document.status === "failed") {
    return (
      <div
        className={`${styles.ragDocuments__notice} ${styles["ragDocuments__notice--failed"]}`}
        role="status"
      >
        <p>
          This document could not be processed. Current status:{" "}
          <strong>failed</strong>.
        </p>
        {document.error_message && (
          <p className={styles.ragDocuments__failureReason}>
            {document.error_message}
          </p>
        )}
      </div>
    );
  }

  if (document.status !== "ready") {
    return (
      <div className={styles.ragDocuments__notice} role="status">
        <p>
          This document is not ready for preview or AI tools. Current status:{" "}
          <strong>{document.status}</strong>.
        </p>
      </div>
    );
  }

  // Ready: `key` gives each document a fresh workspace, so the previous PDF
  // is released and old search results / answers / citations are cleared
  // when the selection changes.
  return <ReadyWorkspace key={document.document_id} document={document} />;
}

/**
 * READY document (approved layout): Reader, then Semantic search, then Ask
 * with AI. Citation chips in Ask with AI open their page in the reader.
 */
function ReadyWorkspace({ document }) {
  // { page, nonce } — nonce makes repeated clicks on the same page work.
  const [pageRequest, setPageRequest] = useState(null);

  const openPage = (page) => {
    setPageRequest((previous) => ({
      page,
      nonce: (previous?.nonce ?? 0) + 1,
    }));
  };

  return (
    <div className={styles.ragDocuments__readyWorkspace}>
      <RagReader document={document} pageRequest={pageRequest} />
      <RagSearchPanel document={document} />
      <RagAskPanel document={document} onOpenPage={openPage} />
    </div>
  );
}
