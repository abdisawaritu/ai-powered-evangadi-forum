import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useAuth } from "../../contexts/AuthContext";
import { isAuthoredByUser } from "../../lib/utils";
import { commentServices } from "../../services/comment/comment.service.js";
import styles from "./QuestionDetails.module.css";

function getErrorMessage(error, fallback = "Unable to update comments.") {
  return (
    error?.response?.data?.error ||
    error?.response?.data?.msg ||
    error?.response?.data?.message ||
    error?.message ||
    fallback
  );
}

function getAuthorName(author) {
  return [author?.firstName, author?.lastName].filter(Boolean).join(" ");
}

function getInitials(author) {
  return [author?.firstName, author?.lastName]
    .filter(Boolean)
    .map((name) => name.trim().charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
}

export default function AnswerCard({ answer }) {
  const { user } = useAuth();
  const [commentDraft, setCommentDraft] = useState("");
  const [commentsState, setCommentsState] = useState({
    status: "loading",
    comments: [],
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editDraft, setEditDraft] = useState("");
  const [activeCommentId, setActiveCommentId] = useState(null);
  const [commentError, setCommentError] = useState("");

  useEffect(() => {
    let isCurrentRequest = true;

    async function fetchComments() {
      try {
        const response = await commentServices.listByAnswer(answer.id, "newest");
        if (!Array.isArray(response?.comments)) {
          throw new Error("The server returned an unexpected comments response.");
        }
        if (isCurrentRequest) {
          setCommentsState({ status: "success", comments: response.comments });
        }
      } catch (error) {
        if (isCurrentRequest) {
          setCommentsState({
            status: "error",
            message: getErrorMessage(
              error,
              "Unable to load comments for this answer.",
            ),
            comments: [],
          });
        }
      }
    }

    fetchComments();
    return () => {
      isCurrentRequest = false;
    };
  }, [answer.id]);

  async function handleCommentSubmit(event) {
    event.preventDefault();
    const content = commentDraft.trim();
    if (!content) {
      setCommentError("Comment content cannot be empty.");
      return;
    }

    setIsSubmitting(true);
    setCommentError("");
    try {
      const createdComment = await commentServices.createComment(answer.id, content);
      setCommentsState((current) => ({
        status: "success",
        comments: [createdComment, ...current.comments],
      }));
      setCommentDraft("");
    } catch (error) {
      setCommentError(getErrorMessage(error, "Unable to post your comment."));
    } finally {
      setIsSubmitting(false);
    }
  }

  function startEditing(comment) {
    setEditingCommentId(comment.id);
    setEditDraft(comment.content);
    setCommentError("");
  }

  async function handleCommentUpdate(event, commentId) {
    event.preventDefault();
    const content = editDraft.trim();
    if (!content) {
      setCommentError("Comment content cannot be empty.");
      return;
    }

    setActiveCommentId(commentId);
    setCommentError("");
    try {
      const updatedComment = await commentServices.updateComment(commentId, content);
      setCommentsState((current) => ({
        ...current,
        comments: current.comments.map((comment) =>
          comment.id === commentId ? updatedComment : comment,
        ),
      }));
      setEditingCommentId(null);
      setEditDraft("");
    } catch (error) {
      setCommentError(getErrorMessage(error, "Unable to update your comment."));
    } finally {
      setActiveCommentId(null);
    }
  }

  async function handleCommentDelete(commentId) {
    if (!window.confirm("Delete this comment?")) return;

    setActiveCommentId(commentId);
    setCommentError("");
    try {
      await commentServices.deleteComment(commentId);
      setCommentsState((current) => ({
        ...current,
        comments: current.comments.filter((comment) => comment.id !== commentId),
      }));
      if (editingCommentId === commentId) {
        setEditingCommentId(null);
        setEditDraft("");
      }
    } catch (error) {
      setCommentError(getErrorMessage(error, "Unable to delete your comment."));
    } finally {
      setActiveCommentId(null);
    }
  }

  return (
    <article className={styles.questionDetails__answerCard}>
      <header className={styles.questionDetails__author}>
        <span
          className={`${styles.questionDetails__avatar} ${styles["questionDetails__avatar--answer"]}`}
          aria-hidden
        >
          {getInitials(answer.author) || "?"}
        </span>
        <span className={styles.questionDetails__authorInfo}>
          <span className={styles.questionDetails__authorName}>
            {getAuthorName(answer.author) || "Community member"}
          </span>
          <span className={styles.questionDetails__date}>
            {formatDate(answer.createdAt)}
          </span>
        </span>
      </header>
      <div className={styles.questionDetails__content}>
        <ReactMarkdown>{answer.content || ""}</ReactMarkdown>
      </div>

      <section aria-label="Comments">
        {commentsState.status === "loading" && (
          <p className={styles.questionDetails__fitLoading} role="status">
            Loading comments...
          </p>
        )}
        {commentsState.status === "error" && (
          <p className={styles.questionDetails__formError} role="alert">
            {commentsState.message}
          </p>
        )}
        {commentsState.status === "success" && commentsState.comments.length === 0 && (
          <p className={styles.questionDetails__fitLoading}>No comments yet.</p>
        )}
        {commentsState.comments.map((comment) => {
          const isEditing = editingCommentId === comment.id;
          const isBusy = activeCommentId === comment.id;

          return (
            <div key={comment.id} className={styles.questionDetails__comment}>
              {isEditing ? (
                <form
                  className={styles.questionDetails__commentForm}
                  onSubmit={(event) => handleCommentUpdate(event, comment.id)}
                >
                  <label htmlFor={`edit-comment-${comment.id}`}>Edit comment:</label>
                  <textarea
                    id={`edit-comment-${comment.id}`}
                    rows="3"
                    value={editDraft}
                    onChange={(event) => setEditDraft(event.target.value)}
                    disabled={isBusy}
                    required
                  />
                  <div className={styles.questionDetails__commentActions}>
                    <button
                      className={styles.questionDetails__secondaryButton}
                      type="button"
                      onClick={() => setEditingCommentId(null)}
                      disabled={isBusy}
                    >
                      Cancel
                    </button>
                    <button
                      className={styles.questionDetails__commentSubmit}
                      type="submit"
                      disabled={isBusy || !editDraft.trim()}
                    >
                      {isBusy ? "Saving..." : "Save"}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <p>{comment.content}</p>
                  <span>{getAuthorName(comment.author) || "Community member"}</span>
                  {isAuthoredByUser({ author: comment.author }, user) && (
                    <div className={styles.questionDetails__commentActions}>
                      <button
                        className={styles.questionDetails__secondaryButton}
                        type="button"
                        onClick={() => startEditing(comment)}
                        disabled={isBusy}
                      >
                        Edit
                      </button>
                      <button
                        className={styles.questionDetails__secondaryButton}
                        type="button"
                        onClick={() => handleCommentDelete(comment.id)}
                        disabled={isBusy}
                      >
                        {isBusy ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </section>

      {commentError && (
        <p className={styles.questionDetails__formError} role="alert">
          {commentError}
        </p>
      )}
      {user ? (
        <form
          className={styles.questionDetails__commentForm}
          onSubmit={handleCommentSubmit}
        >
          <label htmlFor={`comment-${answer.id}`}>Add a comment:</label>
          <textarea
            id={`comment-${answer.id}`}
            name="comment"
            rows="3"
            placeholder="Write your comment here..."
            value={commentDraft}
            onChange={(event) => setCommentDraft(event.target.value)}
            disabled={isSubmitting || commentsState.status === "loading"}
            required
          />
          <button
            className={styles.questionDetails__commentSubmit}
            disabled={
              isSubmitting ||
              commentsState.status === "loading" ||
              !commentDraft.trim()
            }
            type="submit"
          >
            {isSubmitting ? "Submitting..." : "Submit"}
          </button>
        </form>
      ) : (
        <p className={styles.questionDetails__fitLoading}>
          Sign in to add a comment.
        </p>
      )}
    </article>
  );
}
