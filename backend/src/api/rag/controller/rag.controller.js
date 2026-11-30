import { StatusCodes } from "http-status-codes";
import {
  createDocumentFromUploadService,
  listDocumentsForUserService,
  getDocumentMetadataService,
  searchDocumentService,
  queryDocumentService,
} from "../service/rag.service.js";

/**
 * Controller for GET /api/rag/documents/:documentId/search
 */
export const searchDocumentController = async (req, res, next) => {
  try {
    const documentId = Number(req.params.documentId || req.params.documentID);
    const searchQuery = req.query.q || req.query.query;
    const limit = req.query.limit ? Number(req.query.limit) : 5;

    const searchResult = await searchDocumentService({
      documentId,
      searchQuery,
      limit,
    });

    return res.status(StatusCodes.OK).json({
      success: true,
      data: searchResult,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Controller for POST /api/rag/documents
 */
export const createDocumentController = async (req, res, next) => {
  try {
    const document = await createDocumentFromUploadService(
      req.user.id,
      req.file,
    );

    return res.status(StatusCodes.CREATED).json({
      success: true,
      message: "Document uploaded and processed successfully.",
      data: document,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller for GET /api/rag/documents
 */
export const listDocumentsController = async (req, res, next) => {
  try {
    const documents = await listDocumentsForUserService(req.user.id);

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Documents fetched successfully",
      data: documents,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller for GET /api/rag/documents/:documentId/metadata
 */
export const getDocumentMetadataController = async (req, res, next) => {
  try {
    const metadata = await getDocumentMetadataService(
      req.user.id,
      Number(req.params.documentId),
    );

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Document metadata fetched successfully.",
      data: metadata,
    });
  } catch (error) {
    next(error);
  }
};

// AI Query Grounded in RAG Document

/**
 * Controller for POST /api/rag/documents/:documentId/query
 */
export const queryDocumentController = async (req, res, next) => {
  try {
    const { documentId } = req.params;
    const { query } = req.body;
    const userId = req.user.id;

    const data = await queryDocumentService({
      documentId: Number(documentId),
      userId,
      query,
    });

    res.status(StatusCodes.OK).json({
      success: true,
      message: 'Answer and citations',
      data,
    });
  } catch (error) {
    next(error);
  }
};
