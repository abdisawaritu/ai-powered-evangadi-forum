import { useState, isValidElement } from "react";
import ReactMarkdown from "react-markdown";
import { Copy, Check, BookOpen } from "lucide-react";
import styles from "./RagAnswerBody.module.css";

// ============================================
// COPYABLE CODE BLOCK
// ============================================

function CodeBlock({ code, language }) {
  const [copyStatus, setCopyStatus] = useState("idle");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("error");
    }
  };

  return (
    <div className={styles.codeBlock}>
      <div className={styles.codeHeader}>
        <span className={styles.language}>{language || "Code"}</span>

        <button
          type="button"
          className={styles.copyButton}
          onClick={handleCopy}
          aria-label="Copy code to clipboard"
        >
          {copyStatus === "copied" ? (
            <>
              <Check size={14} aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <Copy size={14} aria-hidden="true" />
              Copy
            </>
          )}
        </button>
      </div>

      <pre className={styles.codeContent}>
        <code>{code}</code>
      </pre>

      {copyStatus === "error" && (
        <p className={styles.copyError} role="alert">
          Could not copy the code. Please select and copy it manually.
        </p>
      )}

      {copyStatus === "copied" && (
        <span className={styles.srOnly} role="status">
          Code copied to clipboard.
        </span>
      )}
    </div>
  );
}

// ============================================
// MARKDOWN CODE BLOCK RENDERER
// ============================================

function MarkdownPre({ children }) {
  if (!isValidElement(children)) {
    return <pre>{children}</pre>;
  }

  const className = children.props.className || "";

  const language = /language-([\w-]+)/.exec(className)?.[1] || "";

  const code = String(children.props.children ?? "").replace(/\n$/, "");

  return <CodeBlock code={code} language={language} />;
}

// ============================================
// MARKDOWN COMPONENT CONFIGURATION
// ============================================

const markdownComponents = {
  pre: MarkdownPre,

  // Render links as text to avoid unverified
  // external destinations in generated answers.
  a: ({ children }) => <span>{children}</span>,

  // Do not load external images from AI answers.
  img: ({ alt }) => <span>{alt || "Image omitted"}</span>,
};

// ============================================
// MAIN RAG ANSWER COMPONENT
// ============================================

export default function RagAnswerBody({ answer, citations = [] }) {
  if (typeof answer !== "string" || !answer.trim()) {
    return null;
  }

  const validCitations = Array.isArray(citations)
    ? citations.filter(
        (citation) =>
          citation &&
          Number.isInteger(citation.ref) &&
          Number.isInteger(citation.chunkIndex),
      )
    : [];

  return (
    <div className={styles.answerBody}>
      {/* Render the AI-generated Markdown */}
      <div className={styles.markdown}>
        <ReactMarkdown components={markdownComponents} skipHtml>
          {answer}
        </ReactMarkdown>
      </div>

      {/* Display document citations */}
      {validCitations.length > 0 && (
        <section className={styles.sources}>
          <h5 className={styles.sourcesTitle}>
            <BookOpen size={16} aria-hidden="true" />
            Sources
          </h5>

          <ul className={styles.sourceList}>
            {validCitations.map((citation, index) => (
              <li
                key={`${citation.ref}-${citation.chunkIndex}-${index}`}
                className={styles.sourceItem}
              >
                <span className={styles.reference}>[{citation.ref}]</span>

                <span>Document chunk {citation.chunkIndex}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}