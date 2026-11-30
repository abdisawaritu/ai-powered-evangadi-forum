import path from "node:path";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import * as pdfParseModule from "pdf-parse";
import { safeExecute } from "../../../../db/config.js";
import { NotFoundError } from '../../../utils/errors/index.js';
import {
  embedText,
  cosineSimilarity,
  generateQueryEmbedding,
  generateDocEmbedding,
} from './embedding.service.js';
import { answerFromRagChunksService } from './ragGemini.service.js';

// Fallback sample PDF excerpts for local testing before real chunk rows exist
const SAMPLE_DOCUMENTS = {
  1: {
    documentId: 1,
    title: 'Evangadi Forum Backend & RAG Notes.pdf',
    chunks: [
      {
        chunkId: 'doc1-c1',
        chunkIndex: 0,
        pageNumber: 1,
        excerpt:
          'Authentication hashes passwords with bcryptjs and signs session tokens using JWT.',
      },
      {
        chunkId: 'doc1-c2',
        chunkIndex: 1,
        pageNumber: 4,
        excerpt:
          'All SQL queries run through safeExecute with parameterized placeholders to block SQL injection.',
      },
      {
        chunkId: 'doc1-c3',
        chunkIndex: 2,
        pageNumber: 7,
        excerpt:
          'The modular backend separates routes, validations, controllers, and services.',
      },
      {
        chunkId: 'doc1-c4',
        chunkIndex: 3,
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
  let chunks = [];
  let docTitle = '';

  let docRows = [];
  try {
    docRows = await safeExecute(
      `SELECT document_id, title FROM documents WHERE document_id = ? LIMIT 1`,
      [documentId],
    );
  } catch (dbErr) {
    console.warn('Database query failed in searchDocumentService, falling back to sample documents:', dbErr.message);
  }

  if (docRows.length > 0) {
    docTitle = docRows[0].title;
    const chunkRows = await safeExecute(
      `SELECT chunk_id, chunk_index, content, page_start, page_end FROM document_chunks WHERE document_id = ? ORDER BY chunk_index ASC`,
      [documentId],
    );
    chunks = chunkRows.map((row) => ({
      chunkId: row.chunk_id,
      chunkIndex: Number(row.chunk_index),
      pageNumber: row.page_start || (row.chunk_index + 1),
      excerpt: row.content,
    }));
  } else if (SAMPLE_DOCUMENTS[documentId]) {
    const doc = SAMPLE_DOCUMENTS[documentId];
    docTitle = doc.title;
    chunks = doc.chunks.map((c, idx) => ({
      chunkId: c.chunkId ?? idx,
      chunkIndex: Number(c.chunkIndex ?? idx),
      pageNumber: c.pageNumber ?? (idx + 1),
      excerpt: c.excerpt,
    }));
  } else {
    throw new NotFoundError(`Document with id ${documentId} not found`);
  }

  const queryVector = await generateQueryEmbedding(searchQuery);

  const scoredChunks = await Promise.all(
    chunks.map(async (chunk) => {
      const chunkVector = await generateDocEmbedding(chunk.excerpt);
      const score = cosineSimilarity(queryVector, chunkVector);

      return {
        chunkId: chunk.chunkId,
        chunkIndex: chunk.chunkIndex,
        pageNumber: chunk.pageNumber,
        excerpt: chunk.excerpt,
        score,
      };
    }),
  );

  const results = scoredChunks
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return {
    documentId,
    documentTitle: docTitle,
    query: searchQuery,
    totalResults: results.length,
    results,
  };
};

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

const parsePdf = async (fileBuffer) => {
  if (typeof pdfParseModule.default === "function") {
    return await pdfParseModule.default(fileBuffer);
  }
  if (typeof pdfParseModule.PDFParse === "function") {
    const parser = new pdfParseModule.PDFParse({ data: fileBuffer });
    if (typeof parser.load === "function") await parser.load();
    const textResult = typeof parser.getText === "function" ? await parser.getText() : "";
    return {
      text: typeof textResult === "string" ? textResult : (textResult?.text || ""),
      numpages: parser.numPages || null,
    };
  }
  return { text: fileBuffer.toString("utf-8"), numpages: 1 };
};

const processPdfDocumentContent = async (documentId, fileBuffer) => {
  const parsed = await parsePdf(fileBuffer);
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

export const listDocumentsForUserService = async (userId) => {
  const allDocuments = await safeExecute("SELECT * FROM documents WHERE user_id = ? ORDER BY created_at DESC;", [userId]);
  const documents = allDocuments.map(row =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()),
        value
      ])
    )
  );

  return documents;
};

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

// AI Query Grounded in RAG Document

/**
 * AI Query Grounded in RAG Document.
 * Retrieves relevant chunks for the given query and generates an AI answer grounded in them.
 *
 * @param {Object} params
 * @param {number} params.documentId - The ID of the document to query
 * @param {number} params.userId - The authenticated user ID
 * @param {string} params.query - The user's question
 * @returns {Promise<{ answer: string, citations: Array<{ ref: number, chunkIndex: number }> }>}
 */
export const queryDocumentService = async ({ documentId, userId, query }) => {
  let chunks = [];

  // 1. Try finding document and chunks in the database
  let docRows = [];
  try {
    docRows = await safeExecute(
      `SELECT document_id, user_id, title, status FROM documents WHERE document_id = ? LIMIT 1`,
      [documentId],
    );
  } catch (dbErr) {
    console.warn('Database query failed in queryDocumentService, falling back to sample documents:', dbErr.message);
  }

  if (docRows.length > 0) {
    const doc = docRows[0];
    if (doc.status !== 'ready') {
      const error = new Error('Document is not ready for querying.');
      error.statusCode = 400;
      error.expose = true;
      throw error;
    }

    const chunkRows = await safeExecute(
      `SELECT chunk_id, chunk_index, content, page_start, page_end FROM document_chunks WHERE document_id = ? ORDER BY chunk_index ASC`,
      [documentId],
    );

    chunks = chunkRows.map((row) => ({
      chunkId: row.chunk_id,
      chunkIndex: Number(row.chunk_index),
      pageNumber: row.page_start || (row.chunk_index + 1),
      excerpt: row.content,
    }));
  } else if (SAMPLE_DOCUMENTS[documentId]) {
    // 2. Fallback to sample document for local testing / demo
    const sampleDoc = SAMPLE_DOCUMENTS[documentId];
    chunks = sampleDoc.chunks.map((c, idx) => ({
      chunkId: c.chunkId ?? idx,
      chunkIndex: Number(c.chunkIndex ?? idx),
      pageNumber: c.pageNumber ?? (idx + 1),
      excerpt: c.excerpt,
    }));
  } else {
    throw new NotFoundError(`Document with id ${documentId} not found`);
  }

  // 3. If there are no chunks available, return empty context response
  if (chunks.length === 0) {
    const answer = await answerFromRagChunksService({ query, chunks: [] });
    return {
      answer,
      citations: [],
    };
  }

  // 4. Rank chunks against user query using vector similarity
  const queryVector = await generateQueryEmbedding(query);

  const scoredChunks = await Promise.all(
    chunks.map(async (chunk) => {
      const chunkVector = await generateDocEmbedding(chunk.excerpt);
      const score = cosineSimilarity(queryVector, chunkVector);
      return {
        ...chunk,
        score,
      };
    }),
  );

  // 5. Select top relevant context chunks (up to 4 chunks)
  const topChunks = scoredChunks
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  // 6. Generate grounded answer using Gemini service
  const answer = await answerFromRagChunksService({
    query,
    chunks: topChunks,
  });

  // 7. Format citation references matching [ref 1], [ref 2]...
  const citations = topChunks.map((chunk, index) => ({
    ref: index + 1,
    chunkIndex: chunk.chunkIndex,
  }));

  return {
    answer,
    citations,
  };
};
