import { GoogleGenAI } from '@google/genai';

/**
 * Generates text using Gemini text model.
 *
 * @param {string} prompt
 * @returns {Promise<string>}
 */
export const generateTextContent = async (prompt) => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    throw new Error('Gemini API key is not configured.');
  }

  const ai = new GoogleGenAI({ apiKey });
  const model = process.env.GEMINI_TEXT_MODEL || 'gemini-2.5-flash-lite';

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
  });

  return response?.text || '';
};

/**
 * Generates an AI answer grounded strictly in the provided RAG text chunks.
 *
 * @param {Object} params
 * @param {string} params.query - User question
 * @param {Array<{ chunkId: number|string, chunkIndex: number, excerpt: string }>} params.chunks - Context chunks
 * @returns {Promise<string>} Grounded markdown answer with citations
 */
export const answerFromRagChunksService = async ({ query, chunks }) => {
  if (!chunks || chunks.length === 0) {
    return 'I could not find relevant context in this document to answer your question. Please try rephrasing or asking something directly mentioned in the document.';
  }

  // Format context excerpts with citation references
  const contextText = chunks
    .map(
      (c, idx) =>
        `[ref ${idx + 1}] (Section ${c.chunkIndex + 1}):\n${c.excerpt}`,
    )
    .join('\n\n---\n\n');

  const prompt = `You are an AI assistant answering questions strictly based on the provided document excerpts below.
Follow these rules:
1. Base your answer solely on the provided context excerpts. Do not fabricate information.
2. If the excerpts do not contain the answer, say "Based on the provided document, I cannot find an answer to this question."
3. Cite the relevant source excerpts in your text using [ref 1], [ref 2], etc.
4. Format your answer nicely using markdown.

--- CONTEXT EXCERPTS ---
${contextText}

--- USER QUESTION ---
${query}

--- ANSWER ---`;

  try {
    return await generateTextContent(prompt);
  } catch (error) {
    return `Error generating AI answer: ${error.message}`;
  }
};
