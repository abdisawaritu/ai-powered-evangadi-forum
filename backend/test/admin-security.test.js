import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import express from "express";

process.env.JWT_SECRET ||= "admin-security-test-secret";

const { db } = await import("../db/config.js");
const { mainRouter } = await import("../src/api/routes.js");
const { errorHandler } = await import("../src/middleware/error-handler.js");
const {
  resolveAdminReportService,
  updateAdminUserAccountStateService,
  getAdminUserDetailService,
} = await import("../src/api/admin/service/admin.service.js");
const { ForbiddenError, NotFoundError } =
  await import("../src/utils/errors/index.js");
const jwt = (await import("jsonwebtoken")).default;
const bcrypt = (await import("bcryptjs")).default;

const app = express();
app.use(express.json());
app.use("/api", mainRouter);
app.use(errorHandler);
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));

const originalExecute = db.execute;
const originalGetConnection = db.getConnection;
after(async () => {
  db.execute = originalExecute;
  db.getConnection = originalGetConnection;
  await new Promise((resolve) => server.close(resolve));
  await db.end();
});

// ---------------------------------------------------------------------------
// In-memory database
// ---------------------------------------------------------------------------

const ADMIN = 1;
const MODERATOR = 2;
const USER = 3;
const OTHER_ADMIN = 4;
const PASSWORD = "correct-password";
const PASSWORD_HASH = await bcrypt.hash(PASSWORD, 4);

const HOUR = 60 * 60 * 1000;
const future = () => new Date(Date.now() + HOUR);
const past = () => new Date(Date.now() - HOUR);

let users;
let reports;
let questions;
let answers;
let queries;
let writes;

const account = (id, role) => ({
  user_id: id,
  first_name: "Test",
  last_name: "Person",
  email: `user${id}@example.com`,
  password_hash: PASSWORD_HASH,
  role,
  account_status: "active",
  suspended_until: null,
  email_verified_at: new Date(0),
  token_version: 0,
});

const userReport = (targetId) => ({
  report_id: 1,
  status: "pending",
  target_type: "user",
  target_id: targetId,
  under_review_by: null,
});

// Applies the report status changes the service makes, with the same
// conditions as the SQL (WHERE status ...), and reports affectedRows.
const applyReportWrite = (sql, params) => {
  if (sql.startsWith("UPDATE reports SET status='under_review'")) {
    const [actorId, id] = params;
    const report = reports.get(id);
    if (!report || report.status !== "pending") return 0;
    Object.assign(report, { status: "under_review", under_review_by: actorId });
    return 1;
  }
  if (sql.startsWith("UPDATE reports SET status='pending'")) {
    const report = reports.get(params[0]);
    if (!report || report.status !== "under_review") return 0;
    Object.assign(report, { status: "pending", under_review_by: null });
    return 1;
  }
  if (sql.startsWith("UPDATE reports SET status=?")) {
    const [status, resolvedBy, , , id] = params;
    const report = reports.get(id);
    if (!report || !["pending", "under_review"].includes(report.status))
      return 0;
    Object.assign(report, {
      status,
      resolved_by: resolvedBy,
      under_review_by: null,
    });
    return 1;
  }
  return null;
};

const fakeExecute = async (rawSql, params = []) => {
  const sql = rawSql.replace(/\s+/g, " ").trim();
  queries.push(sql);

  if (/^(INSERT|UPDATE|DELETE)/.test(sql)) {
    writes.push({ sql, params });
    // Apply account status changes so later requests see them.
    if (/^UPDATE users SET account_status\s*=\s*\?/i.test(sql)) {
      const [status, until, , id] = params;
      Object.assign(users.get(id), {
        account_status: status,
        suspended_until: until,
      });
    }
    const reportRows = applyReportWrite(sql, params);
    if (reportRows !== null) {
      // A write that matched no row changed nothing: keep it out of `writes`.
      if (reportRows === 0) writes.pop();
      return [{ insertId: 99, affectedRows: reportRows }];
    }
    return [{ insertId: 99, affectedRows: 1 }];
  }
  const byId = () => (users.has(params[0]) ? [users.get(params[0])] : []);

  if (
    sql.startsWith("SELECT user_id FROM users WHERE user_id = ?") ||
    sql.startsWith(
      "SELECT account_status, suspended_until, email_verified_at, token_version FROM users",
    ) ||
    sql.startsWith("SELECT role, account_status FROM users") ||
    sql.startsWith("SELECT user_id, role, account_status FROM users") ||
    sql.startsWith(
      "SELECT user_id, role, account_status, first_name, last_name FROM users",
    ) ||
    sql.startsWith("SELECT user_id, first_name, last_name, email, role")
  ) {
    return [byId()];
  }
  if (sql.includes("FROM users WHERE email = ?")) {
    return [[...users.values()].filter((u) => u.email === params[0])];
  }
  if (sql.startsWith("SELECT * FROM reports")) {
    return [reports.has(params[0]) ? [reports.get(params[0])] : []];
  }
  if (sql.includes("FROM reports WHERE reporter_id = ?")) return [[]];
  if (sql.startsWith("SELECT answer_id FROM answers")) {
    return [Number(params[0]) === 5 ? [{ answer_id: 5 }] : []];
  }
  if (
    sql.startsWith(
      "SELECT answer_id, moderation_status, is_deleted FROM answers",
    )
  ) {
    return [
      Number(params[0]) === 5
        ? [{ answer_id: 5, moderation_status: "visible", is_deleted: 0 }]
        : [],
    ];
  }
  if (
    sql.includes(
      "COUNT(*) AS total FROM users WHERE role='admin' AND account_status='active'",
    )
  ) {
    const total = [...users.values()].filter(
      (user) => user.role === "admin" && user.account_status === "active",
    ).length;
    return [[{ total }]];
  }
  if (sql.startsWith("SELECT question_id, question_hash, title, content")) {
    return [[]];
  }
  if (sql.startsWith("SELECT a.answer_id, a.question_id, a.content")) {
    return [[]];
  }
  if (sql.includes("COUNT(*) AS total FROM moderation_audit_logs l")) {
    return [[{ total: 1 }]];
  }
  if (sql.startsWith("SELECT l.log_id, l.actor_id, l.target_type")) {
    return [
      [
        {
          log_id: 1,
          actor_id: ADMIN,
          target_type: "user",
          target_id: params[0],
          action_type: "account_suspended",
          note: "Repeated policy violations",
          metadata: { previousValue: "active", newValue: "suspended" },
          created_at: new Date(0),
          actor_first_name: "Test",
          actor_last_name: "Admin",
          actor_role: "admin",
        },
      ],
    ];
  }
  if (sql.startsWith("SELECT r.report_id, r.target_type, r.target_id")) {
    return [[]];
  }
  if (sql.includes("COUNT(*) AS total FROM reports r")) {
    return [[{ total: 1 }]];
  }
  if (sql.startsWith("SELECT question_id, user_id FROM questions")) {
    const row = questions.get(params[0]);
    return [row ? [row] : []];
  }
  if (sql.startsWith("SELECT answer_id, user_id FROM answers")) {
    const row = answers.get(params[0]);
    return [row ? [row] : []];
  }
  // User detail totals.
  if (sql.startsWith("SELECT COUNT(*) AS total FROM questions WHERE user_id=?")) {
    const total = [...questions.values()].filter(
      (q) => q.user_id === params[0],
    ).length;
    return [[{ total }]];
  }
  if (sql.startsWith("SELECT COUNT(*) AS total FROM answers a WHERE a.user_id=?")) {
    const total = [...answers.values()].filter(
      (a) => a.user_id === params[0],
    ).length;
    return [[{ total }]];
  }
  // Overview counts and lists.
  const statusCount = sql.match(
    /^SELECT COUNT\(\*\) AS total FROM reports WHERE status='(\w+)'$/,
  );
  if (statusCount) {
    const total = [...reports.values()].filter(
      (r) => r.status === statusCount[1],
    ).length;
    return [[{ total }]];
  }
  if (/^SELECT COUNT\(\*\) AS total FROM (questions|answers|documents|users)\b/.test(sql)) {
    return [[{ total: 7 }]];
  }
  if (
    sql.startsWith("SELECT q.question_id, q.title, COUNT(r.report_id)") ||
    sql.startsWith("SELECT user_id, first_name, last_name, account_status")
  ) {
    return [[]];
  }
  if (sql.startsWith("SELECT r.*, reporter.first_name")) return [[]];
  throw new Error(`Unexpected SQL in test: ${sql}`);
};

beforeEach(() => {
  db.execute = fakeExecute;
  db.getConnection = async () => ({
    beginTransaction: async () => {},
    execute: fakeExecute,
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
  });
  users = new Map([
    [ADMIN, account(ADMIN, "admin")],
    [MODERATOR, account(MODERATOR, "moderator")],
    [USER, account(USER, "user")],
    [OTHER_ADMIN, account(OTHER_ADMIN, "admin")],
  ]);
  reports = new Map([[1, userReport(ADMIN)]]);
  questions = new Map([
    [10, { question_id: 10, user_id: USER }],
    [11, { question_id: 11, user_id: MODERATOR }],
  ]);
  answers = new Map([
    [20, { answer_id: 20, user_id: USER }],
    [21, { answer_id: 21, user_id: MODERATOR }],
  ]);
  queries = [];
  writes = [];
});

// A token as it would have been issued while the account was still active.
const tokenFor = (id, options = { expiresIn: "1h" }) =>
  jwt.sign(
    { id, role: users.get(id)?.role ?? "user", accountStatus: "active" },
    process.env.JWT_SECRET,
    options,
  );

const request = async (method, path, { token, body } = {}) => {
  const response = await fetch(
    `http://127.0.0.1:${server.address().port}/api${path}`,
    {
      method,
      headers: {
        ...(body ? { "content-type": "application/json" } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  return { status: response.status, body: await response.json() };
};

const review = (actorId, action, extra = {}) =>
  request("PATCH", "/admin/reports/1/review", {
    token: tokenFor(actorId),
    body: { status: "resolved", action, ...extra },
  });

const setAccountState = (actorId, targetId, body) =>
  request("PATCH", `/admin/users/${targetId}/account-state`, {
    token: tokenFor(actorId),
    body,
  });

const ADMIN_PROTECTED = {
  msg: "Only an administrator can change an administrator's account status",
};

// ---------------------------------------------------------------------------
// 1. Only an administrator may change an administrator's account status
// ---------------------------------------------------------------------------

test("moderator cannot ban or suspend an administrator through report review", async () => {
  for (const [action, extra] of [
    ["ban", {}],
    ["suspend", { suspensionDays: 7, note: "Policy violation" }],
  ]) {
    const res = await review(MODERATOR, action, extra);
    assert.equal(res.status, 403, action);
    assert.deepEqual(res.body, ADMIN_PROTECTED);
  }
  // Nothing was written: no status change, report still pending, no audit entry.
  assert.deepEqual(writes, []);
  assert.equal(users.get(ADMIN).account_status, "active");
});

test("the services refuse a moderator without any route middleware", async () => {
  await assert.rejects(
    resolveAdminReportService({
      reportId: 1,
      status: "resolved",
      action: "ban",
      actorId: MODERATOR,
    }),
    ForbiddenError,
  );
  for (const state of ["active", "suspended", "banned"]) {
    await assert.rejects(
      updateAdminUserAccountStateService({
        userId: ADMIN,
        state,
        suspensionDays: 7,
        actingAdminId: MODERATOR,
      }),
      ForbiddenError,
      state,
    );
  }
  assert.deepEqual(writes, []);
});

test("an administrator who is no longer active cannot change another administrator", async () => {
  users.get(OTHER_ADMIN).account_status = "suspended";
  await assert.rejects(
    updateAdminUserAccountStateService({
      userId: ADMIN,
      state: "banned",
      actingAdminId: OTHER_ADMIN,
    }),
    ForbiddenError,
  );
  assert.deepEqual(writes, []);
});

test("moderator can still dismiss a report about an administrator", async () => {
  const res = await request("PATCH", "/admin/reports/1/review", {
    token: tokenFor(MODERATOR),
    body: { status: "dismissed", action: "none" },
  });
  assert.equal(res.status, 200);
  assert.equal(users.get(ADMIN).account_status, "active");
  assert.ok(!writes.some((w) => w.sql.startsWith("UPDATE users")));
});

test("moderator can still ban or suspend a regular user", async () => {
  for (const [action, expected] of [
    ["ban", "banned"],
    ["suspend", "suspended"],
  ]) {
    users.get(USER).account_status = "active";
    reports.set(1, userReport(USER));
    const res = await review(MODERATOR, action, {
      suspensionDays: 7,
      note: "Repeated policy violations",
    });
    assert.equal(res.status, 200, action);
    assert.equal(users.get(USER).account_status, expected);
  }
});

test("administrator keeps both ways of moderating accounts", async () => {
  const viaReport = await review(OTHER_ADMIN, "ban");
  assert.equal(viaReport.status, 200, JSON.stringify(viaReport.body));
  assert.equal(users.get(ADMIN).account_status, "banned");

  const reactivate = await setAccountState(OTHER_ADMIN, ADMIN, {
    state: "active",
  });
  assert.equal(reactivate.status, 200);
  assert.equal(users.get(ADMIN).account_status, "active");

  for (const target of [USER, MODERATOR]) {
    const suspend = await setAccountState(ADMIN, target, {
      state: "suspended",
      suspensionDays: 3,
      reason: "Policy violation",
    });
    assert.equal(suspend.status, 200);
    assert.equal(users.get(target).account_status, "suspended");
  }
});

test("administrator still cannot suspend or ban their own account", async () => {
  const res = await setAccountState(ADMIN, ADMIN, { state: "banned" });
  assert.equal(res.status, 400);
  assert.deepEqual(writes, []);
});

test("changing the status of a user that does not exist returns 404", async () => {
  reports.set(1, userReport(404));
  assert.equal((await review(MODERATOR, "ban")).status, 404);
  assert.equal(
    (await setAccountState(ADMIN, 404, { state: "banned" })).status,
    404,
  );
  assert.deepEqual(writes, []);
});

// ---------------------------------------------------------------------------
// 2. User detail and moderation history endpoints
// ---------------------------------------------------------------------------

test("administrator can load a user detail with filtered moderation history", async () => {
  const res = await request(
    "GET",
    "/admin/users/1?historyPage=1&historyLimit=20&historyFilter=suspension&reportPage=1&reportLimit=20",
    {
      token: tokenFor(ADMIN),
    },
  );

  assert.equal(res.status, 200);
  assert.equal(res.body.data.profile.user_id, ADMIN);
  assert.equal(
    res.body.data.moderationHistory[0].action_type,
    "account_suspended",
  );
  assert.equal(res.body.data.moderationMeta.currentPage, 1);
  assert.equal(res.body.data.moderationMeta.limit, 20);
  assert.equal(res.body.data.moderationMeta.totalItems, 1);
  assert.equal(res.body.data.reportMeta.currentPage, 1);
  assert.equal(res.body.data.reportMeta.limit, 20);
  assert.equal(res.body.data.reportMeta.totalItems, 1);
});

test("moderator cannot load administrator-only user details", async () => {
  const res = await request("GET", "/admin/users/1", {
    token: tokenFor(MODERATOR),
  });
  assert.equal(res.status, 403);
});

test("invalid user-detail history filter is rejected", async () => {
  const res = await request("GET", "/admin/users/1?historyFilter=warning", {
    token: tokenFor(ADMIN),
  });
  assert.equal(res.status, 400);
});

test("missing user detail returns 404 from the service", async () => {
  await assert.rejects(
    getAdminUserDetailService({
      userId: 404,
      historyPage: 1,
      historyLimit: 10,
      historyFilter: "all",
    }),
    NotFoundError,
  );
});

// ---------------------------------------------------------------------------
// 3. Answer moderation records the acting moderator
// ---------------------------------------------------------------------------

test("answer moderation succeeds and records the acting moderator", async () => {
  for (const actor of [MODERATOR, ADMIN]) {
    for (const action of ["hidden", "deleted", "visible"]) {
      writes = [];
      const res = await request("PATCH", "/admin/answers/5/moderation", {
        token: tokenFor(actor),
        body: { action, note: "test note" },
      });
      assert.equal(res.status, 200, `${actor} ${action}`);
      assert.deepEqual(res.body.data, { answerId: 5, action });

      const update = writes.find((w) => w.sql.startsWith("UPDATE answers"));
      assert.deepEqual(update.params, [action, actor, action, action, 5]);

      const audit = writes.find((w) =>
        w.sql.startsWith("INSERT INTO moderation_audit_logs"),
      );
      assert.deepEqual(audit.params.slice(0, 4), [
        actor,
        "answer",
        5,
        `answer_${action}`,
      ]);
    }
  }
});

test("moderating a missing answer returns 404 and writes nothing", async () => {
  const res = await request("PATCH", "/admin/answers/6/moderation", {
    token: tokenFor(MODERATOR),
    body: { action: "hidden" },
  });
  assert.equal(res.status, 404);
  assert.deepEqual(writes, []);
});

// ---------------------------------------------------------------------------
// 4. Existing tokens follow the account's current status
// ---------------------------------------------------------------------------

const HASH = "a".repeat(16);
const PROTECTED_ROUTES = [
  ["GET", "/auth/me"],
  ["GET", "/auth/current-user"],
  ["GET", "/questions"],
  ["POST", "/questions"],
  ["GET", "/questions/search?query=hello%20world"],
  ["PATCH", `/questions/${HASH}`],
  ["DELETE", `/questions/${HASH}`],
  ["POST", "/answers"],
  ["PATCH", "/answers/5"],
  ["DELETE", "/answers/5"],
  ["GET", "/rag/documents"],
  ["POST", "/rag/documents"],
  ["DELETE", "/rag/documents/5"],
  ["POST", "/report"],
  ["GET", "/report/mine"],
  ["GET", "/admin/overview"],
  ["GET", "/admin/reports"],
];

test("a banned user's earlier token is rejected on every protected route", async () => {
  const token = tokenFor(USER);
  users.get(USER).account_status = "banned";

  for (const [method, path] of PROTECTED_ROUTES) {
    queries = [];
    const res = await request(method, path, { token });
    assert.equal(res.status, 401, `${method} ${path}`);
    assert.deepEqual(res.body, { msg: "Your account has been banned" });
    // The account lookup is the only query: the route never runs.
    assert.equal(queries.length, 1, `${method} ${path}`);
  }
  assert.deepEqual(writes, []);
});

test("a token works while active, stops once the admin bans the user", async () => {
  const token = tokenFor(USER);
  assert.equal((await request("GET", "/report/mine", { token })).status, 200);

  const ban = await setAccountState(ADMIN, USER, { state: "banned" });
  assert.equal(ban.status, 200);
  assert.equal((await request("GET", "/report/mine", { token })).status, 401);

  await setAccountState(ADMIN, USER, { state: "active" });
  assert.equal((await request("GET", "/report/mine", { token })).status, 200);
});

test("a current suspension rejects the token, with or without an end date", async () => {
  const token = tokenFor(USER);
  users.get(USER).account_status = "suspended";
  for (const until of [future(), null]) {
    users.get(USER).suspended_until = until;
    const res = await request("GET", "/report/mine", { token });
    assert.equal(res.status, 401, String(until));
    assert.deepEqual(res.body, {
      msg: "Your account is temporarily suspended",
    });
  }
});

test("an expired suspension no longer blocks the token and nothing is written", async () => {
  Object.assign(users.get(USER), {
    account_status: "suspended",
    suspended_until: past(),
  });
  const res = await request("GET", "/report/mine", { token: tokenFor(USER) });
  assert.equal(res.status, 200);
  assert.deepEqual(writes, []);
});

test("a token for an account that no longer exists is rejected", async () => {
  const token = tokenFor(USER);
  users.delete(USER);
  const res = await request("GET", "/report/mine", { token });
  assert.equal(res.status, 401);
  assert.deepEqual(res.body, { msg: "Authentication invalid" });
});

test("missing, malformed, expired and forged tokens are rejected without a query", async () => {
  const forged = jwt.sign({ id: USER }, "some-other-secret");
  const expired = tokenFor(USER, { expiresIn: -10 });
  for (const token of [undefined, "not-a-jwt", forged, expired]) {
    const res = await request("GET", "/report/mine", { token });
    assert.equal(res.status, 401);
    assert.deepEqual(res.body, { msg: "Authentication invalid" });
  }
  assert.deepEqual(queries, []);
});

test("if the account cannot be checked the request fails with 500, not 401", async () => {
  const token = tokenFor(USER);
  db.execute = async () => {
    throw new Error("connection lost");
  };
  const realError = console.error;
  console.error = () => {};
  try {
    const res = await request("GET", "/report/mine", { token });
    assert.equal(res.status, 500);
    assert.deepEqual(res.body, { msg: "Something went wrong try again later" });
  } finally {
    console.error = realError;
  }
});

// ---------------------------------------------------------------------------
// Login and registration behave as before
// ---------------------------------------------------------------------------

const login = (id) =>
  request("POST", "/auth/login", {
    body: { email: `user${id}@example.com`, password: PASSWORD },
  });

test("an active user logs in and the issued token works", async () => {
  const res = await login(USER);
  assert.equal(res.status, 200);
  const token = res.body.token ?? res.body.data?.token;
  assert.equal((await request("GET", "/auth/me", { token })).status, 200);
});

test("banned and suspended users still cannot log in", async () => {
  users.get(USER).account_status = "banned";
  assert.equal((await login(USER)).status, 401);

  Object.assign(users.get(USER), {
    account_status: "suspended",
    suspended_until: future(),
  });
  assert.equal((await login(USER)).status, 401);
});

test("registration still works without a token", async () => {
  const res = await request("POST", "/auth/register", {
    body: {
      firstName: "New",
      lastName: "Person",
      email: "new.person@example.com",
      password: PASSWORD,
    },
  });
  assert.equal(res.status, 201);
  assert.ok(writes.some((w) => w.sql.startsWith("INSERT INTO users")));
});

// ---------------------------------------------------------------------------
// 4. Users cannot report their own questions or answers
// ---------------------------------------------------------------------------

test("a user cannot report their own question or answer", async () => {
  const ownQuestion = await request("POST", "/report", {
    token: tokenFor(USER),
    body: { targetType: "question", targetId: 10, reason: "incorrect" },
  });
  assert.equal(ownQuestion.status, 400);
  assert.deepEqual(ownQuestion.body, {
    msg: "You cannot report your own content.",
  });

  const ownAnswer = await request("POST", "/report", {
    token: tokenFor(USER),
    body: { targetType: "answer", targetId: 20, reason: "inappropriate" },
  });
  assert.equal(ownAnswer.status, 400);
  assert.deepEqual(ownAnswer.body, {
    msg: "You cannot report your own content.",
  });
});

test("a user can report another user's question or answer", async () => {
  const otherQuestion = await request("POST", "/report", {
    token: tokenFor(USER),
    body: { targetType: "question", targetId: 11, reason: "duplicate" },
  });
  assert.equal(otherQuestion.status, 201);

  const otherAnswer = await request("POST", "/report", {
    token: tokenFor(USER),
    body: { targetType: "answer", targetId: 21, reason: "incorrect" },
  });
  assert.equal(otherAnswer.status, 201);

  assert.equal(
    writes.filter((w) => w.sql.startsWith("INSERT INTO reports")).length,
    2,
  );
});

test("profile reporting still prevents reporting yourself but permits another profile", async () => {
  const ownProfile = await request("POST", "/report", {
    token: tokenFor(USER),
    body: { targetType: "user", targetId: USER, reason: "harassment" },
  });
  assert.equal(ownProfile.status, 400);
  assert.deepEqual(ownProfile.body, { msg: "You cannot report yourself" });

  const otherProfile = await request("POST", "/report", {
    token: tokenFor(USER),
    body: { targetType: "user", targetId: MODERATOR, reason: "harassment" },
  });
  assert.equal(otherProfile.status, 201);
});

// ---------------------------------------------------------------------------
// 5. Report claims: explicit start, release, administrator override, audit
// ---------------------------------------------------------------------------

const SECOND_MODERATOR = 5;

const claim = (actorId) =>
  request("PATCH", "/admin/reports/1/review", {
    token: tokenFor(actorId),
    body: { status: "under_review", action: "none" },
  });

const release = (actorId) =>
  request("PATCH", "/admin/reports/1/release", {
    token: tokenFor(actorId),
    body: {},
  });

const auditWrites = () =>
  writes
    .filter((w) => w.sql.startsWith("INSERT INTO moderation_audit_logs"))
    .map((w) => ({
      actorId: w.params[0],
      targetType: w.params[1],
      targetId: w.params[2],
      actionType: w.params[3],
      metadata: JSON.parse(w.params[5]),
    }));

const withSecondModerator = () =>
  users.set(SECOND_MODERATOR, account(SECOND_MODERATOR, "moderator"));

test("listing reports never claims them; claiming is an explicit, audited action", async () => {
  reports.set(1, userReport(USER));
  const list = await request("GET", "/admin/reports?status=open", {
    token: tokenFor(MODERATOR),
  });
  assert.equal(list.status, 200);
  assert.equal(reports.get(1).status, "pending");
  assert.deepEqual(writes, []);

  const res = await claim(MODERATOR);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.underReviewBy, MODERATOR);
  assert.equal(reports.get(1).status, "under_review");
  assert.equal(reports.get(1).under_review_by, MODERATOR);
  const [audit] = auditWrites();
  assert.equal(audit.actionType, "report_claimed");
  assert.equal(audit.actorId, MODERATOR);
  assert.equal(audit.targetType, "user");
  assert.equal(audit.targetId, USER);
  assert.equal(audit.metadata.reportId, 1);
  assert.equal(audit.metadata.newValue, "under_review");
});

test("a claimed report cannot be claimed again", async () => {
  withSecondModerator();
  reports.set(1, userReport(USER));
  assert.equal((await claim(MODERATOR)).status, 200);
  writes = [];
  const second = await claim(SECOND_MODERATOR);
  assert.equal(second.status, 409);
  assert.deepEqual(writes, []);
});

test("the reviewer can release their own claim, with an audit entry", async () => {
  reports.set(1, userReport(USER));
  await claim(MODERATOR);
  writes = [];
  const res = await release(MODERATOR);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.override, false);
  assert.equal(reports.get(1).status, "pending");
  assert.equal(reports.get(1).under_review_by, null);
  const [audit] = auditWrites();
  assert.equal(audit.actionType, "report_released");
  assert.equal(audit.metadata.override, false);
  assert.equal(audit.metadata.releasedClaimOf, MODERATOR);
});

test("another moderator cannot release or decide someone else's claim", async () => {
  withSecondModerator();
  reports.set(1, userReport(USER));
  await claim(MODERATOR);
  writes = [];

  const releaseRes = await release(SECOND_MODERATOR);
  assert.equal(releaseRes.status, 403);
  const dismiss = await request("PATCH", "/admin/reports/1/review", {
    token: tokenFor(SECOND_MODERATOR),
    body: { status: "dismissed", action: "none" },
  });
  assert.equal(dismiss.status, 409);
  assert.deepEqual(writes, []);
  assert.equal(reports.get(1).under_review_by, MODERATOR);
});

test("an administrator can override a claim by releasing or deciding it", async () => {
  reports.set(1, userReport(USER));
  await claim(MODERATOR);
  writes = [];
  const releaseRes = await release(ADMIN);
  assert.equal(releaseRes.status, 200);
  assert.equal(releaseRes.body.data.override, true);
  const [releaseAudit] = auditWrites();
  assert.equal(releaseAudit.actorId, ADMIN);
  assert.equal(releaseAudit.metadata.override, true);
  assert.equal(releaseAudit.metadata.releasedClaimOf, MODERATOR);

  await claim(MODERATOR);
  writes = [];
  const dismiss = await request("PATCH", "/admin/reports/1/review", {
    token: tokenFor(ADMIN),
    body: { status: "dismissed", action: "none" },
  });
  assert.equal(dismiss.status, 200);
  assert.equal(reports.get(1).status, "dismissed");
  const [decisionAudit] = auditWrites();
  assert.equal(decisionAudit.actionType, "report_dismissed");
  assert.equal(decisionAudit.metadata.overriddenClaimBy, MODERATOR);
});

test("an inactive administrator cannot override a claim", async () => {
  reports.set(1, userReport(USER));
  await claim(MODERATOR);
  users.get(OTHER_ADMIN).account_status = "suspended";
  const { releaseAdminReportClaimService } = await import(
    "../src/api/admin/service/admin.service.js"
  );
  await assert.rejects(
    releaseAdminReportClaimService({ reportId: 1, actorId: OTHER_ADMIN }),
    ForbiddenError,
  );
  assert.equal(reports.get(1).under_review_by, MODERATOR);
});

test("releasing a report that is not under review is a conflict", async () => {
  reports.set(1, userReport(USER));
  const res = await release(MODERATOR);
  assert.equal(res.status, 409);
  assert.deepEqual(writes, []);
});

test("a regular user cannot claim or release reports", async () => {
  reports.set(1, userReport(USER));
  assert.equal((await claim(USER)).status, 403);
  assert.equal((await release(USER)).status, 403);
  assert.deepEqual(writes, []);
});

test("the open report filter covers pending and under-review reports", async () => {
  const res = await request("GET", "/admin/reports?status=open", {
    token: tokenFor(MODERATOR),
  });
  assert.equal(res.status, 200);
  const listSql = queries.find((sql) => sql.startsWith("SELECT r.*"));
  assert.match(listSql, /r\.status IN \('pending','under_review'\)/);

  const invalid = await request("GET", "/admin/reports?status=everything", {
    token: tokenFor(MODERATOR),
  });
  assert.equal(invalid.status, 400);
});

// ---------------------------------------------------------------------------
// 6. Overview: open report count, administrator-only figures
// ---------------------------------------------------------------------------

test("overview counts open reports and keeps administrator figures from moderators", async () => {
  reports = new Map([
    [1, { ...userReport(USER), report_id: 1 }],
    [2, { ...userReport(USER), report_id: 2, status: "under_review" }],
    [3, { ...userReport(USER), report_id: 3, status: "resolved" }],
  ]);
  const asModerator = await request("GET", "/admin/overview", {
    token: tokenFor(MODERATOR),
  });
  assert.equal(asModerator.status, 200);
  const modCounts = asModerator.body.data.counts;
  assert.equal(modCounts.pendingReportCount, 1);
  assert.equal(modCounts.underReviewReportCount, 1);
  assert.equal(modCounts.openReportCount, 2);
  for (const adminOnly of [
    "documentCount",
    "userCount",
    "activeUserCount",
    "suspendedUserCount",
    "bannedUserCount",
    "adminCount",
    "moderatorCount",
  ]) {
    assert.ok(!(adminOnly in modCounts), adminOnly);
  }
  assert.ok(!("recentUsers" in asModerator.body.data));
  assert.ok(!("latestSuspensions" in asModerator.body.data));

  const asAdmin = await request("GET", "/admin/overview", {
    token: tokenFor(ADMIN),
  });
  assert.equal(asAdmin.status, 200);
  assert.equal(asAdmin.body.data.counts.documentCount, 7);
  assert.equal(asAdmin.body.data.counts.userCount, 7);
  assert.ok(Array.isArray(asAdmin.body.data.recentUsers));
});

// ---------------------------------------------------------------------------
// 7. User history, permanent deletion and restoration audit details
// ---------------------------------------------------------------------------

test("user history includes role changes and reports content totals", async () => {
  const res = await request(
    "GET",
    `/admin/users/${USER}?historyFilter=account`,
    { token: tokenFor(ADMIN) },
  );
  assert.equal(res.status, 200);
  const historySql = queries.find((sql) =>
    sql.startsWith("SELECT COUNT(*) AS total FROM moderation_audit_logs l"),
  );
  assert.match(historySql, /l\.target_type IN \('user','role'\) AND l\.target_id=\?/);
  assert.equal(res.body.data.questionTotal, 1);
  assert.equal(res.body.data.answerTotal, 1);
  assert.equal(res.body.data.contentLimit, 50);

  const roleOnly = await request(
    "GET",
    `/admin/users/${USER}?historyFilter=role`,
    { token: tokenFor(ADMIN) },
  );
  assert.equal(roleOnly.status, 200);
});

test("permanent deletion records the previous moderation state", async () => {
  const res = await request("DELETE", "/admin/answers/5", {
    token: tokenFor(ADMIN),
    body: { confirmation: "PERMANENTLY DELETE", note: "Spam" },
  });
  assert.equal(res.status, 200);
  const [audit] = auditWrites();
  assert.equal(audit.actionType, "answer_permanently_deleted");
  assert.equal(audit.metadata.previousValue, "visible");
  assert.equal(audit.metadata.previousIsDeleted, false);
  assert.ok(writes.some((w) => w.sql.startsWith("DELETE FROM answers")));
});

test("moderators cannot permanently delete content", async () => {
  const res = await request("DELETE", "/admin/answers/5", {
    token: tokenFor(MODERATOR),
    body: { confirmation: "PERMANENTLY DELETE", note: "Spam" },
  });
  assert.equal(res.status, 403);
  assert.deepEqual(writes, []);
});

test("restoring an account keeps the reason in the audit log only", async () => {
  users.get(USER).account_status = "suspended";
  const res = await setAccountState(ADMIN, USER, {
    state: "active",
    reason: "Appeal accepted",
  });
  assert.equal(res.status, 200);
  const update = writes.find((w) => w.sql.startsWith("UPDATE users"));
  assert.deepEqual(update.params, ["active", null, null, USER]);
  const insert = writes.find((w) =>
    w.sql.startsWith("INSERT INTO moderation_audit_logs"),
  );
  assert.equal(insert.params[4], "Appeal accepted");
  assert.equal(JSON.parse(insert.params[5]).reason, "Appeal accepted");
});
