import type { Trade } from "@/lib/portfolio/types";
import { MULTIPLIER, contractLabel } from "@/lib/portfolio/options";
import { formatCurrency, formatShares } from "@/lib/format";

const OPTION_TAG: Record<string, string> = {
  bto: "BTO",
  sto: "STO",
  btc: "BTC",
  stc: "STC",
  expire: "EXP",
  assign: "ASGN",
  exercise: "EXER",
};

export const OPTION_ACTION_TEXT: Record<string, string> = {
  bto: "Buy to open",
  sto: "Sell to open",
  btc: "Buy to close",
  stc: "Sell to close",
  expire: "Expired",
  assign: "Assigned",
  exercise: "Exercised",
};

/** Short badge + tone + one-line description for any trade. */
export function describeTrade(t: Trade): { tag: string; tone: "up" | "down" | "neutral"; title: string; detail: string } {
  if (t.kind === "stock") {
    const amount = t.side === "buy" ? t.shares * t.price + (t.fees ?? 0) : t.shares * t.price - (t.fees ?? 0);
    return {
      tag: t.side.toUpperCase(),
      tone: t.side === "buy" ? "up" : "down",
      title: `${t.symbol} ${formatShares(t.shares)} @ ${formatCurrency(t.price)}`,
      detail: `${t.side === "buy" ? "cost" : "proceeds"} ${formatCurrency(amount)}${t.fees ? ` (incl. ${formatCurrency(t.fees)} fees)` : ""}${t.note ? ` · ${t.note}` : ""}`,
    };
  }
  const label = contractLabel(t);
  const n = `${formatShares(t.contracts)} contract${t.contracts === 1 ? "" : "s"}`;
  const cash = t.premium * MULTIPLIER * t.contracts;
  const opening = t.action === "bto" || t.action === "sto";
  const credit = t.action === "sto" || t.action === "stc";
  const withPremium = opening || t.action === "btc" || t.action === "stc";
  return {
    tag: OPTION_TAG[t.action],
    tone: credit ? "down" : opening || t.action === "btc" ? "up" : "neutral",
    title: `${label}${withPremium ? ` @ ${formatCurrency(t.premium)}` : ""}`,
    detail: `${OPTION_ACTION_TEXT[t.action]} · ${n}${
      withPremium ? ` · ${credit ? "credit" : "debit"} ${formatCurrency(credit ? cash - (t.fees ?? 0) : cash + (t.fees ?? 0))}` : ""
    }${t.action === "assign" || t.action === "exercise" ? ` · ${formatShares(t.contracts * MULTIPLIER)} shares at $${t.strike}` : ""}${
      t.rollGroup ? " · part of a roll" : ""
    }${t.note ? ` · ${t.note}` : ""}`,
  };
}
