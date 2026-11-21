import crypto from 'crypto';
import { safeExecute } from '../../../../db/config.js';
import { NotFoundError } from '../../../utils/errors/index.js';
import {
  generateTextEmbedding,
  cosineSimilarity,
  generateFallbackEmbedding,
} from './vector.service.js';

export {
  generateTextEmbedding,
  cosineSimilarity,
  generateFallbackEmbedding,
};

/**
 * Creates a new question and automatically generates its vector embedding.
 */
export const createQuestionWithVectorService = async ({
  title,
  content,
  userId,
}) => {
  const questionHash = crypto.randomBytes(8).toString('hex');

  const insertQuestionSql = `
    INSERT INTO questions (question_hash, user_id, title, content)
    VALUES (?, ?, ?, ?)
  `;
  const result = await safeExecute(insertQuestionSql, [
    questionHash,
    userId,
    title,
    content,
  ]);
  const questionId = result.insertId;

  // Generate vector embedding for title
  const sourceText = title;
  const { vector, status } = await generateTextEmbedding(
    sourceText,
    'RETRIEVAL_DOCUMENT'
  );

  const insertVectorSql = `
    INSERT INTO question_vectors (question_id, source_text, embedding, status)
    VALUES (?, ?, ?, ?)
  `;
  try {
    await safeExecute(insertVectorSql, [
      questionId,
      sourceText,
      JSON.stringify(vector),
      status,
    ]);
  } catch (err) {
    console.warn('Failed to insert question vector:', err.message);
  }

  return {
    id: questionId,
    questionHash,
    title,
    content,
    userId,
  };
};

/**
 * Lists questions with optional keyword search and 'mine' filter.
 */
export const getQuestionsService = async ({ search, mine, userId }) => {
  let whereClauses = [];
  let params = [];

  const isMine =
    mine === true || mine === 'true' || mine === 1 || mine === '1';
  if (isMine && userId) {
    whereClauses.push('q.user_id = ?');
    params.push(userId);
  }

  if (search && search.trim()) {
    whereClauses.push('(q.title LIKE ? OR q.content LIKE ?)');
    const term = `%${search.trim()}%`;
    params.push(term, term);
  }

  const whereSql =
    whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const sql = `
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
    JOIN users u ON q.user_id = u.user_id
    LEFT JOIN answers a ON q.question_id = a.question_id
    ${whereSql}
    GROUP BY q.question_id
    ORDER BY q.created_at DESC
    LIMIT 100
  `;

  const rows = await safeExecute(sql, params);

  const data = rows.map(r => ({
    id: r.id,
    questionHash: r.questionHash,
    title: r.title,
    content: r.content,
    answerCount: Number(r.answerCount) || 0,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    author: {
      id: r.author_id,
      firstName: r.author_firstName,
      lastName: r.author_lastName,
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
 * Fetches single question by questionHash along with all its answers.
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
      u.last_name AS author_lastName
    FROM questions q
    JOIN users u ON q.user_id = u.user_id
    WHERE q.question_hash = ?
    LIMIT 1
  `;

  const questionRows = await safeExecute(questionSql, [questionHash]);
  if (!questionRows || questionRows.length === 0) {
    throw new NotFoundError('Question not found');
  }

  const q = questionRows[0];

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
    JOIN users u ON a.user_id = u.user_id
    WHERE a.question_id = ?
    ORDER BY a.created_at ASC
  `;

  const answerRows = await safeExecute(answersSql, [q.id]);

  const answers = answerRows.map(a => ({
    id: a.id,
    content: a.content,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    author: {
      id: a.author_id,
      firstName: a.author_firstName,
      lastName: a.author_lastName,
    },
  }));

  return {
    question: {
      id: q.id,
      questionHash: q.questionHash,
      title: q.title,
      content: q.content,
      answerCount: answers.length,
      createdAt: q.createdAt,
      updatedAt: q.updatedAt,
      author: {
        id: q.author_id,
        firstName: q.author_firstName,
        lastName: q.author_lastName,
      },
    },
    answers,
    answersMeta: {
      limit: 100,
      total: answers.length,
    },
  };
};

/**
 * Semantic search across questions using vector cosine similarity.
 */
export const searchQuestionsSemanticService = async ({
  query,
  k = 5,
  threshold = 0.75,
}) => {
  const numK = Math.max(1, Math.min(20, parseInt(k, 10) || 5));
  const minThreshold = parseFloat(threshold) || 0.75;

  const { vector: queryVector } = await generateTextEmbedding(
    query,
    'RETRIEVAL_QUERY'
  );

  const vectorsSql = `
    SELECT vector_id, question_id, embedding
    FROM question_vectors
    WHERE status = 'ready'
  `;
  const vectorRows = await safeExecute(vectorsSql, []);

  const scored = [];
  for (const row of vectorRows) {
    const rawEmb =
      typeof row.embedding === 'string'
        ? JSON.parse(row.embedding)
        : row.embedding;
    const score = cosineSimilarity(queryVector, rawEmb);
    if (score >= minThreshold) {
      scored.push({
        questionId: row.question_id,
        score,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const topHits = scored.slice(0, numK);

  if (topHits.length === 0) {
    return {
      data: [],
      meta: {
        total: 0,
        k: numK,
        threshold: minThreshold,
        query,
        questionHash: null,
      },
    };
  }

  const questionIds = topHits.map(h => h.questionId);
  const placeholders = questionIds.map(() => '?').join(',');

  const detailsSql = `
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
    JOIN users u ON q.user_id = u.user_id
    LEFT JOIN answers a ON q.question_id = a.question_id
    WHERE q.question_id IN (${placeholders})
    GROUP BY q.question_id
  `;

  const detailRows = await safeExecute(detailsSql, questionIds);
  const detailsMap = new Map();
  for (const r of detailRows) {
    detailsMap.set(r.id, r);
  }

  const data = [];
  for (const hit of topHits) {
    const r = detailsMap.get(hit.questionId);
    if (r) {
      data.push({
        id: r.id,
        questionHash: r.questionHash,
        title: r.title,
        content: r.content,
        answerCount: Number(r.answerCount) || 0,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        author: {
          id: r.author_id,
          firstName: r.author_firstName,
          lastName: r.author_lastName,
        },
        score: Number(hit.score.toFixed(6)),
      });
    }
  }

  return {
    data,
    meta: {
      total: data.length,
      k: numK,
      threshold: minThreshold,
      query,
      questionHash: null,
    },
  };
};

/**
 * Recommends similar questions based on an existing question's vector.
 */
export const getSimilarQuestionsService = async ({
  questionHash,
  k = 5,
  threshold = 0.75,
}) => {
  const numK = Math.max(1, Math.min(20, parseInt(k, 10) || 5));
  const minThreshold = parseFloat(threshold) || 0.75;

  // Find source question
  const sourceSql = `
    SELECT q.question_id, qv.embedding
    FROM questions q
    LEFT JOIN question_vectors qv ON q.question_id = qv.question_id
    WHERE q.question_hash = ?
    LIMIT 1
  `;
  const sourceRows = await safeExecute(sourceSql, [questionHash]);
  if (!sourceRows || sourceRows.length === 0) {
    throw new NotFoundError('Question not found');
  }

  const sourceQuestionId = sourceRows[0].question_id;
  const sourceRawEmb = sourceRows[0].embedding;
  if (!sourceRawEmb) {
    return {
      data: [],
      meta: {
        total: 0,
        k: numK,
        threshold: minThreshold,
        query: null,
        questionHash,
      },
    };
  }

  const sourceVector =
    typeof sourceRawEmb === 'string'
      ? JSON.parse(sourceRawEmb)
      : sourceRawEmb;

  // Retrieve other ready vectors
  const otherVectorsSql = `
    SELECT question_id, embedding
    FROM question_vectors
    WHERE status = 'ready' AND question_id != ?
  `;
  const otherRows = await safeExecute(otherVectorsSql, [sourceQuestionId]);

  const scored = [];
  for (const row of otherRows) {
    const rawEmb =
      typeof row.embedding === 'string'
        ? JSON.parse(row.embedding)
        : row.embedding;
    const score = cosineSimilarity(sourceVector, rawEmb);
    if (score >= minThreshold) {
      scored.push({
        questionId: row.question_id,
        score,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const topHits = scored.slice(0, numK);

  if (topHits.length === 0) {
    return {
      data: [],
      meta: {
        total: 0,
        k: numK,
        threshold: minThreshold,
        query: null,
        questionHash,
      },
    };
  }

  const questionIds = topHits.map(h => h.questionId);
  const placeholders = questionIds.map(() => '?').join(',');

  const detailsSql = `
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
    JOIN users u ON q.user_id = u.user_id
    LEFT JOIN answers a ON q.question_id = a.question_id
    WHERE q.question_id IN (${placeholders})
    GROUP BY q.question_id
  `;

  const detailRows = await safeExecute(detailsSql, questionIds);
  const detailsMap = new Map();
  for (const r of detailRows) {
    detailsMap.set(r.id, r);
  }

  const data = [];
  for (const hit of topHits) {
    const r = detailsMap.get(hit.questionId);
    if (r) {
      data.push({
        id: r.id,
        questionHash: r.questionHash,
        title: r.title,
        content: r.content,
        answerCount: Number(r.answerCount) || 0,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        author: {
          id: r.author_id,
          firstName: r.author_firstName,
          lastName: r.author_lastName,
        },
        score: Number(hit.score.toFixed(6)),
      });
    }
  }

  return {
    data,
    meta: {
      total: data.length,
      k: numK,
      threshold: minThreshold,
      query: null,
      questionHash,
    },
  };
};
