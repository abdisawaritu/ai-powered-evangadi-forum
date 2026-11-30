import { useRef, useState } from "react";
import { FileText, FileUp, Upload } from "lucide-react";
import styles from "./RagLibrary.module.css";

// Mirrors the backend rules (RAG_MAX_UPLOAD_MB=10, MIME application/pdf +
// .pdf extension). The server still validates; this only gives early feedback.
const RAG_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** "2.40 MB" (design format); small files in KB. */
function formatFileSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Returns an error message, or "" when the file can be uploaded. */
function validatePdf(file) {
  const isPdfName = /\.pdf$/i.test(file.name);
  if (!isPdfName || file.type !== "application/pdf") {
    return "Only PDF files can be uploaded. Please choose a .pdf file.";
  }
  if (file.size === 0) {
    return "This file is empty. Please choose another PDF.";
  }
  if (file.size > RAG_MAX_UPLOAD_BYTES) {
    return `This file is ${formatFileSize(file.size)}. The maximum size is 10 MB.`;
  }
  return "";
}

/**
 * Upload box of the Library panel (design: rag-documents-page / rag-uploading).
 *
 * @param {{
 *   isUploading: boolean,
 *   onUpload: (file: File) => Promise<string>, // "" on success, else an error message
 * }} props
 */
export default function RagUploadBox({ isUploading, onUpload }) {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  // Validation problem with the chosen file, or the last upload failure.
  const [message, setMessage] = useState("");

  const handleFileChange = (event) => {
    const chosen = event.target.files?.[0] ?? null;
    // Reset so choosing the same file again still fires "change".
    event.target.value = "";
    if (!chosen) return;
    const error = validatePdf(chosen);
    setMessage(error);
    setFile(error ? null : chosen);
  };

  const handleUpload = async () => {
    if (!file || isUploading) return;
    setMessage("");
    const error = await onUpload(file);
    if (error) {
      setMessage(error); // keep the file so the user can retry
    } else {
      setFile(null);
    }
  };

  return (
    <div className={styles.ragLibrary__upload}>
      <p className={styles.ragLibrary__uploadHint}>
        Accepted format: PDF. Maximum file size is enforced by the server.
      </p>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className={styles.ragLibrary__fileInput}
        onChange={handleFileChange}
        tabIndex={-1}
        aria-hidden="true"
      />

      <div className={styles.ragLibrary__uploadActions}>
        <button
          type="button"
          className={styles.ragLibrary__chooseButton}
          onClick={() => inputRef.current?.click()}
          disabled={isUploading}
        >
          <FileUp size={16} aria-hidden />
          Choose file
        </button>
        <button
          type="button"
          className={styles.ragLibrary__uploadButton}
          onClick={handleUpload}
          disabled={!file || isUploading}
          aria-busy={isUploading}
        >
          <Upload size={16} aria-hidden />
          {isUploading ? "Uploading..." : "Upload"}
        </button>
      </div>

      {file ? (
        <div className={styles.ragLibrary__selectedFile}>
          <FileText
            size={16}
            className={styles.ragLibrary__selectedFileIcon}
            aria-hidden
          />
          <span className={styles.ragLibrary__selectedFileName}>
            {file.name}
          </span>
          <span className={styles.ragLibrary__selectedFileSize}>
            {formatFileSize(file.size)}
          </span>
        </div>
      ) : (
        <p className={styles.ragLibrary__noFile}>No file selected.</p>
      )}

      {message && (
        <p className={styles.ragLibrary__uploadError} role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
