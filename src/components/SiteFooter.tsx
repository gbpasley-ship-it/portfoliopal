import Link from "next/link";
import { APP_NAME, NOT_ADVICE } from "@/lib/config";
import { getProvider } from "@/lib/market";

export function SiteFooter() {
  const provider = getProvider();
  const pricesLive = provider.isLive;
  const newsLive = provider.newsLive;

  let dataNote: string | null = null;
  if (!pricesLive) {
    dataNote =
      "Demo mode: prices and news are simulated sample data, not the live market. Your holdings are stored in this browser, and in your Perch account only if you sign in.";
  } else if (!newsLive) {
    dataNote =
      "Prices are live from Twelve Data. News is still simulated sample data. Your holdings are stored in this browser, and in your Perch account only if you sign in.";
  }

  return (
    <footer className="border-t border-[color:var(--color-border)] bg-[color:var(--color-bg)]">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 text-[color:var(--color-faint)]">
        <p className="text-xs leading-relaxed">
          <span className="font-medium text-[color:var(--color-muted)]">{APP_NAME}.</span> {NOT_ADVICE}
        </p>
        {dataNote && <p className="mt-1 text-[11px] leading-relaxed">{dataNote}</p>}
        <p className="mt-2 text-[11px]">
          <Link href="/privacy" className="hover:text-[color:var(--color-text)] hover:underline">
            Privacy
          </Link>
        </p>
      </div>
    </footer>
  );
}
