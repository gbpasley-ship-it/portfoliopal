"use client";

import { useState } from "react";
import { useAssistant } from "@/components/assistant/AssistantProvider";
import { useJson } from "@/hooks/useJson";
import type { NewsResponse } from "@/lib/api-types";
import { NewsList } from "@/components/news/NewsList";
import { DemoBadge } from "@/components/ui/DemoBadge";

const SECTORS = [
  "Technology",
  "Semiconductors",
  "Artificial intelligence",
  "Energy",
  "Healthcare",
  "Financials",
  "Consumer",
  "ETFs & index funds",
];

const MARKET_QUESTIONS = [
  "What's moving the market today?",
  "What does the Federal Reserve do, and why does it matter for stocks?",
  "How do interest rates affect the stock market?",
  "What's the difference between micro and macro news?",
];

const BASICS = [
  "What is a P/E ratio?",
  "What are company earnings?",
  "What is an ETF?",
  "What is diversification, and why does it matter?",
  "What is market cap?",
  "What's the difference between a stock and a bond?",
];

function Chips({ items, onPick }: { items: string[]; onPick: (item: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <button
          key={item}
          onClick={() => onPick(item)}
          className="rounded-full border border-[color:var(--color-border)] px-3 py-1.5 text-sm text-[color:var(--color-text)] transition-colors hover:border-[color:var(--color-brand)] hover:bg-[color:var(--color-surface-2)]"
        >
          {item}
        </button>
      ))}
    </div>
  );
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-7">
      <h2 className="text-sm font-semibold text-[color:var(--color-text)]">{title}</h2>
      {subtitle && <p className="mb-3 mt-0.5 text-xs text-[color:var(--color-muted)]">{subtitle}</p>}
      {!subtitle && <div className="mb-3" />}
      {children}
    </section>
  );
}

export function LearnView() {
  const { ask } = useAssistant();
  const [q, setQ] = useState("");
  const market = useJson<NewsResponse>("/api/news?scope=market&limit=6", { refreshMs: 180000 });

  const submit = () => {
    const text = q.trim();
    if (!text) return;
    setQ("");
    ask(text);
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6">
      <header>
        <h1 className="text-xl font-semibold text-[color:var(--color-text)]">Learn</h1>
        <p className="mt-1 text-sm text-[color:var(--color-muted)]">
          Pick a topic or ask a question — the Perch assistant explains it in plain English.
          Educational only, never advice.
        </p>
      </header>

      {/* Ask anything */}
      <div className="mt-4 flex gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="Ask anything about investing or the market…"
          className="flex-1 rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-bg)] px-3 py-2.5 text-sm text-[color:var(--color-text)] outline-none focus:border-[color:var(--color-brand)]"
        />
        <button
          onClick={submit}
          className="rounded-lg bg-[color:var(--color-brand)] px-5 py-2.5 text-sm font-semibold text-[color:var(--color-brand-ink)] hover:opacity-90"
        >
          Ask
        </button>
      </div>

      <Section
        title="What sector are you interested in?"
        subtitle="Tap one to learn what's happening in it and what tends to drive it."
      >
        <Chips
          items={SECTORS}
          onPick={(s) =>
            ask(`In simple terms, what's happening in the ${s} sector lately, and what usually drives it?`)
          }
        />
      </Section>

      <Section title="Understand the market right now" subtitle="Big-picture questions, answered simply.">
        <Chips items={MARKET_QUESTIONS} onPick={(item) => ask(item)} />
      </Section>

      <Section title="Investing basics" subtitle="The everyday terms, in plain English.">
        <Chips items={BASICS} onPick={(item) => ask(item)} />
      </Section>

      <section className="mt-8">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[color:var(--color-text)]">Today in the markets</h2>
          <DemoBadge />
        </div>
        <p className="mb-3 text-xs text-[color:var(--color-muted)]">
          Recent market headlines — tap{" "}
          <span className="font-medium text-[color:var(--color-brand-text)]">Explain in plain English</span>{" "}
          on any of them to have the assistant break it down.
        </p>
        <NewsList articles={market.data?.articles} loading={market.loading} />
      </section>
    </div>
  );
}
