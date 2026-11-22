/**
 * Dashboard: default home after login; question list, quick actions, URL-driven search.
 * Data: `questionService` (keyword `q`, semantic `semantic`, or full list).
 */

import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  Clock,
  Library,
  MessageCircle,
  MessageSquare,
  MessagesSquare,
  PenSquare,
  UserRound,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { questionService } from "../../services/question/question.service";
import { isAuthoredByUser, timeAgo } from "../../lib/utils";
import ui from "../../styles/pageStates.module.css";
import styles from "./Dashboard.module.css";

const QUICK_ACTIONS = [
  {
    to: "/questions/ask",
    icon: PenSquare,
    label: "New question",
    value: "Ask",
    foot: "Share context and what you tried",
  },
  {
    to: "/my-questions",
    icon: Library,
    label: "Your topics",
    value: "Browse",
    foot: "Threads you authored",
  },
  {
    to: "/rag-documents",
    icon: BookOpen,
    label: "Knowledge base",
    value: "Explore",
    foot: "Library, uploads and context",
  },
];

/** Initials for the avatar bubble, e.g. "Abebe Kebede" -> "AK". */
function getInitials(author) {
  const first = author?.firstName?.trim()?.[0] ?? "";
  const last = author?.lastName?.trim()?.[0] ?? "";
  return (first + last).toUpperCase() || "?";
}

/** Stable hue from the author id so each person keeps the same avatar color. */
function avatarColor(author) {
  const seed = String(author?.id ?? author?.firstName ?? "0");
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  // Golden-angle spread keeps neighbouring ids visibly different.
  return `hsl(${Math.round(hash * 137.508) % 360}, 70%, 75%)`;
}

function QuestionCard({ question, isMine }) {
  const { author, answerCount = 0 } = question;
  const authorName = isMine
    ? "You"
    : [author?.firstName, author?.lastName].filter(Boolean).join(" ") ||
      "Unknown";

  return (
    <li>
      <Link
        to={`/question/${encodeURIComponent(question.questionHash)}`}
        className={`${styles.card} ${isMine ? styles["card--mine"] : ""}`}
      >
        <span
          className={styles.card__avatar}
          style={{ backgroundColor: avatarColor(author) }}
          aria-hidden
        >
          {getInitials(author)}
        </span>
        <span className={styles.card__body}>
          <span className={styles.card__top}>
            <span className={styles.card__title}>{question.title}</span>
            {isMine && <span className={styles.card__badge}>Yours</span>}
          </span>
          <span className={styles.card__excerpt}>{question.content}</span>
          <span className={styles.card__meta}>
            <span className={styles.card__replies}>
              <MessageSquare size={12} aria-hidden />
              {answerCount} {answerCount === 1 ? "reply" : "replies"}
            </span>
            <span>
              {timeAgo(question.createdAt)} by {authorName}
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
}

/** Quick-action links wait this long so the click pop is seen before the page changes. */
const NAV_DELAY_MS = 320;

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();

  // Card "pop + icon twist" on click. Cleared when the animation ends.
  const [popped, setPopped] = useState(null);
  const navTimer = useRef(null);
  useEffect(() => () => clearTimeout(navTimer.current), []);
  const pop = useCallback((key) => setPopped((cur) => cur ?? key), []);
  const endPop = (e) => {
    if (e.target === e.currentTarget) setPopped(null);
  };
  const handleActionClick = (e, to, key) => {
    const modified = e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
    if (e.defaultPrevented || e.button !== 0 || modified) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduced) return; // let the link navigate straight away
    e.preventDefault();
    if (navTimer.current) return; // already on its way
    pop(key);
    navTimer.current = setTimeout(() => {
      navTimer.current = null;
      navigate(to);
    }, NAV_DELAY_MS);
  };
  const [searchParams] = useSearchParams();
  const keyword = searchParams.get("q")?.trim() || "";
  const semantic = searchParams.get("semantic")?.trim() || "";
  const isSearching = Boolean(keyword || semantic);

  // One result per request key; loading is derived (no setState in the effect body).
  const requestKey = `${semantic ? "semantic" : "keyword"}:${semantic || keyword}`;
  const [result, setResult] = useState({
    key: null,
    questions: [],
    error: "",
  });
  const isLoading = result.key !== requestKey;
  const questions = useMemo(
    () => (isLoading ? [] : result.questions),
    [isLoading, result.questions],
  );
  const error = isLoading ? "" : result.error;

  // Refetch whenever the URL search changes; ignore stale responses.
  useEffect(() => {
    let cancelled = false;

    const request = semantic
      ? questionService.searchQuestionsSemantic(semantic)
      : questionService.getQuestions({ search: keyword });

    request
      .then((data) => {
        if (!cancelled)
          setResult({ key: requestKey, questions: data, error: "" });
      })
      .catch((err) => {
        if (!cancelled)
          setResult({
            key: requestKey,
            questions: [],
            // Semantic errors carry useful hints (e.g. minimum length); list errors stay generic.
            error: (semantic && err.message) || "Failed to load questions.",
          });
      });

    return () => {
      cancelled = true;
    };
  }, [keyword, semantic, requestKey]);

  const stats = useMemo(
    () => ({
      questions: questions.length,
      replies: questions.reduce((sum, q) => sum + (q.answerCount || 0), 0),
      unanswered: questions.filter((q) => !q.answerCount).length,
      yours: questions.filter((q) => isAuthoredByUser(q, user)).length,
    }),
    [questions, user],
  );

  const pct = (n) =>
    stats.questions ? Math.round((n / stats.questions) * 100) : 0;
  const statCards = [
    {
      label: "Questions",
      value: stats.questions,
      icon: MessagesSquare,
      foot: stats.questions - stats.unanswered,
      footText: "answered",
    },
    {
      label: "Replies",
      value: stats.replies,
      icon: MessageCircle,
      foot: stats.questions
        ? (stats.replies / stats.questions).toFixed(1)
        : "0.0",
      footText: "per thread",
    },
    {
      label: "Unanswered",
      value: stats.unanswered,
      icon: Clock,
      foot: `${pct(stats.unanswered)}%`,
      footText: "still need an answer",
    },
    {
      label: "Yours",
      value: stats.yours,
      icon: UserRound,
      foot: `${pct(stats.yours)}%`,
      footText: "of this feed",
    },
  ];

  const firstName = user?.firstName?.trim();
  const welcomeLine = firstName
    ? `Good to see you, ${firstName}.`
    : "Welcome to the forum.";

  let feedBadge = "Newest threads";
  let feedSubtitle = "Your threads use a slim left accent in this list.";
  if (semantic) {
    feedBadge = "AI matches";
    feedSubtitle = `Questions conceptually similar to “${semantic}”.`;
  } else if (keyword) {
    feedBadge = "Search results";
    feedSubtitle = `Questions matching “${keyword}”.`;
  }

  let feedContent;
  if (isLoading) {
    feedContent = (
      <div
        className={`${ui.pageStates__message} ${ui["pageStates__message--loading"]}`}
      >
        Loading recent questions...
      </div>
    );
  } else if (error) {
    feedContent = (
      <div className={styles.feed__state}>
        <div
          role="alert"
          className={`${ui.pageStates__message} ${ui["pageStates__message--error"]}`}
        >
          {error}
        </div>
      </div>
    );
  } else if (questions.length === 0) {
    feedContent = (
      <div className={styles.feed__state}>
        <div
          className={`${ui.pageStates__message} ${ui["pageStates__message--empty"]}`}
        >
          {isSearching
            ? "No questions found. Try different words or another search mode."
            : "No questions found. Be the first to ask!"}
        </div>
      </div>
    );
  } else {
    feedContent = (
      <ul className={styles.list}>
        {questions.map((q) => (
          <QuestionCard
            key={q.questionHash || q.id}
            question={q}
            isMine={isAuthoredByUser(q, user)}
          />
        ))}
      </ul>
    );
  }

  return (
    <div className={styles.dashboard}>
      <section className={`${styles.hero} ${styles.glass} ${styles.glassBlur}`}>
        <p className={styles.hero__eyebrow}>Forum home</p>
        <h1 className={styles.hero__title}>{welcomeLine}</h1>
        <p className={styles.hero__lead}>
          Start a topic, revisit your own threads, or skim the live feed. Search
          above works from any page once you are back on Home.
        </p>

        <div className={styles.actions}>
          {QUICK_ACTIONS.map(({ to, icon, label, value, foot }) => (
            <Link
              key={to}
              to={to}
              className={`${styles.stat} ${styles.statLink} ${styles.glass} ${
                styles.glassInteractive
              } ${popped === to ? styles.popped : ""}`}
              onClick={(e) => handleActionClick(e, to, to)}
              onAnimationEnd={endPop}
            >
              <span className={styles.stat__icon} aria-hidden>
                {createElement(icon, { size: 20 })}
              </span>
              <span className={styles.stat__main}>
                <span className={styles.stat__label}>{label}</span>
                <strong className={styles.stat__value}>{value}</strong>
              </span>
              <span className={styles.stat__foot} title={foot}>
                {foot}
              </span>
            </Link>
          ))}
        </div>

        {!isSearching &&
          (isLoading
            ? !error && (
                <p className={styles.hero__note}>
                  Loading snapshot for the list below...
                </p>
              )
            : !error && (
                <div className={styles.snapshot}>
                  <p className={styles.hero__note}>
                    Figures below describe the newest threads in this feed (up
                    to 100 from the API).
                  </p>
                  <ul className={styles.stats}>
                    {statCards.map(({ label, value, icon, foot, footText }) => (
                      <li
                        key={label}
                        className={`${styles.stat} ${styles.glass} ${
                          popped === label ? styles.popped : ""
                        }`}
                        onClick={() => pop(label)}
                        onAnimationEnd={endPop}
                      >
                        <span className={styles.stat__icon} aria-hidden>
                          {createElement(icon, { size: 20 })}
                        </span>
                        <span className={styles.stat__main}>
                          <span className={styles.stat__label}>{label}</span>
                          <strong className={styles.stat__value}>
                            {value}
                          </strong>
                        </span>
                        <span className={styles.stat__foot}>
                          {foot} {footText}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
      </section>

      <section
        className={`${styles.feed} ${styles.glass} ${styles.glassBlur}`}
        aria-live="polite"
      >
        <header className={styles.feed__header}>
          <div>
            <h2 className={styles.feed__title}>Discussion feed</h2>
            <p className={styles.feed__subtitle}>{feedSubtitle}</p>
          </div>
          <span className={styles.feed__badge}>{feedBadge}</span>
        </header>
        {feedContent}
      </section>
    </div>
  );
}
