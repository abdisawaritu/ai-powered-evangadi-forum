import { useState } from "react";
import { Trash2 } from "lucide-react";
import RagUploadBox from "./RagUploadBox.jsx";
import styles from "./RagLibrary.module.css";

/** Badge text + style per backend `status` ("ready" | "processing" | "failed"). */
const STATUS_BADGES = {
  ready: { label: "Ready", className: "ragLibrary__badge--ready" },
  processing: { label: "Processing", className: "ragLibrary__badge--processing" },
  pending: { label: "Pending", className: "ragLibrary__badge--processing" },
  failed: { label: "Failed", className: "ragLibrary__badge--failed" },
};

export function RagStatusBadge({ status }) {
  const badge = STATUS_BADGES[status] ?? {
    label: status || "Unknown",
    className: "ragLibrary__badge--neutral",
  };
  return (
    <span className={`${styles.ragLibrary__badge} ${styles[badge.className]}`}>
      {badge.label}
    </span>
  );
}

/**
 * Left "Library" panel of the Knowledge Base page.
 * Presentational: the page owns loading, documents and selection.
 *
 * @param {{
 *   status: "loading" | "error" | "success",
 *   documents: Array<{ document_id: number, title: string, status: string }>,
 *   selectedId: number | null,
 *   onSelect: (documentId: number) => void,
 *   isUploading: boolean,
 *   onUpload: (file: File) => Promise<string>, // "" on success, else error message
 *   onDelete: (documentId: number) => Promise<string>, // "" on success, else error message
 * }} props
 */
export default function RagLibrary({
  status,
  documents,
  selectedId,
  onSelect,
  isUploading,
  onUpload,
  onDelete,
}) {
  // Inline delete confirmation (decision 3: no window.confirm).
  const [confirmingId, setConfirmingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteError, setDeleteError] = useState(null); // { id, message }

  const askToDelete = (documentId) => {
    setDeleteError(null);
    setConfirmingId(documentId);
  };

  const confirmDelete = async (documentId) => {
    if (deletingId !== null) return; // one delete at a time
    setDeletingId(documentId);
    const error = await onDelete(documentId);
    setDeletingId(null);
    if (error) {
      setDeleteError({ id: documentId, message: error });
    } else {
      setConfirmingId(null);
    }
  };

  return (
    <section className={styles.ragLibrary} aria-labelledby="rag-library-title">
      <header className={styles.ragLibrary__header}>
        <h2 className={styles.ragLibrary__title} id="rag-library-title">
          Library
        </h2>
        <p className={styles.ragLibrary__subtitle}>
          Add PDFs here. Processing runs once per upload.
        </p>
      </header>

      <RagUploadBox isUploading={isUploading} onUpload={onUpload} />

      {status === "loading" ? (
        <p className={styles.ragLibrary__message} role="status">
          Loading your library...
        </p>
      ) : documents.length === 0 ? (
        <p className={styles.ragLibrary__message}>
          Your library is empty. Upload a PDF to index it for search and Q&amp;A.
        </p>
      ) : (
        <ul className={styles.ragLibrary__list}>
          {documents.map((document) => {
            const id = document.document_id;
            const isSelected = id === selectedId;
            const isConfirming = id === confirmingId;
            const isDeleting = id === deletingId;
            return (
              <li
                key={id}
                className={`${styles.ragLibrary__item} ${
                  isSelected ? styles["ragLibrary__item--selected"] : ""
                }`}
              >
                <div className={styles.ragLibrary__itemRow}>
                  <button
                    type="button"
                    className={styles.ragLibrary__selectButton}
                    aria-pressed={isSelected}
                    onClick={() => onSelect(id)}
                  >
                    <span className={styles.ragLibrary__itemTitle}>
                      {document.title}
                    </span>
                    <RagStatusBadge status={document.status} />
                  </button>
                  <button
                    type="button"
                    className={styles.ragLibrary__deleteButton}
                    aria-label={`Delete ${document.title}`}
                    title="Delete document"
                    onClick={() => askToDelete(id)}
                    disabled={deletingId !== null || isConfirming}
                  >
                    <Trash2 size={15} aria-hidden />
                  </button>
                </div>

                {isConfirming && (
                  <div
                    className={styles.ragLibrary__confirm}
                    role="group"
                    aria-label={`Confirm deleting ${document.title}`}
                  >
                    <p className={styles.ragLibrary__confirmText}>
                      Delete this document? This cannot be undone.
                    </p>
                    <div className={styles.ragLibrary__confirmActions}>
                      <button
                        type="button"
                        className={styles.ragLibrary__cancelButton}
                        onClick={() => {
                          setConfirmingId(null);
                          setDeleteError(null);
                        }}
                        disabled={isDeleting}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className={styles.ragLibrary__confirmDeleteButton}
                        onClick={() => confirmDelete(id)}
                        disabled={deletingId !== null}
                        aria-busy={isDeleting}
                      >
                        {isDeleting ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                    {deleteError?.id === id && (
                      <p className={styles.ragLibrary__deleteError} role="alert">
                        {deleteError.message}
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
