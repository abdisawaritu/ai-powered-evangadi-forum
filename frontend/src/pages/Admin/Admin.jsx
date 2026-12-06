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
  reports: (params) => adminService.getReports({ ...params, status: "pending" }),
  audit: (params) => adminService.getAuditLogs(params),
};

export default function Admin() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [overview, setOverview] = useState(null);
  const [activeTab, setActiveTab] = useState("users");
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

  // Loading is derived: the rows on screen belong to another view until the
  // request for this tab, page and search has answered.
  const viewKey = `${activeTab}|${paging.page}|${paging.limit}|${search}`;
  const loading = result.key !== viewKey;
  const rows = loading ? NO_ROWS : result.rows;
  const meta = loading ? null : result.meta;
  const loadError = loading ? "" : result.error;

  const loadOverview = async () => {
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
  }, []);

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
  }, [activeTab, paging, search, reloadToken, viewKey]);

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
    try {
      setBusy(`account-${row.user_id}-${state}`);
      setError("");
      await adminService.updateUserAccountState(row.user_id, {
        state,
        suspensionDays: state === "suspended" ? 7 : undefined,
        reason:
          state === "active"
            ? "Account restored by administrator"
            : `Account ${state} by administrator`,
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
    try {
      setBusy(`report-${report.report_id}-${status}-${action}`);
      setError("");
      await adminService.reviewReport(report.report_id, {
        status,
        action,
        suspensionDays: action === "suspend" ? 7 : undefined,
        note: `Reviewed from Admin page (${action})`,
      });
      refresh();
    } catch (err) {
      setError(err.message || "Unable to review report.");
    } finally {
      setBusy("");
    }
  };

  const deleteQuestion = async (questionId) => {
    if (!window.confirm("Permanently delete this question and its answers?"))
      return;
    try {
      setBusy(`question-delete-${questionId}`);
      setError("");
      await adminService.deleteQuestion(questionId);
      refresh();
    } catch (err) {
      setError(err.message || "Unable to delete question.");
    } finally {
      setBusy("");
    }
  };

  const deleteAnswer = async (answerId) => {
    if (!window.confirm("Permanently delete this answer?")) return;
    try {
      setBusy(`answer-delete-${answerId}`);
      setError("");
      await adminService.deleteAnswer(answerId);
      refresh();
    } catch (err) {
      setError(err.message || "Unable to delete answer.");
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

  if (user?.role !== "admin") {
    return (
      <main className={styles.page}>
        <div className={styles.denied}>
          <ShieldCheck size={28} />
          <h1>Administrator access required</h1>
          <p>This section is restricted to authorized administrators.</p>
        </div>
      </main>
    );
  }

  const counts = overview?.counts || {};

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Administration</span>
          <h1>Forum Control Center</h1>
        </div>
      </header>

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <section className={styles.metrics} aria-label="Platform statistics">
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
          <strong>{overview ? (counts.activeUserCount ?? 0) : "—"}</strong>
        </button>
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
          onClick={() => openTab("documents")}
        >
          <Library size={20} />
          <span>Documents</span>
          <strong>{overview ? (counts.documentCount ?? 0) : "—"}</strong>
        </button>
        <button
          type="button"
          className={styles.metric}
          onClick={() => openTab("reports")}
        >
          <AlertTriangle size={20} />
          <span>Reports</span>
          <strong>{overview ? (counts.pendingReportCount ?? 0) : "—"}</strong>
        </button>
      </section>

      <nav className={styles.tabs} aria-label="Admin sections">
        {TABS.map((tab) => (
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
          <h2>{TABS.find((tab) => tab.id === activeTab)?.label}</h2>
          {activeTab !== "audit" && (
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
                        {row.first_name} {row.last_name}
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
                            Suspend 7d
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
                      Delete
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
                      Delete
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
              rows.map((row) => (
                <article className={styles.record} key={row.report_id}>
                  <div className={styles.recordMain}>
                    <strong>
                      {row.target_type} report #{row.target_id}
                    </strong>
                    <p>{row.description || row.reason}</p>
                    <small>
                      {row.reporter_first_name} {row.reporter_last_name} ·{" "}
                      {row.reason} · {row.status} ·{" "}
                      {row.created_at
                        ? new Date(row.created_at).toLocaleString()
                        : ""}
                    </small>
                  </div>
                  {row.status === "pending" && (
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
                          onClick={() => reviewReport(row, "resolved", "hide")}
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
                      {row.target_type === "user" && (
                        <button
                          type="button"
                          className={styles.smallButton}
                          disabled={
                            busy === `report-${row.report_id}-resolved-suspend`
                          }
                          onClick={() =>
                            reviewReport(row, "resolved", "suspend")
                          }
                        >
                          Suspend 7d
                        </button>
                      )}
                      {row.target_type === "user" && (
                        <button
                          type="button"
                          className={`${styles.smallButton} ${styles.danger}`}
                          disabled={
                            busy === `report-${row.report_id}-resolved-ban`
                          }
                          onClick={() => reviewReport(row, "resolved", "ban")}
                        >
                          Ban
                        </button>
                      )}
                    </div>
                  )}
                </article>
              ))
            ) : (
              <p className={styles.state}>No reports match this search.</p>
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
                    {log.first_name} {log.last_name} ·{" "}
                    {new Date(log.created_at).toLocaleString()}
                  </small>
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
    </main>
  );
}
