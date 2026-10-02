"use client";

import { useEffect, useRef, useState } from "react";
import type { ArticleContext, ChatMessage } from "@/lib/assistant/types";
import { AssistantMarkdown } from "./AssistantMarkdown";

function SparkIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 3l1.8 4.9L18.7 9l-4.9 1.8L12 15l-1.8-4.2L5.3 9l4.9-1.1L12 3z"
        fill="currentColor"
      />
      <path d="M18 14l.8 2.2L21 17l-2.2.8L18 20l-.8-2.2L15 17l2.2-.8L18 14z" fill="currentColor" opacity="0.7" />
    </svg>
  );
}

export function AssistantWidget({
  open,
  onClose,
  onOpen,
  messages,
  pending,
  article,
  onClearArticle,
  onSend,
  configured,
  suggestions,
}: {
  open: boolean;
  onClose: () => void;
  onOpen: () => void;
  messages: ChatMessage[];
  pending: boolean;
  article: ArticleContext | null;
  onClearArticle: () => void;
  onSend: (text: string) => void;
  configured: boolean;
  suggestions: string[];
}) {
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, pending, open]);

  if (!open) {
    return (
      <button
        onClick={onOpen}
        aria-label="Open Perch assistant"
        className="fixed bottom-4 right-4 z-30 flex items-center gap-2 rounded-full bg-[color:var(--color-brand)] px-4 py-3 text-sm font-semibold text-[color:var(--color-brand-ink)] shadow-xl transition-transform hover:scale-105"
      >
        <SparkIcon className="h-5 w-5" />
        <span className="hidden sm:inline">Ask Perch</span>
      </button>
    );
  }

  const submit = () => {
    const text = input;
    setInput("");
    onSend(text);
  };

  return (
    <div className="fixed bottom-4 right-4 z-40 flex h-[min(600px,calc(100vh-5rem))] w-[min(400px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] shadow-2xl animate-in">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[color:var(--color-border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-[color:var(--color-brand)] text-[color:var(--color-brand-ink)]">
            <SparkIcon className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-[color:var(--color-text)]">Perch Assistant</p>
            <p className="text-[11px] text-[color:var(--color-muted)]">Plain-English help</p>
          </div>
        </div>
        <button
          onClick={onClose}
          aria-label="Close assistant"
          className="text-[color:var(--color-faint)] hover:text-[color:var(--color-text)]"
        >
          ✕
        </button>
      </div>

      {!configured && (
        <div className="border-b border-[color:var(--color-warn)]/30 bg-[color:var(--color-warn-soft)] px-4 py-2 text-[11px] text-[color:var(--color-warn)]">
          The AI assistant isn&apos;t turned on yet — an Anthropic API key needs to be added to
          enable it.
        </div>
      )}

      {article && (
        <div className="flex items-center gap-2 border-b border-[color:var(--color-border)] bg-[color:var(--color-surface-2)] px-4 py-2">
          <span className="truncate text-[11px] text-[color:var(--color-muted)]">
            Re: {article.headline}
          </span>
          <button
            onClick={onClearArticle}
            aria-label="Clear article context"
            className="ml-auto text-[color:var(--color-faint)] hover:text-[color:var(--color-text)]"
          >
            ✕
          </button>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 && (
          <div>
            <p className="text-sm text-[color:var(--color-muted)]">
              Hi! I can explain the news and what&apos;s happening with your holdings — in plain
              English. Ask me anything.
            </p>
            <div className="mt-3 flex flex-col gap-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  onClick={() => onSend(s)}
                  className="rounded-lg border border-[color:var(--color-border)] px-3 py-2 text-left text-xs text-[color:var(--color-text)] hover:bg-[color:var(--color-surface-2)]"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div
              className={
                m.role === "user"
                  ? "max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-[color:var(--color-brand)] px-3 py-2 text-sm text-[color:var(--color-brand-ink)]"
                  : "max-w-[90%] min-w-0 break-words rounded-2xl rounded-bl-sm bg-[color:var(--color-surface-2)] px-3 py-2 text-sm text-[color:var(--color-text)]"
              }
            >
              {m.role === "user" ? m.content : <AssistantMarkdown content={m.content} />}
            </div>
          </div>
        ))}

        {pending && (
          <div className="flex justify-start">
            <div className="flex gap-1 rounded-2xl rounded-bl-sm bg-[color:var(--color-surface-2)] px-3 py-3">
              <Dot /> <Dot delay="0.15s" /> <Dot delay="0.3s" />
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <div className="border-t border-[color:var(--color-border)] p-3">
        <div className="flex items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            rows={1}
            placeholder="Ask about your holdings or the news…"
            className="max-h-28 min-h-[40px] flex-1 resize-none rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-bg)] px-3 py-2 text-sm text-[color:var(--color-text)] outline-none focus:border-[color:var(--color-brand)]"
          />
          <button
            onClick={submit}
            disabled={pending || !input.trim()}
            aria-label="Send"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[color:var(--color-brand)] text-[color:var(--color-brand-ink)] disabled:opacity-40"
          >
            ↑
          </button>
        </div>
        <p className="mt-2 text-center text-[10px] leading-relaxed text-[color:var(--color-faint)]">
          Educational only — not financial advice. Uses a summary of your holdings for context.
        </p>
      </div>
    </div>
  );
}

function Dot({ delay = "0s" }: { delay?: string }) {
  return (
    <span
      className="h-2 w-2 animate-bounce rounded-full bg-[color:var(--color-faint)]"
      style={{ animationDelay: delay }}
    />
  );
}
