import express from "express";
import { authenticateUser } from "../../middleware/authentication.js";
import { validationErrorHandler } from "../../middleware/validation-handler.js";
import {
  deleteChatSessionController,
  generateChatReplyController,
  getChatSessionMessagesController,
  listChatSessionsController,
  updateChatSessionController,
} from "./chat.controller.js";
import {
  chatSessionIdValidation,
  generateChatReplyValidation,
  listChatSessionsValidation,
  updateChatSessionValidation,
} from "./chat.validation.js";

const router = express.Router();
router.use(authenticateUser);

router.post(
  "/",
  generateChatReplyValidation,
  validationErrorHandler,
  generateChatReplyController,
);
router.get(
  "/sessions",
  listChatSessionsValidation,
  validationErrorHandler,
  listChatSessionsController,
);
router.get(
  "/sessions/:sessionId/messages",
  chatSessionIdValidation,
  validationErrorHandler,
  getChatSessionMessagesController,
);
router.patch(
  "/sessions/:sessionId",
  updateChatSessionValidation,
  validationErrorHandler,
  updateChatSessionController,
);
router.delete(
  "/sessions/:sessionId",
  chatSessionIdValidation,
  validationErrorHandler,
  deleteChatSessionController,
);

export default router;
