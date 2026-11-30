// Router validation controller service link
// Reading documentID from req.params and search parameters from validation and then passing them to a variable and accept response(like we did on auth and answers)

import { StatusCodes } from "http-status-codes";
import { searchDocumentValidations } from "../validations/rag.validations";
/**
 * This is where the GET/api/rag/documents:documentID/search is performed
 */

// 1. extract the validated parameters:
export const searchDocumentController = async(req, res, next)=>{
    try {
        const documentID = Number(req.params.documentID);
        const searchQuery = req.query.q;
        const limit = req.query.limit ? Number(req.query.limit) : 5;
        // business logic and similarity ranking to the service layer we do later:
        const searchResult = await searchDocumentService({
            documentID,
            searchQuery,
            limit,
        });

        // response with a 200 ok
        return res.status(StatusCodes.OK).json({
            success: true,
            data : searchResult,
        })
    } catch (error) {
        return next(error);
    }
}
import { createDocumentFromUploadService, listDocumentsForUserService } from "../service/rag.service.js";
import {
  createDocumentFromUploadService,
  getDocumentMetadataService,
} from "../service/rag.service.js";

export const createDocumentController = async (req, res, next) => {
  try {
    const document = await createDocumentFromUploadService(
      req.user.id,
      req.file,
    );

    return res.status(201).json({
      success: true,
      message: "Document uploaded and processed successfully.",
      data: document,
    });
  } catch (error) {
    next(error);
  }
};

export const listDocumentsController = async (req, res, next) => {
  try {
    const documents = await listDocumentsForUserService(req.user.id)

    return res.status(200).json({
      success: true,
      message: "Documents fetched successfully",
      data: documents
    })
  } catch (error) {
    next(error)
  }
}
export const getDocumentMetadataController = async (req, res, next) => {
  try {
    const metadata = await getDocumentMetadataService(
      req.user.id,
      Number(req.params.documentId),
    );

    return res.status(200).json({
      success: true,
      message: "Document metadata fetched successfully.",
      data: metadata,
    });
  } catch (error) {
    next(error);
  }
};
// delete rag document
import {
  searchDocumentService,
  createDocumentFromUploadService,
  listDocumentsForUserService,
  getDocumentMetadataService,
  deleteDocumentService,
} from "../service/rag.service.js";

// Added deleteDocumentController:
export const deleteDocumentController = async (req, res, next) => {
  try {
    const deletedDocument = await deleteDocumentService(
      req.user.id,
      Number(req.params.documentId),
    );

    return res.status(200).json({
      success: true,
      message: "Document deleted successfully.",
      data: deletedDocument,
    });
  } catch (error) {
    next(error);
  }
};