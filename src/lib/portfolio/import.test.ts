import { describe, expect, it } from "vitest";
import {
  CSV_TEMPLATE,
  cleanSymbol,
  parseCsv,
  parseDate,
  parseHoldingsCsv,
  parseNumber,
  rowProblems,
  rowsFromExtraction,
  rowsToHoldings,
  type ExtractedHoldings,
} from "./import";

const TODAY = "2026-10-01";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, embedded commas/newlines, CRLF and BOM", () => {
    const text = '﻿a,b,c\r\n"x, y","he said ""hi""","multi\nline"\r\n';
    expect(parseCsv(text)).toEqual([
      ["a", "b", "c"],
      ["x, y", 'he said "hi"', "multi\nline"],
    ]);
  });

  it("auto-detects tab and semicolon delimiters", () => {
    expect(parseCsv("Symbol\tShares\nAAPL\t5")).toEqual([
      ["Symbol", "Shares"],
      ["AAPL", "5"],
    ]);
    expect(parseCsv("Symbol;Shares\nAAPL;5")).toEqual([
      ["Symbol", "Shares"],
      ["AAPL", "5"],
    ]);
  });
});

describe("parseNumber", () => {
  it.each([
    ["$1,234.50", 1234.5],
    ["(12.30)", -12.3],
    ["-$5.00", -5],
    ["$-50.00", -50],
    ["+3.2%", 3.2],
    ["10.5", 10.5],
    [".5", 0.5],
    ["--", NaN],
    ["n/a", NaN],
    ["", NaN],
    ["abc", NaN],
  ])("%s → %s", (raw, expected) => {
    const got = parseNumber(raw);
    if (Number.isNaN(expected)) expect(got).toBeNaN();
    else expect(got).toBeCloseTo(expected);
  });
});

describe("parseDate", () => {
  it("accepts ISO and US formats", () => {
    expect(parseDate("2025-01-15")).toBe("2025-01-15");
    expect(parseDate("1/5/2025")).toBe("2025-01-05");
    expect(parseDate("01/05/25")).toBe("2025-01-05");
  });
  it("rejects garbage and impossible dates", () => {
    expect(parseDate("Various")).toBeNull();
    expect(parseDate("2025-02-30")).toBeNull();
    expect(parseDate("13/01/2025")).toBeNull();
    expect(parseDate("")).toBeNull();
  });
});

describe("cleanSymbol", () => {
  it("normalizes class shares and strips markers", () => {
    expect(cleanSymbol(" brk/b ")).toBe("BRK.B");
    expect(cleanSymbol("BRK-B")).toBe("BRK.B");
    expect(cleanSymbol("SPAXX**")).toBe("SPAXX");
  });
});

describe("parseHoldingsCsv — Perch template", () => {
  it("parses the downloadable template exactly", () => {
    const res = parseHoldingsCsv(CSV_TEMPLATE, TODAY);
    expect(res.error).toBeUndefined();
    expect(res.skipped).toEqual([]);
    expect(res.rows).toEqual([
      { symbol: "AAPL", shares: 25, entryPrice: 189.2, entryDate: "2025-01-15", dateInferred: false, note: undefined },
      { symbol: "NVDA", shares: 60, entryPrice: 118.4, entryDate: "2025-02-03", dateInferred: false, note: undefined },
      { symbol: "VOO", shares: 10.5, entryPrice: 480, entryDate: TODAY, dateInferred: true, note: undefined },
    ]);
    expect(res.rows.every((r) => rowProblems(r).length === 0)).toBe(true);
  });

  it("accepts lowercase/alternate headers and column order", () => {
    const res = parseHoldingsCsv("price paid,ticker,qty\n$100.00,msft,3\n", TODAY);
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0]).toMatchObject({ symbol: "MSFT", shares: 3, entryPrice: 100 });
  });

  it("flags rows with no cost as needing input instead of guessing", () => {
    const res = parseHoldingsCsv("Symbol,Shares\nAAPL,10\n", TODAY);
    expect(res.rows[0].entryPrice).toBeNaN();
    expect(rowProblems(res.rows[0])).toEqual(["cost"]);
    expect(rowsToHoldings(res.rows)).toEqual([]);
  });

  it("warns when cost came from a bare 'Price' column", () => {
    const res = parseHoldingsCsv("Symbol,Shares,Price\nAAPL,10,150\n", TODAY);
    expect(res.rows[0].entryPrice).toBe(150);
    expect(res.rows[0].note).toMatch(/Price/);
  });

  it("errors helpfully when there's no usable header", () => {
    expect(parseHoldingsCsv("foo,bar\n1,2\n", TODAY).error).toMatch(/header row/);
    expect(parseHoldingsCsv("", TODAY).error).toMatch(/empty/);
    expect(parseHoldingsCsv("   \n\n", TODAY).error).toMatch(/empty/);
  });

  it("skips shorts, zero lines, options, bonds, and junk tickers with reasons", () => {
    const csv = [
      "Symbol,Quantity,Average Cost",
      "TSLA,-5,200",
      "AMD,0,100",
      "AAPL 01/17/2025 150.00 C,2,3.10",
      "-NVDA250117C150,1,4",
      "912828XX1,1000,99.5",
      "NOT A TICKER,3,4",
      "GOOG,4,140",
    ].join("\n");
    const res = parseHoldingsCsv(csv, TODAY);
    expect(res.rows.map((r) => r.symbol)).toEqual(["GOOG"]);
    expect(res.skipped.map((s) => s.reason)).toEqual([
      "Short position — not supported yet",
      "Zero shares",
      "Option contract — add options manually (not supported yet)",
      "Option contract — add options manually (not supported yet)",
      "Looks like a bond/CUSIP, not a stock ticker",
      "Not a recognizable stock/ETF ticker",
    ]);
  });
});

describe("parseHoldingsCsv — broker exports", () => {
  it("Fidelity positions export (total + average cost, money market, footer)", () => {
    const csv = [
      "Account Number,Account Name,Symbol,Description,Quantity,Last Price,Last Price Change,Current Value,Today's Gain/Loss Dollar,Today's Gain/Loss Percent,Total Gain/Loss Dollar,Total Gain/Loss Percent,Percent Of Account,Cost Basis Total,Average Cost Basis,Type",
      'Z12345678,Individual,SPAXX**,HELD IN MONEY MARKET,,,,"$1,204.33",,,,,2.1%,,,Cash,',
      'Z12345678,Individual,AAPL,APPLE INC,25,$232.53,+$9.90,"$5,813.25",+$247.50,+4.4%,"+$1,083.25",+22.9%,10.1%,"$4,730.00",$189.20,Cash,',
      'Z12345678,Individual,BRK/B,BERKSHIRE HATHAWAY INC COM USD0.0033 CLASS B,4.5,$470.00,,"$2,115.00",,,,,,"$1,800.00",$400.00,Cash,',
      "Z12345678,Individual,Pending Activity,,,,,$-50.00,,,,,,,,,",
      "",
      '"The data and information in this spreadsheet is provided to you solely for your use and is not for distribution."',
      '"Date downloaded 10/01/2026 9:41 AM ET"',
    ].join("\n");
    const res = parseHoldingsCsv(csv, TODAY);
    expect(res.error).toBeUndefined();
    expect(res.rows).toEqual([
      // The core money-market position has only a dollar value: shares = dollars at $1.00.
      { symbol: "SPAXX", shares: 1204.33, entryPrice: 1, entryDate: TODAY, dateInferred: true, note: "Cash & money market — valued at $1.00 a share" },
      { symbol: "AAPL", shares: 25, entryPrice: 189.2, entryDate: TODAY, dateInferred: true, note: undefined },
      { symbol: "BRK.B", shares: 4.5, entryPrice: 400, entryDate: TODAY, dateInferred: true, note: undefined },
    ]);
    expect(res.skipped.map((s) => s.label)).toEqual(["Pending Activity"]);
  });

  it("Schwab positions export (preamble, total cost basis only, cash + totals rows)", () => {
    const csv = [
      '"Positions for account Individual ...123 as of 09:41 AM ET, 2026/10/01"',
      '""',
      '"Symbol","Description","Qty (Quantity)","Price","Price Chng % (Price Change %)","Mkt Val (Market Value)","Cost Basis","Gain $ (Gain/Loss $)","Security Type"',
      '"NVDA","NVIDIA CORP","60","$178.93","-3.92%","$10,735.80","$7,104.00","$3,631.80","Equity"',
      '"VOO","VANGUARD S&P 500 ETF","10.5","$545.00","0.4%","$5,722.50","$5,040.00","$682.50","ETFs & Closed End Funds"',
      '"Cash & Cash Investments","--","--","--","--","$312.00","--","--","Cash and Money Market"',
      '"Account Total","--","--","--","--","$16,770.30","$12,144.00","$4,314.30","--"',
    ].join("\n");
    const res = parseHoldingsCsv(csv, TODAY);
    expect(res.rows.map((r) => [r.symbol, r.shares, r.entryPrice])).toEqual([
      ["NVDA", 60, 118.4],
      ["VOO", 10.5, 480],
      ["CASH", 312, 1], // "Cash & Cash Investments" → $312 of cash
    ]);
    // Derived from total cost — the user is told.
    expect(res.rows[0].note).toMatch(/total cost/);
    expect(res.skipped.map((s) => s.reason)).toEqual(["Totals row"]);
  });

  it("never uses the current 'Price' as cost when a row's cost basis is blank", () => {
    const csv = [
      '"Symbol","Qty (Quantity)","Price","Cost Basis"',
      '"VTI","20","$280.12","--"',
      '"NVDA","60","$178.93","$7,104.00"',
    ].join("\n");
    const res = parseHoldingsCsv(csv, TODAY);
    expect(res.rows[0].symbol).toBe("VTI");
    expect(res.rows[0].entryPrice).toBeNaN();
    expect(res.rows[1].entryPrice).toBe(118.4);
  });

  it("Vanguard-style export with no cost column → rows need cost", () => {
    const csv = [
      "Account Number,Investment Name,Symbol,Shares,Share Price,Total Value",
      "12345678,Vanguard Total Stock Market ETF,VTI,20,280.12,5602.40",
      "12345678,Vanguard Federal Money Market Fund,VMFXX,500,1.00,500.00",
    ].join("\n");
    const res = parseHoldingsCsv(csv, TODAY);
    expect(res.rows.map((r) => [r.symbol, r.shares, r.entryPrice])).toEqual([
      ["VTI", 20, NaN],
      ["VMFXX", 500, 1],
    ]);
    expect(res.skipped).toEqual([]);
  });

  it("imports mutual funds and non-US listings with a note, skips crypto with a clear reason", () => {
    const csv = [
      "Symbol,Shares,Cost Per Share",
      "FXAIX,10,150",
      "SHOP.TO,5,90",
      "BTC-USD,0.5,40000",
      "BTC,20,30",
      "BRK-B,2,400",
    ].join("\n");
    const res = parseHoldingsCsv(csv, TODAY);
    expect(res.rows.map((r) => [r.symbol, r.note])).toEqual([
      ["FXAIX", "Mutual fund — priced once a day (NAV)"],
      ["SHOP.TO", "Non-US listing — Perch can't price this market yet"],
      ["BTC", expect.stringMatching(/Grayscale Bitcoin Mini Trust/)],
      ["BRK.B", undefined],
    ]);
    expect(res.skipped).toEqual([{ label: "BTC-USD", reason: "Crypto — Perch can't price crypto yet" }]);
  });

  it("keeps multiple lots of the same symbol as separate rows", () => {
    const res = parseHoldingsCsv(
      "Symbol,Shares,Cost Per Share,Date Acquired\nAAPL,10,100,01/02/2024\nAAPL,5,150,2025-03-04\n",
      TODAY,
    );
    expect(res.rows.map((r) => [r.shares, r.entryPrice, r.entryDate])).toEqual([
      [10, 100, "2024-01-02"],
      [5, 150, "2025-03-04"],
    ]);
  });
});

describe("rowsFromExtraction (screenshot)", () => {
  const base = {
    name: null,
    avg_cost: null,
    total_cost: null,
    market_value: null,
    total_gain: null,
    ticker_inferred: false,
  };

  it("prefers avg cost, then total cost, then value − gain", () => {
    const data: ExtractedHoldings = {
      not_holdings: false,
      skipped: [{ label: "Cash", reason: "Cash balance" }],
      positions: [
        { ...base, symbol: "AAPL", shares: 10, avg_cost: 150 },
        { ...base, symbol: "MSFT", shares: 4, total_cost: 1600 },
        { ...base, symbol: "NVDA", shares: 20, market_value: 3600, total_gain: 1200 },
        { ...base, symbol: "PLTR", shares: 50 },
      ],
    };
    const res = rowsFromExtraction(data, TODAY);
    expect(res.rows.map((r) => [r.symbol, r.entryPrice])).toEqual([
      ["AAPL", 150],
      ["MSFT", 400],
      ["NVDA", 120],
      ["PLTR", NaN],
    ]);
    expect(res.rows[2].note).toMatch(/value − total gain/);
    expect(res.skipped).toEqual([{ label: "Cash", reason: "Cash balance" }]);
  });

  it("handles losses in value − gain derivation", () => {
    const res = rowsFromExtraction(
      { not_holdings: false, skipped: [], positions: [{ ...base, symbol: "INTC", shares: 100, market_value: 2000, total_gain: -1000 }] },
      TODAY,
    );
    expect(res.rows[0].entryPrice).toBe(30);
  });

  it("keeps rows with unreadable shares as needing input", () => {
    const res = rowsFromExtraction(
      { not_holdings: false, skipped: [], positions: [{ ...base, symbol: "AMZN", shares: null, avg_cost: 170 }] },
      TODAY,
    );
    expect(rowProblems(res.rows[0])).toEqual(["shares"]);
  });

  it("flags tickers guessed from a company name", () => {
    const res = rowsFromExtraction(
      {
        not_holdings: false,
        skipped: [],
        positions: [{ ...base, symbol: "COST", name: "Costco Wholesale", shares: 2, avg_cost: 800, ticker_inferred: true }],
      },
      TODAY,
    );
    expect(res.rows[0].note).toMatch(/Costco/);
  });

  it("explains when the image isn't a holdings screen", () => {
    const res = rowsFromExtraction({ not_holdings: true, skipped: [], positions: [] }, TODAY);
    expect(res.error).toMatch(/doesn't look like/);
  });
});

describe("rowsToHoldings", () => {
  it("only emits complete rows and drops review-only fields", () => {
    const res = parseHoldingsCsv("Symbol,Shares,Cost\nAAPL,1,100\nMSFT,2,\n", TODAY);
    expect(rowsToHoldings(res.rows)).toEqual([{ symbol: "AAPL", shares: 1, entryPrice: 100, entryDate: TODAY }]);
  });
});
