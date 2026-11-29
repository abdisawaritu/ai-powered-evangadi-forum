import path from "node:path";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { safeExecute } from "../../../../db/config.js";

const validatePdfContent = (file) => {
  if (!file?.buffer || file.buffer.length === 0) {
    const error = new Error("A non-empty PDF file is required.");
    error.statusCode = 400;
    error.expose = true;
    throw error;
  }

  const signature = file.buffer.subarray(0, 5).toString("ascii");

  if (signature !== "%PDF-") {
    const error = new Error("The uploaded file does not have a PDF header.");
    error.statusCode = 400;
    error.expose = true;
    throw error;
  }
};

const uploadRoot = path.resolve(process.env.RAG_UPLOAD_DIR || "uploads/rag");

const saveUploadedPdf = async (userId, file) => {
  validatePdfContent(file);
  const userFolder = path.join(uploadRoot, String(userId));
  const filename = `${randomUUID()}.pdf`;

  await mkdir(userFolder, { recursive: true });

  const absolutePath = path.join(userFolder, filename);
  await writeFile(absolutePath, file.buffer, { flag: "wx" });

  return {
    absolutePath,
    storagePath: `${userId}/${filename}`,
  };
};

export const createDocumentFromUploadService = async (userId, file) => {
  const { absolutePath, storagePath } = await saveUploadedPdf(userId, file);

  let result;

  try {
    result = await safeExecute(
      `INSERT INTO documents
        (user_id, title, mime_type, storage_path, byte_size, status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        userId,
        file.originalname,
        "application/pdf",
        storagePath,
        file.buffer.length,
        "processing",
      ],
    );
  } catch (error) {
    try {
      await unlink(absolutePath);
    } catch (cleanupError) {
      console.error("Failed to clean up uploaded PDF:", cleanupError);
    }

    throw error;
  }

  const documents = await safeExecute(
    "SELECT * FROM documents WHERE document_id = ? AND user_id = ?",
    [result.insertId, userId],
  );

  return documents[0];
};


export const listDocumentsForUserService = async (userId ) => {
  const allDocuments = await safeExecute("SELECT * FROM documents WHERE user_id = ? ORDER BY created_at DESC;", [userId])
  const documents = allDocuments.map(row =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()),
      value
    ])
  )
);


  return documents;
} 