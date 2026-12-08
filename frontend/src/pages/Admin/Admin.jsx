import { useEffect, useMemo, useState } from "react";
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
import { ragService } from "../../services/rag/rag.service.js";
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

// Each tab reads one page at a time from the server, which also does the
// searching, so a search covers every record and not just the page on screen.
const PAGED_TABS = {
  users: (params) => adminService.getUsers(params),
  questions: (params) => adminService.getQuestions(params),
  answers: (params) => adminService.getAnswers(params),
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
  const [reportStatus, setReportStatus] = useState("pending");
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

  // Loading is derived: the rows on screen belong to another view until the
  // request for this tab, page and search has answered.
  const viewKey = `${activeTab}|${paging.page}|${paging.limit}|${search}|${reportStatus}|${reportType}|${userRole}|${userStatus}|${auditAction}|${auditTarget}`;
  const loading = result.key !== viewKey;
  const rows = loading ? NO_ROWS : result.rows;
  const meta = loading ? null : result.meta;
  const loadError = loading ? "" : result.error;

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
        let loaded;
        if (activeTab === "documents") {
          const response = await ragService.getDocuments();
          // Documents come from the RAG library API, which is not paginated.
          loaded = {
            data: Array.isArray(response?.data) ? response.data : [],
            meta: null,
          };
        } else {
          loaded = await PAGED_TABS[activeTab]({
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
            ...(activeTab === "audit" && auditAction !== "all"
              ? { actionType: auditAction }
              : {}),
            ...(activeTab === "audit" && auditTarget !== "all"
              ? { targetType: auditTarget }
              : {}),
          });
        }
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
  ]);

  const openTab = (tab) => {
    setError("");
    setActiveTab(tab);
    setSearchInput("");
    setSearch("");
    setPaging((current) => ({ page: 1, limit: current.limit }));
  };

  const changeRole = async (userId, role) => {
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
    }
    try {
      setBusy(`account-${row.user_id}-${state}`);
      setError("");
      await adminService.updateUserAccountState(row.user_id, {
        state,
        suspensionDays: state === "suspended" ? suspensionDays : undefined,
        reason:
          state === "active" ? "Account restored by administrator" : reason,
      });
      refresh();
    } catch (err) {
      setError(err.message || "Unable to update account state.");
    } finally {
      setBusy("");
    }
  };

  const moderateQuestion = async (questionId, action) => {
    try {
      setBusy(`question-${questionId}-${action}`);
      await adminService.moderateQuestion(questionId, {
        action,
        note: `Moderated from Admin page (${action})`,
      });
      refresh();
    } catch (err) {
      setError(err.message || "Unable to moderate question.");
    } finally {
      setBusy("");
    }
  };

  const moderateAnswer = async (answerId, action) => {
    try {
      setBusy(`answer-${answerId}-${action}`);
      await adminService.moderateAnswer(answerId, {
        action,
        note: `Moderated from Admin page (${action})`,
      });
      refresh();
    } catch (err) {
      setError(err.message || "Unable to moderate answer.");
    } finally {
      setBusy("");
    }
  };

  const reviewReport = async (report, status, action = "none") => {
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
      note = `Reviewed from Admin page (${action})`;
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
      setError(err.message || "Unable to load user details.");
    } finally {
      setBusy("");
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

  // The server already searched every list except documents.
  const filteredDocuments = useMemo(() => {
    const term = search.toLowerCase();
    return activeTab === "documents"
      ? rows.filter((row) =>
          `${row.title || ""} ${row.original_name || ""} ${row.status || ""}`
            .toLowerCase()
            .includes(term),
        )
      : [];
  }, [activeTab, rows, search]);

  const counts = overview?.counts || {};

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
                onClick={() => openTab("users")}
              >
                <Users size={20} />
                <span>Users</span>
                <strong>{overview ? (counts.userCount ?? 0) : "—"}</strong>
              </button>
              <button
                type="button"
                className={styles.metric}
                onClick={() => openTab("users")}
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
                onClick={() => openTab("users")}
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
                onClick={() => openTab("users")}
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
                onClick={() => openTab("users")}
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
            onClick={() => openTab("questions")}
          >
            <MessageSquare size={20} />
            <span>Questions</span>
            <strong>{overview ? (counts.questionCount ?? 0) : "—"}</strong>
          </button>
          <button
            type="button"
            className={styles.metric}
            onClick={() => openTab("answers")}
          >
            <MessageSquare size={20} />
            <span>Answers</span>
            <strong>{overview ? (counts.answerCount ?? 0) : "—"}</strong>
          </button>
          <button
            type="button"
            className={styles.metric}
            onClick={() => openTab("reports")}
          >
            <AlertTriangle size={20} />
            <span>Pending reports</span>
            <strong>{overview ? (counts.pendingReportCount ?? 0) : "—"}</strong>
          </button>
          <button
            type="button"
            className={styles.metric}
            onClick={() => openTab("reports")}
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
                  onClick={() => openTab("reports")}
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
                  onClick={() => openTab("reports")}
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
                  onClick={() => openTab("audit")}
                >
                  {item.action_type}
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
                      onClick={() => openTab("users")}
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
                      onClick={() => openTab("users")}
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
                    <option value="account_suspended">Suspensions</option>
                    <option value="account_banned">Bans</option>
                    <option value="account_active">Restorations</option>
                    <option value="role_changed">Role changes</option>
                    <option value="question_hidden">Question hidden</option>
                    <option value="question_deleted">Question removed</option>
                    <option value="question_visible">Question restored</option>
                    <option value="answer_hidden">Answer hidden</option>
                    <option value="answer_deleted">Answer removed</option>
                    <option value="answer_visible">Answer restored</option>
                    <option value="report_resolved">Reports resolved</option>
                    <option value="report_dismissed">Reports dismissed</option>
                    <option value="question_permanently_deleted">
                      Permanent question deletion
                    </option>
                    <option value="answer_permanently_deleted">
                      Permanent answer deletion
                    </option>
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
                    <option value="role">Roles</option>
                  </select>
                </label>
              </div>
            </div>
          ) : (
            <label className={styles.search}>
              <Search size={17} />
              <span className={styles.srOnly}>Search</span>
              <input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search records"
              />
            </label>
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
                          onClick={() => openUser(row.user_id)}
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
                            changeRole(row.user_id, event.target.value)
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
                            {row.account_status || "active"}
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
              rows.map((row) => (
                <article className={styles.record} key={row.question_id}>
                  <div
                    className={styles.recordMain}
                    role="button"
                    tabIndex={0}
                    onClick={() =>
                      navigate(
                        `/question/${encodeURIComponent(row.question_hash)}`,
                      )
                    }
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        navigate(
                          `/question/${encodeURIComponent(row.question_hash)}`,
                        );
                      }
                    }}
                  >
                    <strong>{row.title}</strong>
                    <p>{row.content}</p>
                    <small>
                      {row.first_name} {row.last_name} · {row.answer_count}{" "}
                      answers · {row.moderation_status || "visible"}
                    </small>
                  </div>
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={busy === `question-${row.question_id}-visible`}
                      onClick={() =>
                        moderateQuestion(row.question_id, "visible")
                      }
                    >
                      Visible
                    </button>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={busy === `question-${row.question_id}-hidden`}
                      onClick={() =>
                        moderateQuestion(row.question_id, "hidden")
                      }
                    >
                      Hide
                    </button>
                    <button
                      type="button"
                      className={`${styles.smallButton} ${styles.danger}`}
                      disabled={busy === `question-${row.question_id}-deleted`}
                      onClick={() =>
                        moderateQuestion(row.question_id, "deleted")
                      }
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      className={`${styles.smallButton} ${styles.danger}`}
                      disabled={busy === `question-delete-${row.question_id}`}
                      onClick={() => deleteQuestion(row.question_id)}
                    >
                      Permanent delete
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <p className={styles.state}>No questions match this search.</p>
            )}
          </div>
        ) : activeTab === "answers" ? (
          <div className={styles.recordList}>
            {rows.length ? (
              rows.map((row) => (
                <article className={styles.record} key={row.answer_id}>
                  <div
                    className={styles.recordMain}
                    role="button"
                    tabIndex={0}
                    onClick={() =>
                      navigate(
                        `/question/${encodeURIComponent(row.question_hash)}`,
                      )
                    }
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        navigate(
                          `/question/${encodeURIComponent(row.question_hash)}`,
                        );
                      }
                    }}
                  >
                    <small>Answer to: {row.question_title}</small>
                    <p>{row.content}</p>
                    <small>
                      {row.first_name} {row.last_name} ·{" "}
                      {row.moderation_status || "visible"}
                    </small>
                  </div>
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={busy === `answer-${row.answer_id}-visible`}
                      onClick={() => moderateAnswer(row.answer_id, "visible")}
                    >
                      Visible
                    </button>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={busy === `answer-${row.answer_id}-hidden`}
                      onClick={() => moderateAnswer(row.answer_id, "hidden")}
                    >
                      Hide
                    </button>
                    <button
                      type="button"
                      className={`${styles.smallButton} ${styles.danger}`}
                      disabled={busy === `answer-${row.answer_id}-deleted`}
                      onClick={() => moderateAnswer(row.answer_id, "deleted")}
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      className={`${styles.smallButton} ${styles.danger}`}
                      disabled={busy === `answer-delete-${row.answer_id}`}
                      onClick={() => deleteAnswer(row.answer_id)}
                    >
                      Permanent delete
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <p className={styles.state}>No answers match this search.</p>
            )}
          </div>
        ) : activeTab === "documents" ? (
          <div className={styles.recordList}>
            {filteredDocuments.length ? (
              filteredDocuments.map((row) => (
                <article className={styles.record} key={row.document_id}>
                  <div
                    className={styles.recordMain}
                    role="button"
                    tabIndex={0}
                    onClick={() =>
                      navigate(
                        `/rag-documents?document=${encodeURIComponent(row.document_id)}`,
                      )
                    }
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        navigate(
                          `/rag-documents?document=${encodeURIComponent(row.document_id)}`,
                        );
                      }
                    }}
                  >
                    <strong>
                      {row.title || row.original_name || "Untitled document"}
                    </strong>
                    <p>{row.original_name || "Document"}</p>
                    <small>
                      {row.status || "unknown status"} ·{" "}
                      {row.page_count ? `${row.page_count} pages · ` : ""}
                      {row.created_at
                        ? new Date(row.created_at).toLocaleString()
                        : ""}
                    </small>
                  </div>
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
                const canAct =
                  row.status === "pending" ||
                  (row.status === "under_review" &&
                    Number(row.under_review_by) === Number(user.id));
                const preview =
                  row.target_type === "question"
                    ? row.question_title || row.question_content
                    : row.target_type === "answer"
                      ? row.answer_content
                      : `${row.target_first_name || ""} ${row.target_last_name || ""}`.trim();
                return (
                  <article className={styles.record} key={row.report_id}>
                    <button
                      type="button"
                      className={styles.reportMain}
                      onClick={() => {
                        setSelectedReport(row);
                        if (row.status === "pending")
                          reviewReport(row, "under_review", "none");
                      }}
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
                    </button>
                    {canAct && (
                      <div className={styles.actions}>
                        <button
                          type="button"
                          className={styles.smallButton}
                          disabled={
                            busy === `report-${row.report_id}-dismissed-none`
                          }
                          onClick={() => reviewReport(row, "dismissed", "none")}
                        >
                          Dismiss
                        </button>
                        {row.target_type !== "user" && (
                          <button
                            type="button"
                            className={styles.smallButton}
                            disabled={
                              busy === `report-${row.report_id}-resolved-hide`
                            }
                            onClick={() =>
                              reviewReport(row, "resolved", "hide")
                            }
                          >
                            Hide
                          </button>
                        )}
                        {row.target_type !== "user" && (
                          <button
                            type="button"
                            className={`${styles.smallButton} ${styles.danger}`}
                            disabled={
                              busy === `report-${row.report_id}-resolved-delete`
                            }
                            onClick={() =>
                              reviewReport(row, "resolved", "delete")
                            }
                          >
                            Remove
                          </button>
                        )}
                        {row.target_type === "user" &&
                          row.target_role !== "admin" && (
                            <button
                              type="button"
                              className={styles.smallButton}
                              disabled={
                                busy ===
                                `report-${row.report_id}-resolved-suspend`
                              }
                              onClick={() =>
                                reviewReport(row, "resolved", "suspend")
                              }
                            >
                              Suspend
                            </button>
                          )}
                        {row.target_type === "user" &&
                          row.target_role !== "admin" && (
                            <button
                              type="button"
                              className={`${styles.smallButton} ${styles.danger}`}
                              disabled={
                                busy === `report-${row.report_id}-resolved-ban`
                              }
                              onClick={() =>
                                reviewReport(row, "resolved", "ban")
                              }
                            >
                              Ban
                            </button>
                          )}
                      </div>
                    )}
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
                  <strong>{log.action_type}</strong>
                  <p>{log.note || `${log.target_type} #${log.target_id}`}</p>
                  <small>
                    Actor: {log.metadata?.actorRole || "unknown"} ·{" "}
                    {log.first_name} {log.last_name} · {log.target_type} #
                    {log.target_id} ·{" "}
                    {new Date(log.created_at).toLocaleString()}
                  </small>
                  {log.metadata?.previousValue !== undefined && (
                    <small>
                      {String(log.metadata.previousValue)} →{" "}
                      {String(log.metadata.newValue)}
                    </small>
                  )}
                </article>
              ))
            ) : (
              <p className={styles.state}>No moderation activity yet.</p>
            )}
          </div>
        )}

        {activeTab !== "documents" && meta && (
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

      {selectedReport && (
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
                  Report #{selectedReport.report_id}
                </span>
                <h2>{selectedReport.target_type} report</h2>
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
                  <dd>{selectedReport.status?.replace("_", " ")}</dd>
                </div>
                <div>
                  <dt>Reason</dt>
                  <dd>{selectedReport.reason}</dd>
                </div>
                <div>
                  <dt>Reporter</dt>
                  <dd>
                    {selectedReport.reporter_first_name}{" "}
                    {selectedReport.reporter_last_name}
                  </dd>
                </div>
                <div>
                  <dt>Reported user</dt>
                  <dd>
                    {selectedReport.target_first_name}{" "}
                    {selectedReport.target_last_name}
                    {selectedReport.target_email
                      ? ` · ${selectedReport.target_email}`
                      : ""}
                  </dd>
                </div>
                <div>
                  <dt>Created</dt>
                  <dd>
                    {selectedReport.created_at
                      ? new Date(selectedReport.created_at).toLocaleString()
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt>Reviewer</dt>
                  <dd>
                    {selectedReport.resolver_first_name
                      ? `${selectedReport.resolver_first_name} ${selectedReport.resolver_last_name}`
                      : selectedReport.status === "under_review"
                        ? `${selectedReport.under_reviewer_first_name || ""} ${selectedReport.under_reviewer_last_name || ""}`.trim()
                        : "—"}
                  </dd>
                </div>
              </dl>
              <div className={styles.reportDescription}>
                <strong>Description</strong>
                <p>
                  {selectedReport.description ||
                    "No additional description provided."}
                </p>
              </div>
              <div className={styles.reportPreview}>
                <strong>Reported content</strong>
                {selectedReport.target_type === "question" && (
                  <p>
                    {selectedReport.question_author_first_name
                      ? `Author: ${selectedReport.question_author_first_name} ${selectedReport.question_author_last_name}\n\n`
                      : ""}
                    {selectedReport.question_title
                      ? `${selectedReport.question_title}\n\n`
                      : ""}
                    {selectedReport.question_content || "Content unavailable."}
                  </p>
                )}
                {selectedReport.target_type === "answer" && (
                  <p>
                    {selectedReport.answer_author_first_name
                      ? `Author: ${selectedReport.answer_author_first_name} ${selectedReport.answer_author_last_name}\n\n`
                      : ""}
                    {selectedReport.answer_question_title
                      ? `Answer to: ${selectedReport.answer_question_title}\n\n`
                      : ""}
                    {selectedReport.answer_content || "Content unavailable."}
                  </p>
                )}
                {selectedReport.target_type === "user" && (
                  <p>
                    {selectedReport.target_first_name}{" "}
                    {selectedReport.target_last_name} ·{" "}
                    {selectedReport.target_role || "user"} ·{" "}
                    {selectedReport.target_account_status || "active"}
                  </p>
                )}
              </div>
            </div>
            {["pending", "under_review"].includes(selectedReport.status) &&
              (selectedReport.status === "pending" ||
                Number(selectedReport.under_review_by) === Number(user.id)) && (
                <div className={styles.modalActions}>
                  <button
                    type="button"
                    className={styles.smallButton}
                    onClick={async () => {
                      if (
                        await reviewReport(selectedReport, "dismissed", "none")
                      )
                        setSelectedReport(null);
                    }}
                  >
                    Dismiss report
                  </button>
                  {selectedReport.target_type !== "user" && (
                    <button
                      type="button"
                      className={styles.smallButton}
                      onClick={async () => {
                        if (
                          await reviewReport(selectedReport, "resolved", "hide")
                        )
                          setSelectedReport(null);
                      }}
                    >
                      Hide content
                    </button>
                  )}
                  {selectedReport.target_type !== "user" && (
                    <button
                      type="button"
                      className={`${styles.smallButton} ${styles.danger}`}
                      onClick={async () => {
                        if (
                          await reviewReport(
                            selectedReport,
                            "resolved",
                            "delete",
                          )
                        )
                          setSelectedReport(null);
                      }}
                    >
                      Remove content
                    </button>
                  )}
                  {selectedReport.target_type === "user" &&
                    selectedReport.target_role !== "admin" && (
                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={async () => {
                          if (
                            await reviewReport(
                              selectedReport,
                              "resolved",
                              "suspend",
                            )
                          )
                            setSelectedReport(null);
                        }}
                      >
                        Suspend
                      </button>
                    )}
                  {selectedReport.target_type === "user" &&
                    selectedReport.target_role !== "admin" && (
                      <button
                        type="button"
                        className={`${styles.smallButton} ${styles.danger}`}
                        onClick={async () => {
                          if (
                            await reviewReport(
                              selectedReport,
                              "resolved",
                              "ban",
                            )
                          )
                            setSelectedReport(null);
                        }}
                      >
                        Ban user
                      </button>
                    )}
                </div>
              )}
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
                  <dd>{selectedUser.profile.account_status}</dd>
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
              <h3>Questions ({selectedUser.questions.length})</h3>
              {selectedUser.questions.map((item) => (
                <p key={item.question_id}>
                  <strong>{item.title}</strong>
                  <br />
                  {item.content}
                </p>
              ))}
              {!selectedUser.questions.length && <p>No questions.</p>}
              <h3>Answers ({selectedUser.answers.length})</h3>
              {selectedUser.answers.map((item) => (
                <p key={item.answer_id}>
                  <strong>{item.question_title}</strong>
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
                          {item.action_type}
                        </span>
                        <span className={styles.moderationDate}>
                          {new Date(item.created_at).toLocaleString()}
                        </span>
                      </div>
                      <div className={styles.moderationDetails}>
                        {item.note && <p>Note: {item.note}</p>}
                        {item.metadata && (
                          <pre>{JSON.stringify(item.metadata, null, 2)}</pre>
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
                Report history ({selectedUser.reportHistory?.length || 0})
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
