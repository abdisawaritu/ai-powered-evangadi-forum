import assert from "node:assert/strict";
import { after, test } from "node:test";

process.env.JWT_SECRET ||= "chat-test-secret";

const { db } = await import("../db/config.js");
const {
  generateChatReplyService,
  getChatSessionMessagesService,
  listChatSessionsService,
  deleteChatSessionService,
} = await import("../src/api/chat/chat.service.js");

const withExecute = async (execute, action) => {
  const original = db.execute;
  db.execute = execute;
  try {
    return await action();
  } finally {
    db.execute = original;
  }
};

after(async () => {
  await db.end();
});

test("creates a conversation and saves a mocked Gemini exchange", async () => {
  await withExecute(
    async (sql) => {
      if (sql.includes("INSERT INTO chat_sessions")) return [{ insertId: 42 }];
      if (sql.includes("SELECT role, content")) return [[]];
      if (sql.includes("INSERT INTO chat_messages"))
        return [{ affectedRows: 1 }];
      if (sql.includes("UPDATE chat_sessions")) return [{ affectedRows: 1 }];
      assert.fail(`Unexpected SQL: ${sql}`);
    },
    async () => {
      const result = await generateChatReplyService(
        {
          user: { id: 7, firstName: "Ada", lastName: "Lovelace" },
          sessionId: null,
          message: "How do React hooks work?",
        },
        {
          generateReply: async ({ message, history }) => {
            assert.equal(message, "How do React hooks work?");
            assert.deepEqual(history, []);
            return {
              reply:
                "React hooks let function components use state and lifecycle features.",
              model: "mock-model",
            };
          },
        },
      );

      assert.equal(result.sessionId, 42);
      assert.equal(result.model, "mock-model");
      assert.match(result.reply, /React hooks/);
    },
  );
});

test("rejects an empty message before database work", async () => {
  await assert.rejects(
    () =>
      generateChatReplyService({
        user: { id: 7 },
        sessionId: null,
        message: "   ",
      }),
    /Message is required/,
  );
});

test("loads sessions only for the authenticated user", async () => {
  await withExecute(
    async (sql) => {
      assert.match(sql, /FROM chat_sessions/);
      return [[{ session_id: 42, title: "React hooks", is_archived: 0 }]];
    },
    async () => {
      const result = await listChatSessionsService({
        user: { id: 7 },
        includeArchived: false,
      });
      assert.equal(result.sessions.length, 1);
    },
  );
});

test("does not allow a user to read or delete another user's session", async () => {
  await withExecute(
    async (sql) => {
      if (sql.includes("SELECT session_id")) return [[]];
      if (sql.includes("DELETE FROM chat_sessions"))
        return [{ affectedRows: 0 }];
      assert.fail(`Unexpected SQL: ${sql}`);
    },
    async () => {
      await assert.rejects(
        () => getChatSessionMessagesService({ user: { id: 7 }, sessionId: 99 }),
        /Chat session not found/,
      );
      await assert.rejects(
        () => deleteChatSessionService({ user: { id: 7 }, sessionId: 99 }),
        /Chat session not found/,
      );
    },
  );
});
