import { safeExecute } from "../../../../db/config.js";
import {
  BadRequestError,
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

const findVisibleAnswer = async (answerId) => {
  const rows = await safeExecute(
    `SELECT answer_id
     FROM answers
     WHERE answer_id = ? AND moderation_status = 'visible' AND is_deleted = 0
     LIMIT 1`,
    [answerId],
  );
  if (!rows.length) throw new NotFoundError("Answer not found.");
};

const getCommentById = async (answerId, commentId) => {
  const rows = await safeExecute(
    `SELECT
       c.comment_id AS id,
       c.answer_id AS answerId,
       c.content,
       c.created_at AS createdAt,
       c.updated_at AS updatedAt,
       u.user_id AS userId,
       u.first_name AS firstName,
       u.last_name AS lastName
     FROM answer_comments c
     JOIN answers a ON a.answer_id = c.answer_id
     JOIN users u ON u.user_id = c.user_id
     WHERE c.answer_id = ? AND c.comment_id = ?
       AND c.is_deleted = 0
       AND a.moderation_status = 'visible' AND a.is_deleted = 0
     LIMIT 1`,
    [answerId, commentId],
  );
  if (!rows.length) throw new NotFoundError("Comment not found.");
  return mapComment(rows[0]);
};

const findOwnedComment = async (answerId, commentId, userId) => {
  const rows = await safeExecute(
    `SELECT c.comment_id, c.user_id
     FROM answer_comments c
     JOIN answers a ON a.answer_id = c.answer_id
     WHERE c.answer_id = ? AND c.comment_id = ? AND c.is_deleted = 0
       AND a.moderation_status = 'visible' AND a.is_deleted = 0
     LIMIT 1`,
    [answerId, commentId],
  );
  if (!rows.length) throw new NotFoundError("Comment not found.");
  if (Number(rows[0].user_id) !== Number(userId)) {
    throw new ForbiddenError("You are not authorized to change this comment.");
  }
};

export const getAnswerCommentsService = async (answerId) => {
  await findVisibleAnswer(answerId);
  const rows = await safeExecute(
    `SELECT
       c.comment_id AS id,
       c.answer_id AS answerId,
       c.content,
       c.created_at AS createdAt,
       c.updated_at AS updatedAt,
       u.user_id AS userId,
       u.first_name AS firstName,
       u.last_name AS lastName
     FROM answer_comments c
     JOIN answers a ON a.answer_id = c.answer_id
     JOIN users u ON u.user_id = c.user_id
     WHERE c.answer_id = ? AND c.is_deleted = 0
       AND a.moderation_status = 'visible' AND a.is_deleted = 0
     ORDER BY c.created_at ASC, c.comment_id ASC`,
    [answerId],
  );
  return rows.map(mapComment);
};

export const createAnswerCommentService = async ({
  answerId,
  userId,
  content,
}) => {
  const result = await safeExecute(
    `INSERT INTO answer_comments (answer_id, user_id, content)
     SELECT answer_id, ?, ?
     FROM answers
     WHERE answer_id = ? AND moderation_status = 'visible' AND is_deleted = 0`,
    [userId, content, answerId],
  );
  if (!result.affectedRows) throw new NotFoundError("Answer not found.");
  return getCommentById(answerId, result.insertId);
};

export const updateAnswerCommentService = async ({
  answerId,
  commentId,
  userId,
  content,
}) => {
  await findOwnedComment(answerId, commentId, userId);
  if (!content.trim()) {
    throw new BadRequestError("Comment content cannot be empty.");
  }
  await safeExecute(
    `UPDATE answer_comments c
     JOIN answers a ON a.answer_id = c.answer_id
     SET c.content = ?, c.updated_at = CURRENT_TIMESTAMP
     WHERE c.answer_id = ? AND c.comment_id = ? AND c.user_id = ?
       AND c.is_deleted = 0
       AND a.moderation_status = 'visible' AND a.is_deleted = 0`,
    [content, answerId, commentId, userId],
  );
  return getCommentById(answerId, commentId);
};

export const deleteAnswerCommentService = async ({
  answerId,
  commentId,
  userId,
}) => {
  await findOwnedComment(answerId, commentId, userId);
  await safeExecute(
    `UPDATE answer_comments c
     JOIN answers a ON a.answer_id = c.answer_id
     SET c.is_deleted = 1, c.deleted_at = CURRENT_TIMESTAMP,
         c.updated_at = CURRENT_TIMESTAMP
     WHERE c.answer_id = ? AND c.comment_id = ? AND c.user_id = ?
       AND c.is_deleted = 0
       AND a.moderation_status = 'visible' AND a.is_deleted = 0`,
    [answerId, commentId, userId],
  );
  return { message: "Comment deleted successfully." };
};
