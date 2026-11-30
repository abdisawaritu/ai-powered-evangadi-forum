/**
 * Renders RAG "answer" text as Markdown (incl. fenced code) with readable styling.
 */
import { useCallback, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { Copy, Check } from "lucide-react";
import styles from "./RagAnswerBody.module.css";

/**
 * @param {{ children: string }} props
 */
export default function RagAnswerBody({ children }) {
  const text = typeof children === "string" ? children : "";
  if (!text.trim()) return null;

  return (
    <div className={styles.root}>
      <ReactMarkdown
        components={{
          p: ({ node: _n, ...props }) => <p className={styles.p} {...props} />,
          ul: ({ node: _n, ...props }) => (
            <ul className={styles.ul} {...props} />
          ),
          ol: ({ node: _n, ...props }) => (
            <ol className={styles.ol} {...props} />
          ),
          li: ({ node: _n, ...props }) => (
            <li className={styles.li} {...props} />
          ),
          h2: ({ node: _n, ...props }) => (
            <h2 className={styles.h2} {...props} />
          ),
          h3: ({ node: _n, ...props }) => (
            <h3 className={styles.h3} {...props} />
          ),
          blockquote: ({ node: _n, ...props }) => (
            <blockquote className={styles.blockquote} {...props} />
          ),
          a: ({ node: _n, ...props }) => (
            <a
              className={styles.a}
              target="_blank"
              rel="noreferrer noopener"
              {...props}
            />
          ),
          hr: ({ node: _n, ...props }) => (
            <hr className={styles.hr} {...props} />
          ),
          pre: ({ node: _n, children: preChildren }) => (
            <CodeBlock>{preChildren}</CodeBlock>
          ),
          code: ({ node: _n, className, children, ...props }) => {
            const isFence = Boolean(className?.trim());
            if (isFence) {
              return (
                <code className={className} {...props}>
                  {children}
                </code>
              );
            }
            return (
              <code className={styles.inlineCode} {...props}>
                {children}
              </code>
            );
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

function CodeBlock({ children }) {
  const preRef = useRef(null);
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    const raw = preRef.current?.textContent ?? "";
    try {
      await navigator.clipboard.writeText(raw);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }, []);

  const codeChild = Array.isArray(children) ? children[0] : children;
  const cls = codeChild?.props?.className;
  const langMatch =
    typeof cls === "string" ? cls.match(/language-([\w+#.-]+)/) : null;
  const langLabel = langMatch ? langMatch[1] : "code";

  return (
    <div className={styles.codeWrap}>
      <div className={styles.codeToolbar}>
        <span className={styles.codeLang}>{langLabel}</span>
        <button
          type="button"
          className={styles.copyBtn}
          onClick={handleCopy}
          aria-label={copied ? "Copied to clipboard" : "Copy code to clipboard"}
        >
          {copied ? (
            <>
              <Check size={14} aria-hidden />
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
              <Copy size={14} aria-hidden />
              <Copy size={14} aria-hidden="true" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre ref={preRef} className={styles.pre}>
        {children}
      </pre>
    </div>
  );
}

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
