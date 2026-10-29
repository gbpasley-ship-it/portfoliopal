"use client";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Renders the assistant's Markdown replies inside the narrow chat bubble.
 * Raw HTML in the reply is ignored (react-markdown's default), so this is
 * safe for model output. Headings are deliberately small — at chat width a
 * full-size h1 would swamp the answer.
 */
const components: Components = {
  h1: ({ children }) => <p className="mb-1.5 mt-3 text-[15px] font-semibold first:mt-0">{children}</p>,
  h2: ({ children }) => <p className="mb-1 mt-3 text-sm font-semibold first:mt-0">{children}</p>,
  h3: ({ children }) => <p className="mb-1 mt-2.5 text-sm font-semibold first:mt-0">{children}</p>,
  h4: ({ children }) => <p className="mb-1 mt-2 text-sm font-semibold first:mt-0">{children}</p>,
  p: ({ children }) => <p className="my-2 leading-relaxed first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5 first:mt-0 last:mb-0">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5 first:mt-0 last:mb-0">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed marker:text-[color:var(--color-muted)]">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-[color:var(--color-text)]">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[color:var(--color-brand-text)] underline underline-offset-2"
    >
      {children}
    </a>
  ),
  code: ({ children }) => (
    <code className="rounded bg-[color:var(--color-bg)] px-1 py-0.5 font-mono text-[12px]">{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-lg bg-[color:var(--color-bg)] p-2 text-[12px]">{children}</pre>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-2 border-l-2 border-[color:var(--color-border)] pl-3 text-[color:var(--color-muted)]">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-3 border-[color:var(--color-border)]" />,
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-xs">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b border-[color:var(--color-border)] px-2 py-1 text-left font-semibold">{children}</th>
  ),
  td: ({ children }) => <td className="border-b border-[color:var(--color-border-soft)] px-2 py-1">{children}</td>,
};

export function AssistantMarkdown({ content }: { content: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
      {content}
    </ReactMarkdown>
  );
}
