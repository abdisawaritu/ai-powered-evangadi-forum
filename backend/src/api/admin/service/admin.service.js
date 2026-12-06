import { safeExecute } from "../../../../db/config.js";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from "../../../utils/errors/index.js";
import { buildPaginationMeta, paginate } from "../../../utils/pagination.js";

const isMissingModerationSchema = (error) =>
  error?.code === "ER_BAD_FIELD_ERROR" ||
  error?.code === "ER_NO_SUCH_TABLE" ||
  /Unknown column|doesn't exist/i.test(error?.message || "");

const writeAuditLog = async ({
  actorId,
  targetType,
  targetId,
  actionType,
  note,
  metadata,
}) => {
  try {
    await safeExecute(
      `INSERT INTO moderation_audit_logs
       (actor_id, target_type, target_id, action_type, note, metadata)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        actorId,
        targetType,
        targetId,
        actionType,
        note || null,
        metadata ? JSON.stringify(metadata) : null,
      ],
    );
  } catch (error) {
    if (!isMissingModerationSchema(error)) throw error;
  }
};

const findUserAccess = async (userId) => {
  const rows = await safeExecute(
    "SELECT user_id, role, account_status FROM users WHERE user_id = ? LIMIT 1",
    [userId],
  );
  return rows[0];
};

/**
 * Guards every change to a user's account status: an administrator's status may
 * only be changed by an active administrator. Both roles are read from the
 * database here, so the rule holds whichever route or caller reaches it.
 */
const assertMayChangeAccountStatus = async ({ actorId, targetUserId }) => {
  const target = await findUserAccess(targetUserId);
  if (!target) throw new NotFoundError("User not found");
  if (target.role !== "admin") return;

  const actor = await findUserAccess(actorId);
  if (actor?.role !== "admin" || actor.account_status !== "active") {
    throw new ForbiddenError(
      "Only an administrator can change an administrator's account status",
    );
  }
};

const count = async (sql) => {
  const rows = await safeExecute(sql, []);
  return Number(rows?.[0]?.total || 0);
};

export const getAdminOverviewService = async () => ({
  counts: {
    userCount: await count("SELECT COUNT(*) AS total FROM users"),
    activeUserCount: await count(
      "SELECT COUNT(*) AS total FROM users WHERE account_status = 'active'",
    ),
    suspendedUserCount: await count(
      "SELECT COUNT(*) AS total FROM users WHERE account_status = 'suspended'",
    ),
    bannedUserCount: await count(
      "SELECT COUNT(*) AS total FROM users WHERE account_status = 'banned'",
    ),
    questionCount: await count("SELECT COUNT(*) AS total FROM questions"),
    answerCount: await count("SELECT COUNT(*) AS total FROM answers"),
    documentCount: await count("SELECT COUNT(*) AS total FROM documents"),
    adminCount: await count(
      "SELECT COUNT(*) AS total FROM users WHERE role = 'admin'",
    ),
    moderatorCount: await count(
      "SELECT COUNT(*) AS total FROM users WHERE role = 'moderator'",
    ),
    pendingReportCount: await count(
      "SELECT COUNT(*) AS total FROM reports WHERE status = 'pending'",
    ),
  },
});

/**
 * Builds a "contains" filter over several columns (or SQL expressions).
 * `%`, `_` and backslashes in the text are escaped so they match literally.
 */
const buildSearchFilter = (search, columns) => {
  const term = typeof search === "string" ? search.trim() : "";
  if (!term) return { clause: "", params: [] };
  const like = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
  return {
    clause: `(${columns.map((column) => `${column} LIKE ?`).join(" OR ")})`,
    params: columns.map(() => like),
  };
};

const toWhere = (clauses) =>
  clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

/** Counts with `countSql`, then reads one page with `pageSql` (no LIMIT in it). */
const listPage = async ({ page, limit, countSql, pageSql, params }) => {
  const { rows, meta } = await paginate({
    page,
    limit,
    countRows: async () =>
      (await safeExecute(countSql, params))?.[0]?.total ?? 0,
    fetchPage: (pageLimit, offset) =>
      safeExecute(`${pageSql} LIMIT ? OFFSET ?`, [
        ...params,
        pageLimit,
        offset,
      ]),
  });
  return { data: rows, meta };
};

export const listAdminUsersService = async ({ page, limit, search } = {}) => {
  const filter = buildSearchFilter(search, [
    "CONCAT_WS(' ', first_name, last_name)",
    "email",
    "role",
  ]);
  const where = toWhere(filter.clause ? [filter.clause] : []);
  return listPage({
    page,
    limit,
    params: filter.params,
    countSql: `SELECT COUNT(*) AS total FROM users ${where}`,
    pageSql: `SELECT user_id, first_name, last_name, email, role, account_status,
          suspended_until, suspension_reason, created_at
   FROM users
   ${where}
   ORDER BY created_at DESC, user_id DESC`,
  });
};

export const updateAdminUserRoleService = async ({
  userId,
  role,
  actingAdminId,
}) => {
  const parsedId = Number(userId);
  if (parsedId === Number(actingAdminId)) {
    throw new BadRequestError("You cannot change your own role");
  }

  if (!["user", "moderator", "admin"].includes(role)) {
    throw new BadRequestError("Invalid role");
  }

  const rows = await safeExecute(
    "SELECT user_id FROM users WHERE user_id = ? LIMIT 1",
    [parsedId],
  );
  if (!rows.length) throw new NotFoundError("User not found");

  await safeExecute("UPDATE users SET role = ? WHERE user_id = ?", [
    role,
    parsedId,
  ]);
  await writeAuditLog({
    actorId: actingAdminId,
    targetType: "role",
    targetId: parsedId,
    actionType: "role_changed",
    note: `Role changed to ${role}`,
    metadata: { role },
  });

  return { userId: parsedId, role };
};

export const updateAdminUserAccountStateService = async ({
  userId,
  state,
  suspensionDays,
  reason,
  actingAdminId,
}) => {
  const parsedId = Number(userId);
  if (parsedId === Number(actingAdminId) && state !== "active") {
    throw new BadRequestError("You cannot suspend or ban your own account");
  }

  await assertMayChangeAccountStatus({
    actorId: actingAdminId,
    targetUserId: parsedId,
  });

  let suspendedUntil = null;
  if (state === "suspended") {
    const days = Number(suspensionDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      throw new BadRequestError("Suspension days must be between 1 and 365");
    }
    suspendedUntil = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  await safeExecute(
    `UPDATE users
     SET account_status = ?, suspended_until = ?, suspension_reason = ?
     WHERE user_id = ?`,
    [
      state,
      suspendedUntil,
      state === "active" ? null : reason || null,
      parsedId,
    ],
  );

  await writeAuditLog({
    actorId: actingAdminId,
    targetType: "user",
    targetId: parsedId,
    actionType: `account_${state}`,
    note: reason || null,
    metadata: {
      state,
      suspensionDays: suspensionDays ? Number(suspensionDays) : null,
    },
  });

  return { userId: parsedId, state, suspendedUntil };
};

export const listAdminQuestionsService = async ({
  page,
  limit,
  search,
} = {}) => {
  const filter = buildSearchFilter(search, [
    "q.title",
    "q.content",
    "CONCAT_WS(' ', u.first_name, u.last_name)",
  ]);
  const where = toWhere(filter.clause ? [filter.clause] : []);
  return listPage({
    page,
    limit,
    params: filter.params,
    countSql: `SELECT COUNT(*) AS total
   FROM questions q
   JOIN users u ON u.user_id = q.user_id
   ${where}`,
    pageSql: `SELECT q.question_id, q.question_hash, q.title, q.content,
          q.moderation_status, q.created_at, q.updated_at,
          u.user_id, u.first_name, u.last_name, u.email,
          COUNT(a.answer_id) AS answer_count
   FROM questions q
   JOIN users u ON u.user_id = q.user_id
   LEFT JOIN answers a ON a.question_id = q.question_id
   ${where}
   GROUP BY q.question_id, q.question_hash, q.title, q.content,
            q.moderation_status, q.created_at, q.updated_at,
            u.user_id, u.first_name, u.last_name, u.email
   ORDER BY q.created_at DESC, q.question_id DESC`,
  });
};

export const listAdminAnswersService = async ({
  page,
  limit,
  search,
} = {}) => {
  const filter = buildSearchFilter(search, [
    "a.content",
    "q.title",
    "CONCAT_WS(' ', u.first_name, u.last_name)",
  ]);
  const where = toWhere(filter.clause ? [filter.clause] : []);
  const from = `FROM answers a
   JOIN users u ON u.user_id = a.user_id
   JOIN questions q ON q.question_id = a.question_id
   ${where}`;
  return listPage({
    page,
    limit,
    params: filter.params,
    countSql: `SELECT COUNT(*) AS total ${from}`,
    pageSql: `SELECT a.answer_id, a.question_id, a.content, a.moderation_status,
          a.created_at, a.updated_at,
          u.user_id, u.first_name, u.last_name, u.email,
          q.question_hash, q.title AS question_title
   ${from}
   ORDER BY a.created_at DESC, a.answer_id DESC`,
  });
};

export const moderateQuestionService = async ({
  questionId,
  action,
  actorId,
  note,
}) => {
  const rows = await safeExecute(
    "SELECT question_id FROM questions WHERE question_id = ? LIMIT 1",
    [questionId],
  );
  if (!rows.length) throw new NotFoundError("Question not found");

  await safeExecute(
    `UPDATE questions
     SET moderation_status = ?, moderated_by = ?, moderated_at = CURRENT_TIMESTAMP,
         is_deleted = CASE WHEN ? = 'deleted' THEN 1 ELSE 0 END,
         deleted_at = CASE WHEN ? = 'deleted' THEN CURRENT_TIMESTAMP ELSE NULL END,
         updated_at = CURRENT_TIMESTAMP
     WHERE question_id = ?`,
    [action, actorId, action, action, questionId],
  );
  await writeAuditLog({
    actorId,
    targetType: "question",
    targetId: questionId,
    actionType: `question_${action}`,
    note,
    metadata: { action },
  });
  return { questionId: Number(questionId), action };
};

export const moderateAnswerService = async ({
  answerId,
  action,
  actorId,
  note,
}) => {
  const rows = await safeExecute(
    "SELECT answer_id FROM answers WHERE answer_id = ? LIMIT 1",
    [answerId],
  );
  if (!rows.length) throw new NotFoundError("Answer not found");

  await safeExecute(
    `UPDATE answers
     SET moderation_status = ?, moderated_by = ?, moderated_at = CURRENT_TIMESTAMP,
         is_deleted = CASE WHEN ? = 'deleted' THEN 1 ELSE 0 END,
         deleted_at = CASE WHEN ? = 'deleted' THEN CURRENT_TIMESTAMP ELSE NULL END,
         updated_at = CURRENT_TIMESTAMP
     WHERE answer_id = ?`,
    [action, actorId, action, action, answerId],
  );
  await writeAuditLog({
    actorId,
    targetType: "answer",
    targetId: answerId,
    actionType: `answer_${action}`,
    note,
    metadata: { action },
  });
  return { answerId: Number(answerId), action };
};

export const listAdminAuditLogsService = async ({ page, limit } = {}) => {
  try {
    return await listPage({
      page,
      limit,
      params: [],
      countSql: `SELECT COUNT(*) AS total
       FROM moderation_audit_logs l
       JOIN users u ON u.user_id = l.actor_id`,
      pageSql: `SELECT l.*, u.first_name, u.last_name, u.email
       FROM moderation_audit_logs l
       JOIN users u ON u.user_id = l.actor_id
       ORDER BY l.created_at DESC, l.log_id DESC`,
    });
  } catch (error) {
    if (isMissingModerationSchema(error)) {
      return {
        data: [],
        meta: buildPaginationMeta({
          page: 1,
          limit: Number(limit) || 10,
          totalItems: 0,
        }),
      };
    }
    throw error;
  }
};

export const listAdminReportsService = async ({
  status,
  targetType,
  page,
  limit,
  search,
} = {}) => {
  const clauses = [];
  const params = [];
  if (status) {
    if (!["pending", "resolved", "dismissed"].includes(status))
      throw new BadRequestError("Invalid report status");
    clauses.push("r.status = ?");
    params.push(status);
  }
  if (targetType) {
    if (!["question", "answer", "user"].includes(targetType))
      throw new BadRequestError("Invalid report target type");
    clauses.push("r.target_type = ?");
    params.push(targetType);
  }
  const filter = buildSearchFilter(search, [
    "CONCAT_WS(' ', reporter.first_name, reporter.last_name)",
    "r.target_type",
    "r.reason",
    "r.description",
  ]);
  if (filter.clause) {
    clauses.push(filter.clause);
    params.push(...filter.params);
  }
  const where = toWhere(clauses);
  return listPage({
    page,
    limit,
    params,
    countSql: `SELECT COUNT(*) AS total
     FROM reports r
     JOIN users reporter ON reporter.user_id = r.reporter_id
     ${where}`,
    pageSql: `SELECT r.*, reporter.first_name AS reporter_first_name, reporter.last_name AS reporter_last_name,
            resolver.first_name AS resolver_first_name, resolver.last_name AS resolver_last_name
     FROM reports r
     JOIN users reporter ON reporter.user_id = r.reporter_id
     LEFT JOIN users resolver ON resolver.user_id = r.resolved_by
     ${where}
     ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.created_at DESC, r.report_id DESC`,
  });
};

export const resolveAdminReportService = async ({
  reportId,
  status,
  action,
  note,
  suspensionDays,
  actorId,
}) => {
  const parsedId = Number(reportId);
  if (!["resolved", "dismissed"].includes(status))
    throw new BadRequestError("Status must be resolved or dismissed");
  if (!["none", "hide", "delete", "suspend", "ban"].includes(action))
    throw new BadRequestError("Invalid moderation action");
  if (status === "dismissed" && action !== "none")
    throw new BadRequestError(
      "Dismissed reports cannot have a moderation action",
    );
  if (status === "resolved" && action === "none")
    throw new BadRequestError("Resolved reports require a moderation action");

  const rows = await safeExecute(
    "SELECT * FROM reports WHERE report_id = ? LIMIT 1",
    [parsedId],
  );
  if (!rows.length) throw new NotFoundError("Report not found");
  if (rows[0].status !== "pending")
    throw new BadRequestError("Report has already been reviewed");
  const report = rows[0];

  if (action === "hide") {
    if (report.target_type === "question")
      await safeExecute(
        "UPDATE questions SET moderation_status='hidden', moderated_by=?, moderated_at=CURRENT_TIMESTAMP WHERE question_id=?",
        [actorId, report.target_id],
      );
    if (report.target_type === "answer")
      await safeExecute(
        "UPDATE answers SET moderation_status='hidden', moderated_by=?, moderated_at=CURRENT_TIMESTAMP WHERE answer_id=?",
        [actorId, report.target_id],
      );
  }
  if (action === "delete") {
    if (report.target_type === "question")
      await safeExecute(
        "UPDATE questions SET is_deleted=1, deleted_at=CURRENT_TIMESTAMP, moderation_status='deleted', updated_at=CURRENT_TIMESTAMP WHERE question_id=?",
        [report.target_id],
      );
    if (report.target_type === "answer")
      await safeExecute(
        "UPDATE answers SET is_deleted=1, deleted_at=CURRENT_TIMESTAMP, moderation_status='deleted', updated_at=CURRENT_TIMESTAMP WHERE answer_id=?",
        [report.target_id],
      );
  }
  if (action === "suspend" || action === "ban") {
    if (report.target_type !== "user")
      throw new BadRequestError(
        "Suspend and ban actions can only be applied to user reports",
      );
    // Runs before any write, so a refused review leaves the report pending.
    await assertMayChangeAccountStatus({
      actorId,
      targetUserId: report.target_id,
    });
    let suspendedUntil = null;
    if (action === "suspend") {
      const days = Number(suspensionDays);
      if (!Number.isInteger(days) || days < 1)
        throw new BadRequestError("Suspension days must be provided");
      suspendedUntil = new Date(Date.now() + days * 86400000);
    }
    await safeExecute(
      "UPDATE users SET account_status=?, suspended_until=?, suspension_reason=? WHERE user_id=?",
      [
        action === "suspend" ? "suspended" : "banned",
        suspendedUntil,
        note || null,
        report.target_id,
      ],
    );
  }

  await safeExecute(
    `UPDATE reports SET status=?, resolved_by=?, resolved_at=CURRENT_TIMESTAMP,
     resolution_action=?, resolution_note=? WHERE report_id=?`,
    [
      status,
      actorId,
      action,
      String(note || "")
        .trim()
        .slice(0, 500) || null,
      parsedId,
    ],
  );
  await writeAuditLog({
    actorId,
    targetType: report.target_type === "user" ? "user" : report.target_type,
    targetId: report.target_id,
    actionType: `report_${status}`,
    note,
    metadata: { reportId: parsedId, action },
  });
  return { reportId: parsedId, status, action };
};

export const deleteAdminQuestionService = async (questionId) => {
  const rows = await safeExecute(
    "SELECT question_id FROM questions WHERE question_id=? LIMIT 1",
    [questionId],
  );
  if (!rows.length) throw new NotFoundError("Question not found");
  await safeExecute(
    "UPDATE questions SET is_deleted=1, deleted_at=CURRENT_TIMESTAMP, moderation_status='deleted', updated_at=CURRENT_TIMESTAMP WHERE question_id=?",
    [questionId],
  );
  return { questionId: Number(questionId), deleted: true };
};

export const deleteAdminAnswerService = async (answerId) => {
  const rows = await safeExecute(
    "SELECT answer_id FROM answers WHERE answer_id=? LIMIT 1",
    [answerId],
  );
  if (!rows.length) throw new NotFoundError("Answer not found");
  await safeExecute(
    "UPDATE answers SET is_deleted=1, deleted_at=CURRENT_TIMESTAMP, moderation_status='deleted', updated_at=CURRENT_TIMESTAMP WHERE answer_id=?",
    [answerId],
  );
  return { answerId: Number(answerId), deleted: true };
};
