import { safeExecute } from "../../../../db/config";
import { BadRequestError, NotFoundError } from "../../../utils/errors";


/**
 * Creates a new answer for a specific question.
 * Validates that the user is not answering their own question.
 * @param {Object} params - The answer creation parameters.
 * @param {number|string} params.questionId - The ID of the question being answered.
 * @param {number|string} params.userId - The ID of the user creating the answer.
 * @param {string} params.content - The content of the answer.
 * @returns {Promise<Object>} The newly created answer object.
 * @throws {BadRequestError} If the user attempts to answer their own question.
 */
export const createAnswerService = async ({ questionId, userId, content }) => {
    const question = await getQuestionOwner(questionId);
    if (question.user_id === userId) {
        throw new BadRequestError('You cannot answer your own question');
    }

    const insertSql =
        'INSERT INTO answers (question_id, user_id, content) VALUES (?, ?, ?)';
    const result = await safeExecute(insertSql, [questionId, userId, content]);

    return getSingleAnswerService(result.insertId);
};

/**
 * Generates the SQL ORDER BY clause for answers based on the sort criteria.
 * @param {string} sortBy - The sort criteria ('newest' or 'oldest').
 * @returns {string} The SQL ORDER BY string.
 */
const getAnswersSortSql = sortBy => {
    if (sortBy === 'oldest') {
        return 'a.created_at ASC';
    }
    return 'a.created_at DESC';
};

// Now, let us prepare a way we can delete an answer securely

/**
 * Delete an existing answer
 * verifies that the answer exists but the user is authorized to delete it
 * @param {number|string} answerId - the ID of the answer to delete
 * @param {number|string} userID - the ID of the user attempting the deletion.
 */


export const deleteAnswerService = async (answerId, userID) => {
  // 1. Check if the answer exists
  const rows = await safeExecute(
    `SELECT answer_id, user_id FROM answers WHERE answer_id = ? LIMIT 1`,
    [answerId] 
  );

  if (rows.length === 0) {
    throw new NotFoundError("Answer not found.");
  }

  const answer = rows[0];

  // 2. Verify authorization
  if (answer.user_id !== userID) {
    throw new BadRequestError("You are not authorized to delete this answer.");
  }

  // 3. Delete the answer
  await safeExecute(
    `DELETE FROM answers WHERE answer_id = ?`,
    [answerId]
  );

  return { message: "Answer deleted successfully." };
};

// lets prepare a function that takes the questionId and checks if the question exists...

/**
 * Retrieves all answers for a specific question.
 * @param {number|string} questionId - The ID of the question whose answers are being fetched.
 */

export const getAnswersService = async (questionId) => {
  // 1. Verify that the question exists first
  await getQuestionOwner(questionId);

  // 2. Fetch all answers for this question
  const answers = await safeExecute(
    `SELECT answer_id, question_id, user_id, content, created_at FROM answers WHERE question_id = ?`,
    [questionId]
  );

  return answers;
};


// the next function looks up the answer using its answerID... 

/**
 * Retrieves a single answer by its unique ID 
 * @param {number|string} answerId - the ID of the answer to fetch.
 */

export const getSingleAnswerService = async (answerId) =>{
    const rows = await safeExecute(
    `SELECT answer_id, question_id, user_id, content, created_at FROM answers WHERE answer_id = ? LIMIT 1`,
    [answerId]
  );

  if (rows.length === 0) {
    throw new NotFoundError("Answer not found.");
  }

  return rows[0];
}

// updating an existing answer
/**
 * Updates an existing answer's content
 * verifies existence and user authorization before upadting
 * @param {number|string} answerId - The ID fo the answer to update.
 * @param {number|string} UserId - the ID of the user performing the update
 * @param {object} updateData - An object containing the new content.
 */
export const updateAnswerService = async (answerId, userId, updateData) => {
  // 1. Check if the answer exists and get its owner
  const rows = await safeExecute(
    `SELECT answer_id, user_id FROM answers WHERE answer_id = ? LIMIT 1`,
    [answerId]
  );

  if (rows.length === 0) {
    throw new NotFoundError("Answer not found.");
  }

  const answer = rows[0];

  // 2. Verify authorization (user must own the answer)
  if (answer.user_id !== userId) {
    throw new BadRequestError("You are not authorized to update this answer.");
  }

  // 3. Extract the new content and execute the update
  const { content } = updateData;
  if (!content) {
    throw new BadRequestError("Updated content cannot be empty.");
  }

  await safeExecute(
    `UPDATE answers SET content = ? WHERE answer_id = ?`,
    [content, answerId]
  );

  // 4. Return the updated answer details
  return {
    answer_id: answerId,
    user_id: userId,
    content,
    updatedAt: new Date()
  };
};