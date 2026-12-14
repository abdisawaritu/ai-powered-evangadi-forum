/**
 * Make the search data of questions that were saved without it, for example
 * while Gemini was over quota. Run from the backend folder:
 *
 *   node db/backfill-question-embeddings.js           # report only, changes nothing
 *   node db/backfill-question-embeddings.js --apply   # make and save the search data
 *
 * Only questions whose `question_vectors` row is missing or unusable are
 * handled. Deleted questions are left alone.
 */
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import dotenv from "dotenv";

import {
  generateRequiredTextEmbedding,
  normalizeQuestionText,
  parseStoredEmbedding,
} from "../src/api/question/service/vector.service.js";

const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// After one of these, every later question would fail the same way.
const SERVICE_STOPPED = /over quota|not configured/;

/**
 * @param {{
 *   execute: (sql: string, params: unknown[]) => Promise<any>,
 *   generate?: typeof generateRequiredTextEmbedding,
 *   apply?: boolean,
 * }} options
 *   `execute` resolves to rows for SELECT and to a result header for INSERT.
 * @returns {Promise<Array<{ questionId: number, outcome: string, detail: string }>>}
 *   outcome: "rebuilt" (or "would-rebuild"), "failed", "not-tried".
 */
export async function backfillQuestionEmbeddings({
  execute,
  generate = generateRequiredTextEmbedding,
  apply = false,
}) {
  const questions = await execute(
    `SELECT q.question_id, q.title, q.content, qv.status, qv.embedding
     FROM questions q
     LEFT JOIN question_vectors qv ON qv.question_id = q.question_id
     WHERE q.is_deleted = 0
     ORDER BY q.question_id`,
    [],
  );

  const report = [];
  let stopped = false;

  for (const question of questions) {
    if (question.status === "ready" && parseStoredEmbedding(question.embedding)) continue;
    const add = (outcome, detail = "") =>
      report.push({ questionId: question.question_id, outcome, detail });

    if (!apply) {
      add("would-rebuild");
      continue;
    }
    if (stopped) {
      add("not-tried");
      continue;
    }

    const sourceText = normalizeQuestionText(question);
    let vector;
    try {
      ({ vector } = await generate(sourceText, "RETRIEVAL_DOCUMENT"));
    } catch (error) {
      stopped = SERVICE_STOPPED.test(error.message);
      add("failed", error.message);
      continue;
    }

    await execute(
      `INSERT INTO question_vectors (question_id, source_text, embedding, status)
       VALUES (?, ?, ?, 'ready')
       ON DUPLICATE KEY UPDATE
         source_text = VALUES(source_text), embedding = VALUES(embedding), status = 'ready'`,
      [question.question_id, sourceText, JSON.stringify(vector)],
    );
    add("rebuilt");
  }

  return report;
}

const runFromCommandLine =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (runFromCommandLine) {
  dotenv.config({ path: path.join(BACKEND_ROOT, ".env"), quiet: true });
  const apply = process.argv.includes("--apply");
  // Imported after .env is loaded: it reads the database settings when evaluated.
  const { db, safeExecute } = await import("./config.js");
  try {
    const report = await backfillQuestionEmbeddings({ execute: safeExecute, apply });
    for (const { questionId, outcome, detail } of report) {
      console.log(`question ${questionId}: ${outcome}${detail ? ` - ${detail}` : ""}`);
    }
    const count = (name) => report.filter((r) => r.outcome === name).length;
    console.log(
      apply
        ? `Done: ${count("rebuilt")} rebuilt, ${count("failed")} failed, ${count("not-tried")} not tried.`
        : `Dry run: ${count("would-rebuild")} would be rebuilt. Add --apply to write.`,
    );
    if (count("failed")) process.exitCode = 1;
  } catch (error) {
    console.error("Backfill failed:", error.message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}
