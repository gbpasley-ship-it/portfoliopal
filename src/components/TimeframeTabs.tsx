"use client";

import { RANGE_ORDER, RANGES } from "@/lib/market/ranges";
import type { RangeKey } from "@/lib/market/types";

export function TimeframeTabs({
  value,
  onChange,
}: {
  value: RangeKey;
  onChange: (r: RangeKey) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1" role="tablist" aria-label="Timeframe">
      {RANGE_ORDER.map((k) => {
        const active = k === value;
        return (
          <button
            key={k}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(k)}
            className={`tnum rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
              active
                ? "bg-[color:var(--color-surface-2)] text-[color:var(--color-text)]"
                : "text-[color:var(--color-muted)] hover:bg-[color:var(--color-surface)] hover:text-[color:var(--color-text)]"
            }`}
          >
            {RANGES[k].label}
          </button>
        );
      })}
    </div>
  );
}
