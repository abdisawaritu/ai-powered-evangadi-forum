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
