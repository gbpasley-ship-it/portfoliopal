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
import type { AssistantResponse, NewsResponse, QuotesResponse } from "@/lib/api-types";
import { aggregatePositions, summarize, uniqueSymbols } from "@/lib/portfolio/math";
import type {
  ArticleContext,
  ChatMessage,
  PortfolioContext,
} from "@/lib/assistant/types";
import { AssistantWidget } from "./AssistantWidget";

interface AssistantController {
  open: () => void;
  ask: (text: string) => void;
  explainArticle: (article: ArticleContext) => void;
}

const Ctx = createContext<AssistantController | null>(null);

export function useAssistant(): AssistantController {
  const ctx = useContext(Ctx);
  return ctx ?? { open: () => {}, ask: () => {}, explainArticle: () => {} };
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
  const marketHeadlinesRef = useRef<string[] | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const symbols = useMemo(() => uniqueSymbols(holdings).sort(), [holdings]);

  // Refresh portfolio context (with live-ish P&L) when the panel opens.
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
        /* best-effort */
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, symbols, holdings, status]);

  // Grab recent market headlines when the panel opens, so answers about "the
  // market" are grounded in the current feed (credible sources once live).
  useEffect(() => {
    if (!open) return;
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/news?scope=market&limit=6");
        const json = (await res.json()) as NewsResponse;
        if (alive) marketHeadlinesRef.current = (json.articles ?? []).map((a) => a.headline);
      } catch {
        /* best-effort */
      }
    })();
    return () => {
      alive = false;
    };
  }, [open]);

  const post = useCallback(
    async (text: string, articleOverride?: ArticleContext | null) => {
      const content = text.trim();
      if (!content || pending) return;
      const convo: ChatMessage[] = [...messagesRef.current, { role: "user", content }];
      setMessages(convo);
      setPending(true);
      try {
        const res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: convo,
            context: {
              portfolio: portfolioRef.current ?? undefined,
              article: (articleOverride !== undefined ? articleOverride : article) ?? undefined,
              marketHeadlines: marketHeadlinesRef.current ?? undefined,
            },
          }),
        });
        const json = (await res.json()) as AssistantResponse;
        const reply = json.reply ?? json.error ?? "Something went wrong. Please try again.";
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
    [pending, article],
  );

  const controller = useMemo<AssistantController>(
    () => ({
      open: () => setOpen(true),
      ask: (text: string) => {
        setArticle(null);
        setOpen(true);
        post(text, null);
      },
      explainArticle: (a: ArticleContext) => {
        setArticle(a);
        setOpen(true);
        post("Explain this news in plain English.", a);
      },
    }),
    [post],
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
        onSend={(t) => post(t)}
        configured={status?.assistantConfigured ?? true}
        suggestions={SUGGESTIONS}
      />
    </Ctx.Provider>
  );
}
