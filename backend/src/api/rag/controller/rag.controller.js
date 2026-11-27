export const createDocumentController = (req, res, next) => {
  if (!req.file) {
    const error = new Error("A PDF file is required.");
    error.statusCode = 400;
    error.expose = true;
    return next(error);
  }

  return res.status(200).json({
    success: true,
    message: "PDF received and validated. Storage is not implemented yet.",
    data: {
      user_id: req.user.id,
      filename: req.file.originalname,
      byte_size: req.file.size,
    },
  });
};
