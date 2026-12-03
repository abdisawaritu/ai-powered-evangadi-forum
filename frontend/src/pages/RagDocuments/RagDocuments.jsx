/** Private PDF library: batch upload coordination and document workspace. */
import { useEffect, useRef, useState } from "react";
import RagLibrary from "../../components/RagLibrary/RagLibrary.jsx";
import RagReader from "../../components/RagReader/RagReader.jsx";
import RagSearchPanel from "../../components/RagSearchPanel/RagSearchPanel.jsx";
import RagAskPanel from "../../components/RagAskPanel/RagAskPanel.jsx";
import { ragService } from "../../services/rag/rag.service.js";
import {
  UPLOAD_STATUS,
  classifyUploadResponse,
  classifyUploadError,
} from "../../services/rag/ragUploadErrors.js";

import styles from "./RagDocuments.module.css";

function getErrorDetail(error) {
  return (
    error?.response?.data?.msg ||
    error?.response?.data?.message ||
    error?.message ||
    ""
  );
}
async function fetchDocuments() {
  const response = await ragService.getDocuments();
  if (!Array.isArray(response?.data))
    throw new Error("Unexpected document list.");
  return response.data;
}
export default function RagDocuments() {
  const [requestState, setRequestState] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const batchRef = useRef(false);
  const uploadInFlightRef = useRef(false);
  const deleteInFlightRef = useRef(false);
  const requestVersion = useRef(0);

  // Ignore stale GET responses after a newer request or mutation begins.
  const refreshLibrary = async () => {
    const version = ++requestVersion.current;
    try {
      const documents = await fetchDocuments();
      if (version === requestVersion.current)
        setRequestState({ status: "success", documents });
    } catch (error) {
      if (version === requestVersion.current)
        setRequestState((previous) => ({
          status: "error",
          detail: getErrorDetail(error),
          documents: previous?.documents ?? [],
        }));
      throw error;
    }
  };
  useEffect(() => {
    const version = ++requestVersion.current;
    void fetchDocuments()
      .then((documents) => {
        if (version === requestVersion.current)
          setRequestState({ status: "success", documents });
      })
      .catch((error) => {
        if (version === requestVersion.current)
          setRequestState({
            status: "error",
            detail: getErrorDetail(error),
            documents: [],
          });
      });
    return () => {
      requestVersion.current += 1;
    };
  }, []);

  const handleBatchStart = () => {
    if (batchRef.current || deleteInFlightRef.current || requestState === null)
      return false;
    batchRef.current = true;
    requestVersion.current += 1;
    setIsUploading(true);
    return true;
  };

  const handleUpload = async (file) => {
    // 1. Prevent unauthorized or overlapping upload operations.
    if (!batchRef.current || uploadInFlightRef.current) {
      return classifyUploadError(new Error("Upload operation unavailable."));
    }

    // 2. Lock the current upload operation.
    uploadInFlightRef.current = true;

    try {
      // 3. Send the PDF to the backend.
      const response = await ragService.uploadDocument(file);

      // 4. Interpret the backend response using our tested utility.
      const result = classifyUploadResponse(response);

      // 5. Update the library only with recognized document records.
      const recognizedStatuses = [
        UPLOAD_STATUS.READY,
        UPLOAD_STATUS.FAILED,
        UPLOAD_STATUS.PROCESSING,
        UPLOAD_STATUS.PENDING,
      ];

      if (
        result.documentId !== null &&
        recognizedStatuses.includes(result.status)
      ) {
        const uploaded = {
          ...response.data,
          document_id: result.documentId,
        };

        setRequestState((previous) => ({
          status: "success",
          documents: [
            uploaded,
            ...(previous?.documents ?? []).filter(
              (document) => Number(document.document_id) !== result.documentId,
            ),
          ],
        }));
      }

      // 6. Return the standardized result to the upload queue.
      return result;
    } catch (error) {
      // 7. Classify HTTP, network and unexpected errors.
      return classifyUploadError(error);
    } finally {
      // 8. Release the upload lock regardless of the outcome.
      uploadInFlightRef.current = false;
    }
  };

  const handleBatchComplete = async (results, requestedCount) => {
    try {
      const firstReady = results.find((result) => result.status === "ready");
      if (firstReady)
        setSelectedId((current) =>
          requestedCount === 1
            ? firstReady.documentId
            : (current ?? firstReady.documentId),
        );
      await refreshLibrary();
    } finally {
      batchRef.current = false;
      setIsUploading(false);
    }
  };
  const removeFromList = (id) => {
    setRequestState((previous) =>
      previous
        ? {
            ...previous,
            documents: (previous.documents ?? []).filter(
              (document) => document.document_id !== id,
            ),
          }
        : previous,
    );
    setSelectedId((current) => (current === id ? null : current));
  };
  const handleDelete = async (id) => {
    if (batchRef.current || deleteInFlightRef.current)
      return "Another operation is in progress.";
    deleteInFlightRef.current = true;
    requestVersion.current += 1;
    try {
      try {
        await ragService.deleteDocument(id);
      } catch (error) {
        if (error?.response?.status !== 404) throw error;
      }
      removeFromList(id);
      // A refresh failure is separate from a successful deletion.
      try {
        await refreshLibrary();
      } catch {
        /* Error banner reports refresh failure. */
      }
      return "";
    } catch (error) {
      return `Could not delete the document. ${getErrorDetail(error) || "Please try again."}`;
    } finally {
      deleteInFlightRef.current = false;
    }
  };
  const libraryStatus = requestState === null ? "loading" : requestState.status;
  const documents = requestState?.documents ?? [];
  const selectedDocument =
    documents.find((document) => document.document_id === selectedId) ?? null;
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
          Could not load documents. {requestState.detail}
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
          onBatchStart={handleBatchStart}
          onBatchComplete={handleBatchComplete}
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
function WorkspacePanel({ document }) {
  if (!document)
    return (
      <div className={styles.ragDocuments__notice}>
        Choose a document from the library to open the reader, run semantic
        search over its text, and ask questions with AI-assisted answers
        grounded in that file.
      </div>
    );
  if (document.status === "failed")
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
  if (document.status !== "ready")
    return (
      <div className={styles.ragDocuments__notice} role="status">
        <p>
          This document is not ready for preview or AI tools. Current status:{" "}
          <strong>{document.status}</strong>.
        </p>
      </div>
    );
  return <ReadyWorkspace key={document.document_id} document={document} />;
}
function ReadyWorkspace({ document }) {
  const [pageRequest, setPageRequest] = useState(null);
  const openPage = (page) =>
    setPageRequest((previous) => ({ page, nonce: (previous?.nonce ?? 0) + 1 }));
  return (
    <div className={styles.ragDocuments__readyWorkspace}>
      <RagReader document={document} pageRequest={pageRequest} />
      <RagSearchPanel document={document} />
      <RagAskPanel document={document} onOpenPage={openPage} />
    </div>
  );
}
