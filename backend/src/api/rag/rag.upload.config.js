import multer from "multer";

// Limit file size to 10MB
const uploadPdf = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, callback) => {
    const hasPdfExtension = file.originalname.toLowerCase().endsWith(".pdf");
    const hasPdfMimeType = file.mimetype === "application/pdf";

    if (!hasPdfExtension || !hasPdfMimeType) {
      const error = new Error("Only PDF files are allowed.");
      error.statusCode = 400;
      error.expose = true;
      return callback(error);
    }

    callback(null, true);
  },
}).single("file");

export const createDocumentMulterErrorHandler = (req, res, next) => {
  uploadPdf(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      error.statusCode = 400;
      error.expose = true;

      if (error.code === "LIMIT_FILE_SIZE") {
        error.message = "PDF File must not exceed 10MB.";
      }
      if (error.code === "LIMIT_UNEXPECTED_FILE") {
        error.message = 'upload one pdf using the field name "file".';
      }
    }

    if (error) {
      return next(error);
    }

    next();
  });
};

export { uploadPdf };
