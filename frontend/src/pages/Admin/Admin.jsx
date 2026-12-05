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

export default function Admin() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [overview, setOverview] = useState(null);
  const [activeTab, setActiveTab] = useState("users");
  const [users, setUsers] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [reports, setReports] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const loadOverviewAndUsers = async () => {
    const [overviewData, userRows] = await Promise.all([
      adminService.getOverview(),
      adminService.getUsers(),
    ]);
    setOverview(overviewData);
    setUsers(userRows);
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setLoading(true);
        setError("");
        await loadOverviewAndUsers();
      } catch (err) {
        if (mounted)
          setError(err.message || "Unable to load administration data.");
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const openTab = async (tab) => {
    setActiveTab(tab);
    setSearch("");
    if (tab === "users") return;

    try {
      setLoading(true);
      setError("");
      if (tab === "questions") setQuestions(await adminService.getQuestions());
      if (tab === "answers") setAnswers(await adminService.getAnswers());
      if (tab === "reports")
        setReports(await adminService.getReports({ status: "pending" }));
      if (tab === "documents") {
        const response = await ragService.getDocuments();
        setDocuments(Array.isArray(response?.data) ? response.data : []);
      }
      if (tab === "audit")
        setAuditLogs(await adminService.getAuditLogs({ limit: 100 }));
    } catch (err) {
      setError(err.message || `Unable to load ${tab}.`);
    } finally {
      setLoading(false);
    }
  };

  const changeRole = async (userId, role) => {
    try {
      setBusy(`role-${userId}`);
      setError("");
      await adminService.updateUserRole(userId, role);
      setUsers((rows) =>
        rows.map((row) => (row.user_id === userId ? { ...row, role } : row)),
      );
      await loadOverviewAndUsers();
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
      setUsers(await adminService.getUsers());
      setOverview(await adminService.getOverview());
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
      setQuestions(await adminService.getQuestions());
      setOverview(await adminService.getOverview());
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
      setAnswers(await adminService.getAnswers());
      setOverview(await adminService.getOverview());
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
      setReports(await adminService.getReports({ status: "pending" }));
      setOverview(await adminService.getOverview());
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
      setQuestions(await adminService.getQuestions());
      setOverview(await adminService.getOverview());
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
      setAnswers(await adminService.getAnswers());
      setOverview(await adminService.getOverview());
    } catch (err) {
      setError(err.message || "Unable to delete answer.");
    } finally {
      setBusy("");
    }
  };

  const filteredUsers = useMemo(() => {
    const term = search.toLowerCase();
    return users.filter((row) =>
      `${row.first_name} ${row.last_name} ${row.email} ${row.role}`
        .toLowerCase()
        .includes(term),
    );
  }, [users, search]);

  const filteredQuestions = useMemo(() => {
    const term = search.toLowerCase();
    return questions.filter((row) =>
      `${row.title} ${row.content} ${row.first_name} ${row.last_name}`
        .toLowerCase()
        .includes(term),
    );
  }, [questions, search]);

  const filteredAnswers = useMemo(() => {
    const term = search.toLowerCase();
    return answers.filter((row) =>
      `${row.content} ${row.question_title} ${row.first_name} ${row.last_name}`
        .toLowerCase()
        .includes(term),
    );
  }, [answers, search]);

  const filteredReports = useMemo(() => {
    const term = search.toLowerCase();
    return reports.filter((row) =>
      `${row.reporter_first_name || ""} ${row.reporter_last_name || ""} ${row.target_type || ""} ${row.reason || ""} ${row.description || ""}`
        .toLowerCase()
        .includes(term),
    );
  }, [reports, search]);

  const filteredDocuments = useMemo(() => {
    const term = search.toLowerCase();
    return documents.filter((row) =>
      `${row.title || ""} ${row.original_name || ""} ${row.status || ""}`
        .toLowerCase()
        .includes(term),
    );
  }, [documents, search]);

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
          <strong>{loading ? "—" : (counts.userCount ?? 0)}</strong>
        </button>
        <button
          type="button"
          className={styles.metric}
          onClick={() => openTab("users")}
        >
          <Activity size={20} />
          <span>Active users</span>
          <strong>{loading ? "—" : (counts.activeUserCount ?? 0)}</strong>
        </button>
        <button
          type="button"
          className={styles.metric}
          onClick={() => openTab("questions")}
        >
          <MessageSquare size={20} />
          <span>Questions</span>
          <strong>{loading ? "—" : (counts.questionCount ?? 0)}</strong>
        </button>
        <button
          type="button"
          className={styles.metric}
          onClick={() => openTab("answers")}
        >
          <MessageSquare size={20} />
          <span>Answers</span>
          <strong>{loading ? "—" : (counts.answerCount ?? 0)}</strong>
        </button>
        <button
          type="button"
          className={styles.metric}
          onClick={() => openTab("documents")}
        >
          <Library size={20} />
          <span>Documents</span>
          <strong>{loading ? "—" : (counts.documentCount ?? 0)}</strong>
        </button>
        <button
          type="button"
          className={styles.metric}
          onClick={() => openTab("reports")}
        >
          <AlertTriangle size={20} />
          <span>Reports</span>
          <strong>{loading ? "—" : (counts.pendingReportCount ?? 0)}</strong>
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
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search records"
              />
            </label>
          )}
        </div>

        {loading ? (
          <p className={styles.state} role="status">
            Loading records…
          </p>
        ) : activeTab === "users" ? (
          <div className={styles.tableWrap}>
            {filteredUsers.length ? (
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
                  {filteredUsers.map((row) => (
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
            {filteredQuestions.length ? (
              filteredQuestions.map((row) => (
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
            {filteredAnswers.length ? (
              filteredAnswers.map((row) => (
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
            {filteredReports.length ? (
              filteredReports.map((row) => (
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
            {auditLogs.length ? (
              auditLogs.map((log) => (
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
      </section>
    </main>
  );
}
