import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  Users,
  MessageSquare,
  Library,
  Search,
  Activity,
  AlertTriangle,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import Pagination from "../../components/Pagination/Pagination.jsx";
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from "../../lib/pagination.js";
import { adminService } from "../../services/admin/admin.service.js";
import {
  ACTION_OPTIONS,
  accountStatusLabel,
  actionLabel,
  canActOnAccount,
  contentStatusLabel,
  formatMetadata,
  isAccountAdministration,
  isPublicContent,
  isStaleClaim,
  reportAccess as reportAccessFor,
} from "./adminHelpers.js";
import styles from "./Admin.module.css";

const TABS = [
  { id: "users", label: "Users", icon: Users },
  { id: "questions", label: "Questions", icon: MessageSquare },
  { id: "answers", label: "Answers", icon: Activity },
  { id: "documents", label: "Documents", icon: Library },
  { id: "reports", label: "Reports", icon: AlertTriangle },
  { id: "audit", label: "Audit logs", icon: ShieldCheck },
];

const NO_ROWS = [];

// A user's detail always opens on the first page of every history list.
const USER_DETAIL_DEFAULTS = {
  filter: "all",
  page: 1,
  limit: DEFAULT_PAGE_SIZE,
  reportPage: 1,
  reportLimit: DEFAULT_PAGE_SIZE,
};

const fullName = (first, last) => `${first || ""} ${last || ""}`.trim();

// Each tab reads one page at a time from the server, which also does the
// searching, so a search covers every record and not just the page on screen.
const PAGED_TABS = {
  users: (params) => adminService.getUsers(params),
  questions: (params) => adminService.getQuestions(params),
  answers: (params) => adminService.getAnswers(params),
  // Every user's documents (the library API lists only your own).
  documents: (params) => adminService.getDocuments(params),
  reports: (params) => adminService.getReports(params),
  audit: (params) => adminService.getAuditLogs(params),
};

export default function Admin() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === "admin";
  const isModerator = user?.role === "moderator";
  const permittedTabs = TABS.filter(
    (tab) =>
      isAdmin || ["questions", "answers", "reports", "audit"].includes(tab.id),
  );
  const [overview, setOverview] = useState(null);
  const [activeTab, setActiveTab] = useState(isModerator ? "reports" : "users");
  // `searchInput` is what is typed; `search` is what is applied after a pause.
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [paging, setPaging] = useState({
    page: 1,
    limit: DEFAULT_PAGE_SIZE,
  });
  const [reloadToken, setReloadToken] = useState(0);
  const [result, setResult] = useState({
    key: null,
    rows: [],
    meta: null,
    error: "",
  });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  // "open" lists pending reports and reports someone is reviewing.
  const [reportStatus, setReportStatus] = useState("open");
  const [reportType, setReportType] = useState("all");
  const [selectedReport, setSelectedReport] = useState(null);
  const [userRole, setUserRole] = useState("all");
  const [userStatus, setUserStatus] = useState("all");
  const [selectedUser, setSelectedUser] = useState(null);
  const [historyFilter, setHistoryFilter] = useState("all");
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLimit, setHistoryLimit] = useState(DEFAULT_PAGE_SIZE);
  const [reportHistoryPage, setReportHistoryPage] = useState(1);
  const [reportHistoryLimit, setReportHistoryLimit] =
    useState(DEFAULT_PAGE_SIZE);
  const [auditAction, setAuditAction] = useState("all");
  const [auditTarget, setAuditTarget] = useState("all");
  // "all", "me" or a staff member's user id.
  const [auditActor, setAuditActor] = useState("all");
  // Administrators and moderators, for the audit actor filter (admins only).
  const [staff, setStaff] = useState([]);
  // Moderation status filter of the Questions and Answers tabs.
  const [contentStatus, setContentStatus] = useState("all");
  // Only the newest user-detail request may update the screen, so a slow
  // answer for an earlier user (or page) never replaces a newer one.
  const userRequestId = useRef(0);

  // Loading is derived: the rows on screen belong to another view until the
  // request for this tab, page and search has answered.
  const viewKey = `${activeTab}|${paging.page}|${paging.limit}|${search}|${reportStatus}|${reportType}|${userRole}|${userStatus}|${auditAction}|${auditTarget}|${auditActor}|${contentStatus}`;
  const loading = result.key !== viewKey;
  const rows = loading ? NO_ROWS : result.rows;
  const meta = loading ? null : result.meta;
  const loadError = loading ? "" : result.error;

  // The open report dialog shows the freshest copy of its report: the row
  // from the latest list when it is there, otherwise the copy kept on open.
  // Claim and release patch both copies, so they always agree.
  const listedReport =
    selectedReport && activeTab === "reports"
      ? rows.find((row) => row.report_id === selectedReport.report_id)
      : undefined;
  const currentReport = listedReport || selectedReport;

  const loadOverview = async () => {
    if (!isAdmin && !isModerator) return;
    try {
      setOverview(await adminService.getOverview());
    } catch (err) {
      setError(err.message || "Unable to load administration data.");
    }
  };

  // Reads the overview counts and the open list again (after a change).
  const refresh = () => {
    loadOverview();
    setReloadToken((token) => token + 1);
  };

  useEffect(() => {
    if (!isAdmin && !isModerator) return undefined;
    let mounted = true;
    adminService
      .getOverview()
      .then((data) => {
        if (mounted) setOverview(data);
      })
      .catch((err) => {
        if (mounted)
          setError(err.message || "Unable to load administration data.");
      });
    return () => {
      mounted = false;
    };
  }, [isAdmin, isModerator]);

  // Apply the typed search shortly after typing stops, starting at page 1.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const term = searchInput.trim();
      setSearch((current) => (current === term ? current : term));
      setPaging((current) =>
        current.page === 1 ? current : { ...current, page: 1 },
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let current = true;

    (async () => {
      try {
        const isContentTab =
          activeTab === "questions" || activeTab === "answers";
        const loaded = await PAGED_TABS[activeTab]({
          page: paging.page,
          limit: paging.limit,
          ...(search ? { search } : {}),
          ...(activeTab === "reports" && reportStatus !== "all"
            ? { status: reportStatus }
            : {}),
          ...(activeTab === "reports" && reportType !== "all"
            ? { targetType: reportType }
            : {}),
          ...(activeTab === "users" && userRole !== "all"
            ? { role: userRole }
            : {}),
          ...(activeTab === "users" && userStatus !== "all"
            ? { status: userStatus }
            : {}),
          ...(isContentTab && contentStatus !== "all"
            ? { status: contentStatus }
            : {}),
          ...(activeTab === "audit" && auditAction !== "all"
            ? { actionType: auditAction }
            : {}),
          ...(activeTab === "audit" && auditTarget !== "all"
            ? { targetType: auditTarget }
            : {}),
          ...(activeTab === "audit" && auditActor !== "all"
            ? { actorId: auditActor === "me" ? user?.id : auditActor }
            : {}),
        });
        if (!current) return;
        setResult({
          key: viewKey,
          rows: loaded.data,
          meta: loaded.meta,
          error: "",
        });
        // The server moves a page past the end to the last page.
        const serverPage = loaded.meta?.currentPage;
        if (Number.isInteger(serverPage) && serverPage !== paging.page) {
          setPaging((existing) => ({ ...existing, page: serverPage }));
        }
      } catch (err) {
        if (current) {
          setResult({
            key: viewKey,
            rows: [],
            meta: null,
            error: err.message || `Unable to load ${activeTab}.`,
          });
        }
      }
    })();

    return () => {
      current = false;
    };
  }, [
    activeTab,
    paging,
    search,
    reloadToken,
    viewKey,
    reportStatus,
    reportType,
    userRole,
    userStatus,
    auditAction,
    auditTarget,
    auditActor,
    contentStatus,
    user?.id,
  ]);

  // The audit actor filter lists administrators and moderators by name.
  useEffect(() => {
    if (!isAdmin || activeTab !== "audit" || staff.length) return undefined;
    let current = true;
    Promise.all([
      adminService.getUsers({ role: "admin", limit: 50 }),
      adminService.getUsers({ role: "moderator", limit: 50 }),
    ])
      .then(([admins, moderators]) => {
        if (current) setStaff([...admins.data, ...moderators.data]);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [isAdmin, activeTab, staff.length]);

  // Opens a tab; `filters` (used by the overview shortcuts) sets that tab's
  // filters, which otherwise keep their current values.
  const openTab = (tab, filters = {}) => {
    setError("");
    setActiveTab(tab);
    setSearchInput("");
    setSearch("");
    if ("userRole" in filters) setUserRole(filters.userRole);
    if ("userStatus" in filters) setUserStatus(filters.userStatus);
    if ("reportStatus" in filters) setReportStatus(filters.reportStatus);
    if ("reportType" in filters) setReportType(filters.reportType);
    if ("contentStatus" in filters) setContentStatus(filters.contentStatus);
    if ("auditAction" in filters) setAuditAction(filters.auditAction);
    setPaging((current) => ({ page: 1, limit: current.limit }));
  };

  // Opens one report from the overview: its full row is read by id, so the
  // dialog has everything even when the list's filters would hide it.
  const openReportById = async (reportId) => {
    try {
      setError("");
      const { data } = await adminService.getReports({ reportId });
      openTab("reports", { reportStatus: "all", reportType: "all" });
      if (data[0]) setSelectedReport(data[0]);
    } catch (err) {
      setError(err.message || "Unable to open this report.");
    }
  };

  const changeRole = async (row, role) => {
    const userId = row.user_id;
    if (
      !window.confirm(
        `Change ${fullName(row.first_name, row.last_name) || "this user"}'s role from ${row.role} to ${role}?`,
      )
    )
      return;
    try {
      setBusy(`role-${userId}`);
      setError("");
      await adminService.updateUserRole(userId, role);
      setResult((existing) => ({
        ...existing,
        rows: existing.rows.map((row) =>
          row.user_id === userId ? { ...row, role } : row,
        ),
      }));
      refresh();
    } catch (err) {
      setError(err.message || "Unable to update user role.");
    } finally {
      setBusy("");
    }
  };

  const changeAccountState = async (row, state) => {
    let suspensionDays;
    let reason;
    if (state === "suspended") {
      const daysInput = window.prompt(
        "Suspension duration in days (1–365):",
        "7",
      );
      if (daysInput === null) return;
      suspensionDays = Number(daysInput);
      if (
        !Number.isInteger(suspensionDays) ||
        suspensionDays < 1 ||
        suspensionDays > 365
      ) {
        setError("Suspension days must be between 1 and 365.");
        return;
      }
      reason = window.prompt("Suspension reason:");
      if (!reason?.trim()) {
        setError("Suspension reason is required.");
        return;
      }
    } else if (state === "banned") {
      reason = window.prompt("Ban reason:");
      if (!reason?.trim()) {
        setError("Ban reason is required.");
        return;
      }
    } else if (state === "active") {
      // The reason is kept in the audit log with the restoration.
      reason = window.prompt(
        "Reason for restoring this account:",
        "Account restored by administrator",
      );
      if (reason === null) return;
    }
    try {
      setBusy(`account-${row.user_id}-${state}`);
      setError("");
      await adminService.updateUserAccountState(row.user_id, {
        state,
        suspensionDays: state === "suspended" ? suspensionDays : undefined,
        reason: reason?.trim() || undefined,
      });
      refresh();
      // The profile dialog shows the new state and history entry at once.
      if (selectedUser?.profile.user_id === row.user_id)
        openUser(row.user_id, {
          filter: historyFilter,
          page: 1,
          limit: historyLimit,
        });
    } catch (err) {
      setError(err.message || "Unable to update account state.");
    } finally {
      setBusy("");
    }
  };

  // The moderator's own reason is what the audit log keeps.
  const askReason = (question) => {
    const reason = window.prompt(question);
    if (reason === null) return null;
    if (!reason.trim()) {
      setError("A reason is required.");
      return null;
    }
    return reason.trim();
  };

  const MODERATION_QUESTIONS = {
    visible: "Reason for restoring this",
    hidden: "Reason for hiding this",
    deleted: "Reason for removing this",
  };

  const moderateQuestion = async (questionId, action) => {
    setError("");
    const note = askReason(`${MODERATION_QUESTIONS[action]} question:`);
    if (!note) return;
    try {
      setBusy(`question-${questionId}-${action}`);
      await adminService.moderateQuestion(questionId, { action, note });
      refresh();
    } catch (err) {
      setError(err.message || "Unable to moderate question.");
    } finally {
      setBusy("");
    }
  };

  const moderateAnswer = async (answerId, action) => {
    setError("");
    const note = askReason(`${MODERATION_QUESTIONS[action]} answer:`);
    if (!note) return;
    try {
      setBusy(`answer-${answerId}-${action}`);
      await adminService.moderateAnswer(answerId, { action, note });
      refresh();
    } catch (err) {
      setError(err.message || "Unable to moderate answer.");
    } finally {
      setBusy("");
    }
  };

  // A row's main area opens its page only when that page will show it;
  // hidden or removed content would open a "not found" page.
  const renderRecordMain = (path, children, hint = "Not publicly viewable") =>
    path ? (
      <div
        className={styles.recordMain}
        role="button"
        tabIndex={0}
        onClick={() => navigate(path)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            navigate(path);
          }
        }}
      >
        {children}
      </div>
    ) : (
      <div className={styles.recordMain}>
        {children}
        <small className={styles.notPublic}>{hint}</small>
      </div>
    );

  // Visible / Hide / Remove, with the button for the current state disabled.
  const renderModerationButtons = (status, busyPrefix, onAction) =>
    [
      ["visible", "Visible", styles.smallButton],
      ["hidden", "Hide", styles.smallButton],
      ["deleted", "Remove", `${styles.smallButton} ${styles.danger}`],
    ].map(([action, label, className]) => (
      <button
        key={action}
        type="button"
        className={className}
        disabled={status === action || busy === `${busyPrefix}-${action}`}
        title={status === action ? `Already ${contentStatusLabel(action).toLowerCase()}` : undefined}
        onClick={() => onAction(action)}
      >
        {label}
      </button>
    ));

  // Who may do what with a report (same rules as the server; see adminHelpers).
  const reportAccess = (report) =>
    reportAccessFor(report, { userId: user?.id, isAdmin });

  // An administrator reviewing a report they filed confirms it first (the
  // server records it); moderators cannot.
  const confirmOwnReport = (report) =>
    !reportAccess(report).ownReport ||
    window.confirm("You filed this report. Review it yourself anyway?");

  const reviewerName = (report) =>
    Number(report.under_review_by) === Number(user?.id)
      ? "you"
      : fullName(
          report.under_reviewer_first_name,
          report.under_reviewer_last_name,
        ) || "another moderator";

  // Applies a claim or release to the listed row and to the open dialog's copy.
  const patchReport = (reportId, changes) => {
    setResult((existing) => ({
      ...existing,
      rows: existing.rows.map((row) =>
        row.report_id === reportId ? { ...row, ...changes } : row,
      ),
    }));
    setSelectedReport((existing) =>
      existing?.report_id === reportId ? { ...existing, ...changes } : existing,
    );
  };

  const claimReport = async (report) => {
    if (!confirmOwnReport(report)) return;
    try {
      setBusy(`report-${report.report_id}-claim`);
      setError("");
      const data = await adminService.reviewReport(report.report_id, {
        status: "under_review",
        action: "none",
      });
      patchReport(report.report_id, {
        status: "under_review",
        under_review_at: new Date().toISOString(),
        under_review_by: data?.underReviewBy ?? user?.id,
        under_reviewer_first_name: data?.underReviewerFirstName ?? null,
        under_reviewer_last_name: data?.underReviewerLastName ?? null,
      });
      refresh();
    } catch (err) {
      setError(err.message || "Unable to start reviewing this report.");
      refresh();
    } finally {
      setBusy("");
    }
  };

  const releaseReport = async (report) => {
    const { claimedByMe } = reportAccess(report);
    let note;
    if (!claimedByMe) {
      // Releasing someone else's claim is an override: say why.
      if (
        !window.confirm(
          `This report is being reviewed by ${reviewerName(report)}. Release their claim?`,
        )
      )
        return;
      setError("");
      note = askReason("Reason for releasing their claim:");
      if (!note) return;
    }
    try {
      setBusy(`report-${report.report_id}-release`);
      setError("");
      await adminService.releaseReport(report.report_id, note ? { note } : {});
      patchReport(report.report_id, {
        status: "pending",
        under_review_by: null,
        under_review_at: null,
        under_reviewer_first_name: null,
        under_reviewer_last_name: null,
      });
      refresh();
    } catch (err) {
      setError(err.message || "Unable to release this report.");
      refresh();
    } finally {
      setBusy("");
    }
  };

  const reviewReport = async (report, status, action = "none") => {
    const access = reportAccess(report);
    if (
      access.claimedByOther &&
      !window.confirm(
        `This report is being reviewed by ${reviewerName(report)}. Override their claim and decide it now?`,
      )
    )
      return false;
    // Already confirmed when the administrator started the review.
    if (!access.claimedByMe && !confirmOwnReport(report)) return false;
    setError("");
    let suspensionDays;
    let note;
    if (action === "suspend") {
      const daysInput = window.prompt(
        "Suspension duration in days (1–365):",
        "7",
      );
      if (daysInput === null) return false;
      suspensionDays = Number(daysInput);
      if (
        !Number.isInteger(suspensionDays) ||
        suspensionDays < 1 ||
        suspensionDays > 365
      ) {
        setError("Suspension days must be between 1 and 365.");
        return false;
      }
      note = window.prompt("Suspension reason:");
      if (!note?.trim()) {
        setError("Suspension reason is required.");
        return false;
      }
    } else {
      // The reviewer's own reason; for a ban it is also the stored ban reason.
      note = askReason(
        {
          none: "Why is this report being dismissed?",
          hide: "Reason for hiding this content:",
          delete: "Reason for removing this content:",
          ban: "Ban reason:",
        }[action],
      );
      if (!note) return false;
    }
    try {
      setBusy(`report-${report.report_id}-${status}-${action}`);
      setError("");
      await adminService.reviewReport(report.report_id, {
        status,
        action,
        suspensionDays: action === "suspend" ? suspensionDays : undefined,
        note,
      });
      refresh();
      return true;
    } catch (err) {
      setError(err.message || "Unable to review report.");
      return false;
    } finally {
      setBusy("");
    }
  };

  const openUser = async (
    userId,
    {
      filter = historyFilter,
      page = historyPage,
      limit = historyLimit,
      reportPage = reportHistoryPage,
      reportLimit = reportHistoryLimit,
    } = {},
  ) => {
    const requestId = ++userRequestId.current;
    try {
      setBusy(`user-${userId}`);
      setError("");
      const data = await adminService.getUserDetail(userId, {
        historyPage: page,
        historyLimit: limit,
        historyFilter: filter,
        reportPage,
        reportLimit,
      });
      if (requestId !== userRequestId.current) return;
      if (!data) {
        setError("Unable to load user details.");
        return;
      }
      setHistoryFilter(filter);
      setHistoryPage(page);
      setHistoryLimit(limit);
      setReportHistoryPage(reportPage);
      setReportHistoryLimit(reportLimit);
      setSelectedUser(data);
    } catch (err) {
      if (requestId === userRequestId.current)
        setError(err.message || "Unable to load user details.");
    } finally {
      if (requestId === userRequestId.current) setBusy("");
    }
  };

  const deleteQuestion = async (questionId) => {
    if (
      !window.confirm(
        "Permanently delete this question? This cannot be undone.",
      )
    )
      return;
    const confirmation = window.prompt("Type PERMANENTLY DELETE to confirm:");
    if (confirmation !== "PERMANENTLY DELETE") {
      setError("Permanent deletion was cancelled.");
      return;
    }
    const note = window.prompt("Reason for permanent deletion:");
    if (!note?.trim()) {
      setError("Permanent deletion reason is required.");
      return;
    }
    try {
      setBusy(`question-delete-${questionId}`);
      setError("");
      await adminService.deleteQuestion(questionId, {
        confirmation,
        note: note.trim(),
      });
      refresh();
    } catch (err) {
      setError(err.message || "Unable to permanently delete question.");
    } finally {
      setBusy("");
    }
  };

  const deleteAnswer = async (answerId) => {
    if (
      !window.confirm("Permanently delete this answer? This cannot be undone.")
    )
      return;
    const confirmation = window.prompt("Type PERMANENTLY DELETE to confirm:");
    if (confirmation !== "PERMANENTLY DELETE") {
      setError("Permanent deletion was cancelled.");
      return;
    }
    const note = window.prompt("Reason for permanent deletion:");
    if (!note?.trim()) {
      setError("Permanent deletion reason is required.");
      return;
    }
    try {
      setBusy(`answer-delete-${answerId}`);
      setError("");
      await adminService.deleteAnswer(answerId, {
        confirmation,
        note: note.trim(),
      });
      refresh();
    } catch (err) {
      setError(err.message || "Unable to permanently delete answer.");
    } finally {
      setBusy("");
    }
  };

  const counts = overview?.counts || {};

  // The buttons for one report, shared by the list and the report dialog so
  // both follow the same rules. A decision closes the dialog when it
  // succeeds; starting or releasing a review keeps it open.
  const renderReportActions = (report, { inDialog = false } = {}) => {
    const access = reportAccess(report);
    if (!access.canClaim && !access.canDecide && !access.canRelease)
      return null;
    const isBusy = (suffix) => busy === `report-${report.report_id}-${suffix}`;
    const decide = async (status, action) => {
      if ((await reviewReport(report, status, action)) && inDialog)
        setSelectedReport(null);
    };
    const contentReport = report.target_type !== "user";
    // Moderators may suspend or ban regular users only (as on the server).
    const accountActions =
      report.target_type === "user" &&
      canActOnAccount(report.target_role, { isAdmin });
    return (
      <div className={inDialog ? styles.modalActions : styles.actions}>
        {access.canClaim && (
          <button
            type="button"
            className={styles.smallButton}
            disabled={isBusy("claim")}
            onClick={() => claimReport(report)}
          >
            Start review
          </button>
        )}
        {access.canRelease && (
          <button
            type="button"
            className={styles.smallButton}
            disabled={isBusy("release")}
            onClick={() => releaseReport(report)}
          >
            {access.claimedByMe ? "Release review" : "Release claim"}
          </button>
        )}
        {access.canDecide && (
          <>
            <button
              type="button"
              className={styles.smallButton}
              disabled={isBusy("dismissed-none")}
              onClick={() => decide("dismissed", "none")}
            >
              {inDialog ? "Dismiss report" : "Dismiss"}
            </button>
            {contentReport && (
              <button
                type="button"
                className={styles.smallButton}
                disabled={isBusy("resolved-hide")}
                onClick={() => decide("resolved", "hide")}
              >
                {inDialog ? "Hide content" : "Hide"}
              </button>
            )}
            {contentReport && (
              <button
                type="button"
                className={`${styles.smallButton} ${styles.danger}`}
                disabled={isBusy("resolved-delete")}
                onClick={() => decide("resolved", "delete")}
              >
                {inDialog ? "Remove content" : "Remove"}
              </button>
            )}
            {accountActions && (
              <button
                type="button"
                className={styles.smallButton}
                disabled={isBusy("resolved-suspend")}
                onClick={() => decide("resolved", "suspend")}
              >
                Suspend
              </button>
            )}
            {accountActions && (
              <button
                type="button"
                className={`${styles.smallButton} ${styles.danger}`}
                disabled={isBusy("resolved-ban")}
                onClick={() => decide("resolved", "ban")}
              >
                {inDialog ? "Ban user" : "Ban"}
              </button>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>
            {isAdmin ? "Administration" : "Moderation"}
          </span>
          <h1>{isAdmin ? "Forum Control Center" : "Moderator Workspace"}</h1>
        </div>
      </header>

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      {(isAdmin || isModerator) && (
        <section className={styles.metrics} aria-label="Platform statistics">
          {isAdmin && (
            <>
              <button
                type="button"
                className={styles.metric}
                onClick={() =>
                  openTab("users", { userRole: "all", userStatus: "all" })
                }
              >
                <Users size={20} />
                <span>Users</span>
                <strong>{overview ? (counts.userCount ?? 0) : "—"}</strong>
              </button>
              <button
                type="button"
                className={styles.metric}
                onClick={() =>
                  openTab("users", { userRole: "all", userStatus: "active" })
                }
              >
                <Activity size={20} />
                <span>Active users</span>
                <strong>
                  {overview ? (counts.activeUserCount ?? 0) : "—"}
                </strong>
              </button>
              <button
                type="button"
                className={styles.metric}
                onClick={() =>
                  openTab("users", { userRole: "all", userStatus: "suspended" })
                }
              >
                <Activity size={20} />
                <span>Suspended</span>
                <strong>
                  {overview ? (counts.suspendedUserCount ?? 0) : "—"}
                </strong>
              </button>
              <button
                type="button"
                className={styles.metric}
                onClick={() =>
                  openTab("users", { userRole: "all", userStatus: "banned" })
                }
              >
                <Activity size={20} />
                <span>Banned</span>
                <strong>
                  {overview ? (counts.bannedUserCount ?? 0) : "—"}
                </strong>
              </button>
              <button
                type="button"
                className={styles.metric}
                onClick={() =>
                  openTab("users", { userRole: "moderator", userStatus: "all" })
                }
              >
                <ShieldCheck size={20} />
                <span>Moderators</span>
                <strong>{overview ? (counts.moderatorCount ?? 0) : "—"}</strong>
              </button>
              <button
                type="button"
                className={styles.metric}
                onClick={() => openTab("documents")}
              >
                <Library size={20} />
                <span>Documents</span>
                <strong>{overview ? (counts.documentCount ?? 0) : "—"}</strong>
              </button>
            </>
          )}
          <button
            type="button"
            className={styles.metric}
            onClick={() => openTab("questions", { contentStatus: "all" })}
          >
            <MessageSquare size={20} />
            <span>Questions</span>
            <strong>{overview ? (counts.questionCount ?? 0) : "—"}</strong>
          </button>
          <button
            type="button"
            className={styles.metric}
            onClick={() => openTab("answers", { contentStatus: "all" })}
          >
            <MessageSquare size={20} />
            <span>Answers</span>
            <strong>{overview ? (counts.answerCount ?? 0) : "—"}</strong>
          </button>
          <button
            type="button"
            className={styles.metric}
            onClick={() =>
              openTab("reports", { reportStatus: "open", reportType: "all" })
            }
          >
            <AlertTriangle size={20} />
            <span>Open reports</span>
            <strong
              title={
                overview
                  ? `${counts.pendingReportCount ?? 0} pending · ${counts.underReviewReportCount ?? 0} under review`
                  : undefined
              }
            >
              {overview
                ? (counts.openReportCount ?? counts.pendingReportCount ?? 0)
                : "—"}
            </strong>
          </button>
          <button
            type="button"
            className={styles.metric}
            onClick={() =>
              openTab("reports", { reportStatus: "resolved", reportType: "all" })
            }
          >
            <AlertTriangle size={20} />
            <span>Resolved reports</span>
            <strong>
              {overview ? (counts.resolvedReportCount ?? 0) : "—"}
            </strong>
          </button>
        </section>
      )}

      {(isAdmin || isModerator) && overview && (
        <section
          className={styles.overviewSections}
          aria-label="Recent moderation overview"
        >
          <article className={styles.overviewCard}>
            <h2>Recent reports</h2>
            {overview.recentReports?.length ? (
              overview.recentReports.map((item) => (
                <button
                  type="button"
                  key={item.report_id}
                  onClick={() => openReportById(item.report_id)}
                >
                  #{item.report_id} · {item.target_type} · {item.status}
                  <small>
                    {item.reason} · {new Date(item.created_at).toLocaleString()}
                  </small>
                </button>
              ))
            ) : (
              <p>No recent reports.</p>
            )}
          </article>
          <article className={styles.overviewCard}>
            <h2>Questions with most reports</h2>
            {overview.reportedQuestions?.length ? (
              overview.reportedQuestions.map((item) => (
                <button
                  type="button"
                  key={item.question_id}
                  onClick={() => {
                    // The open reports about this question.
                    openTab("reports", {
                      reportStatus: "open",
                      reportType: "question",
                    });
                    setSearchInput(item.title || "");
                  }}
                >
                  {item.title}
                  <small>{item.report_count} open reports</small>
                </button>
              ))
            ) : (
              <p>No reported questions.</p>
            )}
          </article>
          <article className={styles.overviewCard}>
            <h2>Recent moderation actions</h2>
            {overview.recentModeration?.length ? (
              overview.recentModeration.map((item) => (
                <button
                  type="button"
                  key={item.log_id}
                  onClick={() =>
                    openTab("audit", { auditAction: item.action_type })
                  }
                >
                  {actionLabel(item.action_type)}
                  <small>
                    {item.first_name} {item.last_name} ·{" "}
                    {new Date(item.created_at).toLocaleString()}
                  </small>
                </button>
              ))
            ) : (
              <p>No moderation activity.</p>
            )}
          </article>
          {isAdmin && (
            <>
              <article className={styles.overviewCard}>
                <h2>Recent users</h2>
                {overview.recentUsers?.length ? (
                  overview.recentUsers.map((item) => (
                    <button
                      type="button"
                      key={item.user_id}
                      onClick={() =>
                        openUser(item.user_id, USER_DETAIL_DEFAULTS)
                      }
                    >
                      {item.first_name} {item.last_name}
                      <small>
                        {item.email} · {item.role}
                      </small>
                    </button>
                  ))
                ) : (
                  <p>No recent users.</p>
                )}
              </article>
              <article className={styles.overviewCard}>
                <h2>Latest suspensions</h2>
                {overview.latestSuspensions?.length ? (
                  overview.latestSuspensions.map((item) => (
                    <button
                      type="button"
                      key={item.user_id}
                      onClick={() =>
                        openUser(item.user_id, USER_DETAIL_DEFAULTS)
                      }
                    >
                      {item.first_name} {item.last_name}
                      <small>
                        Until{" "}
                        {item.suspended_until
                          ? new Date(item.suspended_until).toLocaleString()
                          : "indefinite"}
                      </small>
                    </button>
                  ))
                ) : (
                  <p>No active suspensions.</p>
                )}
              </article>
            </>
          )}
        </section>
      )}

      <nav className={styles.tabs} aria-label="Admin sections">
        {permittedTabs.map((tab) => (
          <button
            type="button"
            key={tab.id}
            className={`${styles.tab} ${activeTab === tab.id ? styles.tabActive : ""}`}
            onClick={() => openTab(tab.id)}
          >
            <tab.icon size={17} /> {tab.label}
          </button>
        ))}
      </nav>

      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <h2>{permittedTabs.find((tab) => tab.id === activeTab)?.label}</h2>
          {activeTab === "reports" ? (
            <div className={styles.reportControls}>
              <label className={styles.search}>
                <Search size={17} />
                <span className={styles.srOnly}>Search reports</span>
                <input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Search reports"
                />
              </label>
              <div className={styles.reportFilters}>
                <label>
                  <span className={styles.srOnly}>Report status</span>
                  <select
                    value={reportStatus}
                    onChange={(event) => {
                      setReportStatus(event.target.value);
                      setPaging((current) => ({ ...current, page: 1 }));
                    }}
                  >
                    <option value="open">Open (pending + under review)</option>
                    <option value="all">All statuses</option>
                    <option value="pending">Pending</option>
                    <option value="under_review">Under review</option>
                    <option value="resolved">Resolved</option>
                    <option value="dismissed">Dismissed</option>
                  </select>
                </label>
                <label>
                  <span className={styles.srOnly}>Report type</span>
                  <select
                    value={reportType}
                    onChange={(event) => {
                      setReportType(event.target.value);
                      setPaging((current) => ({ ...current, page: 1 }));
                    }}
                  >
                    <option value="all">All types</option>
                    <option value="question">Questions</option>
                    <option value="answer">Answers</option>
                    <option value="user">Profiles</option>
                  </select>
                </label>
              </div>
            </div>
          ) : activeTab === "users" ? (
            <div className={styles.reportControls}>
              <label className={styles.search}>
                <Search size={17} />
                <span className={styles.srOnly}>Search users</span>
                <input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Search name or email"
                />
              </label>
              <div className={styles.reportFilters}>
                <label>
                  <span className={styles.srOnly}>Role</span>
                  <select
                    value={userRole}
                    onChange={(event) => {
                      setUserRole(event.target.value);
                      setPaging((current) => ({ ...current, page: 1 }));
                    }}
                  >
                    <option value="all">All roles</option>
                    <option value="user">User</option>
                    <option value="moderator">Moderator</option>
                    <option value="admin">Admin</option>
                  </select>
                </label>
                <label>
                  <span className={styles.srOnly}>Account status</span>
                  <select
                    value={userStatus}
                    onChange={(event) => {
                      setUserStatus(event.target.value);
                      setPaging((current) => ({ ...current, page: 1 }));
                    }}
                  >
                    <option value="all">All statuses</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="banned">Banned</option>
                  </select>
                </label>
              </div>
            </div>
          ) : activeTab === "audit" ? (
            <div className={styles.reportControls}>
              <label className={styles.search}>
                <Search size={17} />
                <span className={styles.srOnly}>Search audits</span>
                <input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Search audits"
                />
              </label>
              <div className={styles.reportFilters}>
                <label>
                  <span className={styles.srOnly}>Action</span>
                  <select
                    value={auditAction}
                    onChange={(event) => {
                      setAuditAction(event.target.value);
                      setPaging((current) => ({ ...current, page: 1 }));
                    }}
                  >
                    <option value="all">All actions</option>
                    {/* Account administration is for administrators only. */}
                    {ACTION_OPTIONS.filter(
                      ([value]) => isAdmin || !isAccountAdministration(value),
                    ).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className={styles.srOnly}>Target</span>
                  <select
                    value={auditTarget}
                    onChange={(event) => {
                      setAuditTarget(event.target.value);
                      setPaging((current) => ({ ...current, page: 1 }));
                    }}
                  >
                    <option value="all">All targets</option>
                    <option value="user">Users</option>
                    <option value="question">Questions</option>
                    <option value="answer">Answers</option>
                    {isAdmin && <option value="role">Roles</option>}
                  </select>
                </label>
                <label>
                  <span className={styles.srOnly}>Actor</span>
                  <select
                    value={auditActor}
                    onChange={(event) => {
                      setAuditActor(event.target.value);
                      setPaging((current) => ({ ...current, page: 1 }));
                    }}
                  >
                    <option value="all">All actors</option>
                    <option value="me">My actions</option>
                    {staff
                      .filter((member) => member.user_id !== user?.id)
                      .map((member) => (
                        <option key={member.user_id} value={member.user_id}>
                          {fullName(member.first_name, member.last_name)} ({member.role})
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            </div>
          ) : (
            <div className={styles.reportControls}>
              <label className={styles.search}>
                <Search size={17} />
                <span className={styles.srOnly}>Search</span>
                <input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Search records"
                />
              </label>
              {(activeTab === "questions" || activeTab === "answers") && (
                <div className={styles.reportFilters}>
                  <label>
                    <span className={styles.srOnly}>Moderation status</span>
                    <select
                      value={contentStatus}
                      onChange={(event) => {
                        setContentStatus(event.target.value);
                        setPaging((current) => ({ ...current, page: 1 }));
                      }}
                    >
                      <option value="all">All statuses</option>
                      <option value="visible">Visible</option>
                      <option value="hidden">Hidden</option>
                      <option value="deleted">Removed</option>
                    </select>
                  </label>
                </div>
              )}
            </div>
          )}
        </div>

        {loading ? (
          <p className={styles.state} role="status">
            Loading records…
          </p>
        ) : loadError ? (
          <p className={styles.error} role="alert">
            {loadError}
          </p>
        ) : activeTab === "users" ? (
          <div className={styles.tableWrap}>
            {rows.length ? (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Account</th>
                    <th>Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.user_id}>
                      <td>
                        <button
                          type="button"
                          className={styles.textButton}
                          onClick={() =>
                            openUser(row.user_id, USER_DETAIL_DEFAULTS)
                          }
                        >
                          {row.first_name} {row.last_name}
                        </button>
                      </td>
                      <td>{row.email}</td>
                      <td>
                        <select
                          value={row.role}
                          disabled={
                            row.user_id === user.id ||
                            busy === `role-${row.user_id}`
                          }
                          onChange={(event) =>
                            changeRole(row, event.target.value)
                          }
                        >
                          <option value="user">User</option>
                          <option value="moderator">Moderator</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td>
                        <div className={styles.actions}>
                          <span
                            className={`${styles.status} ${styles[row.account_status || "active"]}`}
                          >
                            {accountStatusLabel(row)}
                          </span>
                          <button
                            type="button"
                            className={styles.smallButton}
                            disabled={
                              row.user_id === user.id ||
                              busy === `account-${row.user_id}-suspended`
                            }
                            onClick={() => changeAccountState(row, "suspended")}
                          >
                            Suspend
                          </button>
                          <button
                            type="button"
                            className={styles.smallButton}
                            disabled={
                              row.user_id === user.id ||
                              row.account_status === "banned" ||
                              busy === `account-${row.user_id}-banned`
                            }
                            onClick={() => changeAccountState(row, "banned")}
                          >
                            Ban
                          </button>
                          <button
                            type="button"
                            className={styles.smallButton}
                            disabled={
                              row.user_id === user.id ||
                              row.account_status === "active" ||
                              busy === `account-${row.user_id}-active`
                            }
                            onClick={() => changeAccountState(row, "active")}
                          >
                            Activate
                          </button>
                        </div>
                      </td>
                      <td>
                        {row.created_at
                          ? new Date(row.created_at).toLocaleDateString()
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className={styles.state}>No users match this search.</p>
            )}
          </div>
        ) : activeTab === "questions" ? (
          <div className={styles.recordList}>
            {rows.length ? (
              rows.map((row) => {
                const status = row.moderation_status || "visible";
                return (
                  <article className={styles.record} key={row.question_id}>
                    {renderRecordMain(
                      isPublicContent(row)
                        ? `/question/${encodeURIComponent(row.question_hash)}`
                        : null,
                      <>
                        <strong>{row.title}</strong>
                        <p>{row.content}</p>
                        <small>
                          {row.first_name} {row.last_name} · {row.answer_count}{" "}
                          answers ·{" "}
                          <span className={styles.contentStatus}>
                            {contentStatusLabel(status)}
                          </span>
                        </small>
                      </>,
                    )}
                    <div className={styles.actions}>
                      {renderModerationButtons(
                        status,
                        `question-${row.question_id}`,
                        (action) => moderateQuestion(row.question_id, action),
                      )}
                      {/* Permanent deletion is administrator-only on the server. */}
                      {isAdmin && (
                        <button
                          type="button"
                          className={`${styles.smallButton} ${styles.danger}`}
                          disabled={busy === `question-delete-${row.question_id}`}
                          onClick={() => deleteQuestion(row.question_id)}
                        >
                          Permanent delete
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            ) : (
              <p className={styles.state}>No questions match this search.</p>
            )}
          </div>
        ) : activeTab === "answers" ? (
          <div className={styles.recordList}>
            {rows.length ? (
              rows.map((row) => {
                const status = row.moderation_status || "visible";
                return (
                  <article className={styles.record} key={row.answer_id}>
                    {renderRecordMain(
                      isPublicContent(row)
                        ? `/question/${encodeURIComponent(row.question_hash)}`
                        : null,
                      <>
                        <small>Answer to: {row.question_title}</small>
                        <p>{row.content}</p>
                        <small>
                          {row.first_name} {row.last_name} ·{" "}
                          <span className={styles.contentStatus}>
                            {contentStatusLabel(status)}
                          </span>
                          {(row.question_moderation_status ?? "visible") !==
                            "visible" &&
                            ` · question ${contentStatusLabel(row.question_moderation_status).toLowerCase()}`}
                        </small>
                      </>,
                    )}
                    <div className={styles.actions}>
                      {renderModerationButtons(
                        status,
                        `answer-${row.answer_id}`,
                        (action) => moderateAnswer(row.answer_id, action),
                      )}
                      {/* Permanent deletion is administrator-only on the server. */}
                      {isAdmin && (
                        <button
                          type="button"
                          className={`${styles.smallButton} ${styles.danger}`}
                          disabled={busy === `answer-delete-${row.answer_id}`}
                          onClick={() => deleteAnswer(row.answer_id)}
                        >
                          Permanent delete
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            ) : (
              <p className={styles.state}>No answers match this search.</p>
            )}
          </div>
        ) : activeTab === "documents" ? (
          <div className={styles.recordList}>
            {rows.length ? (
              rows.map((row) => (
                <article className={styles.record} key={row.document_id}>
                  {/* The library opens only your own documents. */}
                  {renderRecordMain(
                    row.user_id === user?.id
                      ? `/rag-documents?document=${encodeURIComponent(row.document_id)}`
                      : null,
                    <>
                      <strong>{row.title || "Untitled document"}</strong>
                      <p>
                        Uploaded by{" "}
                        {row.user_id === user?.id
                          ? "you"
                          : fullName(row.first_name, row.last_name) ||
                            "another user"}
                      </p>
                      <small>
                        {row.status || "unknown status"} ·{" "}
                        {row.created_at
                          ? new Date(row.created_at).toLocaleString()
                          : ""}
                      </small>
                    </>,
                    "Only the owner can open this document",
                  )}
                </article>
              ))
            ) : (
              <p className={styles.state}>No documents match this search.</p>
            )}
          </div>
        ) : activeTab === "reports" ? (
          <div className={styles.recordList}>
            {rows.length ? (
              rows.map((row) => {
                const preview =
                  row.target_type === "question"
                    ? row.question_title || row.question_content
                    : row.target_type === "answer"
                      ? row.answer_content
                      : fullName(row.target_first_name, row.target_last_name);
                return (
                  <article className={styles.record} key={row.report_id}>
                    {/* Opening a report only shows it: a review starts with
                        the explicit "Start review" button. */}
                    <button
                      type="button"
                      className={styles.reportMain}
                      onClick={() => setSelectedReport(row)}
                    >
                      <span
                        className={`${styles.reportStatus} ${styles[`report_${row.status}`] || ""}`}
                      >
                        {row.status?.replace("_", " ")}
                      </span>
                      <strong>
                        {row.target_type} report #{row.report_id}
                      </strong>
                      <p>{preview || row.description || row.reason}</p>
                      <small>
                        Reporter: {row.reporter_first_name}{" "}
                        {row.reporter_last_name} · {row.reason} ·{" "}
                        {row.created_at
                          ? new Date(row.created_at).toLocaleString()
                          : ""}
                      </small>
                      {row.status === "under_review" && (
                        <small>
                          Under review by {reviewerName(row)}
                          {row.under_review_at &&
                            ` · since ${new Date(row.under_review_at).toLocaleString()}`}
                          {isStaleClaim(row) && (
                            <span className={styles.staleClaim}> (stale)</span>
                          )}
                        </small>
                      )}
                    </button>
                    {renderReportActions(row)}
                  </article>
                );
              })
            ) : (
              <p className={styles.state}>No reports match these filters.</p>
            )}
          </div>
        ) : (
          <div className={styles.auditList}>
            {rows.length ? (
              rows.map((log) => (
                <article className={styles.auditItem} key={log.log_id}>
                  <strong>{actionLabel(log.action_type)}</strong>
                  <p>{log.note || `${log.target_type} #${log.target_id}`}</p>
                  <small>
                    Actor: {log.metadata?.actorRole || "unknown"} ·{" "}
                    {log.first_name} {log.last_name} · {log.target_type} #
                    {log.target_id} ·{" "}
                    {new Date(log.created_at).toLocaleString()}
                  </small>
                  {formatMetadata(log.metadata).length > 0 && (
                    <ul className={styles.metadataList}>
                      {formatMetadata(log.metadata).map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  )}
                </article>
              ))
            ) : (
              <p className={styles.state}>No moderation activity yet.</p>
            )}
          </div>
        )}

        {meta && (
          <Pagination
            currentPage={meta.currentPage}
            totalPages={meta.totalPages}
            totalItems={meta.totalItems}
            limit={paging.limit}
            limitOptions={PAGE_SIZE_OPTIONS}
            isLoading={loading}
            onChange={(page) => setPaging((current) => ({ ...current, page }))}
            onLimitChange={(limit) => setPaging({ page: 1, limit })}
          />
        )}
      </section>

      {currentReport && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedReport(null);
          }}
        >
          <section
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label="Report details"
          >
            <header className={styles.modalHeader}>
              <div>
                <span className={styles.eyebrow}>
                  Report #{currentReport.report_id}
                </span>
                <h2>{currentReport.target_type} report</h2>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setSelectedReport(null)}
                aria-label="Close report details"
              >
                ×
              </button>
            </header>
            <div className={styles.modalBody}>
              <dl className={styles.reportDetails}>
                <div>
                  <dt>Status</dt>
                  <dd>{currentReport.status?.replace("_", " ")}</dd>
                </div>
                <div>
                  <dt>Reason</dt>
                  <dd>{currentReport.reason}</dd>
                </div>
                <div>
                  <dt>Reporter</dt>
                  <dd>
                    {currentReport.reporter_first_name}{" "}
                    {currentReport.reporter_last_name}
                  </dd>
                </div>
                {currentReport.target_type === "user" && (
                  <div>
                    <dt>Reported user</dt>
                    <dd>
                      {currentReport.target_first_name}{" "}
                      {currentReport.target_last_name}
                      {currentReport.target_email
                        ? ` · ${currentReport.target_email}`
                        : ""}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Created</dt>
                  <dd>
                    {currentReport.created_at
                      ? new Date(currentReport.created_at).toLocaleString()
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt>Reviewer</dt>
                  <dd>
                    {currentReport.resolver_first_name
                      ? `${currentReport.resolver_first_name} ${currentReport.resolver_last_name}`
                      : currentReport.status === "under_review"
                        ? `Under review by ${reviewerName(currentReport)}`
                        : "—"}
                  </dd>
                </div>
                {currentReport.resolution_action && (
                  <div>
                    <dt>Decision</dt>
                    <dd>
                      {currentReport.resolution_action}
                      {currentReport.resolved_at
                        ? ` · ${new Date(currentReport.resolved_at).toLocaleString()}`
                        : ""}
                    </dd>
                  </div>
                )}
                {currentReport.resolution_note && (
                  <div>
                    <dt>Decision note</dt>
                    <dd>{currentReport.resolution_note}</dd>
                  </div>
                )}
              </dl>
              <div className={styles.reportDescription}>
                <strong>Description</strong>
                <p>
                  {currentReport.description ||
                    "No additional description provided."}
                </p>
              </div>
              <div className={styles.reportPreview}>
                <strong>Reported content</strong>
                {currentReport.target_type === "question" && (
                  <p>
                    {currentReport.question_author_first_name
                      ? `Author: ${currentReport.question_author_first_name} ${currentReport.question_author_last_name}\n\n`
                      : ""}
                    {currentReport.question_title
                      ? `${currentReport.question_title}\n\n`
                      : ""}
                    {currentReport.question_content || "Content unavailable."}
                  </p>
                )}
                {currentReport.target_type === "answer" && (
                  <p>
                    {currentReport.answer_author_first_name
                      ? `Author: ${currentReport.answer_author_first_name} ${currentReport.answer_author_last_name}\n\n`
                      : ""}
                    {currentReport.answer_question_title
                      ? `Answer to: ${currentReport.answer_question_title}\n\n`
                      : ""}
                    {currentReport.answer_content || "Content unavailable."}
                  </p>
                )}
                {currentReport.target_type === "user" && (
                  <p>
                    {currentReport.target_first_name}{" "}
                    {currentReport.target_last_name} ·{" "}
                    {currentReport.target_role || "user"} ·{" "}
                    {currentReport.target_account_status || "active"}
                  </p>
                )}
              </div>
            </div>
            {renderReportActions(currentReport, { inDialog: true })}
          </section>
        </div>
      )}

      {selectedUser && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedUser(null);
          }}
        >
          <section
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label="User profile"
          >
            <header className={styles.modalHeader}>
              <div>
                <span className={styles.eyebrow}>
                  {selectedUser.profile.role} account
                </span>
                <h2>
                  {selectedUser.profile.first_name}{" "}
                  {selectedUser.profile.last_name}
                </h2>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setSelectedUser(null)}
                aria-label="Close user profile"
              >
                ×
              </button>
            </header>
            <div className={styles.modalBody}>
              <dl className={styles.reportDetails}>
                <div>
                  <dt>Email</dt>
                  <dd>{selectedUser.profile.email}</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>{accountStatusLabel(selectedUser.profile)}</dd>
                </div>
                <div>
                  <dt>Joined</dt>
                  <dd>
                    {new Date(selectedUser.profile.created_at).toLocaleString()}
                  </dd>
                </div>
                <div>
                  <dt>Suspended until</dt>
                  <dd>
                    {selectedUser.profile.suspended_until
                      ? new Date(
                          selectedUser.profile.suspended_until,
                        ).toLocaleString()
                      : "—"}
                  </dd>
                </div>
              </dl>
              {/* The same account actions as the users table, so a decision
                  can be made while reading the profile. */}
              <div className={styles.modalActions}>
                {[
                  ["suspended", "Suspend"],
                  ["banned", "Ban"],
                  ["active", "Activate"],
                ].map(([state, label]) => (
                  <button
                    key={state}
                    type="button"
                    className={`${styles.smallButton} ${state === "banned" ? styles.danger : ""}`}
                    disabled={
                      selectedUser.profile.user_id === user.id ||
                      (state !== "suspended" &&
                        selectedUser.profile.account_status === state) ||
                      busy === `account-${selectedUser.profile.user_id}-${state}`
                    }
                    onClick={() => changeAccountState(selectedUser.profile, state)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <h3>
                Questions (
                {selectedUser.questionTotal ?? selectedUser.questions.length})
              </h3>
              {(selectedUser.questionTotal ?? 0) >
                selectedUser.questions.length && (
                <p className={styles.state}>
                  Showing the latest {selectedUser.questions.length} of{" "}
                  {selectedUser.questionTotal} questions.
                </p>
              )}
              {selectedUser.questions.map((item) => (
                <p key={item.question_id}>
                  <strong>{item.title}</strong>{" "}
                  <span className={styles.contentStatus}>
                    {contentStatusLabel(item.moderation_status || "visible")}
                  </span>
                  <br />
                  {item.content}
                </p>
              ))}
              {!selectedUser.questions.length && <p>No questions.</p>}
              <h3>
                Answers (
                {selectedUser.answerTotal ?? selectedUser.answers.length})
              </h3>
              {(selectedUser.answerTotal ?? 0) > selectedUser.answers.length && (
                <p className={styles.state}>
                  Showing the latest {selectedUser.answers.length} of{" "}
                  {selectedUser.answerTotal} answers.
                </p>
              )}
              {selectedUser.answers.map((item) => (
                <p key={item.answer_id}>
                  <strong>{item.question_title}</strong>{" "}
                  <span className={styles.contentStatus}>
                    {contentStatusLabel(item.moderation_status || "visible")}
                  </span>
                  <br />
                  {item.content}
                </p>
              ))}
              {!selectedUser.answers.length && <p>No answers.</p>}
              <h3>Moderation and suspension history</h3>
              <label>
                History filter:{" "}
                <select
                  value={historyFilter}
                  onChange={(event) =>
                    openUser(selectedUser.profile.user_id, {
                      filter: event.target.value,
                      page: 1,
                      limit: historyLimit,
                    })
                  }
                >
                  <option value="all">All</option>
                  <option value="account">Account</option>
                  <option value="role">Role changes</option>
                  <option value="suspension">Suspensions</option>
                  <option value="ban">Bans</option>
                  <option value="restoration">Restorations</option>
                  <option value="report">Reports</option>
                  <option value="content">Content</option>
                </select>
              </label>
              {selectedUser.moderationHistory.length > 0 ? (
                <div className={styles.moderationHistory}>
                  {selectedUser.moderationHistory.map((item) => (
                    <div key={item.log_id} className={styles.moderationItem}>
                      <div className={styles.moderationMeta}>
                        <span className={styles.moderationAction}>
                          {actionLabel(item.action_type)}
                        </span>
                        <span className={styles.moderationDate}>
                          {new Date(item.created_at).toLocaleString()}
                        </span>
                      </div>
                      <div className={styles.moderationDetails}>
                        {item.note && <p>Note: {item.note}</p>}
                        {formatMetadata(item.metadata).length > 0 && (
                          <ul className={styles.metadataList}>
                            {formatMetadata(item.metadata).map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  ))}
                  <Pagination
                    currentPage={
                      selectedUser.moderationMeta?.currentPage || historyPage
                    }
                    totalPages={selectedUser.moderationMeta?.totalPages || 0}
                    totalItems={selectedUser.moderationMeta?.totalItems || 0}
                    limit={selectedUser.moderationMeta?.limit || historyLimit}
                    limitOptions={PAGE_SIZE_OPTIONS}
                    isLoading={busy === `user-${selectedUser.profile.user_id}`}
                    onChange={(page) =>
                      openUser(selectedUser.profile.user_id, {
                        filter: historyFilter,
                        page,
                        limit: historyLimit,
                      })
                    }
                    onLimitChange={(limit) =>
                      openUser(selectedUser.profile.user_id, {
                        filter: historyFilter,
                        page: 1,
                        limit,
                      })
                    }
                  />
                </div>
              ) : (
                <p>No moderation history.</p>
              )}
              <h3>
                Report history (
                {selectedUser.reportMeta?.totalItems ??
                  selectedUser.reportHistory?.length ??
                  0}
                )
              </h3>
              {selectedUser.reportHistory?.length ? (
                <>
                  {selectedUser.reportHistory.map((report) => (
                    <p key={report.report_id}>
                      <strong>{report.reason}</strong> · {report.status}
                      <br />
                      {report.description ||
                        report.resolution_note ||
                        "No details."}
                      {report.created_at && (
                        <>
                          <br />
                          {new Date(report.created_at).toLocaleString()}
                        </>
                      )}
                    </p>
                  ))}
                  <Pagination
                    currentPage={
                      selectedUser.reportMeta?.currentPage || reportHistoryPage
                    }
                    totalPages={selectedUser.reportMeta?.totalPages || 0}
                    totalItems={selectedUser.reportMeta?.totalItems || 0}
                    limit={selectedUser.reportMeta?.limit || reportHistoryLimit}
                    limitOptions={PAGE_SIZE_OPTIONS}
                    isLoading={busy === `user-${selectedUser.profile.user_id}`}
                    onChange={(page) =>
                      openUser(selectedUser.profile.user_id, {
                        filter: historyFilter,
                        page: historyPage,
                        limit: historyLimit,
                        reportPage: page,
                        reportLimit: reportHistoryLimit,
                      })
                    }
                    onLimitChange={(limit) =>
                      openUser(selectedUser.profile.user_id, {
                        filter: historyFilter,
                        page: historyPage,
                        limit: historyLimit,
                        reportPage: 1,
                        reportLimit: limit,
                      })
                    }
                  />
                </>
              ) : (
                <p>No report history.</p>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
