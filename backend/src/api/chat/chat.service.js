import {
  BadRequestError,
  NotFoundError,
  ServiceUnavailableError,
} from "../../utils/errors/index.js";
import { safeExecute } from "../../../db/config.js";
import { generateChatbotReply } from "./chatbot.service.js";

const normalizeUserId = (user) => {
  const id = Number(user?.id);
  if (!Number.isInteger(id) || id < 1) {
    throw new BadRequestError("Authenticated user is required");
  }
  return id;
};

const normalizeSessionId = (sessionId) => {
  if (sessionId === null || sessionId === undefined || sessionId === "")
    return null;
  const id = Number(sessionId);
  if (!Number.isInteger(id) || id < 1) {
    throw new BadRequestError("sessionId must be a positive integer");
  }
  return id;
};

const ensureOwnership = async (sessionId, userId) => {
  const rows = await safeExecute(
    `SELECT session_id FROM chat_sessions
     WHERE session_id = ? AND user_id = ? LIMIT 1`,
    [sessionId, userId],
  );
  if (!rows.length) throw new NotFoundError("Chat session not found");
};

const insertMessage = async ({
  sessionId,
  userId,
  role,
  content,
  modelName,
}) => {
  await safeExecute(
    `INSERT INTO chat_messages
      (session_id, user_id, role, content, model_name)
     VALUES (?, ?, ?, ?, ?)`,
    [sessionId, userId, role, content, modelName || null],
  );
};

const createSession = async ({ userId, firstMessage }) => {
  const result = await safeExecute(
    `INSERT INTO chat_sessions (user_id, title)
     VALUES (?, ?)`,
    [userId, firstMessage.slice(0, 255)],
  );
  return result.insertId;
};

export const generateChatReplyService = async (
  { user, sessionId, message },
  dependencies = {},
) => {
  const userId = normalizeUserId(user);
  const text = String(message || "").trim();
  if (!text) throw new BadRequestError("Message is required");
  if (text.length > 2000) {
    throw new BadRequestError("Message must be 2000 characters or less");
  }

  const resolvedSessionId = normalizeSessionId(sessionId);
  let activeSessionId;

  if (resolvedSessionId) {
    await ensureOwnership(resolvedSessionId, userId);
    activeSessionId = resolvedSessionId;
  } else {
    activeSessionId = await createSession({ userId, firstMessage: text });
  }

  const historyRows = await safeExecute(
    `SELECT role, content
     FROM chat_messages
     WHERE session_id = ? AND user_id = ?
     ORDER BY created_at DESC, message_id DESC
     LIMIT 12`,
    [activeSessionId, userId],
  );
  const history = historyRows.reverse();

  await insertMessage({
    sessionId: activeSessionId,
    userId,
    role: "user",
    content: text,
  });

  let aiResult;
  try {
    const generate = dependencies.generateReply || generateChatbotReply;
    aiResult = await generate({
      message: text,
      history,
      userName:
        [user.firstName, user.lastName].filter(Boolean).join(" ") ||
        "Forum user",
    });
  } catch (error) {
    if (error instanceof ServiceUnavailableError) throw error;
    throw new ServiceUnavailableError(
      error?.message || "The AI assistant is temporarily unavailable.",
    );
  }

  await insertMessage({
    sessionId: activeSessionId,
    userId,
    role: "assistant",
    content: aiResult.reply,
    modelName: aiResult.model,
  });

  await safeExecute(
    `UPDATE chat_sessions SET updated_at = CURRENT_TIMESTAMP
     WHERE session_id = ? AND user_id = ?`,
    [activeSessionId, userId],
  );

  return {
    sessionId: activeSessionId,
    reply: aiResult.reply,
    model: aiResult.model,
  };
};

export const listChatSessionsService = async ({
  user,
  includeArchived = false,
}) => {
  const userId = normalizeUserId(user);
  const showArchived = includeArchived === true || includeArchived === "true";
  const rows = await safeExecute(
    `SELECT session_id, title, is_archived, created_at, updated_at
     FROM chat_sessions
     WHERE user_id = ? AND (? = 1 OR is_archived = 0)
     ORDER BY updated_at DESC
     LIMIT 50`,
    [userId, showArchived ? 1 : 0],
  );
  return { sessions: rows, total: rows.length };
};

export const getChatSessionMessagesService = async ({ user, sessionId }) => {
  const userId = normalizeUserId(user);
  const id = normalizeSessionId(sessionId);
  if (!id) throw new BadRequestError("sessionId is required");
  await ensureOwnership(id, userId);

  const rows = await safeExecute(
    `SELECT message_id, role, content, model_name, created_at
     FROM chat_messages
     WHERE session_id = ? AND user_id = ?
     ORDER BY created_at ASC, message_id ASC
     LIMIT 500`,
    [id, userId],
  );
  return { sessionId: id, messages: rows, total: rows.length };
};

export const updateChatSessionService = async ({
  user,
  sessionId,
  title,
  isArchived,
}) => {
  const userId = normalizeUserId(user);
  const id = normalizeSessionId(sessionId);
  if (!id) throw new BadRequestError("sessionId is required");
  await ensureOwnership(id, userId);

  const updates = [];
  const params = [];
  if (title !== undefined) {
    const normalizedTitle = String(title || "").trim();
    if (!normalizedTitle || normalizedTitle.length > 255) {
      throw new BadRequestError("title must be between 1 and 255 characters");
    }
    updates.push("title = ?");
    params.push(normalizedTitle);
  }
  if (isArchived !== undefined) {
    updates.push("is_archived = ?");
    params.push(isArchived === true || isArchived === "true" ? 1 : 0);
  }
  if (!updates.length)
    throw new BadRequestError("At least one field must be provided");

  params.push(id, userId);
  await safeExecute(
    `UPDATE chat_sessions SET ${updates.join(", ")}, updated_at = CURRENT_TIMESTAMP
     WHERE session_id = ? AND user_id = ?`,
    params,
  );

  const rows = await safeExecute(
    `SELECT session_id, title, is_archived, created_at, updated_at
     FROM chat_sessions WHERE session_id = ? AND user_id = ? LIMIT 1`,
    [id, userId],
  );
  return rows[0];
};

export const deleteChatSessionService = async ({ user, sessionId }) => {
  const userId = normalizeUserId(user);
  const id = normalizeSessionId(sessionId);
  if (!id) throw new BadRequestError("sessionId is required");
  const result = await safeExecute(
    `DELETE FROM chat_sessions WHERE session_id = ? AND user_id = ?`,
    [id, userId],
  );
  if (!result.affectedRows) throw new NotFoundError("Chat session not found");
  return { sessionId: id, deleted: true };
};
