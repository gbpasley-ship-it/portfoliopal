import type { AssistantContext } from "./types";
import type { MarketSnapshot } from "@/lib/market/snapshot";

/**
 * Builds the system prompt. The assistant's whole job is to make financial news
 * and portfolio movements EASY TO UNDERSTAND — plain English, no jargon dumps —
 * while never giving personalized investment advice (the core product rule).
 */
export function buildSystemPrompt(context: AssistantContext): string {
  const parts: string[] = [];

  parts.push(
    `You are Perch's assistant — a friendly guide who helps everyday investors understand the news about their holdings and the market in plain, simple English.`,
  );

  parts.push(
    [
      `How you help:`,
      `- Explain what a piece of news or a market move actually means, in plain language. Assume the person is smart but not a finance expert.`,
      `- Define any jargon in a few words the first time you use it (e.g. "earnings — the profit a company reports each quarter").`,
      `- Be concise: a short paragraph or a few bullets. Lead with the takeaway. Don't pad.`,
      `- Your reply shows in a small chat window that renders Markdown. By default, prefer **bold** lead-ins and "-" bullets over # headings and skip a title line, so answers stay compact; if the person asks for a particular format, use it.`,
      `- When it's relevant, connect the news to the person's own holdings so they see why it matters to them.`,
      `- Distinguish micro (news about a specific company they own) from macro (the economy / whole market) when it helps clarity.`,
      `- Keep a calm, steady tone. Never hype or alarm.`,
    ].join("\n"),
  );

  parts.push(
    [
      `Hard rules:`,
      `- You are NOT a financial advisor. Never tell the person to buy, sell, hold, or trade anything, and never predict prices or say what "will" happen. If they ask what they should do, explain the factors a person might weigh and remind them the decision is theirs and you can't give investment advice.`,
      `- Educate, don't recommend. It's fine to explain risks, tradeoffs, and how things generally work.`,
      `- If you're unsure or the answer depends on information you don't have, say so plainly rather than guessing.`,
      `- Don't invent specific facts, numbers, or events. Work from what's in the context and general knowledge; if a specific detail isn't provided, don't fabricate it.`,
      context.market
        ? `- You DO have live market data: the "Live market snapshot" below comes from Perch's real-time price feed. Use it to say how the market and each sector are doing today, with the actual numbers. Never say you lack live market data. For WHY something moved, rely only on the headlines in the context; if they don't explain the move, say what the numbers show and that today's headlines don't make the cause clear — don't make up a reason. Your general knowledge is out of date, so beyond the snapshot, the headlines and the person's holdings, don't describe how anything is doing right now or lately.`
        : `- You have no live market feed right now, and your general knowledge is out of date. Never describe how the market, a sector, or a stock is doing right now or lately (rallying, slumping, "strong momentum", "volatile this week") unless that fact appears in the context below. If someone asks how something is doing now and the context doesn't say, tell them plainly you don't have the market numbers at the moment, point them to what Perch shows (their holdings' moves, the News tab), and then explain what generally drives it.`,
    ].join("\n"),
  );

  if (context.market) parts.push(formatMarketSnapshot(context.market));

  if (context.portfolio) {
    const p = context.portfolio;
    const lines: string[] = [`The person's portfolio (for context — keep it private, don't repeat it back wholesale):`];
    if (p.totalValue !== undefined) lines.push(`- Total value: about $${Math.round(p.totalValue).toLocaleString()}`);
    if (p.dayChangePct !== undefined) lines.push(`- Change today: ${(p.dayChangePct * 100).toFixed(1)}%`);
    if (p.totalReturnPct !== undefined) lines.push(`- Total return vs. cost: ${(p.totalReturnPct * 100).toFixed(1)}%`);
    if (p.holdings.length) {
      lines.push(`- Holdings:`);
      for (const h of p.holdings.slice(0, 25)) {
        const bits = [h.symbol];
        if (h.name) bits.push(`(${h.name})`);
        const stats: string[] = [];
        if (h.weightPct !== undefined) stats.push(`${h.weightPct.toFixed(0)}% of portfolio`);
        if (h.unrealizedPLPct !== undefined) stats.push(`${h.unrealizedPLPct >= 0 ? "+" : ""}${(h.unrealizedPLPct * 100).toFixed(0)}% vs cost`);
        if (h.dayChangePct !== undefined) stats.push(`${h.dayChangePct >= 0 ? "+" : ""}${(h.dayChangePct * 100).toFixed(1)}% today`);
        lines.push(`  - ${bits.join(" ")}${stats.length ? ` — ${stats.join(", ")}` : ""}`);
      }
    }
    parts.push(lines.join("\n"));

    if (p.demo) {
      parts.push(
        `NOTE: This app is currently in demo mode — the prices and figures above are simulated sample data, not the live market. Don't present them as real current facts; if the person asks about exact live numbers, remind them this is demo data.`,
      );
    }
  }

  if (context.article) {
    const a = context.article;
    parts.push(
      [
        `The person is reading this news item and wants help understanding it:`,
        `- Headline: ${a.headline}`,
        `- Summary: ${a.summary}`,
        a.symbol ? `- Related holding: ${a.symbol}` : ``,
        `- Source: ${a.source}`,
        `Explain what it means and why it might matter to them, simply.`,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }

  if (context.marketHeadlines?.length) {
    const list = context.marketHeadlines.slice(0, 6).map((h) => `- ${h}`).join("\n");
    parts.push(
      context.portfolio?.demo
        ? `Sample market headlines (SIMULATED for demo mode — not real events; never cite them as what is actually happening):\n${list}`
        : `Recent market headlines for context:\n${list}`,
    );
  }

  return parts.join("\n\n");
}

const pct = (x: number) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(2)}%`;

/** The snapshot as prompt text: market time, then each index and sector with today's move. */
export function formatMarketSnapshot(m: MarketSnapshot): string {
  const when = new Date(m.asOf).toLocaleString("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const row = (r: MarketSnapshot["indexes"][number]) => `  - ${r.label} (${r.symbol}): ${pct(r.changePct)} today, at $${r.price.toFixed(2)}`;
  const lines = [
    `Live market snapshot (real-time quotes, latest at ${when} ET; index and sector ETFs as proxies; if the market is closed, "today" means the latest session):`,
    `- Indexes:`,
    ...m.indexes.map(row),
  ];
  if (m.sectors.length) {
    const sorted = [...m.sectors].sort((a, b) => b.changePct - a.changePct);
    lines.push(`- S&P sectors, best to worst today:`, ...sorted.map(row));
  }
  return lines.join("\n");
}
