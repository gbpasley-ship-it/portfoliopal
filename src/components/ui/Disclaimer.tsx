import { NOT_ADVICE } from "@/lib/config";

export function Disclaimer({ className = "" }: { className?: string }) {
  return (
    <p className={`text-[11px] leading-relaxed text-[color:var(--color-faint)] ${className}`}>
      {NOT_ADVICE}
    </p>
  );
}
