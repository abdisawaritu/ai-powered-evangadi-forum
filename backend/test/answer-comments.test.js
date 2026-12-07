import assert from "node:assert/strict";
import { after, test } from "node:test";
import express from "express";
import { withActiveAccount } from "../test-support/active-account.js";

process.env.JWT_SECRET ||= "answer-comments-test-secret";

const { db } = await import("../db/config.js");
const { default: answerRoutes } = await import(
  "../src/api/answer/routes/answer.routes.js"
);
const { errorHandler } = await import("../src/middleware/error-handler.js");
const jwt = (await import("jsonwebtoken")).default;

const app = express();
app.use(express.json());
app.use("/api/answers", answerRoutes);
app.use(errorHandler);

const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));

after(async () => {
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  await db.end();
});

const tokenFor = (id = 7) =>
  jwt.sign({ id, firstName: "Ada", lastName: "Lovelace" }, process.env.JWT_SECRET);
const comment = {
  id: 91,
  answerId: 42,
  content: "A useful clarification.",
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  userId: 7,
  firstName: "Ada",
  lastName: "Lovelace",
};

const withDatabase = async (execute, action) => {
  const originalExecute = db.execute;
  db.execute = withActiveAccount(execute);
  try {
    return await action();
  } finally {
    db.execute = originalExecute;
  }
};

// The router is mounted at /api/answers above, so every path in these tests is
// relative to it (for example "/42/comments").
const ANSWERS_BASE = "/api/answers";

const request = async (
  path,
  { method = "GET", body, auth = true, userId = 7 } = {},
) => {
  const response = await fetch(
    `http://127.0.0.1:${server.address().port}${ANSWERS_BASE}${path}`,
    {
      method,
      headers: {
        "content-type": "application/json",
        ...(auth ? { authorization: `Bearer ${tokenFor(userId)}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  );
  return { status: response.status, body: await response.json() };
};

const noDatabase = async (action) =>
  withDatabase(async (sql) => assert.fail(`Unexpected SQL query: ${sql}`), action);

const answerExists = async (sql) => {
  assert.match(sql, /moderation_status = 'visible'/);
  assert.match(sql, /is_deleted = 0/);
  return [[{ answer_id: 42 }], undefined];
};

test("lists only comments for the requested visible answer", async () => {
  const calls = [];
  const result = await withDatabase(async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("SELECT answer_id")) return answerExists(sql);
    assert.match(sql, /c\.answer_id = \?/);
    return [
      Number(params[0]) === comment.answerId ? [comment] : [],
      undefined,
    ];
  }, async () => {
    const first = await request("/42/comments");
    const second = await request("/43/comments");
    return { first, second };
  });

  assert.equal(result.first.status, 200);
  assert.equal(result.first.body.count, 1);
  assert.deepEqual(result.first.body.data[0], {
    id: 91,
    answerId: 42,
    content: comment.content,
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
    author: { id: 7, firstName: "Ada", lastName: "Lovelace" },
  });
  assert.equal(result.second.status, 200);
  assert.deepEqual(result.second.body.data, []);
  // The validator converts route IDs with .toInt(), so the SQL gets numbers.
  assert.deepEqual(calls[1].params, [42]);
  assert.deepEqual(calls[3].params, [43]);
});

test("does not list comments for a hidden or deleted answer", async () => {
  let commentQueryReached = false;
  const result = await withDatabase(async (sql) => {
    if (sql.includes("SELECT answer_id")) return [[], undefined];
    commentQueryReached = true;
    return [[], undefined];
  }, () => request("/42/comments"));

  assert.equal(result.status, 404);
  assert.equal(commentQueryReached, false);
});

test("creates a comment using the authenticated user, not a supplied user_id", async () => {
  const calls = [];
  const result = await withDatabase(async (sql, params) => {
    calls.push({ sql, params });
    if (sql.startsWith("INSERT INTO answer_comments")) {
      return [{ insertId: comment.id, affectedRows: 1 }, undefined];
    }
    assert.match(sql, /FROM answer_comments c/);
    return [[comment], undefined];
  }, () =>
    request("/42/comments", {
      method: "POST",
      body: { content: comment.content, user_id: 999 },
    }),
  );

  assert.equal(result.status, 201);
  assert.equal(result.body.data.author.id, 7);
  assert.deepEqual(calls[0].params, [7, comment.content, 42]);
});

test("edits an owned comment and rejects another user's comment", async () => {
  let updateReached = false;
  const updated = { ...comment, content: "Updated comment." };
  const success = await withDatabase(async (sql, params) => {
    if (sql.startsWith("SELECT c.comment_id")) return [[{ user_id: 7 }], undefined];
    if (sql.startsWith("UPDATE answer_comments")) {
      updateReached = true;
      assert.deepEqual(params, [updated.content, 42, 91, 7]);
      return [{ affectedRows: 1 }, undefined];
    }
    assert.match(sql, /FROM answer_comments c/);
    return [[updated], undefined];
  }, () =>
    request("/42/comments/91", {
      method: "PATCH",
      body: { content: updated.content },
    }),
  );
  assert.equal(success.status, 200);
  assert.equal(success.body.data.content, updated.content);
  assert.equal(updateReached, true);

  updateReached = false;
  const forbidden = await withDatabase(async (sql) => {
    if (sql.startsWith("SELECT c.comment_id")) return [[{ user_id: 8 }], undefined];
    updateReached = true;
    return [{ affectedRows: 1 }, undefined];
  }, () =>
    request("/42/comments/91", {
      method: "PATCH",
      body: { content: "Not your comment." },
    }),
  );
  assert.equal(forbidden.status, 403);
  assert.equal(updateReached, false);
});

test("soft-deletes an owned comment and enforces ownership", async () => {
  let updateSql = "";
  const result = await withDatabase(async (sql) => {
    if (sql.startsWith("SELECT c.comment_id")) return [[{ user_id: 7 }], undefined];
    updateSql = sql;
    return [{ affectedRows: 1 }, undefined];
  }, () => request("/42/comments/91", { method: "DELETE" }));

  assert.equal(result.status, 200);
  assert.match(updateSql, /SET c\.is_deleted = 1, c\.deleted_at = CURRENT_TIMESTAMP/);

  let updateReached = false;
  const forbidden = await withDatabase(async (sql) => {
    if (sql.startsWith("SELECT c.comment_id")) return [[{ user_id: 8 }], undefined];
    updateReached = true;
    return [{ affectedRows: 1 }, undefined];
  }, () => request("/42/comments/91", { method: "DELETE" }));
  assert.equal(forbidden.status, 403);
  assert.equal(updateReached, false);
});

test("unauthenticated mutations and invalid IDs or content are rejected before comment SQL", async () => {
  await noDatabase(async () => {
    for (const [path, method, body, auth] of [
      ["/42/comments", "POST", { content: "A valid comment." }, false],
      ["/42/comments/91", "PATCH", { content: "A valid comment." }, false],
      ["/42/comments/91", "DELETE", undefined, false],
      ["/bad/comments", "GET", undefined, true],
      ["/42/comments", "POST", { content: "   " }, true],
      ["/42/comments", "POST", { content: "x".repeat(2001) }, true],
      ["/42/comments/invalid", "PATCH", { content: "A valid comment." }, true],
    ]) {
      const result = await request(path, { method, body, auth });
      assert.equal(result.status, auth ? 400 : 401, `${method} ${path}`);
    }
  });
});
