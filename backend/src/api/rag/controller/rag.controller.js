import { createDocumentFromUploadService, listDocumentsForUserService } from "../service/rag.service.js";

export const createDocumentController = async (req, res, next) => {
  try {
    const document = await createDocumentFromUploadService(
      req.user.id,
      req.file,
    );

    return res.status(201).json({
      success: true,
      message: "Document uploaded. processing is pending.",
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
