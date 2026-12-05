"use client";

import { memo, useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const REMARK_PLUGINS = [remarkGfm];

export interface MarkdownIssueRef {
  repo: string;
  number: number;
}

const GITHUB_IMAGE_HOSTS = new Set([
  "github.com",
  "user-images.githubusercontent.com",
  "private-user-images.githubusercontent.com",
  "raw.githubusercontent.com",
  "camo.githubusercontent.com",
]);

function shouldProxyImage(src: string): boolean {
  try {
    const u = new URL(src);
    return u.protocol === "https:" && GITHUB_IMAGE_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

function isSafeHref(raw: string | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (trimmed.startsWith("#") || trimmed.startsWith("/api/gh-image?")) {
    return true;
  }
  try {
    const u = new URL(trimmed);
    return (
      u.protocol === "https:" ||
      u.protocol === "http:" ||
      u.protocol === "mailto:"
    );
  } catch {
    return false;
  }
}

function isSafeImageSrc(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.startsWith("/api/gh-image?")) return true;
  try {
    const u = new URL(trimmed);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Safely converts GitHub's pasted HTML `<img ... src="..." />` tags into
 * standard Markdown image syntax `![alt](src)` without enabling raw HTML.
 */
function preprocessGithubImages(markdown: string): string {
  return markdown.replace(/<img\b([^>]*?)\/?>/gi, (full, attrs: string) => {
    const srcMatch =
      attrs.match(/\bsrc\s*=\s*"([^"]+)"/i) ||
      attrs.match(/\bsrc\s*=\s*'([^']+)'/i);
    if (!srcMatch) return full;
    const src = srcMatch[1].trim();
    const altMatch =
      attrs.match(/\balt\s*=\s*"([^"]*)"/i) ||
      attrs.match(/\balt\s*=\s*'([^']*)'/i);
    const alt = (altMatch?.[1] || "image").replace(/[\[\]]/g, "");
    return `\n![${alt}](${src})\n`;
  });
}

const TASK_ITEM_LINE_REGEX = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\](?:\s|$))/;

/**
 * Maps 1-based line numbers of GFM task list items (ignoring fenced code blocks)
 * to their 0-based task index. Pure and StrictMode-safe.
 */
function mapTaskItemLines(markdown: string): Map<number, number> {
  const map = new Map<number, number>();
  const lines = markdown.split(/\r?\n/);
  let inFence = false;
  let fenceChar = "";
  let taskIdx = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const ch = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
      } else if (ch === fenceChar) {
        inFence = false;
        fenceChar = "";
      }
      continue;
    }
    if (!inFence && TASK_ITEM_LINE_REGEX.test(line)) {
      map.set(i + 1, taskIdx++);
    }
  }
  return map;
}

/**
 * Toggles the Nth (0-based) GFM task list checkbox in raw Markdown while
 * skipping fenced code blocks. Returns the updated Markdown or null if not found.
 */
export function toggleTaskCheckboxInMarkdown(
  markdown: string,
  targetIndex: number
): string | null {
  const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
  const lines = markdown.split(/\r?\n/);
  let inFence = false;
  let fenceChar = "";
  let taskIdx = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const ch = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
      } else if (ch === fenceChar) {
        inFence = false;
        fenceChar = "";
      }
      continue;
    }
    if (inFence) continue;
    const match = line.match(TASK_ITEM_LINE_REGEX);
    if (match) {
      if (taskIdx === targetIndex) {
        const nextMark = match[2] === " " ? "x" : " ";
        lines[i] = line.replace(TASK_ITEM_LINE_REGEX, `$1${nextMark}$3`);
        return lines.join(eol);
      }
      taskIdx++;
    }
  }
  return null;
}

/**
 * Auto-links GitHub issue and PR references (`#1234`, `PR #2846`, `owner/repo#123`)
 * in a single pass while skipping code blocks, inline code, existing links, and URLs.
 */
function autolinkGithubRefs(markdown: string, repo?: string): string {
  const tokenRegex =
    /(```[\s\S]*?```|`[^`\n]+`|!?\[[^\]]*\]\([^)]+\)|https?:\/\/[^\s)<>]+)/g;
  const parts = markdown.split(tokenRegex);

  return parts
    .map((segment, idx) => {
      // Odd indices are matched protected tokens — leave untouched
      if (idx % 2 === 1) return segment;

      if (!repo) {
        return segment.replace(
          /\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)\b/g,
          "[$1#$2](https://github.com/$1/issues/$2)"
        );
      }

      // Single-pass replacement so `PR #123` is never double-matched by `#123`
      return segment.replace(
        /\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)\b|\b(PR|pull request)\s+#(\d+)\b|(^|[\s([,;:])#(\d+)\b/gi,
        (
          full,
          crossRepo: string | undefined,
          crossNum: string | undefined,
          prPrefix: string | undefined,
          prNum: string | undefined,
          sameLead: string | undefined,
          sameNum: string | undefined
        ) => {
          if (crossRepo && crossNum) {
            return `[${crossRepo}#${crossNum}](https://github.com/${crossRepo}/issues/${crossNum})`;
          }
          if (prPrefix && prNum) {
            return `[${prPrefix} #${prNum}](https://github.com/${repo}/pull/${prNum})`;
          }
          if (sameNum !== undefined) {
            return `${sameLead ?? ""}[#${sameNum}](https://github.com/${repo}/issues/${sameNum})`;
          }
          return full;
        }
      );
    })
    .join("");
}

function buildMarkdownComponents(
  issueRef: MarkdownIssueRef | undefined,
  taskLineMap: Map<number, number>,
  onToggleCheckbox?: (taskIndex: number, nextChecked: boolean) => void,
  checkboxDisabled?: boolean
): Components {
  return {
    h1: ({ children }) => (
      <h1 className="text-lg font-semibold mt-4 mb-1.5 border-b border-[var(--border-subtle)] pb-1">
        {children}
      </h1>
    ),
    h2: ({ children }) => (
      <h2 className="text-base font-semibold mt-4 mb-1.5 border-b border-[var(--border-subtle)] pb-1">
        {children}
      </h2>
    ),
    h3: ({ children }) => (
      <h3 className="text-sm font-semibold mt-3 mb-1">{children}</h3>
    ),
    p: ({ children }) => (
      <p className="text-sm leading-relaxed text-[var(--text-primary)]">
        {children}
      </p>
    ),
    ul: ({ children }) => (
      <ul className="list-disc pl-5 space-y-1">{children}</ul>
    ),
    ol: ({ children }) => (
      <ol className="list-decimal pl-5 space-y-1">{children}</ol>
    ),
    li: ({ children }) => <li className="text-sm">{children}</li>,
    a: ({ href, children }) => {
      if (!isSafeHref(href)) {
        return <span className="text-[var(--text-secondary)]">{children}</span>;
      }
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--accent-soft-text)] hover:underline underline-offset-2"
        >
          {children}
        </a>
      );
    },
    img: ({ src, alt }) => {
      const rawSrc = typeof src === "string" ? src : "";
      if (!rawSrc || !isSafeImageSrc(rawSrc)) return null;

      let resolvedSrc = rawSrc;
      if (shouldProxyImage(rawSrc)) {
        const params = new URLSearchParams({ url: rawSrc });
        if (issueRef?.repo && issueRef?.number) {
          params.set("repo", issueRef.repo);
          params.set("number", String(issueRef.number));
        }
        resolvedSrc = `/api/gh-image?${params.toString()}`;
      }

      return (
        <a
          href={resolvedSrc}
          target="_blank"
          rel="noopener noreferrer"
          title="Click to open full image in new tab"
          className="block my-2"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={resolvedSrc}
            alt={alt || "GitHub attachment"}
            loading="lazy"
            className="max-w-full max-h-[460px] w-auto h-auto rounded-lg border border-border bg-sidebar object-contain"
          />
        </a>
      );
    },
    blockquote: ({ children }) => (
      <blockquote className="border-l-2 border-[var(--accent)] pl-3 text-[var(--text-secondary)] italic">
        {children}
      </blockquote>
    ),
    code: ({ className, children, ...props }) => {
      const isBlock = Boolean(className);
      if (isBlock) {
        return (
          <code
            className="block font-mono text-xs bg-[var(--bg-code)] border border-[var(--border-subtle)] rounded-md p-3 overflow-x-auto text-[var(--text-primary)]"
            {...props}
          >
            {children}
          </code>
        );
      }
      return (
        <code
          className="font-mono text-xs px-1.5 py-0.5 rounded bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)]"
          {...props}
        >
          {children}
        </code>
      );
    },
    pre: ({ children }) => <pre className="my-2">{children}</pre>,
    table: ({ children }) => (
      <div className="overflow-x-auto my-2">
        <table className="w-full text-xs border-collapse border border-[var(--border-subtle)]">
          {children}
        </table>
      </div>
    ),
    th: ({ children }) => (
      <th className="text-left font-medium px-2.5 py-1.5 bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)]">
        {children}
      </th>
    ),
    td: ({ children }) => (
      <td className="px-2.5 py-1.5 border border-[var(--border-subtle)]">
        {children}
      </td>
    ),
    input: ({ type, checked, node, disabled, ...props }) => {
      if (type === "checkbox") {
        const line = node?.position?.start?.line;
        const taskIndex =
          typeof line === "number" ? taskLineMap.get(line) : undefined;
        const isChecked = Boolean(checked);

        if (onToggleCheckbox && taskIndex !== undefined) {
          return (
            <input
              type="checkbox"
              checked={isChecked}
              disabled={Boolean(checkboxDisabled)}
              onChange={() => onToggleCheckbox(taskIndex, !isChecked)}
              title="Click to toggle on GitHub"
              className="mr-1.5 accent-[var(--primary)] align-middle cursor-pointer disabled:opacity-50 disabled:cursor-wait"
            />
          );
        }

        return (
          <input
            type="checkbox"
            checked={isChecked}
            readOnly
            disabled={disabled ?? true}
            className="mr-1.5 accent-[var(--primary)] align-middle"
          />
        );
      }
      return <input type={type} disabled={disabled} {...props} />;
    },
    hr: () => <hr className="border-[var(--border-subtle)] my-3" />,
  };
}

export const MarkdownView = memo(function MarkdownView({
  content,
  issueRef,
  emptyText = "No description provided.",
  onToggleCheckbox,
  checkboxDisabled = false,
}: {
  content: string;
  issueRef?: MarkdownIssueRef;
  emptyText?: string;
  onToggleCheckbox?: (taskIndex: number, nextChecked: boolean) => void;
  checkboxDisabled?: boolean;
}) {
  const repo = issueRef?.repo;
  const number = issueRef?.number;

  const processed = useMemo(() => {
    if (!content) return "";
    const withImages = preprocessGithubImages(content);
    return autolinkGithubRefs(withImages, repo);
  }, [content, repo]);

  const taskLineMap = useMemo(() => mapTaskItemLines(processed), [processed]);

  const components = useMemo(
    () =>
      buildMarkdownComponents(
        repo && number ? { repo, number } : undefined,
        taskLineMap,
        onToggleCheckbox,
        checkboxDisabled
      ),
    [repo, number, taskLineMap, onToggleCheckbox, checkboxDisabled]
  );

  if (!processed.trim()) {
    return (
      <p className="text-sm italic text-[var(--text-muted)]">{emptyText}</p>
    );
  }

  return (
    <div className="space-y-3 text-sm leading-relaxed text-[var(--text-primary)] break-words">
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={components}>
        {processed}
      </ReactMarkdown>
    </div>
  );
});
