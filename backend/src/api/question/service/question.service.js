import crypto from "crypto";
import { db, safeExecute } from "../../../../db/config.js";
import {
  BadRequestError,
  NotFoundError,
  ServiceUnavailableError,
} from "../../../utils/errors/index.js";
import {
  cosineSimilarity,
  generateRequiredTextEmbedding,
  isValidEmbedding,
  normalizeQuestionText,
  normalizeVectorSearchOptions,
  parseStoredEmbedding,
} from "./vector.service.js";

export {
  cosineSimilarity,
  generateRequiredTextEmbedding,
  isValidEmbedding,
  normalizeQuestionText,
  normalizeVectorSearchOptions,
  parseStoredEmbedding,
};

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const ALLOWED_LIMITS = new Set([10, 20, 50]);

const normalizePagination = ({ page, limit }) => {
  const parsedPage = Number.parseInt(page, 10);
  const parsedLimit = Number.parseInt(limit, 10);

  return {
    page:
      Number.isInteger(parsedPage) && parsedPage > 0
        ? parsedPage
        : DEFAULT_PAGE,
    limit:
      Number.isInteger(parsedLimit) && ALLOWED_LIMITS.has(parsedLimit)
        ? parsedLimit
        : DEFAULT_LIMIT,
  };
};

const buildPaginationMeta = ({ page, limit, totalItems }) => {
  const totalPages = totalItems > 0 ? Math.ceil(totalItems / limit) : 0;
  const currentPage =
    totalPages > 0 ? Math.min(Math.max(page, 1), totalPages) : DEFAULT_PAGE;

  return {
    currentPage,
    limit,
    totalItems,
    totalPages,
    hasNextPage: currentPage < totalPages,
    hasPreviousPage: currentPage > 1,
  };
};

/**
 * Creates a new question and automatically generates its vector embedding.
 */
export const createQuestionWithVectorService = async (
  { title, content, userId },
  embeddingGenerator = generateRequiredTextEmbedding,
) => {
  const questionHash = crypto.randomBytes(8).toString("hex");
  const sourceText = normalizeQuestionText({ title, content });

  const insertQuestionSql = `
    INSERT INTO questions (question_hash, user_id, title, content)
    VALUES (?, ?, ?, ?)
  `;
  const insertVectorSql = `
    INSERT INTO question_vectors (question_id, source_text, embedding, status)
    VALUES (?, ?, ?, ?)
  `;

  let embedding;
  try {
    const result = await embeddingGenerator(sourceText, "RETRIEVAL_DOCUMENT");
    if (result?.status !== "ready" || !isValidEmbedding(result.vector)) {
      throw new Error("Gemini returned an invalid question embedding");
    }
    embedding = result.vector;
  } catch (error) {
    console.error("Failed to generate question embedding:", error.message);
    throw new ServiceUnavailableError(
      "Question embedding is unavailable; the question was not created.",
    );
  }

  const connection = await db.getConnection();
  let transactionStarted = false;
  let connectionUsable = true;

  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const [questionResult] = await connection.execute(insertQuestionSql, [
      questionHash,
      userId,
      title,
      content,
    ]);
    const questionId = questionResult.insertId;

    await connection.execute(insertVectorSql, [
      questionId,
      sourceText,
      JSON.stringify(embedding),
      "ready",
    ]);

    await connection.commit();
    transactionStarted = false;

    return {
      id: questionId,
      questionHash,
      title,
      content,
      userId,
    };
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        connectionUsable = false;
        connection.destroy();
        throw new AggregateError(
          [error, rollbackError],
          "Question creation failed and its transaction could not be rolled back.",
        );
      }
    }
    if (error?.code === "ER_NO_REFERENCED_ROW_2") {
      throw new BadRequestError("User does not exist.");
    }
    throw error;
  } finally {
    if (connectionUsable) {
      connection.release();
    }
  }
};

/**
 * Lists questions with optional keyword search and 'mine' filter.
 */
export const getQuestionsService = async ({
  search,
  mine,
  userId,
  page,
  limit,
}) => {
  const pagination = normalizePagination({ page, limit });
  let whereClauses = ["q.moderation_status = 'visible'", "q.is_deleted = 0"];
  let params = [];

  const isMine = mine === true || mine === "true" || mine === 1 || mine === "1";
  if (isMine && userId) {
    whereClauses.push("q.user_id = ?");
    params.push(userId);
  }

  if (search && search.trim()) {
    whereClauses.push("(q.title LIKE ? OR q.content LIKE ?)");
    const term = `%${search.trim()}%`;
    params.push(term, term);
  }

  const whereSql =
    whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

  const countSql = `
    SELECT COUNT(*) AS total
    FROM questions q
    ${whereSql}
  `;

  const countRows = await safeExecute(countSql, params);
  const totalItems = Number(countRows?.[0]?.total || 0);
  const meta = buildPaginationMeta({
    page: pagination.page,
    limit: pagination.limit,
    totalItems,
  });
  const offset = (meta.currentPage - 1) * meta.limit;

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
    LEFT JOIN answers a ON q.question_id = a.question_id AND a.moderation_status = 'visible' AND a.is_deleted = 0
    ${whereSql}
    GROUP BY q.question_id
    ORDER BY q.created_at DESC, q.question_id DESC
    LIMIT ? OFFSET ?
  `;

  const rows = await safeExecute(sql, [...params, meta.limit, offset]);

  const data = rows.map((r) => ({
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
      ...meta,
      sortBy: "newest",
      sortOrder: "desc",
    },
  };
};

/**
 * Fetches single question by questionHash along with all its answers.
 */
export const getSingleQuestionService = async (
  questionHash,
  { page, limit } = {},
) => {
  const pagination = normalizePagination({ page, limit });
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
    WHERE q.question_hash = ? AND q.moderation_status = 'visible' AND q.is_deleted = 0
    LIMIT 1
  `;

  const questionRows = await safeExecute(questionSql, [questionHash]);
  if (!questionRows || questionRows.length === 0) {
    throw new NotFoundError("Question not found");
  }

  const q = questionRows[0];

  const answersCountSql = `
    SELECT COUNT(*) AS total
    FROM answers a
    WHERE a.question_id = ? AND a.moderation_status = 'visible' AND a.is_deleted = 0
  `;
  const countRows = await safeExecute(answersCountSql, [q.id]);
  const totalItems = Number(countRows?.[0]?.total || 0);
  const answersMeta = buildPaginationMeta({
    page: pagination.page,
    limit: pagination.limit,
    totalItems,
  });
  const offset = (answersMeta.currentPage - 1) * answersMeta.limit;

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
    WHERE a.question_id = ? AND a.moderation_status = 'visible' AND a.is_deleted = 0
    ORDER BY a.created_at ASC, a.answer_id ASC
    LIMIT ? OFFSET ?
  `;

  const answerRows = await safeExecute(answersSql, [
    q.id,
    answersMeta.limit,
    offset,
  ]);

  const answers = answerRows.map((a) => ({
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
      answerCount: totalItems,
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
      ...answersMeta,
      sortBy: "oldest",
      sortOrder: "asc",
    },
  };
};

/**
 * Semantic search across questions using vector cosine similarity.
 */
export const searchQuestionsSemanticService = async ({
  query,
  k,
  threshold,
  page,
  limit,
}) => {
  const options = normalizeVectorSearchOptions({ k, threshold });
  const pagination = normalizePagination({ page, limit });
  const queryText = query
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  const { vector: queryVector } = await generateRequiredTextEmbedding(
    queryText,
    "RETRIEVAL_QUERY",
  );

  const vectorsSql = `
    SELECT qv.question_id, qv.embedding, qv.source_text, q.title, q.content
    FROM question_vectors qv
    JOIN questions q ON q.question_id = qv.question_id
    WHERE qv.status = 'ready'
  `;
  const vectorRows = await safeExecute(vectorsSql, []);

  const scored = [];
  for (const row of vectorRows) {
    const storedVector = parseStoredEmbedding(row.embedding);
    const expectedSourceText = normalizeQuestionText({
      title: row.title,
      content: row.content,
    });
    if (!storedVector || row.source_text !== expectedSourceText) {
      console.warn(
        `Skipping question ${row.question_id}: invalid or stale stored embedding`,
      );
      continue;
    }
    const score = cosineSimilarity(queryVector, storedVector);
    if (score >= options.threshold) {
      scored.push({
        questionId: row.question_id,
        score,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const topHits = scored.slice(0, options.k);
  const meta = buildPaginationMeta({
    page: pagination.page,
    limit: pagination.limit,
    totalItems: topHits.length,
  });
  const offset = (meta.currentPage - 1) * meta.limit;
  const pageHits = topHits.slice(offset, offset + meta.limit);

  if (pageHits.length === 0) {
    return {
      data: [],
      meta: {
        ...meta,
        total: topHits.length,
        ...options,
        query,
        questionHash: null,
      },
    };
  }

  const questionIds = pageHits.map((h) => h.questionId);
  const placeholders = questionIds.map(() => "?").join(",");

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
      COUNT(DISTINCT a.answer_id) AS answerCount
    FROM questions q
    JOIN users u ON q.user_id = u.user_id
    LEFT JOIN answers a ON q.question_id = a.question_id AND a.moderation_status = 'visible' AND a.is_deleted = 0
    WHERE q.question_id IN (${placeholders}) AND q.is_deleted = 0
    GROUP BY q.question_id, u.user_id
  `;

  const detailRows = await safeExecute(detailsSql, questionIds);
  const detailsMap = new Map();
  for (const r of detailRows) {
    detailsMap.set(r.id, r);
  }

  const data = [];
  for (const hit of pageHits) {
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
      ...meta,
      total: topHits.length,
      ...options,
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
  k,
  threshold,
}) => {
  const options = normalizeVectorSearchOptions({ k, threshold });

  // Find source question
  const sourceSql = `
    SELECT
      q.question_id,
      q.title,
      q.content,
      qv.embedding,
      qv.status,
      qv.source_text
    FROM questions q
    LEFT JOIN question_vectors qv ON q.question_id = qv.question_id
    WHERE q.question_hash = ? AND q.is_deleted = 0
    LIMIT 1
  `;
  const sourceRows = await safeExecute(sourceSql, [questionHash]);
  if (!sourceRows || sourceRows.length === 0) {
    throw new NotFoundError("Question not found");
  }

  const sourceQuestionId = sourceRows[0].question_id;
  const sourceVector =
    sourceRows[0].status === "ready" &&
    sourceRows[0].source_text ===
      normalizeQuestionText({
        title: sourceRows[0].title,
        content: sourceRows[0].content,
      })
      ? parseStoredEmbedding(sourceRows[0].embedding)
      : null;
  if (!sourceVector) {
    return {
      data: [],
      meta: {
        total: 0,
        ...options,
        query: null,
        questionHash,
      },
    };
  }

  // Retrieve other ready vectors
  const otherVectorsSql = `
    SELECT qv.question_id, qv.embedding, qv.source_text, q.title, q.content
    FROM question_vectors qv
    JOIN questions q ON q.question_id = qv.question_id
    WHERE qv.status = 'ready' AND qv.question_id != ?
  `;
  const otherRows = await safeExecute(otherVectorsSql, [sourceQuestionId]);

  const scored = [];
  for (const row of otherRows) {
    const storedVector = parseStoredEmbedding(row.embedding);
    const expectedSourceText = normalizeQuestionText({
      title: row.title,
      content: row.content,
    });
    if (!storedVector || row.source_text !== expectedSourceText) {
      console.warn(
        `Skipping question ${row.question_id}: invalid or stale stored embedding`,
      );
      continue;
    }
    const score = cosineSimilarity(sourceVector, storedVector);
    if (score >= options.threshold) {
      scored.push({
        questionId: row.question_id,
        score,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const topHits = scored.slice(0, options.k);

  if (topHits.length === 0) {
    return {
      data: [],
      meta: {
        total: 0,
        ...options,
        query: null,
        questionHash,
      },
    };
  }

  const questionIds = topHits.map((h) => h.questionId);
  const placeholders = questionIds.map(() => "?").join(",");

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
      COUNT(DISTINCT a.answer_id) AS answerCount
    FROM questions q
    JOIN users u ON q.user_id = u.user_id
    LEFT JOIN answers a ON q.question_id = a.question_id AND a.moderation_status = 'visible' AND a.is_deleted = 0
    WHERE q.question_id IN (${placeholders}) AND q.is_deleted = 0
    GROUP BY q.question_id, u.user_id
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
      ...options,
      query: null,
      questionHash,
    },
  };
};

export const updateQuestionService = async ({
  questionHash,
  userId,
  title,
  content,
}) => {
  const rows = await safeExecute(
    `SELECT question_id, user_id, is_deleted
     FROM questions
     WHERE question_hash = ? LIMIT 1`,
    [questionHash],
  );
  if (!rows.length) throw new NotFoundError("Question not found");

  const question = rows[0];
  if (question.is_deleted) throw new NotFoundError("Question not found");
  if (Number(question.user_id) !== Number(userId)) {
    throw new BadRequestError("You are not authorized to edit this question.");
  }

  await safeExecute(
    `UPDATE questions SET title = ?, content = ?, updated_at = CURRENT_TIMESTAMP
     WHERE question_id = ? AND is_deleted = 0`,
    [title, content, question.question_id],
  );

  return { questionId: question.question_id, questionHash, title, content };
};

/**
 * Soft-delete only the question. Existing answers remain in the database,
 * preserving their foreign-key relationship and discussion history.
 */
export const deleteQuestionService = async ({ questionHash, userId }) => {
  const rows = await safeExecute(
    `SELECT question_id, user_id, is_deleted
     FROM questions
     WHERE question_hash = ? LIMIT 1`,
    [questionHash],
  );
  if (!rows.length) throw new NotFoundError("Question not found");

  const question = rows[0];
  if (question.is_deleted) throw new NotFoundError("Question not found");
  if (Number(question.user_id) !== Number(userId)) {
    throw new BadRequestError(
      "You are not authorized to delete this question.",
    );
  }

  await safeExecute(
    `UPDATE questions
     SET is_deleted = 1, deleted_at = CURRENT_TIMESTAMP,
         moderation_status = 'deleted', updated_at = CURRENT_TIMESTAMP
     WHERE question_id = ?`,
    [question.question_id],
  );

  return { message: "Question deleted successfully." };
};
