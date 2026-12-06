import { useEffect, useRef, useState } from "react";
import {
  Bot,
  Maximize2,
  MessageCircle,
  Minimize2,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { chatService } from "../../services/chat/chat.service.js";
import RagAnswerBody from "../../components/RagAnswerBody/RagAnswerBody.jsx";
import styles from "./Chat.module.css";

const INITIAL_MESSAGE = {
  role: "assistant",
  content:
    "Hi! I’m your programming assistant. Ask me about JavaScript, React, Node.js, Express, MySQL, HTML, CSS, debugging, or forum help.",
};

export default function Chat() {
  const [isOpen, setIsOpen] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([INITIAL_MESSAGE]);
  const [input, setInput] = useState("");
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const messagesEndRef = useRef(null);

  const loadSessions = async () => {
    try {
      setLoadingSessions(true);
      setSessions(await chatService.getSessions());
    } catch (err) {
      setError(err.message || "Unable to load conversations.");
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    void loadSessions();
  }, []);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, sending, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (event) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isOpen]);

  const startNewChat = () => {
    setActiveSessionId(null);
    setMessages([INITIAL_MESSAGE]);
    setInput("");
    setError("");
  };

  const openSession = async (sessionId) => {
    if (!sessionId) {
      startNewChat();
      return;
    }
    try {
      setLoadingMessages(true);
      setError("");
      const rows = await chatService.getMessages(sessionId);
      setActiveSessionId(sessionId);
      setMessages(rows.length ? rows : [INITIAL_MESSAGE]);
    } catch (err) {
      setError(err.message || "Unable to open this conversation.");
    } finally {
      setLoadingMessages(false);
    }
  };

  const deleteSession = async () => {
    if (!activeSessionId) return;
    if (!window.confirm("Delete this conversation permanently?")) return;
    try {
      await chatService.deleteSession(activeSessionId);
      setSessions((rows) =>
        rows.filter((row) => row.session_id !== activeSessionId),
      );
      startNewChat();
    } catch (err) {
      setError(err.message || "Unable to delete this conversation.");
    }
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    const text = input.trim();
    if (!text || sending) return;

    setSending(true);
    setError("");
    setInput("");
    setMessages((rows) => [...rows, { role: "user", content: text }]);

    try {
      const result = await chatService.sendMessage({
        message: text,
        sessionId: activeSessionId,
      });
      if (result.sessionId) setActiveSessionId(result.sessionId);
      setMessages((rows) => [
        ...rows,
        { role: "assistant", content: result.reply },
      ]);
      await loadSessions();
    } catch (err) {
      setError(err.message || "The assistant could not respond.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={styles.widget}>
      {isOpen && (
        <section
          className={styles.window}
          role="dialog"
          aria-label="Evangadi AI Assistant"
        >
          <header className={styles.header}>
            <div className={styles.headerIdentity}>
              <span className={styles.headerIcon} aria-hidden>
                <Bot size={18} />
              </span>
              <div>
                <h2>Evangadi AI Assistant</h2>
                <p>Programming support</p>
              </div>
            </div>
            <div className={styles.headerActions}>
              <button
                type="button"
                onClick={startNewChat}
                aria-label="Start new chat"
                title="New chat"
              >
                <Plus size={17} />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Minimize chat"
                title="Minimize"
              >
                <Minimize2 size={17} />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close chat"
                title="Close"
              >
                <X size={18} />
              </button>
            </div>
          </header>

          <div className={styles.historyBar} aria-label="Chat history">
            <MessageCircle size={15} aria-hidden="true" />
            {loadingSessions ? (
              <span className={styles.historyState}>
                Loading conversations…
              </span>
            ) : (
              <select
                value={activeSessionId || ""}
                onChange={(event) => void openSession(event.target.value)}
                aria-label="Open conversation"
              >
                <option value="">New conversation</option>
                {sessions.map((session) => (
                  <option key={session.session_id} value={session.session_id}>
                    {session.title || `Conversation ${session.session_id}`}
                  </option>
                ))}
              </select>
            )}
            {activeSessionId && (
              <button
                type="button"
                className={styles.historyDelete}
                onClick={() => void deleteSession()}
                aria-label="Delete conversation"
                title="Delete conversation"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>

          <div className={styles.conversation}>
            <div className={styles.messages}>
              {loadingMessages ? (
                <p className={styles.state}>Loading conversation…</p>
              ) : (
                messages.map((message, index) => (
                  <article
                    key={`${message.role}-${index}`}
                    className={`${styles.message} ${
                      message.role === "assistant"
                        ? styles.assistant
                        : styles.user
                    }`}
                  >
                    {message.role === "assistant" && (
                      <div className={styles.avatar} aria-hidden>
                        <Bot size={15} />
                      </div>
                    )}
                    <div className={styles.bubble}>
                      {message.role === "assistant" ? (
                        <RagAnswerBody>{message.content}</RagAnswerBody>
                      ) : (
                        <p>{message.content}</p>
                      )}
                    </div>
                  </article>
                ))
              )}

              {sending && (
                <article className={`${styles.message} ${styles.assistant}`}>
                  <div className={styles.avatar} aria-hidden>
                    <Bot size={15} />
                  </div>
                  <div className={`${styles.bubble} ${styles.typing}`}>
                    Thinking<span>.</span>
                    <span>.</span>
                    <span>.</span>
                  </div>
                </article>
              )}
              <div ref={messagesEndRef} />
            </div>

            {error && (
              <div className={styles.error} role="alert">
                {error}
              </div>
            )}

            <form className={styles.composer} onSubmit={sendMessage}>
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder="Ask a programming question…"
                maxLength={2000}
                disabled={sending}
                rows={2}
                aria-label="Chat message"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                title="Send message"
              >
                <Send size={17} />
              </button>
            </form>
          </div>
        </section>
      )}

      <button
        type="button"
        className={`${styles.launcher} ${isOpen ? styles.launcherHidden : ""}`}
        onClick={() => setIsOpen(true)}
        aria-label="Open Evangadi AI Assistant"
        title="Evangadi AI Assistant"
      >
        {isOpen ? <Maximize2 size={22} /> : <Bot size={22} />}
      </button>
    </div>
  );
}
