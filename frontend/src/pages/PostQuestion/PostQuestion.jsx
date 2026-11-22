import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Sparkles,
  Send,
  Bold,
  Italic,
  Link as LinkIcon,
  Code2,
  Check,
  LoaderCircle,
  CheckCircle,
} from "lucide-react";

import { questionService } from "../../services/question.service.js";
import styles from "./PostQuestion.module.css";

const INITIAL_FORM_DATA = {
  title: "",
  content: "",
};

const MIN_TITLE_LENGTH = 5;
const MAX_TITLE_LENGTH = 255;
const MIN_CONTENT_LENGTH = 10;

function getErrorMessage(error, fallback) {
  return (
    error?.response?.data?.msg ||
    error?.response?.data?.message ||
    error?.message ||
    fallback
  );
}

function PostQuestion() {
  const navigate = useNavigate();

  const [formData, setFormData] = useState(INITIAL_FORM_DATA);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCoaching, setIsCoaching] = useState(false);
  const [coachState, setCoachState] = useState(null);
  const [publishedQuestion, setPublishedQuestion] = useState(null);
  const titleRef = useRef(null);
  const contentRef = useRef(null);
  const submitLockRef = useRef(false);
  const coachRequestIdRef = useRef(0);

  // Validate one field at a time.
  function validateField(name, value) {
    const trimmedValue = value.trim();

    if (name === "title") {
      if (!trimmedValue) {
        return "Question title is required.";
      }

      if (trimmedValue.length < MIN_TITLE_LENGTH) {
        return `Question title must be at least ${MIN_TITLE_LENGTH} characters.`;
      }

      if (trimmedValue.length > MAX_TITLE_LENGTH) {
        return `Question title cannot exceed ${MAX_TITLE_LENGTH} characters.`;
      }
    }

    if (name === "content") {
      if (!trimmedValue) {
        return "Question content is required.";
      }

      if (trimmedValue.length < MIN_CONTENT_LENGTH) {
        return `Question content must be at least ${MIN_CONTENT_LENGTH} characters.`;
      }
    }

    return "";
  }

  // Validate both fields.
  function validateForm() {
    const errors = {
      title: validateField("title", formData.title),
      content: validateField("content", formData.content),
    };

    setFieldErrors(errors);
    return errors;
  }

  // Update input values.
  function handleChange(event) {
    const { name, value } = event.target;

    setFormData((previousData) => ({
      ...previousData,
      [name]: value,
    }));
    coachRequestIdRef.current += 1;
    setIsCoaching(false);
    setCoachState(null);
    setError("");

    setFieldErrors((previousErrors) => ({
      ...previousErrors,
      [name]: validateField(name, value),
    }));
  }

  // Validate when the user leaves a field.
  function handleBlur(event) {
    const { name, value } = event.target;

    setFieldErrors((previousErrors) => ({
      ...previousErrors,
      [name]: validateField(name, value),
    }));
  }

  function focusFirstInvalidField(errors) {
    if (errors.title) {
      titleRef.current?.focus();
    } else if (errors.content) {
      contentRef.current?.focus();
    }
  }

  function insertMarkdown(prefix, suffix = prefix) {
    const editor = contentRef.current;
    if (!editor || isSubmitting || isCoaching) return;

    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const selectedText = formData.content.slice(start, end);
    const insertion = selectedText
      ? `${prefix}${selectedText}${suffix}`
      : `${prefix}${suffix}`;
    const nextContent =
      formData.content.slice(0, start) + insertion + formData.content.slice(end);

    handleChange({
      target: {
        name: "content",
        value: nextContent,
      },
    });
    requestAnimationFrame(() => {
      editor.focus();
      const selectionStart = start + prefix.length;
      const selectionEnd = selectedText
        ? selectionStart + selectedText.length
        : selectionStart;
      editor.setSelectionRange(selectionStart, selectionEnd);
    });
  }

  // Ask AI to review the question draft.
  async function handleGetFeedback() {
    setError("");
    const errors = validateForm();
    if (errors.title || errors.content) {
      focusFirstInvalidField(errors);
      return;
    }

    const requestId = coachRequestIdRef.current + 1;
    coachRequestIdRef.current = requestId;
    setIsCoaching(true);
    setCoachState({ status: "loading" });

    try {
      const result = await questionService.generateQuestionDraftCoach({
        title: formData.title.trim(),
        content: formData.content.trim(),
      });
      if (coachRequestIdRef.current !== requestId) return;

      const tips = result?.tips;
      if (
        !Array.isArray(tips) ||
        tips.length < 3 ||
        tips.length > 5 ||
        !tips.every(
          (tip) => typeof tip === "string" && tip.trim().length > 0,
        )
      ) {
        throw new Error(
          "Draft Coach returned an unexpected response. No changes were made to your draft.",
        );
      }

      setCoachState({
        status: "success",
        tips: tips.map((tip) => tip.trim()),
        appliedTips: [],
      });
    } catch (coachError) {
      if (coachRequestIdRef.current !== requestId) return;

      const serverMessage = getErrorMessage(
        coachError,
        "Please try again later.",
      );
      const message =
        coachError?.response?.status === 503
          ? `AI Draft Coach is unavailable right now. ${serverMessage} Your draft is unchanged, and you can still post it.`
          : `${serverMessage} Your draft is unchanged.`;

      setCoachState({ status: "error", message });
    } finally {
      if (coachRequestIdRef.current === requestId) {
        setIsCoaching(false);
      }
    }
  }

  function toggleTipApplied(tipIndex) {
    setCoachState((currentState) => {
      if (currentState?.status !== "success") return currentState;

      const appliedTips = new Set(currentState.appliedTips);
      if (appliedTips.has(tipIndex)) {
        appliedTips.delete(tipIndex);
      } else {
        appliedTips.add(tipIndex);
      }

      return { ...currentState, appliedTips: [...appliedTips] };
    });
  }

  // Submit question.
  async function handleSubmit(event) {
    event.preventDefault();

    setError("");
    const errors = validateForm();
    if (errors.title || errors.content) {
      focusFirstInvalidField(errors);
      return;
    }
    if (submitLockRef.current) return;

    submitLockRef.current = true;
    setIsSubmitting(true);

    try {
      const result = await questionService.createQuestion({
        title: formData.title.trim(),
        content: formData.content.trim(),
      });

      const responseData = result?.data ?? result;
      const question = responseData?.question ?? responseData;

      const questionHash = question?.questionHash ?? null;

      setPublishedQuestion({
        hash: questionHash,
        title: formData.title.trim(),
      });
    } catch (err) {
      setError(err.message || "Unable to publish your question.");
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  }

  // Reset the form to ask another question.
  function handleAskAnother() {
    setFormData(INITIAL_FORM_DATA);
    setFieldErrors({});
    setError("");
    coachRequestIdRef.current += 1;
    setIsCoaching(false);
    setCoachState(null);
    setPublishedQuestion(null);

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  // Navigate to the published question.
  function handleViewQuestion() {
    if (publishedQuestion?.hash) {
      navigate(`/question/${encodeURIComponent(publishedQuestion.hash)}`);
    } else {
      setError(
        "Your question was published, but the server did not return its question ID or hash.",
      );
    }
  }

  const isBusy = isSubmitting || isCoaching;

  // Show the success screen after successful publication.
  if (publishedQuestion) {
    return (
      <main className={styles.page}>
        <div className={styles.container}>
          <section className={styles.publishedCard}>
            <div className={styles.publishedIcon}>
              <CheckCircle size={27} />
            </div>

            <h1>Thread published</h1>

            <p>
              Your post is indexed for keyword search and embedding-based
              similarity. Share the link in study groups, or stay on the thread
              to answer follow-up questions from peers.
            </p>

            {error && (
              <div className={styles.apiError} role="alert">
                {error}
              </div>
            )}

            <div className={styles.publishedActions}>
              <button
                type="button"
                className={styles.backButton}
                onClick={() => navigate("/dashboard")}
              >
                Back to Dashboard
              </button>

              <button
                type="button"
                className={styles.viewButton}
                onClick={handleViewQuestion}
              >
                View Question
              </button>

              <button
                type="button"
                className={styles.askAnotherButton}
                onClick={handleAskAnother}
              >
                Ask Another
              </button>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        {/* Page heading */}
        <div className={styles.pageHeading}>
          <span className={styles.eyebrow}>ASK THE COMMUNITY</span>

          <h1>Publish to the forum</h1>

          <p>
            Public threads help the whole cohort. Write as if a classmate will
            debug your issue tomorrow. They only know what you put on the page.
          </p>
        </div>

        {/* Writing instructions */}
        <section className={styles.guidelines}>
          <h2>Write questions people can answer in one pass</h2>

          <p>
            Mentors review title, time, OS, versions, commands, expected vs
            actual behavior, and a last step so they can reproduce the issue
            without guessing your setup.
          </p>

          <h3>Checklist before you post</h3>

          <ul>
            <li>
              <strong>Title as a headline:</strong> state the symptom and tech
              stack in one line.
            </li>

            <li>
              <strong>Environment mentioned:</strong> OS, browser, Node version,
              or framework.
            </li>

            <li>
              <strong>Minimal code:</strong> include the smallest reproducible
              example.
            </li>

            <li>
              <strong>Exact errors:</strong> include verbatim, including stack
              traces when debugging.
            </li>
          </ul>

          <h3>Validation rules enforced by the form</h3>

          <ul>
            <li>
              <strong>Title length:</strong> must be between 5 and 255
              characters.
            </li>

            <li>
              <strong>Body length:</strong> must contain a minimum of 10
              characters detailing your problem.
            </li>

            <li>
              <strong>Single topic:</strong> split unrelated topics into
              separate threads to search and embed easily.
            </li>
          </ul>
        </section>

        {/* Question form */}
        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          {/* Title */}
          <div className={styles.formGroup}>
            <label htmlFor="title">Title</label>

            <p className={styles.fieldDescription}>
              Be specific and imagine you're asking a question to another
              person.
            </p>

            <input
              id="title"
              name="title"
              type="text"
              value={formData.title}
              ref={titleRef}
              onChange={handleChange}
              onBlur={handleBlur}
              maxLength={MAX_TITLE_LENGTH}
              placeholder="Enter your question title..."
              disabled={isBusy}
              className={fieldErrors.title ? styles.invalidInput : ""}
              aria-invalid={Boolean(fieldErrors.title)}
              aria-describedby={fieldErrors.title ? "title-error" : undefined}
            />

            {fieldErrors.title && (
              <p className={styles.fieldError} id="title-error">
                {fieldErrors.title}
              </p>
            )}
          </div>

          {/* Content */}
          <div className={styles.formGroup}>
            <label htmlFor="content">
              What are the details of your problem?
            </label>

            <p className={styles.fieldDescription}>
              Describe the problem and expected vs actual behavior. Minimum 10
              characters.
            </p>

            <div
              className={`${styles.editor} ${
                fieldErrors.content ? styles.invalidEditor : ""
              }`}
            >
              {/* Editor toolbar */}
              <div className={styles.toolbar}>
                <button
                  type="button"
                  aria-label="Bold selected text"
                  title="Bold"
                  onClick={() => insertMarkdown("**")}
                  disabled={isBusy}
                >
                  <Bold size={15} aria-hidden />
                </button>

                <button
                  type="button"
                  aria-label="Italicize selected text"
                  title="Italic"
                  onClick={() => insertMarkdown("*")}
                  disabled={isBusy}
                >
                  <Italic size={15} aria-hidden />
                </button>

                <button
                  type="button"
                  aria-label="Format selected text as code"
                  title="Code"
                  onClick={() => insertMarkdown("`")}
                  disabled={isBusy}
                >
                  <Code2 size={15} aria-hidden />
                </button>

                <button
                  type="button"
                  aria-label="Insert a Markdown link"
                  title="Link"
                  onClick={() => insertMarkdown("[", "](url)")}
                  disabled={isBusy}
                >
                  <LinkIcon size={15} aria-hidden />
                </button>
              </div>

              <textarea
                id="content"
                name="content"
                value={formData.content}
                onChange={handleChange}
                onBlur={handleBlur}
                placeholder="Describe your problem here..."
                rows={9}
                disabled={isBusy}
                ref={contentRef}
                aria-invalid={Boolean(fieldErrors.content)}
                aria-describedby={
                  fieldErrors.content ? "content-error" : undefined
                }
              />

              <div className={styles.editorFooter}>
                <span>{formData.content.trim().length} characters</span>
              </div>
            </div>

            {fieldErrors.content && (
              <p className={styles.fieldError} id="content-error">
                {fieldErrors.content}
              </p>
            )}
          </div>

          {/* AI feedback button */}
          <div className={styles.aiSection}>
            <button
              type="button"
              className={styles.aiButton}
              onClick={handleGetFeedback}
              disabled={isBusy}
            >
              {isCoaching ? (
                <>
                  <LoaderCircle className={styles.spinner} size={15} />
                  Getting suggestions...
                </>
              ) : (
                <>
                  <Sparkles size={15} />
                  AI suggestions
                </>
              )}
            </button>

            <span>Suggestions only. You still choose what to post.</span>
          </div>

          {coachState?.status === "error" && (
            <div className={styles.apiError} role="alert">
              {coachState.message}
            </div>
          )}

          {/* One Draft Coach panel: suggestions never edit the draft automatically. */}
          {coachState?.status === "success" && (
            <section
              className={styles.feedbackPanel}
              aria-labelledby="draft-coach-title"
              aria-live="polite"
            >
              <h3 id="draft-coach-title">
                <Sparkles size={17} />
                Draft Coach suggestions
              </h3>
              <p>
                Review each tip, edit your draft yourself, and mark the ones
                you choose to apply. Your draft was not changed automatically.
              </p>
              <ul className={styles.tipList}>
                {coachState.tips.map((tip, index) => {
                  const isApplied = coachState.appliedTips.includes(index);

                  return (
                    <li className={styles.tip} key={`${index}-${tip}`}>
                      <span>{tip}</span>
                      <button
                        aria-pressed={isApplied}
                        className={`${styles.applyTip} ${
                          isApplied ? styles.applyTipApplied : ""
                        }`}
                        onClick={() => toggleTipApplied(index)}
                        type="button"
                      >
                        {isApplied ? <Check size={14} aria-hidden /> : null}
                        {isApplied ? "Used" : "Mark as used"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* API error */}
          {error && (
            <div className={styles.apiError} role="alert">
              {error}
            </div>
          )}

          {/* Form actions */}
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.cancelButton}
              onClick={() => navigate("/dashboard")}
              disabled={isBusy}
            >
              Cancel
            </button>

            <button
              type="submit"
              className={styles.submitButton}
              disabled={isBusy}
            >
              {isSubmitting ? (
                <>
                  <LoaderCircle className={styles.spinner} size={15} />
                  Publishing...
                </>
              ) : (
                <>
                  Post Question
                  <Send size={15} />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}

export default PostQuestion;
