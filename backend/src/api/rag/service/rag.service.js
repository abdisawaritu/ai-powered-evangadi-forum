import { NotFoundError } from '../../../utils/errors/index.js';
import { embedText, cosineSimilarity } from './embedding.service.js';

// Fallback sample PDF excerpts for local testing before real chunk rows exist
const SAMPLE_DOCUMENTS = {
  1: {
    documentId: 1,
    title: 'Evangadi Forum Backend & RAG Notes.pdf',
    chunks: [
      {
        chunkId: 'doc1-c1',
        pageNumber: 1,
        excerpt:
          'Authentication hashes passwords with bcryptjs and signs session tokens using JWT.',
      },
      {
        chunkId: 'doc1-c2',
        pageNumber: 4,
        excerpt:
          'All SQL queries run through safeExecute with parameterized placeholders to block SQL injection.',
      },
      {
        chunkId: 'doc1-c3',
        pageNumber: 7,
        excerpt:
          'The modular backend separates routes, validations, controllers, and services.',
      },
      {
        chunkId: 'doc1-c4',
        pageNumber: 10,
        excerpt:
          'Semantic search embeds queries and chunks into vectors and ranks excerpts by cosine similarity.',
      },
    ],
  },
};

/**
 * Searches within a specific document and returns top matching excerpts.
 *
 * @param {Object} params
 * @param {number} params.documentId
 * @param {string} params.searchQuery
 * @param {number} [params.limit=5]
 */
export const searchDocumentService = async ({
  documentId,
  searchQuery,
  limit = 5,
}) => {
  // 1. Check that the requested document exists
  const document = SAMPLE_DOCUMENTS[documentId];
  if (!document) {
    throw new NotFoundError(`Document with id ${documentId} not found`);
  }

  // 2. Embed the user's search query into a vector once
  const queryVector = await embedText(searchQuery);

  // 3. Score each chunk inside this document against the query vector
  const scoredChunks = await Promise.all(
    document.chunks.map(async (chunk) => {
      const chunkVector = chunk.embedding ?? (await embedText(chunk.excerpt));
      const score = cosineSimilarity(queryVector, chunkVector);

      return {
        chunkId: chunk.chunkId,
        pageNumber: chunk.pageNumber,
        excerpt: chunk.excerpt,
        score,
      };
    })
  );

  // 4. Sort descending by similarity score and keep top `limit` excerpts
  const results = scoredChunks
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return {
    documentId: document.documentId,
    documentTitle: document.title,
    query: searchQuery,
    totalResults: results.length,
    results,
  };
};
import path from "node:path";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import pdfParse from "pdf-parse";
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
const CHUNK_SIZE = 1500;
const CHUNK_OVERLAP = 250;
const MIN_CHUNK_LENGTH = 40;

const cleanErrorMessage = (error, fallbackMessage) => {
  const rawMessage = String(error?.message || fallbackMessage || "")
    .replace(/\s+/g, " ")
    .trim();

  if (!rawMessage) {
    return fallbackMessage;
  }

  return rawMessage.slice(0, 2000);
};

const normalizePdfText = (text) =>
  String(text || "")
    .replace(/\r/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[\t\v\f ]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .trim();

const splitTextIntoChunks = (text, chunkSize = CHUNK_SIZE, overlap = CHUNK_OVERLAP) => {
  const normalizedText = normalizePdfText(text);
  if (!normalizedText) {
    return [];
  }

  const chunks = [];
  let start = 0;

  while (start < normalizedText.length) {
    let end = Math.min(start + chunkSize, normalizedText.length);

    if (end < normalizedText.length) {
      const breakIndex = normalizedText.lastIndexOf("\n", end);
      const breakOnSentence = normalizedText.lastIndexOf(". ", end);
      const bestBreak = Math.max(breakIndex, breakOnSentence);

      if (bestBreak > start + Math.floor(chunkSize * 0.6)) {
        end = bestBreak + 1;
      }
    }

    const chunkText = normalizedText.slice(start, end).trim();
    if (chunkText.length >= MIN_CHUNK_LENGTH) {
      chunks.push(chunkText);
    }

    if (end >= normalizedText.length) {
      break;
    }

    start = Math.max(end - overlap, start + 1);
  }

  return chunks;
};

const updateDocumentStatus = async (documentId, status, errorMessage = null) => {
  await safeExecute(
    `UPDATE documents
       SET status = ?, error_message = ?
     WHERE document_id = ?`,
    [status, errorMessage, documentId],
  );
};

const upsertDocumentChunks = async (documentId, chunks) => {
  await safeExecute("DELETE FROM document_chunks WHERE document_id = ?", [documentId]);

  for (let index = 0; index < chunks.length; index += 1) {
    await safeExecute(
      `INSERT INTO document_chunks
        (document_id, chunk_index, content, page_start, page_end)
       VALUES (?, ?, ?, ?, ?)`,
      [documentId, index, chunks[index], null, null],
    );
  }
};

const processPdfDocumentContent = async (documentId, fileBuffer) => {
  const parsed = await pdfParse(fileBuffer);
  const chunks = splitTextIntoChunks(parsed?.text || "");

  if (chunks.length === 0) {
    const error = new Error("PDF content could not be extracted into searchable text chunks.");
    error.statusCode = 422;
    error.expose = true;
    throw error;
  }

  await upsertDocumentChunks(documentId, chunks);

  return {
    chunkCount: chunks.length,
    pageCount: parsed?.numpages || null,
  };
};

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

  const documentId = result.insertId;

  try {
    await processPdfDocumentContent(documentId, file.buffer);
    await updateDocumentStatus(documentId, "ready", null);
  } catch (error) {
    await updateDocumentStatus(
      documentId,
      "failed",
      cleanErrorMessage(error, "Document processing failed."),
    );
    throw error;
  }

  const documents = await safeExecute(
    "SELECT * FROM documents WHERE document_id = ? AND user_id = ?",
    [documentId, userId],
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
export const getDocumentMetadataService = async (userId, documentId) => {
  const documents = await safeExecute(
    `SELECT
      document_id,
      user_id,
      title,
      mime_type,
      storage_path,
      byte_size,
      status,
      error_message,
      created_at,
      updated_at
    FROM documents
    WHERE document_id = ? AND user_id = ?
    LIMIT 1`,
    [documentId, userId],
  );

  const document = documents[0];
  if (!document) {
    const error = new Error("RAG document not found.");
    error.statusCode = 404;
    error.expose = true;
    throw error;
  }

  const chunkStatsRows = await safeExecute(
    `SELECT
      COUNT(*) AS chunk_count,
      COALESCE(SUM(CHAR_LENGTH(content)), 0) AS total_characters,
      MIN(page_start) AS min_page,
      MAX(page_end) AS max_page
    FROM document_chunks
    WHERE document_id = ?`,
    [documentId],
  );

  const previewRows = await safeExecute(
    `SELECT
      chunk_index,
      content,
      page_start,
      page_end
    FROM document_chunks
    WHERE document_id = ?
    ORDER BY chunk_index ASC
    LIMIT 1`,
    [documentId],
  );

  const stats = chunkStatsRows[0] || {};
  const preview = previewRows[0]
    ? {
        chunkIndex: Number(previewRows[0].chunk_index),
        content: previewRows[0].content,
        pageStart: previewRows[0].page_start,
        pageEnd: previewRows[0].page_end,
      }
    : null;

  return {
    documentId: Number(document.document_id),
    userId: Number(document.user_id),
    title: document.title,
    mimeType: document.mime_type,
    storagePath: document.storage_path,
    byteSize: Number(document.byte_size),
    status: document.status,
    errorMessage: document.error_message,
    chunkStats: {
      count: Number(stats.chunk_count || 0),
      totalCharacters: Number(stats.total_characters || 0),
      minPage: stats.min_page,
      maxPage: stats.max_page,
    },
    preview,
    createdAt: document.created_at,
    updatedAt: document.updated_at,
  };
};

// delete rag document
const getUploadRoot = () =>
  path.resolve(process.env.RAG_UPLOAD_DIR || "uploads/rag");

/**
 * Deletes an uploaded RAG document owned by the user, cascading chunk and
 * vector rows via foreign keys and removing the stored PDF file from disk.
 *
 * @param {number} userId
 * @param {number} documentId
 */
export const deleteDocumentService = async (userId, documentId) => {
  const documents = await safeExecute(
    `SELECT
      document_id,
      user_id,
      title,
      storage_path
    FROM documents
    WHERE document_id = ? AND user_id = ?
    LIMIT 1`,
    [documentId, userId],
  );

  const document = documents[0];
  if (!document) {
    throw new NotFoundError("RAG document not found.");
  }

  const result = await safeExecute(
    `DELETE FROM documents
     WHERE document_id = ? AND user_id = ?`,
    [documentId, userId],
  );

  if (!result?.affectedRows) {
    throw new NotFoundError("RAG document not found.");
  }

  if (document.storage_path) {
    const root = getUploadRoot();
    const absolutePath = path.resolve(root, document.storage_path);
    const relativePath = path.relative(root, absolutePath);
    const isInsideUploadRoot =
      Boolean(relativePath) &&
      !relativePath.startsWith("..") &&
      !path.isAbsolute(relativePath);

    if (isInsideUploadRoot) {
      try {
        await unlink(absolutePath);
      } catch (cleanupError) {
        if (cleanupError?.code !== "ENOENT") {
          console.error("Failed to delete stored PDF file:", cleanupError);
        }
      }
    }
  }

  return {
    documentId: Number(document.document_id),
    title: document.title,
  };
};