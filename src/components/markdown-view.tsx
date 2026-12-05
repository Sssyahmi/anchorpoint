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

/**
 * Auto-links GitHub issue and PR references (`#1234`, `PR #2846`, `owner/repo#123`)
 * in plain Markdown text while skipping code blocks, inline code, links, and URLs.
 */
function autolinkGithubRefs(markdown: string, repo?: string): string {
  const tokenRegex =
    /(```[\s\S]*?```|`[^`\n]+`|!?\[[^\]]*\]\([^)]+\)|https?:\/\/[^\s)<>]+)/g;
  const parts = markdown.split(tokenRegex);

  return parts
    .map((segment, idx) => {
      // Odd indices are matched protected tokens — leave untouched
      if (idx % 2 === 1) return segment;

      // 1. Cross-repo references: owner/repo#123
      let out = segment.replace(
        /\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)\b/g,
        "[$1#$2](https://github.com/$1/issues/$2)"
      );

      if (repo) {
        // 2. Explicit PR references: PR #2846 or pull request #2846
        out = out.replace(
          /\b(PR|pull request)\s+#(\d+)\b/gi,
          (_, prefix: string, num: string) =>
            `[${prefix} #${num}](https://github.com/${repo}/pull/${num})`
        );

        // 3. Same-repo issue/PR references: #2846 (GitHub redirects /issues/N to /pull/N if PR)
        out = out.replace(
          /(^|[\s([,;:])#(\d+)\b/g,
          (_, lead: string, num: string) =>
            `${lead}[#${num}](https://github.com/${repo}/issues/${num})`
        );
      }

      return out;
    })
    .join("");
}

function buildMarkdownComponents(issueRef?: MarkdownIssueRef): Components {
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
    input: ({ type, checked, ...props }) => {
      if (type === "checkbox") {
        return (
          <input
            type="checkbox"
            checked={Boolean(checked)}
            readOnly
            className="mr-1.5 accent-indigo-500 align-middle"
            {...props}
          />
        );
      }
      return <input type={type} {...props} />;
    },
    hr: () => <hr className="border-[var(--border-subtle)] my-3" />,
  };
}

export const MarkdownView = memo(function MarkdownView({
  content,
  issueRef,
  emptyText = "No description provided.",
}: {
  content: string;
  issueRef?: MarkdownIssueRef;
  emptyText?: string;
}) {
  const repo = issueRef?.repo;
  const number = issueRef?.number;

  const processed = useMemo(() => {
    if (!content) return "";
    const withImages = preprocessGithubImages(content);
    return autolinkGithubRefs(withImages, repo);
  }, [content, repo]);

  const components = useMemo(
    () =>
      buildMarkdownComponents(
        repo && number ? { repo, number } : undefined
      ),
    [repo, number]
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
