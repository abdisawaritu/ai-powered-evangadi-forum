import { safeExecute } from '../../../../db/config.js';
import { NotFoundError } from '../../../utils/errors/index.js';

/**
 * Lists questions with optional keyword search and "mine" filter.
 *
 * @param {Object} params
 * @param {string} [params.search] - Optional keyword filter (title or content)
 * @param {boolean} [params.mine] - Filter questions authored by current user
 * @param {number} params.userId - Authenticated user ID
 * @returns {Promise<Object>}
  */

export const getQuestionsService = async ({ search, mine, userId }) => {
  let sql = `
    SELECT 
      q.question_id AS id,
      q.question_hash AS questionHash,
      q.title,
      q.content,
      q.created_at AS createdAt,
      q.updated_at AS updatedAt,
      u.user_id AS author_id,
      u.first_name AS author_firstName,
      u.last_name AS author_lastName,
      COUNT(a.answer_id) AS answerCount
    FROM questions q
    INNER JOIN users u ON q.user_id = u.user_id
    LEFT JOIN answers a ON q.question_id = a.question_id
  `;

  const whereClauses = [];
  const params = [];

  if (mine && userId) {
    whereClauses.push('q.user_id = ?');
    params.push(userId);
  }

  if (search && search.trim().length > 0) {
    whereClauses.push('(q.title LIKE ? OR q.content LIKE ?)');
    const searchTerm = `%${search.trim()}%`;
    params.push(searchTerm, searchTerm);
  }

  if (whereClauses.length > 0) {
    sql += ` WHERE ${whereClauses.join(' AND ')}`;
  }

  sql += `
    GROUP BY q.question_id, u.user_id
    ORDER BY q.created_at DESC
    LIMIT 100
  `;

  const rows = await safeExecute(sql, params);

  const data = rows.map(row => ({
    id: row.id,
    questionHash: row.questionHash,
    title: row.title,
    content: row.content,
    answerCount: Number(row.answerCount) || 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    author: {
      id: row.author_id,
      firstName: row.author_firstName,
      lastName: row.author_lastName,
    },
  }));

  return {
    data,
    meta: {
      limit: 100,
      total: data.length,
      sortBy: 'newest',
      sortOrder: 'desc',
    },
  };
};