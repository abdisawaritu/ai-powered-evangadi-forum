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

// murad
const { GoogleGenerativeAI, TaskType } = require('@google/generative-ai');
// Import your DB client / ORM models (Prisma, Sequelize, Knex, or pg pool)
// const { Question, QuestionVector, User } = require('../models'); // Adjust to your ORM

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

/**
 * Cosine Similarity Helper
 */
function calculateCosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
  
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Helper: Generate embedding for search query using Gemini RETRIEVAL_QUERY
 */
async function getQueryEmbedding(text) {
  const model = genAI.getGenerativeModel({ model: 'text-embedding-004' });
  const result = await model.embedContent({
    content: { parts: [{ text }] },
    taskType: TaskType.RETRIEVAL_QUERY,
  });

  return result.embedding.values;
}

/**
 * Service: Semantic Search
 */
async function searchQuestionsSemanticService({ query, k = 5, threshold = 0.75 }) {
  // 1. Generate Query Vector Embedding via Gemini API
  const queryVector = await getQueryEmbedding(query);

  // 2. Fetch all active question vectors with status='ready'
  // Example for Prisma:
  // const dbVectors = await prisma.questionVector.findMany({ where: { status: 'ready' } });
  // Example for Sequelize:
  // const dbVectors = await QuestionVector.findAll({ where: { status: 'ready' } });
  const dbVectors = await fetchReadyQuestionVectors();

  // 3. Compute cosine similarity & filter by threshold
  const scored = [];
  for (const item of dbVectors) {
    const vectorArray = typeof item.vector === 'string' ? JSON.parse(item.vector) : item.vector;
    const score = calculateCosineSimilarity(queryVector, vectorArray);

    if (score >= threshold) {
      scored.push({
        questionId: item.questionId || item.question_id,
        score: Number(score.toFixed(6)),
      });
    }
  }

  // 4. Sort descending and pick top K
  scored.sort((a, b) => b.score - a.score);
  const topK = scored.slice(0, k);

  if (topK.length === 0) return [];

  // 5. Hydrate question and author details
  return await hydrateQuestionDetails(topK);
}

/**
 * Service: Similar Questions by Hash
 */
async function getSimilarQuestionsService({ questionHash, k = 5, threshold = 0.75 }) {
  // 1. Find source question and its vector embedding
  const source = await findSourceQuestionByHash(questionHash);
  if (!source || !source.vector) {
    const error = new Error('Question or embedding not found');
    error.statusCode = 404;
    throw error;
  }

  const sourceVector = typeof source.vector === 'string' ? JSON.parse(source.vector) : source.vector;

  // 2. Fetch all other active question vectors (excluding source)
  const otherVectors = await fetchReadyQuestionVectors({ excludeQuestionId: source.questionId });

  // 3. Calculate similarity & filter by threshold
  const scored = [];
  for (const item of otherVectors) {
    const vectorArray = typeof item.vector === 'string' ? JSON.parse(item.vector) : item.vector;
    const score = calculateCosineSimilarity(sourceVector, vectorArray);

    if (score >= threshold) {
      scored.push({
        questionId: item.questionId || item.question_id,
        score: Number(score.toFixed(6)),
      });
    }
  }

  // 4. Sort descending & take top K
  scored.sort((a, b) => b.score - a.score);
  const topK = scored.slice(0, k);

  if (topK.length === 0) return [];

  // 5. Hydrate question and author details
  return await hydrateQuestionDetails(topK);
}

/**
 * Data Hydration & DB Helper Functions
 * (Adapt to your specific ORM / Database client)
 */
async function fetchReadyQuestionVectors(options = {}) {
  // Replace with your ORM call:
  // e.g., prisma.question_vectors.findMany({ where: { status: 'ready', NOT: { question_id: options.excludeQuestionId } } })
  /*
  const where = { status: 'ready' };
  if (options.excludeQuestionId) {
    where.questionId = { [Op.ne]: options.excludeQuestionId };
  }
  return await QuestionVector.findAll({ where });
  */
}

async function findSourceQuestionByHash(questionHash) {
  // Find question and its vector by hash
  /*
  return await Question.findOne({
    where: { questionHash },
    include: [{ model: QuestionVector, where: { status: 'ready' } }]
  });
  */
}

async function hydrateQuestionDetails(scoredItems) {
  const ids = scoredItems.map(item => item.questionId);
  const scoreMap = new Map(scoredItems.map(item => [item.questionId, item.score]));

  // Fetch questions matching IDs with author association
  // e.g., Question.findAll({ where: { id: ids }, include: ['author'] })
  const questions = await fetchQuestionsByIds(ids);

  return questions
    .map(q => ({
      id: q.id,
      questionHash: q.questionHash,
      title: q.title,
      content: q.content,
      answerCount: q.answerCount || (q.answers ? q.answers.length : 0),
      createdAt: q.createdAt,
      updatedAt: q.updatedAt,
      author: {
        id: q.author.id,
        firstName: q.author.firstName,
        lastName: q.author.lastName,
      },
      score: scoreMap.get(q.id),
    }))
    .sort((a, b) => b.score - a.score);
}

module.exports = {
  searchQuestionsSemanticService,
  getSimilarQuestionsService,
  calculateCosineSimilarity,
};