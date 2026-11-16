"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/ui/Logo";
import { DemoBadge } from "@/components/ui/DemoBadge";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAssistant } from "@/components/assistant/AssistantProvider";
import { AccountMenu } from "@/components/account/AccountMenu";

const NAV = [
  { href: "/", label: "Portfolio" },
  { href: "/analysis", label: "Analysis" },
  { href: "/news", label: "News" },
  { href: "/learn", label: "Learn" },
];

export function AppHeader() {
  const pathname = usePathname();
  const { open: openAssistant } = useAssistant();
  return (
    <header className="sticky top-0 z-30 border-b border-[color:var(--color-border)] bg-[color:var(--color-header)]">
      <div className="mx-auto flex min-h-14 w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-4">
        <Link href="/" className="flex items-center" aria-label="Perch home">
          <Logo />
        </Link>
        <nav className="flex max-w-full items-center gap-1 self-stretch overflow-x-auto">
          {NAV.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center border-b-2 px-3 text-sm transition-colors ${
                  active
                    ? "border-[color:var(--color-brand)] text-[color:var(--color-text)]"
                    : "border-transparent text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <DemoBadge />
          <ThemeToggle />
          <button
            onClick={openAssistant}
            className="hidden min-h-9 rounded-lg border sm:inline-flex sm:items-center border-[color:var(--color-border)] px-3 text-sm font-semibold text-[color:var(--color-text)] hover:bg-[color:var(--color-surface-2)]"
          >
            Ask Perch
          </button>
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}
