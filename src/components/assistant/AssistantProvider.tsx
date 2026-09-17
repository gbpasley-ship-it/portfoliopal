"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePortfolio } from "@/hooks/usePortfolio";
import { useStatus } from "@/hooks/useStatus";
import type { AssistantResponse, QuotesResponse } from "@/lib/api-types";
import { aggregatePositions, summarize, uniqueSymbols } from "@/lib/portfolio/math";
import type {
  ArticleContext,
  ChatMessage,
  PortfolioContext,
} from "@/lib/assistant/types";
import { AssistantWidget } from "./AssistantWidget";

interface AssistantController {
  open: () => void;
  explainArticle: (article: ArticleContext) => void;
}

const Ctx = createContext<AssistantController | null>(null);

export function useAssistant(): AssistantController {
  const ctx = useContext(Ctx);
  // Safe no-op fallback so components work even outside the provider.
  return ctx ?? { open: () => {}, explainArticle: () => {} };
}

const SUGGESTIONS = [
  "What's moving my portfolio today?",
  "Explain my biggest holding simply",
  "What's happening in the market?",
];

export function AssistantProvider({ children }: { children: React.ReactNode }) {
  const { holdings } = usePortfolio();
  const status = useStatus();

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState(false);
  const [article, setArticle] = useState<ArticleContext | null>(null);
  const portfolioRef = useRef<PortfolioContext | null>(null);

  const symbols = useMemo(() => uniqueSymbols(holdings).sort(), [holdings]);

  // Refresh portfolio context (with live-ish P&L) whenever the panel opens.
  useEffect(() => {
    if (!open || symbols.length === 0) return;
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`/api/quote?symbols=${symbols.join(",")}`);
        const json = (await res.json()) as QuotesResponse;
        if (!alive) return;
        const quotes = json.quotes ?? {};
        const names: Record<string, string> = {};
        for (const [sym, q] of Object.entries(quotes)) if (q?.name) names[sym] = q.name;
        const positions = aggregatePositions(holdings, quotes, names);
        const summary = summarize(positions);
        portfolioRef.current = {
          totalValue: summary.marketValue,
          dayChangePct: summary.dayChangePct,
          totalReturnPct: summary.unrealizedPLPct,
          demo: status ? !status.pricesLive : true,
          holdings: positions.map((p) => ({
            symbol: p.symbol,
            name: p.name,
            weightPct: p.weight * 100,
            dayChangePct: p.dayChangePct,
            unrealizedPLPct: p.unrealizedPLPct,
          })),
        };
      } catch {
        /* context is best-effort */
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, symbols, holdings, status]);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || pending) return;
      const next: ChatMessage[] = [...messages, { role: "user", content: trimmed }];
      setMessages(next);
      setPending(true);
      try {
        const res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: next,
            context: {
              portfolio: portfolioRef.current ?? undefined,
              article: article ?? undefined,
            },
          }),
        });
        const json = (await res.json()) as AssistantResponse;
        const reply =
          json.reply ??
          json.error ??
          "Something went wrong reaching the assistant. Please try again.";
        setMessages((m) => [...m, { role: "assistant", content: reply }]);
      } catch {
        setMessages((m) => [
          ...m,
          { role: "assistant", content: "I couldn't reach the server just then. Please try again." },
        ]);
      } finally {
        setPending(false);
      }
    },
    [messages, pending, article],
  );

  const controller = useMemo<AssistantController>(
    () => ({
      open: () => setOpen(true),
      explainArticle: (a: ArticleContext) => {
        setArticle(a);
        setOpen(true);
        // Auto-ask for a plain-English explanation of this article.
        setMessages((m) => [...m, { role: "user", content: "Explain this news in plain English." }]);
        setPending(true);
        (async () => {
          try {
            const res = await fetch("/api/assistant", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                messages: [{ role: "user", content: "Explain this news in plain English." }],
                context: { portfolio: portfolioRef.current ?? undefined, article: a },
              }),
            });
            const json = (await res.json()) as AssistantResponse;
            const reply = json.reply ?? json.error ?? "Please try again.";
            setMessages((mm) => [...mm, { role: "assistant", content: reply }]);
          } catch {
            setMessages((mm) => [
              ...mm,
              { role: "assistant", content: "I couldn't reach the server just then. Please try again." },
            ]);
          } finally {
            setPending(false);
          }
        })();
      },
    }),
    [],
  );

  return (
    <Ctx.Provider value={controller}>
      {children}
      <AssistantWidget
        open={open}
        onClose={() => setOpen(false)}
        onOpen={() => setOpen(true)}
        messages={messages}
        pending={pending}
        article={article}
        onClearArticle={() => setArticle(null)}
        onSend={send}
        configured={status?.assistantConfigured ?? true}
        suggestions={SUGGESTIONS}
      />
    </Ctx.Provider>
  );
}
