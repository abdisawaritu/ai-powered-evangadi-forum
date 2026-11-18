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


/**
 * Retrieves a single question along with all of its answers.
 *
 * @param {string} questionHash
 * @returns {Promise<Object>}
 */


export const getSingleQuestionService = async questionHash => {
  const questionSql = `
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
    WHERE q.question_hash = ?
    GROUP BY q.question_id, u.user_id
    LIMIT 1
  `;

  const questionRows = await safeExecute(questionSql, [questionHash]);

  if (!questionRows || questionRows.length === 0) {
    throw new NotFoundError('Question not found');
  }

  const qRow = questionRows[0];

  const answersSql = `
    SELECT 
      a.answer_id AS id,
      a.content,
      a.created_at AS createdAt,
      a.updated_at AS updatedAt,
      u.user_id AS author_id,
      u.first_name AS author_firstName,
      u.last_name AS author_lastName
    FROM answers a
    INNER JOIN users u ON a.user_id = u.user_id
    WHERE a.question_id = ?
    ORDER BY a.created_at ASC
    LIMIT 100
  `;

  const answerRows = await safeExecute(answersSql, [qRow.id]);

  const answers = answerRows.map(ans => ({
    id: ans.id,
    content: ans.content,
    createdAt: ans.createdAt,
    updatedAt: ans.updatedAt,
    author: {
      id: ans.author_id,
      firstName: ans.author_firstName,
      lastName: ans.author_lastName,
    },
  }));

  return {
    question: {
      id: qRow.id,
      questionHash: qRow.questionHash,
      title: qRow.title,
      content: qRow.content,
      answerCount: answers.length,
      createdAt: qRow.createdAt,
      updatedAt: qRow.updatedAt,
      author: {
        id: qRow.author_id,
        firstName: qRow.author_firstName,
        lastName: qRow.author_lastName,
      },
    },
    answers,
    answersMeta: {
      limit: 100,
      total: answers.length,
    },
  };
};