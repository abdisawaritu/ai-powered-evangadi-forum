import { safeExecute } from "../../../../db/config.js";
import {
  ForbiddenError,
  NotFoundError,
} from "../../../utils/errors/index.js";

const mapComment = (row) => ({
  id: row.id,
  answerId: row.answerId,
  content: row.content,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  author: {
    id: row.userId,
    firstName: row.firstName,
    lastName: row.lastName,
  },
});

const getCommentSelect = `
  SELECT
    c.comment_id AS id,
    c.answer_id AS answerId,
    c.content,
    c.created_at AS createdAt,
    c.updated_at AS updatedAt,
    u.user_id AS userId,
    u.first_name AS firstName,
    u.last_name AS lastName
  FROM answer_comments c
  JOIN users u ON u.user_id = c.user_id`;

const getCommentById = async (commentId) => {
  const rows = await safeExecute(
    `${getCommentSelect} WHERE c.comment_id = ? LIMIT 1`,
    [commentId],
  );
  if (rows.length === 0) {
    throw new NotFoundError("Comment not found.");
  }
  return mapComment(rows[0]);
};

const assertAnswerExists = async (answerId) => {
  const rows = await safeExecute(
    "SELECT answer_id FROM answers WHERE answer_id = ? LIMIT 1",
    [answerId],
  );
  if (rows.length === 0) {
    throw new NotFoundError("Answer not found.");
  }
};

const assertCommentOwner = async (commentId, userId) => {
  const rows = await safeExecute(
    "SELECT user_id FROM answer_comments WHERE comment_id = ? LIMIT 1",
    [commentId],
  );
  if (rows.length === 0) {
    throw new NotFoundError("Comment not found.");
  }
  if (Number(rows[0].user_id) !== Number(userId)) {
    throw new ForbiddenError("You are not authorized to modify this comment.");
  }
};

export const getCommentsService = async (answerId, sortBy = "newest") => {
  await assertAnswerExists(answerId);
  const direction = sortBy === "oldest" ? "ASC" : "DESC";
  const rows = await safeExecute(
    `${getCommentSelect}
    WHERE c.answer_id = ?
    ORDER BY c.created_at ${direction}, c.comment_id ${direction}`,
    [answerId],
  );
  return rows.map(mapComment);
};

export const createCommentService = async ({ answerId, content, userId }) => {
  await assertAnswerExists(answerId);
  const result = await safeExecute(
    "INSERT INTO answer_comments (content, answer_id, user_id) VALUES (?, ?, ?)",
    [content, answerId, userId],
  );
  return getCommentById(result.insertId);
};

export const updateCommentService = async (commentId, userId, content) => {
  await assertCommentOwner(commentId, userId);
  await safeExecute(
    "UPDATE answer_comments SET content = ? WHERE comment_id = ? AND user_id = ?",
    [content, commentId, userId],
  );
  return getCommentById(commentId);
};

export const deleteCommentService = async (commentId, userId) => {
  await assertCommentOwner(commentId, userId);
  await safeExecute(
    "DELETE FROM answer_comments WHERE comment_id = ? AND user_id = ?",
    [commentId, userId],
  );
  return { message: "Comment deleted successfully." };
};