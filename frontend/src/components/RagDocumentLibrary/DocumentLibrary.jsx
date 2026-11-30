import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, FileUp, LoaderCircle, Trash2 } from "lucide-react";
import { documentLibraryService } from "../../services/rag/rag.service";
import styles from "./DocumentLibrary.module.css";

export default function DocumentLibrary({
  activeDocumentId,
  onSelectDocument,
  children,
}) {
  const inputRef = useRef(null);
  const [documents, setDocuments] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [listError, setListError] = useState("");
  const [actionError, setActionError] = useState("");

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setListError("");
    try {
      setDocuments(await documentLibraryService.listDocuments());
    } catch (err) {
      setListError(err.response?.data?.msg || "Could not load documents.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const chooseFile = (event) => {
    const file = event.target.files?.[0] ?? null;
    setActionError("");
    if (file && !file.name.toLowerCase().endsWith(".pdf")) {
      setSelectedFile(null);
      setActionError("Choose a PDF file.");
      return;
    }
    setSelectedFile(file);
  };

  const upload = async () => {
    if (!selectedFile) {
      setActionError("Choose a PDF file first.");
      return;
    }
    setUploading(true);
    setActionError("");
    try {
      const document = await documentLibraryService.uploadPdf(selectedFile);
      setDocuments((current) => [
        document,
        ...current.filter((item) => item.documentId !== document.documentId),
      ]);

      setListError("");
      setSelectedFile(null);
      if (inputRef.current) inputRef.current.value = "";
    } catch (err) {
      setActionError(err.response?.data?.msg || "Could not upload the PDF.");
    } finally {
      setUploading(false);
    }
  };

  const remove = async (event, document) => {
    event.stopPropagation();
    if (!window.confirm(`Delete “${document.title}”?`)) return;
    setDeletingId(document.documentId);
    setActionError("");
    try {
      await documentLibraryService.deleteDocument(document.documentId);
      setDocuments((current) =>
        current.filter((item) => item.documentId !== document.documentId),
      );
      if (document.documentId === activeDocumentId) onSelectDocument(null);
    } catch (err) {
      setActionError(
        err.response?.data?.msg || "Could not delete the document.",
      );
    } finally {
      setDeletingId(null);
    }
  };

  const error = actionError || listError;

  return (
    <section className={styles.page}>
      <header className={styles.intro}>
        <span className={styles.eyebrow}>Knowledge base</span>
        <h1>Private PDF library</h1>
        <p>
          Upload study or reference PDFs to your own workspace. Each file is
          indexed for semantic search and optional AI answers that cite passages
          from that document only. File size limits apply on the server; other
          users never see your uploads.
        </p>
      </header>

      {error && (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      )}

      <div className={styles.workspace}>
        <aside className={styles.library} aria-label="PDF library">
          <header className={styles.libraryHeading}>
            <h2>Library</h2>
            <p>Add PDFs here. Processing runs once per upload.</p>
          </header>

          <div className={styles.uploader}>
            <p>
              Accepted format: PDF. Maximum file size is enforced by the server.
            </p>
            <input
              ref={inputRef}
              id="rag-pdf-file"
              className={styles.fileInput}
              type="file"
              accept=".pdf,application/pdf"
              onChange={chooseFile}
              disabled={uploading}
            />
            <div className={styles.actions}>
              <label className={styles.chooseButton} htmlFor="rag-pdf-file">
                <FileUp size={16} /> Choose file
              </label>
              <button
                className={styles.uploadButton}
                type="button"
                onClick={upload}
                disabled={!selectedFile || uploading}
              >
                {uploading ? (
                  <>
                    <LoaderCircle className={styles.spinner} size={15} />{" "}
                    Uploading…
                  </>
                ) : (
                  <>
                    <FileUp size={15} /> Upload
                  </>
                )}
              </button>
            </div>
            {selectedFile ? (
              <div className={styles.selectedFileBox}>
                <FileText size={17} aria-hidden="true" />
                <span className={styles.selectedFileName}>
                  {selectedFile.name}
                </span>
                <span className={styles.fileSize}>
                  {(selectedFile.size / 1048576).toFixed(2)} MB
                </span>
              </div>
            ) : (
              <span className={styles.noFile}>No file selected.</span>
            )}
          </div>

          {loading && (
            <p className={styles.libraryState} role="status">
              Loading your library…
            </p>
          )}
          {!loading && !listError && documents.length === 0 && (
            <p className={styles.libraryState}>
              Your library is empty. Upload a PDF to index it for search and
              Q&amp;A.
            </p>
          )}

          {!loading &&
            documents.map((document) => (
              <div
                key={document.documentId}
                className={`${styles.documentRow} ${document.documentId === activeDocumentId ? styles.active : ""}`}
              >
                <button
                  className={styles.documentSelect}
                  type="button"
                  onClick={() => onSelectDocument(document)}
                >
                  <span className={styles.documentTitle}>{document.title}</span>
                  <span
                    className={`${styles.status} ${styles[`status_${document.status}`] || ""}`}
                  >
                    {document.status}
                  </span>
                  {document.status === "failed" && document.errorMessage && (
                    <span className={styles.failureDetails}>
                      {document.errorMessage}
                    </span>
                  )}
                </button>
                <button
                  className={styles.deleteButton}
                  type="button"
                  aria-label={`Delete ${document.title}`}
                  disabled={deletingId === document.documentId}
                  onClick={(event) => remove(event, document)}
                >
                  {deletingId === document.documentId ? (
                    <LoaderCircle className={styles.spinner} size={15} />
                  ) : (
                    <Trash2 size={15} />
                  )}
                </button>
              </div>
            ))}
        </aside>

        <main className={styles.readerSlot} aria-label="Reader component slot">
          {children}
        </main>
      </div>
    </section>
  );
}
