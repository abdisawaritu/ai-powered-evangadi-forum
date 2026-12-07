import assert from "node:assert/strict";
import { after, test } from "node:test";
import express from "express";

process.env.JWT_SECRET ||= "comment-crud-test-secret";

const { db } = await import("../db/config.js");
const { default: commentRoutes } = await import(
  "../src/api/comment/routes/comment.routes.js"
);
const { errorHandler } = await import("../src/middleware/error-handler.js");
const jwt = (await import("jsonwebtoken")).default;

const app = express();
app.use(express.json());
app.use("/api/answerss", commentRoutes);
app.use(errorHandler);

const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));

after(async () => {
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  await db.end();
});

const createToken = (id = 7) => jwt.sign({ id }, process.env.JWT_SECRET);
const commentPath = "/answer-comments";

const withDatabase = async (execute, action) => {
  const originalExecute = db.execute;
  db.execute = execute;
  try {
    return await action();
  } finally {
    db.execute = originalExecute;
  }
};

const request = async ({ method, path, body, token = createToken() }) => {
  const response = await fetch(
    `http://127.0.0.1:${server.address().port}/api/answerss${path}`,
    {
      method,
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
  );
  return { status: response.status, body: await response.json() };
};

const commentRow = {
  id: 33,
  answerId: 91,
  content: "Comment content",
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  userId: 7,
  firstName: "Ada",
  lastName: "Lovelace",
};

const expectedComment = {
  id: 33,
  answerId: 91,
  content: commentRow.content,
  createdAt: commentRow.createdAt,
  updatedAt: commentRow.updatedAt,
  author: { id: 7, firstName: "Ada", lastName: "Lovelace" },
};

test("creates a comment using the authenticated user and returns its author", async () => {
  const calls = [];
  const result = await withDatabase(async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("SELECT answer_id FROM answers")) {
      return [[{ answer_id: 91 }], undefined];
    }
    if (sql.includes("INSERT INTO answer_comments")) {
      return [{ insertId: 33 }, undefined];
    }
    if (sql.includes("FROM answer_comments c")) {
      return [[commentRow], undefined];
    }
    assert.fail(`Unexpected SQL query: ${sql}`);
  }, () =>
    request({
      method: "POST",
      path: commentPath,
      body: { answerId: 91, content: "  Comment content  ", userId: 999 },
    }),
  );

  assert.equal(result.status, 201);
  assert.deepEqual(result.body, expectedComment);
  const insert = calls.find(({ sql }) => sql.includes("INSERT INTO answer_comments"));
  assert.deepEqual(insert.params, ["Comment content", 91, 7]);
});

test("rejects invalid comment content and IDs before database access", async () => {
  const invalidRequests = [
    { method: "POST", path: commentPath, body: { content: "comment" } },
    {
      method: "POST",
      path: commentPath,
      body: { answerId: 91, content: "   " },
    },
    {
      method: "PATCH",
      path: `${commentPath}/not-an-id`,
      body: { content: "updated" },
    },
    {
      method: "PATCH",
      path: `${commentPath}/33`,
      body: { content: "   " },
    },
  ];

  for (const invalidRequest of invalidRequests) {
    let databaseAccessed = false;
    const result = await withDatabase(async () => {
      databaseAccessed = true;
      return [[], undefined];
    }, () => request(invalidRequest));

    assert.equal(result.status, 400);
    assert.equal(databaseAccessed, false);
  }
});

test("returns 404 when creating a comment for a missing answer", async () => {
  const result = await withDatabase(
    async () => [[], undefined],
    () =>
      request({
        method: "POST",
        path: commentPath,
        body: { answerId: 91, content: "A valid comment" },
      }),
  );

  assert.equal(result.status, 404);
  assert.equal(result.body.msg, "Answer not found.");
});

test("lists comments in the requested order with the public comment shape", async () => {
  let listQuery;
  const result = await withDatabase(async (sql, params) => {
    if (sql.includes("SELECT answer_id FROM answers")) {
      return [[{ answer_id: 91 }], undefined];
    }
    if (sql.includes("FROM answer_comments c")) {
      listQuery = { sql, params };
      return [[commentRow], undefined];
    }
    assert.fail(`Unexpected SQL query: ${sql}`);
  }, () =>
    request({
      method: "GET",
      path: `${commentPath}?answerId=91&sortBy=oldest`,
    }),
  );

  assert.equal(result.status, 200);
  assert.deepEqual(result.body.comments, [expectedComment]);
  assert.match(listQuery.sql, /ORDER BY c\.created_at ASC, c\.comment_id ASC/);
  assert.deepEqual(listQuery.params, [91]);
});

test("updates an owned comment and preserves its response shape", async () => {
  const updatedRow = { ...commentRow, content: "Updated comment" };
  const result = await withDatabase(async (sql) => {
    if (sql.includes("SELECT user_id FROM answer_comments")) {
      return [[{ user_id: 7 }], undefined];
    }
    if (sql.includes("UPDATE answer_comments")) {
      return [{ affectedRows: 1 }, undefined];
    }
    if (sql.includes("FROM answer_comments c")) {
      return [[updatedRow], undefined];
    }
    assert.fail(`Unexpected SQL query: ${sql}`);
  }, () =>
    request({
      method: "PATCH",
      path: `${commentPath}/33`,
      body: { content: " Updated comment " },
    }),
  );

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { ...expectedComment, content: "Updated comment" });
});

test("returns 404 when updating or deleting a missing comment", async () => {
  for (const action of [
    { method: "PATCH", body: { content: "Updated comment" } },
    { method: "DELETE" },
  ]) {
    const result = await withDatabase(
      async () => [[], undefined],
      () =>
        request({
          ...action,
          path: `${commentPath}/33`,
        }),
    );

    assert.equal(result.status, 404);
    assert.equal(result.body.msg, "Comment not found.");
  }
});

test("rejects updating or deleting another user's comment", async () => {
  for (const action of [
    { method: "PATCH", body: { content: "Unauthorized update" } },
    { method: "DELETE" },
  ]) {
    let mutationAttempted = false;
    const result = await withDatabase(async (sql) => {
      if (sql.includes("SELECT user_id FROM answer_comments")) {
        return [[{ user_id: 8 }], undefined];
      }
      if (
        sql.includes("UPDATE answer_comments") ||
        sql.includes("DELETE FROM answer_comments")
      ) {
        mutationAttempted = true;
      }
      assert.fail(`Unexpected SQL query: ${sql}`);
    }, () =>
      request({
        ...action,
        path: `${commentPath}/33`,
      }),
    );

    assert.equal(result.status, 403);
    assert.equal(mutationAttempted, false);
  }
});

test("deletes an owned comment", async () => {
  const result = await withDatabase(async (sql) => {
    if (sql.includes("SELECT user_id FROM answer_comments")) {
      return [[{ user_id: 7 }], undefined];
    }
    if (sql.includes("DELETE FROM answer_comments")) {
      return [{ affectedRows: 1 }, undefined];
    }
    assert.fail(`Unexpected SQL query: ${sql}`);
  }, () => request({ method: "DELETE", path: `${commentPath}/33` }));

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { message: "Comment deleted successfully." });
});

test("requires authentication for comment CRUD", async () => {
  const result = await withDatabase(
    async () => assert.fail("unauthenticated requests must not access the database"),
    () =>
      request({
        method: "DELETE",
        path: `${commentPath}/33`,
        token: null,
      }),
  );

  assert.equal(result.status, 401);
});
