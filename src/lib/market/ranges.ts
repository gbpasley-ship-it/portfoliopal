import type { RangeKey } from "./types";

export interface RangeConfig {
  key: RangeKey;
  label: string;
  /** total lookback window in ms */
  spanMs: number;
  /** number of candles/points to generate across the window */
  points: number;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const RANGES: Record<RangeKey, RangeConfig> = {
  "5M": { key: "5M", label: "5M", spanMs: 5 * MIN, points: 30 },
  "10M": { key: "10M", label: "10M", spanMs: 10 * MIN, points: 30 },
  "30M": { key: "30M", label: "30M", spanMs: 30 * MIN, points: 30 },
  "1H": { key: "1H", label: "1H", spanMs: HOUR, points: 30 },
  "4H": { key: "4H", label: "4H", spanMs: 4 * HOUR, points: 32 },
  "1D": { key: "1D", label: "1D", spanMs: DAY, points: 48 },
  "1W": { key: "1W", label: "1W", spanMs: 7 * DAY, points: 56 },
  "1M": { key: "1M", label: "1M", spanMs: 30 * DAY, points: 60 },
  "1Y": { key: "1Y", label: "1Y", spanMs: 365 * DAY, points: 104 },
  MAX: { key: "MAX", label: "MAX", spanMs: 5 * 365 * DAY, points: 120 },
};

/** Display order for the timeframe selector. */
export const RANGE_ORDER: RangeKey[] = [
  "5M",
  "10M",
  "30M",
  "1H",
  "4H",
  "1D",
  "1W",
  "1M",
  "1Y",
  "MAX",
];

export function isRangeKey(value: string): value is RangeKey {
  return value in RANGES;
}

/** Human label for the change readout under the chart, e.g. "Past hour". */
export const RANGE_CHANGE_LABEL: Record<RangeKey, string> = {
  "5M": "Past 5 min",
  "10M": "Past 10 min",
  "30M": "Past 30 min",
  "1H": "Past hour",
  "4H": "Past 4 hours",
  "1D": "Today",
  "1W": "Past week",
  "1M": "Past month",
  "1Y": "Past year",
  MAX: "All time",
};
