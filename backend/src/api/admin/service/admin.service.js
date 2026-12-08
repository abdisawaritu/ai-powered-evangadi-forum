import { safeExecute, withTransaction } from "../../../../db/config.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../../utils/errors/index.js";
import { buildPaginationMeta, paginate } from "../../../utils/pagination.js";
import { validateSuspension } from "../../../utils/suspension.js";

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
  executor,
}) => {
  const execute = executor?.execute || safeExecute;
  let actorRole = null;
  try {
    const actorRows = await execute(
      "SELECT role FROM users WHERE user_id=? LIMIT 1",
      [actorId],
    );
    actorRole = actorRows?.[0]?.role || null;
  } catch (_) {}
  const auditMetadata = {
    ...(metadata && typeof metadata === "object" ? metadata : {}),
    ...(actorRole ? { actorRole } : {}),
  };
  await execute(
    `INSERT INTO moderation_audit_logs
     (actor_id, target_type, target_id, action_type, note, metadata)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      actorId,
      targetType,
      targetId,
      actionType,
      note || null,
      auditMetadata ? JSON.stringify(auditMetadata) : null,
    ],
  );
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

export const getAdminOverviewService = async ({ actorRole } = {}) => {
  const isAdmin = actorRole === "admin";
  const counts = {
    questionCount: await count(
      "SELECT COUNT(*) AS total FROM questions WHERE is_deleted=0",
    ),
    answerCount: await count(
      "SELECT COUNT(*) AS total FROM answers WHERE is_deleted=0",
    ),
    pendingReportCount: await count(
      "SELECT COUNT(*) AS total FROM reports WHERE status='pending'",
    ),
    underReviewReportCount: await count(
      "SELECT COUNT(*) AS total FROM reports WHERE status='under_review'",
    ),
    resolvedReportCount: await count(
      "SELECT COUNT(*) AS total FROM reports WHERE status='resolved'",
    ),
  };
  // Open = still needs a decision: waiting for a reviewer or being reviewed.
  counts.openReportCount =
    counts.pendingReportCount + counts.underReviewReportCount;

  if (isAdmin) {
    // The document library is an administrator-only area.
    counts.documentCount = await count("SELECT COUNT(*) AS total FROM documents");
    counts.userCount = await count("SELECT COUNT(*) AS total FROM users");
    counts.activeUserCount = await count(
      "SELECT COUNT(*) AS total FROM users WHERE account_status='active'",
    );
    counts.suspendedUserCount = await count(
      "SELECT COUNT(*) AS total FROM users WHERE account_status='suspended'",
    );
    counts.bannedUserCount = await count(
      "SELECT COUNT(*) AS total FROM users WHERE account_status='banned'",
    );
    counts.adminCount = await count(
      "SELECT COUNT(*) AS total FROM users WHERE role='admin'",
    );
    counts.moderatorCount = await count(
      "SELECT COUNT(*) AS total FROM users WHERE role='moderator'",
    );
  }

  const recentReports = await safeExecute(
    `SELECT r.report_id, r.target_type, r.target_id, r.reason, r.status, r.created_at,
            u.first_name AS reporter_first_name, u.last_name AS reporter_last_name
     FROM reports r JOIN users u ON u.user_id=r.reporter_id
     ORDER BY r.created_at DESC, r.report_id DESC LIMIT 5`,
    [],
  );
  const reportedQuestions = await safeExecute(
    `SELECT q.question_id, q.title, COUNT(r.report_id) AS report_count
     FROM reports r JOIN questions q ON q.question_id=r.target_id
     WHERE r.target_type='question' AND r.status IN ('pending','under_review')
     GROUP BY q.question_id, q.title
     ORDER BY report_count DESC, q.question_id DESC LIMIT 5`,
    [],
  );
  const recentModeration = await safeExecute(
    `SELECT l.log_id, l.actor_id, l.target_type, l.target_id, l.action_type,
            l.note, l.metadata, l.created_at,
            u.first_name, u.last_name, u.role AS actor_role
     FROM moderation_audit_logs l JOIN users u ON u.user_id=l.actor_id
     ORDER BY l.created_at DESC, l.log_id DESC LIMIT 5`,
    [],
  );

  const overview = {
    counts,
    recentReports,
    reportedQuestions,
    recentModeration,
  };
  if (isAdmin) {
    overview.recentUsers = await safeExecute(
      `SELECT user_id, first_name, last_name, email, role, account_status, created_at
       FROM users ORDER BY created_at DESC, user_id DESC LIMIT 5`,
      [],
    );
    overview.latestSuspensions = await safeExecute(
      `SELECT user_id, first_name, last_name, account_status, suspended_until, suspension_reason, updated_at
       FROM users WHERE account_status='suspended'
       ORDER BY updated_at DESC, user_id DESC LIMIT 5`,
      [],
    );
  }
  return overview;
};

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

export const listAdminUsersService = async ({
  page,
  limit,
  search,
  role,
  status,
} = {}) => {
  const clauses = [];
  const params = [];
  if (role) {
    if (!["user", "moderator", "admin"].includes(role))
      throw new BadRequestError("Invalid user role");
    clauses.push("role = ?");
    params.push(role);
  }
  if (status) {
    if (!["active", "suspended", "banned"].includes(status))
      throw new BadRequestError("Invalid account status");
    clauses.push("account_status = ?");
    params.push(status);
  }
  const filter = buildSearchFilter(search, [
    "CONCAT_WS(' ', first_name, last_name)",
    "email",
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
  if (parsedId === Number(actingAdminId))
    throw new BadRequestError("You cannot change your own role");
  if (!["user", "moderator", "admin"].includes(role))
    throw new BadRequestError("Invalid role");

  return withTransaction(async (tx) => {
    const targetRows = await tx.execute(
      "SELECT user_id, role, account_status FROM users WHERE user_id=? LIMIT 1",
      [parsedId],
    );
    if (!targetRows.length) throw new NotFoundError("User not found");
    const target = targetRows[0];

    const actorRows = await tx.execute(
      "SELECT role, account_status FROM users WHERE user_id=? LIMIT 1",
      [actingAdminId],
    );
    const actor = actorRows[0];
    if (actor?.role !== "admin" || actor.account_status !== "active")
      throw new ForbiddenError(
        "Only an active administrator can change user roles",
      );

    if (
      target.role === "admin" &&
      role !== "admin" &&
      target.account_status === "active"
    ) {
      const activeAdmins = await tx.execute(
        "SELECT COUNT(*) AS total FROM users WHERE role='admin' AND account_status='active'",
        [],
      );
      if (Number(activeAdmins[0]?.total || 0) <= 1)
        throw new BadRequestError(
          "Cannot demote the final active administrator",
        );
    }

    await tx.execute("UPDATE users SET role=? WHERE user_id=?", [
      role,
      parsedId,
    ]);
    await writeAuditLog({
      actorId: actingAdminId,
      targetType: "role",
      targetId: parsedId,
      actionType: "role_changed",
      note: `Role changed to ${role}`,
      metadata: {
        previousValue: target.role,
        newValue: role,
        previousRole: target.role,
        role,
      },
      executor: tx,
    });
    return { userId: parsedId, role };
  });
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

  if (!["active", "suspended", "banned"].includes(state))
    throw new BadRequestError("Invalid account state");

  let suspendedUntil = null;
  let suspendedAt = null;
  // Ban and restoration reasons are optional free text; a suspension reason
  // is required and checked by validateSuspension below.
  const cleanedReason =
    String(reason || "")
      .trim()
      .slice(0, 255) || null;
  let suspensionReason = state === "banned" ? cleanedReason : null;
  // A restoration clears the stored suspension reason, but the reason for
  // restoring is kept in the audit record.
  const restorationReason = state === "active" ? cleanedReason : null;

  return withTransaction(async (tx) => {
    const targetRows = await tx.execute(
      "SELECT user_id, role, account_status FROM users WHERE user_id=? LIMIT 1 FOR UPDATE",
      [parsedId],
    );
    if (!targetRows.length) throw new NotFoundError("User not found");
    const target = targetRows[0];

    const actorRows = await tx.execute(
      "SELECT role, account_status FROM users WHERE user_id=? LIMIT 1",
      [actingAdminId],
    );
    const actor = actorRows[0];
    if (actor?.role !== "admin" || actor.account_status !== "active")
      throw new ForbiddenError(
        "Only an active administrator can change account states",
      );

    if (
      target.role === "admin" &&
      (actor?.role !== "admin" || actor.account_status !== "active")
    ) {
      throw new ForbiddenError(
        "Only an administrator can change an administrator's account status",
      );
    }

    if (
      state !== "active" &&
      target.role === "admin" &&
      target.account_status === "active"
    ) {
      const activeAdmins = await tx.execute(
        "SELECT COUNT(*) AS total FROM users WHERE role='admin' AND account_status='active'",
        [],
      );
      if (Number(activeAdmins[0]?.total || 0) <= 1)
        throw new BadRequestError(
          "Cannot suspend or ban the final active administrator",
        );
    }

    if (state === "suspended") {
      const suspension = validateSuspension({ suspensionDays, reason });
      suspendedAt = suspension.suspendedAt;
      suspendedUntil = suspension.suspendedUntil;
      suspensionReason = suspension.reason;
    }

    await tx.execute(
      `UPDATE users
       SET account_status = ?, suspended_until = ?, suspension_reason = ?
       WHERE user_id = ?`,
      [
        state,
        suspendedUntil,
        state === "active" ? null : suspensionReason || null,
        parsedId,
      ],
    );

    await writeAuditLog({
      actorId: actingAdminId,
      targetType: "user",
      targetId: parsedId,
      actionType: `account_${state}`,
      note: state === "active" ? restorationReason : suspensionReason,
      metadata: {
        previousValue: target.account_status,
        newValue: state,
        state,
        reason: state === "active" ? restorationReason : suspensionReason,
        suspensionDays: state === "suspended" ? Number(suspensionDays) : null,
        suspensionStartedAt: suspendedAt,
        suspensionEndsAt: suspendedUntil,
        performedBy: actingAdminId,
      },
      executor: tx,
    });

    return { userId: parsedId, state, suspendedUntil };
  });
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

export const listAdminAnswersService = async ({ page, limit, search } = {}) => {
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
  const parsedId = Number(questionId);
  if (!["visible", "hidden", "deleted"].includes(action))
    throw new BadRequestError("Invalid moderation action");

  return withTransaction(async (tx) => {
    const rows = await tx.execute(
      "SELECT question_id, moderation_status, is_deleted FROM questions WHERE question_id = ? LIMIT 1 FOR UPDATE",
      [parsedId],
    );
    if (!rows.length) throw new NotFoundError("Question not found");

    await tx.execute(
      `UPDATE questions
       SET moderation_status = ?, moderated_by = ?, moderated_at = CURRENT_TIMESTAMP,
           is_deleted = CASE WHEN ? = 'deleted' THEN 1 ELSE 0 END,
           deleted_at = CASE WHEN ? = 'deleted' THEN CURRENT_TIMESTAMP ELSE NULL END,
           updated_at = CURRENT_TIMESTAMP
       WHERE question_id = ?`,
      [action, actorId, action, action, parsedId],
    );
    await writeAuditLog({
      actorId,
      targetType: "question",
      targetId: parsedId,
      actionType: `question_${action}`,
      note,
      metadata: {
        previousValue: rows[0].moderation_status,
        newValue: action,
        action,
      },
      executor: tx,
    });
    return { questionId: parsedId, action };
  });
};

export const moderateAnswerService = async ({
  answerId,
  action,
  actorId,
  note,
}) => {
  const parsedId = Number(answerId);
  if (!["visible", "hidden", "deleted"].includes(action))
    throw new BadRequestError("Invalid moderation action");

  return withTransaction(async (tx) => {
    const rows = await tx.execute(
      "SELECT answer_id, moderation_status, is_deleted FROM answers WHERE answer_id=? LIMIT 1 FOR UPDATE",
      [parsedId],
    );
    if (!rows.length) throw new NotFoundError("Answer not found");

    await tx.execute(
      `UPDATE answers
       SET moderation_status = ?, moderated_by = ?, moderated_at = CURRENT_TIMESTAMP,
           is_deleted = CASE WHEN ? = 'deleted' THEN 1 ELSE 0 END,
           deleted_at = CASE WHEN ? = 'deleted' THEN CURRENT_TIMESTAMP ELSE NULL END,
           updated_at = CURRENT_TIMESTAMP
       WHERE answer_id = ?`,
      [action, actorId, action, action, parsedId],
    );
    await writeAuditLog({
      actorId,
      targetType: "answer",
      targetId: parsedId,
      actionType: `answer_${action}`,
      note,
      metadata: {
        previousValue: rows[0].moderation_status,
        newValue: action,
        action,
      },
      executor: tx,
    });
    return { answerId: parsedId, action };
  });
};

export const listAdminAuditLogsService = async ({
  page,
  limit,
  search,
  actionType,
  targetType,
  actorId,
} = {}) => {
  try {
    const clauses = [];
    const params = [];
    if (actionType) {
      clauses.push("l.action_type = ?");
      params.push(actionType);
    }
    if (targetType) {
      clauses.push("l.target_type = ?");
      params.push(targetType);
    }
    if (actorId) {
      clauses.push("l.actor_id = ?");
      params.push(actorId);
    }
    const filter = buildSearchFilter(search, [
      "l.note",
      "CONCAT_WS(' ', actor.first_name, actor.last_name)",
    ]);
    if (filter.clause) {
      clauses.push(filter.clause);
      params.push(...filter.params);
    }
    const where = toWhere(clauses);

    return await listPage({
      page,
      limit,
      params,
      countSql: `SELECT COUNT(*) AS total
       FROM moderation_audit_logs l
       JOIN users actor ON actor.user_id = l.actor_id
       ${where}`,
      pageSql: `SELECT l.*, actor.first_name, actor.last_name, actor.email
       FROM moderation_audit_logs l
       JOIN users actor ON actor.user_id = l.actor_id
       ${where}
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
  if (status === "open") {
    // Reports that still need a decision, whether or not someone has claimed them.
    clauses.push("r.status IN ('pending','under_review')");
  } else if (status) {
    if (!["pending", "under_review", "resolved", "dismissed"].includes(status))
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
    "q.title",
    "q.content",
    "answer_a.content",
    "CONCAT_WS(' ', target_user.first_name, target_user.last_name)",
  ]);
  if (filter.clause) {
    clauses.push(filter.clause);
    params.push(...filter.params);
  }
  const where = toWhere(clauses);
  // One FROM for the count and the page, so every table the search filter or
  // the selected columns name is joined in both.
  const from = `FROM reports r
     JOIN users reporter ON reporter.user_id = r.reporter_id
     LEFT JOIN users resolver ON resolver.user_id = r.resolved_by
     LEFT JOIN users under_reviewer ON under_reviewer.user_id = r.under_review_by
     LEFT JOIN questions q ON r.target_type = 'question' AND q.question_id = r.target_id
     LEFT JOIN users question_author ON question_author.user_id = q.user_id
     LEFT JOIN answers answer_a ON r.target_type = 'answer' AND answer_a.answer_id = r.target_id
     LEFT JOIN questions answer_q ON answer_q.question_id = answer_a.question_id
     LEFT JOIN users answer_author ON answer_author.user_id = answer_a.user_id
     LEFT JOIN users target_user ON r.target_type = 'user' AND target_user.user_id = r.target_id
     ${where}`;
  return listPage({
    page,
    limit,
    params,
    countSql: `SELECT COUNT(*) AS total ${from}`,
    pageSql: `SELECT r.*, reporter.first_name AS reporter_first_name, reporter.last_name AS reporter_last_name,
            resolver.first_name AS resolver_first_name, resolver.last_name AS resolver_last_name,
            under_reviewer.first_name AS under_reviewer_first_name, under_reviewer.last_name AS under_reviewer_last_name,
            q.title AS question_title, q.content AS question_content,
            question_author.first_name AS question_author_first_name, question_author.last_name AS question_author_last_name,
            answer_a.content AS answer_content, answer_a.question_id AS answer_question_id,
            answer_q.title AS answer_question_title,
            answer_author.first_name AS answer_author_first_name, answer_author.last_name AS answer_author_last_name,
            target_user.first_name AS target_first_name, target_user.last_name AS target_last_name,
            target_user.email AS target_email, target_user.role AS target_role,
            target_user.account_status AS target_account_status
     ${from}
     ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'under_review' THEN 1 ELSE 2 END, r.created_at DESC, r.report_id DESC`,
  });
};

/** The acting user's current role and status, read inside the transaction. */
const readActor = async (tx, actorId) => {
  const rows = await tx.execute(
    "SELECT user_id, role, account_status, first_name, last_name FROM users WHERE user_id=? LIMIT 1",
    [actorId],
  );
  return rows[0];
};

const isActiveAdmin = (actor) =>
  actor?.role === "admin" && actor.account_status === "active";

const cleanNote = (note) =>
  String(note || "")
    .trim()
    .slice(0, 500) || null;

/** Marks a pending report as under review by the actor, with an audit entry. */
const claimReport = async ({ tx, report, actorId, note }) => {
  if (report.status !== "pending")
    throw new ConflictError("Report is no longer pending");
  const claimed = await tx.execute(
    `UPDATE reports SET status='under_review', under_review_by=?, under_review_at=CURRENT_TIMESTAMP
     WHERE report_id=? AND status='pending'`,
    [actorId, report.report_id],
  );
  if (!claimed.affectedRows)
    throw new ConflictError("Report was claimed by another moderator");

  await writeAuditLog({
    actorId,
    targetType: report.target_type,
    targetId: report.target_id,
    actionType: "report_claimed",
    note: cleanNote(note),
    metadata: {
      reportId: Number(report.report_id),
      previousValue: "pending",
      newValue: "under_review",
    },
    executor: tx,
  });

  const actor = await readActor(tx, actorId);
  return {
    reportId: Number(report.report_id),
    status: "under_review",
    action: "none",
    underReviewBy: Number(actorId),
    underReviewerFirstName: actor?.first_name ?? null,
    underReviewerLastName: actor?.last_name ?? null,
  };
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
  if (!Number.isInteger(parsedId) || parsedId < 1)
    throw new BadRequestError("Invalid report ID");
  if (!["under_review", "resolved", "dismissed"].includes(status))
    throw new BadRequestError(
      "Status must be under_review, resolved, or dismissed",
    );
  if (!["none", "hide", "delete", "suspend", "ban"].includes(action))
    throw new BadRequestError("Invalid moderation action");

  if (status === "under_review" && action !== "none")
    throw new BadRequestError(
      "Under-review status does not perform a moderation action",
    );
  if (status === "dismissed" && action !== "none")
    throw new BadRequestError(
      "Dismissed reports cannot have a moderation action",
    );
  if (status === "resolved" && action === "none")
    throw new BadRequestError("Resolved reports require a moderation action");

  return withTransaction(async (tx) => {
    const rows = await tx.execute(
      "SELECT * FROM reports WHERE report_id = ? LIMIT 1 FOR UPDATE",
      [parsedId],
    );
    if (!rows.length) throw new NotFoundError("Report not found");
    const report = rows[0];

    if (status === "under_review") {
      return claimReport({ tx, report, actorId, note });
    }

    if (!["pending", "under_review"].includes(report.status))
      throw new ConflictError("Report has already been processed");

    // A report claimed by someone else can only be decided by an active
    // administrator, and the override is recorded in the audit entry.
    let overriddenClaimBy = null;
    if (
      report.status === "under_review" &&
      Number(report.under_review_by) !== Number(actorId)
    ) {
      const actor = await readActor(tx, actorId);
      if (!isActiveAdmin(actor))
        throw new ConflictError("Another moderator is reviewing this report");
      overriddenClaimBy = Number(report.under_review_by) || null;
    }

    if (
      report.target_type === "question" &&
      ["hide", "delete"].includes(action)
    ) {
      const targets = await tx.execute(
        "SELECT question_id FROM questions WHERE question_id=? LIMIT 1",
        [report.target_id],
      );
      if (!targets.length)
        throw new NotFoundError("Reported question no longer exists");
    }
    if (
      report.target_type === "answer" &&
      ["hide", "delete"].includes(action)
    ) {
      const targets = await tx.execute(
        "SELECT answer_id FROM answers WHERE answer_id=? LIMIT 1",
        [report.target_id],
      );
      if (!targets.length)
        throw new NotFoundError("Reported answer no longer exists");
    }
    if (["suspend", "ban"].includes(action) && report.target_type !== "user")
      throw new BadRequestError(
        "Suspend and ban actions can only be applied to user reports",
      );
    if (["hide", "delete"].includes(action) && report.target_type === "user")
      throw new BadRequestError(
        "Hide and delete actions cannot be applied to user reports",
      );

    if (action === "hide") {
      if (report.target_type === "question") {
        await tx.execute(
          "UPDATE questions SET moderation_status='hidden', moderated_by=?, moderated_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE question_id=?",
          [actorId, report.target_id],
        );
      } else if (report.target_type === "answer") {
        await tx.execute(
          "UPDATE answers SET moderation_status='hidden', moderated_by=?, moderated_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE answer_id=?",
          [actorId, report.target_id],
        );
      }
    }

    if (action === "delete") {
      if (report.target_type === "question") {
        await tx.execute(
          "UPDATE questions SET is_deleted=1, deleted_at=CURRENT_TIMESTAMP, moderation_status='deleted', moderated_by=?, moderated_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE question_id=?",
          [actorId, report.target_id],
        );
      } else if (report.target_type === "answer") {
        await tx.execute(
          "UPDATE answers SET is_deleted=1, deleted_at=CURRENT_TIMESTAMP, moderation_status='deleted', moderated_by=?, moderated_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE answer_id=?",
          [actorId, report.target_id],
        );
      }
    }

    let suspensionAuditMeta = null;
    if (action === "suspend" || action === "ban") {
      const targetRows = await tx.execute(
        "SELECT user_id, role, account_status FROM users WHERE user_id=? LIMIT 1",
        [report.target_id],
      );
      if (!targetRows.length)
        throw new NotFoundError("Reported user no longer exists");
      const target = targetRows[0];
      if (Number(target.user_id) === Number(actorId))
        throw new BadRequestError("You cannot suspend or ban your own account");

      const actorRows = await tx.execute(
        "SELECT role, account_status FROM users WHERE user_id=? LIMIT 1",
        [actorId],
      );
      const actor = actorRows[0];
      if (
        target.role === "admin" &&
        (actor?.role !== "admin" || actor.account_status !== "active")
      ) {
        throw new ForbiddenError(
          "Only an administrator can change an administrator's account status",
        );
      }

      if (target.role === "admin" && target.account_status === "active") {
        const activeAdmins = await tx.execute(
          "SELECT COUNT(*) AS total FROM users WHERE role='admin' AND account_status='active'",
          [],
        );
        if (Number(activeAdmins[0]?.total || 0) <= 1)
          throw new BadRequestError(
            "Cannot suspend or ban the final active administrator",
          );
      }

      let suspendedUntil = null;
      let suspendedAt = null;
      let accountReason =
        String(note || "")
          .trim()
          .slice(0, 255) || null;
      if (action === "suspend") {
        const suspension = validateSuspension({ suspensionDays, reason: note });
        suspendedAt = suspension.suspendedAt;
        suspendedUntil = suspension.suspendedUntil;
        accountReason = suspension.reason;
      }
      await tx.execute(
        "UPDATE users SET account_status=?, suspended_until=?, suspension_reason=? WHERE user_id=?",
        [
          action === "suspend" ? "suspended" : "banned",
          suspendedUntil,
          accountReason,
          report.target_id,
        ],
      );
      suspensionAuditMeta = {
        state: action === "suspend" ? "suspended" : "banned",
        suspensionDays: action === "suspend" ? Number(suspensionDays) : null,
        suspensionStartedAt: suspendedAt,
        suspensionEndsAt: suspendedUntil,
        performedBy: actorId,
      };
    }

    const updated = await tx.execute(
      `UPDATE reports SET status=?, resolved_by=?, resolved_at=CURRENT_TIMESTAMP,
       resolution_action=?, resolution_note=?, under_review_by=NULL, under_review_at=NULL
       WHERE report_id=? AND status IN ('pending','under_review')`,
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
    if (!updated.affectedRows)
      throw new ConflictError("Report was already processed");

    await writeAuditLog({
      actorId,
      targetType: report.target_type === "user" ? "user" : report.target_type,
      targetId: report.target_id,
      actionType: `report_${status}`,
      note,
      metadata: {
        reportId: parsedId,
        previousValue: report.status,
        newValue: status,
        action,
        ...(overriddenClaimBy ? { overriddenClaimBy } : {}),
        ...(suspensionAuditMeta || {}),
      },
      executor: tx,
    });

    return { reportId: parsedId, status, action };
  });
};

/**
 * Gives up the claim on a report under review, so it is pending again.
 * The reviewer who claimed it may release it; an active administrator may
 * release anyone's claim (an override, recorded in the audit entry).
 */
export const releaseAdminReportClaimService = async ({
  reportId,
  actorId,
  note,
}) => {
  const parsedId = Number(reportId);
  if (!Number.isInteger(parsedId) || parsedId < 1)
    throw new BadRequestError("Invalid report ID");

  return withTransaction(async (tx) => {
    const rows = await tx.execute(
      "SELECT * FROM reports WHERE report_id = ? LIMIT 1 FOR UPDATE",
      [parsedId],
    );
    if (!rows.length) throw new NotFoundError("Report not found");
    const report = rows[0];
    if (report.status !== "under_review")
      throw new ConflictError("Report is not under review");

    const claimedBy = Number(report.under_review_by) || null;
    const isOwnClaim = claimedBy === Number(actorId);
    if (!isOwnClaim) {
      const actor = await readActor(tx, actorId);
      if (!isActiveAdmin(actor))
        throw new ForbiddenError(
          "Only the reviewer or an administrator can release this report",
        );
    }

    const released = await tx.execute(
      `UPDATE reports SET status='pending', under_review_by=NULL, under_review_at=NULL
       WHERE report_id=? AND status='under_review'`,
      [parsedId],
    );
    if (!released.affectedRows)
      throw new ConflictError("Report is not under review");

    await writeAuditLog({
      actorId,
      targetType: report.target_type,
      targetId: report.target_id,
      actionType: "report_released",
      note: cleanNote(note),
      metadata: {
        reportId: parsedId,
        previousValue: "under_review",
        newValue: "pending",
        releasedClaimOf: claimedBy,
        override: !isOwnClaim,
      },
      executor: tx,
    });

    return {
      reportId: parsedId,
      status: "pending",
      underReviewBy: null,
      override: !isOwnClaim,
    };
  });
};

export const deleteAdminQuestionService = async ({
  questionId,
  actorId,
  confirmation,
  note,
} = {}) => {
  const parsedId = Number(questionId);
  if (confirmation !== "PERMANENTLY DELETE")
    throw new BadRequestError(
      "Explicit permanent deletion confirmation is required",
    );
  if (typeof note !== "string" || !note.trim())
    throw new BadRequestError("Permanent deletion reason is required");

  return withTransaction(async (tx) => {
    const actorRows = await tx.execute(
      "SELECT role, account_status FROM users WHERE user_id=? LIMIT 1",
      [actorId],
    );
    const actor = actorRows[0];
    if (actor?.role !== "admin" || actor.account_status !== "active")
      throw new ForbiddenError(
        "Only an active administrator can permanently delete content",
      );

    const rows = await tx.execute(
      "SELECT question_id, moderation_status, is_deleted FROM questions WHERE question_id=? LIMIT 1 FOR UPDATE",
      [parsedId],
    );
    if (!rows.length) throw new NotFoundError("Question not found");

    const answerRows = await tx.execute(
      "SELECT COUNT(*) AS total FROM answers WHERE question_id=?",
      [parsedId],
    );
    if (Number(answerRows[0]?.total || 0) > 0)
      throw new BadRequestError(
        "Cannot permanently delete a question with answers; remove it instead",
      );

    await writeAuditLog({
      actorId,
      targetType: "question",
      targetId: parsedId,
      actionType: "question_permanently_deleted",
      note,
      metadata: {
        previousValue: rows[0].moderation_status,
        previousIsDeleted: Boolean(Number(rows[0].is_deleted)),
        newValue: "permanently_deleted",
        action: "permanent_delete",
        confirmation: true,
      },
      executor: tx,
    });
    await tx.execute("DELETE FROM questions WHERE question_id=?", [parsedId]);
    return { questionId: parsedId, deleted: true, permanent: true };
  });
};

export const deleteAdminAnswerService = async ({
  answerId,
  actorId,
  confirmation,
  note,
} = {}) => {
  const parsedId = Number(answerId);
  if (confirmation !== "PERMANENTLY DELETE")
    throw new BadRequestError(
      "Explicit permanent deletion confirmation is required",
    );
  if (typeof note !== "string" || !note.trim())
    throw new BadRequestError("Permanent deletion reason is required");

  return withTransaction(async (tx) => {
    const actorRows = await tx.execute(
      "SELECT role, account_status FROM users WHERE user_id=? LIMIT 1",
      [actorId],
    );
    const actor = actorRows[0];
    if (actor?.role !== "admin" || actor.account_status !== "active")
      throw new ForbiddenError(
        "Only an active administrator can permanently delete content",
      );

    const rows = await tx.execute(
      "SELECT answer_id, moderation_status, is_deleted FROM answers WHERE answer_id=? LIMIT 1 FOR UPDATE",
      [parsedId],
    );
    if (!rows.length) throw new NotFoundError("Answer not found");

    await writeAuditLog({
      actorId,
      targetType: "answer",
      targetId: parsedId,
      actionType: "answer_permanently_deleted",
      note,
      metadata: {
        previousValue: rows[0].moderation_status,
        previousIsDeleted: Boolean(Number(rows[0].is_deleted)),
        newValue: "permanently_deleted",
        action: "permanent_delete",
        confirmation: true,
      },
      executor: tx,
    });
    await tx.execute("DELETE FROM answers WHERE answer_id=?", [parsedId]);
    return { answerId: parsedId, deleted: true, permanent: true };
  });
};

/** The user detail lists only this many of a user's latest questions and answers. */
const USER_DETAIL_CONTENT_LIMIT = 50;

export const getAdminUserDetailService = async ({
  userId,
  historyPage,
  historyLimit,
  historyFilter = "all",
  reportPage,
  reportLimit,
} = {}) => {
  const parsedId = Number(userId);
  if (!Number.isInteger(parsedId) || parsedId < 1)
    throw new BadRequestError("Invalid user ID");

  const users = await safeExecute(
    `SELECT user_id, first_name, last_name, email, role, account_status,
            suspended_until, suspension_reason, created_at, updated_at
     FROM users WHERE user_id=? LIMIT 1`,
    [parsedId],
  );
  if (!users.length) throw new NotFoundError("User not found");

  const questions = await safeExecute(
    `SELECT question_id, question_hash, title, content, moderation_status,
            is_deleted, created_at, updated_at
     FROM questions WHERE user_id=? ORDER BY created_at DESC LIMIT ${USER_DETAIL_CONTENT_LIMIT}`,
    [parsedId],
  );
  const answers = await safeExecute(
    `SELECT a.answer_id, a.question_id, a.content, a.moderation_status,
            a.is_deleted, a.created_at, a.updated_at,
            q.title AS question_title
     FROM answers a
     JOIN questions q ON q.question_id=a.question_id
     WHERE a.user_id=? ORDER BY a.created_at DESC LIMIT ${USER_DETAIL_CONTENT_LIMIT}`,
    [parsedId],
  );
  // Totals, so the screen can say when only the latest items are shown.
  const questionTotal = Number(
    (
      await safeExecute(
        "SELECT COUNT(*) AS total FROM questions WHERE user_id=?",
        [parsedId],
      )
    )?.[0]?.total ?? questions.length,
  );
  const answerTotal = Number(
    (
      await safeExecute(
        "SELECT COUNT(*) AS total FROM answers a WHERE a.user_id=?",
        [parsedId],
      )
    )?.[0]?.total ?? answers.length,
  );

  // Everything that happened to this account (status and role changes, which
  // are logged with the user's id as target) or to content they wrote.
  // Report actions are logged against the reported content or profile, so
  // they are covered by the same conditions.
  const ownershipClause = `(
    (l.target_type IN ('user','role') AND l.target_id=?)
    OR (l.target_type='question' AND l.target_id IN
      (SELECT question_id FROM questions WHERE user_id=?))
    OR (l.target_type='answer' AND l.target_id IN
      (SELECT answer_id FROM answers WHERE user_id=?))
  )`;
  const ownershipParams = [parsedId, parsedId, parsedId];
  const clauses = [ownershipClause];
  const params = [...ownershipParams];

  if (historyFilter === "account") {
    clauses.push("l.target_type IN ('user','role')");
  } else if (historyFilter === "role") {
    clauses.push("l.action_type='role_changed'");
  } else if (historyFilter === "suspension") {
    clauses.push("l.action_type='account_suspended'");
  } else if (historyFilter === "ban") {
    clauses.push("l.action_type='account_banned'");
  } else if (historyFilter === "restoration") {
    clauses.push(
      "(l.action_type='account_active' OR l.action_type='question_visible' OR l.action_type='answer_visible')",
    );
  } else if (historyFilter === "report") {
    clauses.push("l.action_type LIKE 'report_%'");
  } else if (historyFilter === "content") {
    clauses.push("l.target_type IN ('question','answer')");
  }

  const where = `WHERE ${clauses.join(" AND ")}`;
  let moderationHistory = [];
  let moderationMeta = buildPaginationMeta({
    page: 1,
    limit: 10,
    totalItems: 0,
  });
  try {
    const paged = await paginate({
      page: historyPage,
      limit: historyLimit,
      countRows: async () => {
        const rows = await safeExecute(
          `SELECT COUNT(*) AS total FROM moderation_audit_logs l ${where}`,
          params,
        );
        return Number(rows?.[0]?.total || 0);
      },
      fetchPage: async (limit, offset) =>
        safeExecute(
          `SELECT l.log_id, l.actor_id, l.target_type, l.target_id,
                  l.action_type, l.note, l.metadata, l.created_at,
                  actor.first_name AS actor_first_name,
                  actor.last_name AS actor_last_name,
                  actor.role AS actor_role
           FROM moderation_audit_logs l
           JOIN users actor ON actor.user_id=l.actor_id
           ${where}
           ORDER BY l.created_at DESC, l.log_id DESC
           LIMIT ? OFFSET ?`,
          [...params, limit, offset],
        ),
    });
    moderationHistory = paged.rows;
    moderationMeta = paged.meta;
  } catch (error) {
    if (!isMissingModerationSchema(error)) throw error;
  }

  let reportHistory = [];
  let reportMeta = buildPaginationMeta({
    page: 1,
    limit: 10,
    totalItems: 0,
  });
  try {
    const reportWhere = `(r.target_type='user' AND r.target_id=?)
      OR (r.target_type='question' AND r.target_id IN
        (SELECT question_id FROM questions WHERE user_id=?))
      OR (r.target_type='answer' AND r.target_id IN
        (SELECT answer_id FROM answers WHERE user_id=?))`;
    const reportParams = [parsedId, parsedId, parsedId];
    const pagedReports = await paginate({
      page: reportPage,
      limit: reportLimit,
      countRows: async () => {
        const rows = await safeExecute(
          `SELECT COUNT(*) AS total FROM reports r WHERE ${reportWhere}`,
          reportParams,
        );
        return Number(rows?.[0]?.total || 0);
      },
      fetchPage: async (limit, offset) =>
        safeExecute(
          `SELECT r.report_id, r.target_type, r.target_id, r.reason,
                  r.description, r.status, r.resolution_action, r.resolution_note,
                  r.resolved_at, r.created_at,
                  resolver.first_name AS resolver_first_name,
                  resolver.last_name AS resolver_last_name
           FROM reports r
           LEFT JOIN users resolver ON resolver.user_id=r.resolved_by
           WHERE ${reportWhere}
           ORDER BY r.created_at DESC, r.report_id DESC
           LIMIT ? OFFSET ?`,
          [...reportParams, limit, offset],
        ),
    });
    reportHistory = pagedReports.rows;
    reportMeta = pagedReports.meta;
  } catch (error) {
    if (!isMissingModerationSchema(error)) throw error;
  }

  return {
    profile: users[0],
    questions,
    answers,
    questionTotal,
    answerTotal,
    contentLimit: USER_DETAIL_CONTENT_LIMIT,
    moderationHistory,
    moderationMeta,
    reportHistory,
    reportMeta,
  };
};
