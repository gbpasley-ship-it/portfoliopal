import { APP_NAME } from "@/lib/config";

/** Perch mark: a small bird sitting on a branch, drawn minimally. */
export function Logo({ withWordmark = true, size = 26 }: { withWordmark?: boolean; size?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle cx="16" cy="16" r="16" fill="var(--color-brand)" />
        {/* branch */}
        <path d="M6 22h20" stroke="var(--color-brand-ink)" strokeWidth="2" strokeLinecap="round" />
        {/* bird body + head + beak + tail */}
        <path
          d="M12 22c0-3.2 1.9-5.6 4.6-5.6 1.2 0 2.2.4 3 1.1l3.2-2.2-1.1 3.1c.5.8.8 1.7.8 2.8 0 .3 0 .5-.1.8H12z"
          fill="var(--color-brand-ink)"
        />
        <circle cx="20.4" cy="17.6" r="0.7" fill="var(--color-brand)" />
      </svg>
      {withWordmark && (
        <span className="text-[17px] font-semibold tracking-tight text-[color:var(--color-text)]">
          {APP_NAME}
        </span>
      )}
    </span>
  );
}
