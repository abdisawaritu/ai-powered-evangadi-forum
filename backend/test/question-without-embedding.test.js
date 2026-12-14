// A question must be saved even when its search data (embedding) cannot be
// made, and that search data can be rebuilt later.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { db } from "../db/config.js";
import {
  createQuestionWithVectorService,
  getSimilarQuestionsService,
} from "../src/api/question/service/question.service.js";
import { ServiceUnavailableError } from "../src/utils/errors/index.js";
import { backfillQuestionEmbeddings } from "../db/backfill-question-embeddings.js";

const VECTOR = Array(768).fill(0).map((_, i) => (i === 0 ? 1 : 0));
const ready = async () => ({ vector: VECTOR, status: "ready" });
const quotaError = () =>
  new ServiceUnavailableError("Gemini embedding service is rate limited or over quota.");

const QUESTION = {
  title: "How do I join two tables",
  content: "I need every question even without answers.",
  userId: 7,
};

const originalGetConnection = db.getConnection;
const originalExecute = db.execute;
afterEach(() => {
  db.getConnection = originalGetConnection;
  db.execute = originalExecute;
});

/** One pooled connection that records what the service did with it. */
function mockConnection({ failOn } = {}) {
  const log = [];
  db.getConnection = async () => ({
    beginTransaction: async () => log.push("begin"),
    commit: async () => log.push("commit"),
    rollback: async () => log.push("rollback"),
    release: () => log.push("release"),
    execute: async (sql) => {
      const table = sql.match(/INSERT INTO (\w+)/)[1];
      if (table === failOn) throw new Error(`insert into ${table} failed`);
      log.push(table);
      return [{ insertId: 42 }];
    },
  });
  return log;
}

describe("creating a question", () => {
  it("saves the question and its search data when embedding works", async () => {
    const log = mockConnection();
    const created = await createQuestionWithVectorService(QUESTION, ready);
    assert.deepEqual(log, ["begin", "questions", "question_vectors", "commit", "release"]);
    assert.equal(created.id, 42);
    assert.match(created.questionHash, /^[a-f0-9]{16}$/);
  });

  for (const [name, generator] of [
    ["the service is over quota", async () => { throw quotaError(); }],
    ["the service returns an unusable vector", async () => ({ vector: [1, 2], status: "ready" })],
    ["the service reports a failure", async () => ({ vector: VECTOR, status: "failed" })],
  ]) {
    it(`saves the question without search data when ${name}`, async () => {
      const log = mockConnection();
      const created = await createQuestionWithVectorService(QUESTION, generator);
      assert.deepEqual(log, ["begin", "questions", "commit", "release"]);
      assert.equal(created.id, 42);
      assert.equal(created.title, QUESTION.title);
    });
  }

  it("does not wait longer than the time limit for a service that never answers", async () => {
    const log = mockConnection();
    const started = Date.now();
    await createQuestionWithVectorService(QUESTION, () => new Promise(() => {}), {
      embeddingTimeLimitMs: 50,
    });
    assert.ok(Date.now() - started < 2000);
    assert.deepEqual(log, ["begin", "questions", "commit", "release"]);
  });

  it("still rolls back and reports a database error", async () => {
    const log = mockConnection({ failOn: "question_vectors" });
    await assert.rejects(createQuestionWithVectorService(QUESTION, ready), /failed/);
    assert.deepEqual(log, ["begin", "questions", "rollback", "release"]);
  });

  it("gives an empty related list, not an error, for a question without search data", async () => {
    db.execute = async () => [[{ question_id: 42, ...QUESTION, status: null, embedding: null, source_text: null }]];
    const result = await getSimilarQuestionsService({ questionHash: "a".repeat(16) });
    assert.deepEqual(result.data, []);
  });
});

describe("rebuilding missing search data", () => {
  const row = (question_id, status, embedding) => ({
    question_id,
    title: `Question ${question_id}`,
    content: "Some content here.",
    status,
    embedding,
  });
  const rows = [
    row(1, "ready", JSON.stringify(VECTOR)),
    row(2, null, null),
    row(3, "failed", "[]"),
    row(4, "ready", "[1,2]"),
  ];
  const database = () => {
    const writes = [];
    return {
      writes,
      execute: async (sql, params) => {
        if (sql.trimStart().startsWith("SELECT")) return rows;
        writes.push(params);
        return { affectedRows: 1 };
      },
    };
  };
  const outcomes = (report) => report.map((r) => [r.questionId, r.outcome]);

  it("only reports unless asked to apply", async () => {
    const { execute, writes } = database();
    let calls = 0;
    const report = await backfillQuestionEmbeddings({ execute, generate: async () => { calls++; } });
    assert.deepEqual(outcomes(report), [[2, "would-rebuild"], [3, "would-rebuild"], [4, "would-rebuild"]]);
    assert.equal(calls + writes.length, 0);
  });

  it("rebuilds only the questions that have no usable data", async () => {
    const { execute, writes } = database();
    const report = await backfillQuestionEmbeddings({ execute, generate: ready, apply: true });
    assert.deepEqual(outcomes(report), [[2, "rebuilt"], [3, "rebuilt"], [4, "rebuilt"]]);
    assert.deepEqual(writes.map((params) => params[0]), [2, 3, 4]);
    assert.equal(writes[0][1], "question 2 some content here.");
    assert.equal(JSON.parse(writes[0][2]).length, 768);
  });

  it("writes nothing for a failed question and carries on", async () => {
    const { execute, writes } = database();
    const report = await backfillQuestionEmbeddings({
      execute,
      apply: true,
      generate: async (text) => {
        if (text.startsWith("question 3")) throw new Error("bad input");
        return ready();
      },
    });
    assert.deepEqual(outcomes(report), [[2, "rebuilt"], [3, "failed"], [4, "rebuilt"]]);
    assert.deepEqual(writes.map((params) => params[0]), [2, 4]);
  });

  it("stops asking once the quota is used up", async () => {
    const { execute, writes } = database();
    let calls = 0;
    const report = await backfillQuestionEmbeddings({
      execute,
      apply: true,
      generate: async () => { calls++; throw quotaError(); },
    });
    assert.deepEqual(outcomes(report), [[2, "failed"], [3, "not-tried"], [4, "not-tried"]]);
    assert.equal(calls, 1);
    assert.equal(writes.length, 0);
  });
});
