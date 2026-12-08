import { useEffect, useState } from "react";
import { Check, MessageSquare, Pencil, Send, Trash2, X } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { isAuthoredByUser } from "../../lib/utils";
import { answerCommentService } from "../../services/answerComment/answerComment.service.js";
import useActionDialog from "../ActionDialog/useActionDialog.jsx";
import styles from "./AnswerComments.module.css";

const COMMENT_MAX_LENGTH = 2000;

function errorMessage(error, fallback) {
  return error?.message || fallback;
}

function formatTimestamp(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

function authorName(author) {
  return [author?.firstName, author?.lastName].filter(Boolean).join(" ");
}

export default function AnswerComments({ answerId }) {
  const { user } = useAuth();
  const [comments, setComments] = useState([]);
  const [refreshToken, setRefreshToken] = useState(0);
  // The outcome of the last finished load, tagged with the request it answers.
  // While a newer request (another answer or a retry) is in flight its key no
  // longer matches, so the state reads as "loading" without setting state in
  // the effect.
  const requestKey = `${answerId}:${refreshToken}`;
  const [loadResult, setLoadResult] = useState({
    key: null,
    status: "loading",
    error: "",
  });
  const loadState =
    loadResult.key === requestKey ? loadResult.status : "loading";
  const loadError = loadState === "error" ? loadResult.error : "";
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editDraft, setEditDraft] = useState("");
  const [savingCommentId, setSavingCommentId] = useState(null);
  const [deletingCommentId, setDeletingCommentId] = useState(null);
  const [dialog, askDialog] = useActionDialog();

  useEffect(() => {
    let active = true;
    answerCommentService
      .getAnswerComments(answerId)
      .then((result) => {
        if (!Array.isArray(result)) {
          throw new Error("The server returned an unexpected comments response.");
        }
        if (!active) return;
        setComments(result);
        setLoadResult({ key: requestKey, status: "success", error: "" });
      })
      .catch((requestError) => {
        if (!active) return;
        setLoadResult({
          key: requestKey,
          status: "error",
          error: errorMessage(requestError, "Unable to load comments."),
        });
      });
    return () => {
      active = false;
    };
  }, [answerId, requestKey]);

  async function submitComment(event) {
    event.preventDefault();
    const content = draft.trim();
    if (!content) {
      setError("Enter a comment before posting.");
      return;
    }

    setIsSubmitting(true);
    setError("");
    try {
      const created = await answerCommentService.createAnswerComment(
        answerId,
        content,
      );
      setComments((current) => [...current, created]);
      setDraft("");
      setLoadResult({ key: requestKey, status: "success", error: "" });
    } catch (requestError) {
      setError(errorMessage(requestError, "Unable to post comment."));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function saveEdit(commentId) {
    const content = editDraft.trim();
    if (!content) {
      setError("Comment content cannot be empty.");
      return;
    }

    setSavingCommentId(commentId);
    setError("");
    try {
      const updated = await answerCommentService.updateAnswerComment(
        answerId,
        commentId,
        content,
      );
      setComments((current) =>
        current.map((comment) => (comment.id === commentId ? updated : comment)),
      );
      setEditingCommentId(null);
      setEditDraft("");
    } catch (requestError) {
      setError(errorMessage(requestError, "Unable to update comment."));
    } finally {
      setSavingCommentId(null);
    }
  }

  async function deleteComment(commentId) {
    setError("");
    await askDialog({
      title: "Delete this comment?",
      message: "The comment will be removed from this answer.",
      confirmLabel: "Delete comment",
      busyLabel: "Deleting...",
      tone: "danger",
      action: async () => {
        setDeletingCommentId(commentId);
        try {
          await answerCommentService.deleteAnswerComment(answerId, commentId);
          setComments((current) =>
            current.filter((comment) => comment.id !== commentId),
          );
        } catch (requestError) {
          // Shown inside the dialog, which stays open so the person can retry.
          throw new Error(errorMessage(requestError, "Unable to delete comment."), { cause: requestError });
        } finally {
          setDeletingCommentId(null);
        }
      },
    });
  }

  return (
    <section
      className={styles.comments}
      aria-label="Comments on this answer"
      aria-busy={loadState === "loading"}
    >
      <h3 className={styles.comments__title}>
        <MessageSquare size={16} aria-hidden />
        Comments
      </h3>

      {loadState === "loading" && (
        <p className={styles.comments__state} role="status">
          Loading comments…
        </p>
      )}
      {loadState === "error" && (
        <div className={styles.comments__loadError} role="alert">
          <span>{loadError}</span>
          <button
            type="button"
            className={styles.comments__textButton}
            onClick={() => setRefreshToken((current) => current + 1)}
          >
            Try again
          </button>
        </div>
      )}
      {loadState === "success" && comments.length === 0 && (
        <p className={styles.comments__state}>No comments yet.</p>
      )}
      {comments.length > 0 && (
        <ul className={styles.comments__list}>
          {comments.map((comment) => (
            <li className={styles.comments__item} key={comment.id}>
              <div className={styles.comments__meta}>
                <span className={styles.comments__author}>
                  {authorName(comment.author) || "Community member"}
                </span>
                <time
                  className={styles.comments__date}
                  dateTime={comment.createdAt}
                >
                  {formatTimestamp(comment.createdAt)}
                </time>
              </div>

              {editingCommentId === comment.id ? (
                <div className={styles.comments__edit}>
                  <textarea
                    className={styles.comments__input}
                    value={editDraft}
                    maxLength={COMMENT_MAX_LENGTH}
                    aria-label="Edit comment"
                    onChange={(event) => setEditDraft(event.target.value)}
                  />
                  <div className={styles.comments__actions}>
                    <button
                      type="button"
                      className={styles.comments__action}
                      disabled={savingCommentId === comment.id}
                      onClick={() => saveEdit(comment.id)}
                    >
                      <Check size={14} aria-hidden />
                      Save
                    </button>
                    <button
                      type="button"
                      className={styles.comments__action}
                      disabled={savingCommentId === comment.id}
                      onClick={() => {
                        setEditingCommentId(null);
                        setEditDraft("");
                      }}
                    >
                      <X size={14} aria-hidden />
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <p className={styles.comments__content}>{comment.content}</p>
              )}

              {isAuthoredByUser({ author: comment.author }, user) &&
                editingCommentId !== comment.id && (
                  <div className={styles.comments__actions}>
                    <button
                      type="button"
                      className={styles.comments__action}
                      onClick={() => {
                        setEditingCommentId(comment.id);
                        setEditDraft(comment.content);
                        setError("");
                      }}
                    >
                      <Pencil size={14} aria-hidden />
                      Edit
                    </button>
                    <button
                      type="button"
                      className={styles.comments__action}
                      disabled={deletingCommentId === comment.id}
                      onClick={() => deleteComment(comment.id)}
                    >
                      <Trash2 size={14} aria-hidden />
                      Delete
                    </button>
                  </div>
                )}
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p className={styles.comments__error} role="alert">
          {error}
        </p>
      )}
      {dialog}
      {user && (
        <form className={styles.comments__form} onSubmit={submitComment}>
          <textarea
            className={styles.comments__input}
            value={draft}
            maxLength={COMMENT_MAX_LENGTH}
            placeholder="Add a comment…"
            aria-label="Add a comment"
            onChange={(event) => setDraft(event.target.value)}
            disabled={isSubmitting}
          />
          <button
            className={styles.comments__submit}
            type="submit"
            disabled={isSubmitting || !draft.trim()}
          >
            <Send size={14} aria-hidden />
            {isSubmitting ? "Posting…" : "Comment"}
          </button>
        </form>
      )}
    </section>
  );
}
