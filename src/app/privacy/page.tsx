import Link from "next/link";
import type { ReactNode } from "react";
import { APP_NAME } from "@/lib/config";

export const metadata = {
  title: `Privacy — ${APP_NAME}`,
  description: `What ${APP_NAME} stores, where, and how to delete it.`,
};

const UPDATED = "November 16, 2026";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-base font-semibold text-[color:var(--color-text)]">{title}</h2>
      <div className="mt-2 space-y-3 text-sm leading-relaxed text-[color:var(--color-muted)]">{children}</div>
    </section>
  );
}

/**
 * Plain-English privacy policy. Keep it TRUE: update it whenever what we
 * store, where it goes, or who processes it changes (see CLAUDE.md rules).
 */
export default function PrivacyPage() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold text-[color:var(--color-text)]">Privacy policy</h1>
      <p className="mt-1 text-xs text-[color:var(--color-faint)]">Last updated {UPDATED}</p>
      <p className="mt-4 text-sm leading-relaxed text-[color:var(--color-muted)]">
        {APP_NAME} is a free portfolio tracker. This page explains, in plain English, what data {APP_NAME} handles, where it
        lives, who else sees it, and how to delete it. {APP_NAME} never connects to your bank or brokerage, never sells your
        data, and shows no ads.
      </p>

      <Section title="If you don't sign in">
        <p>
          Your holdings, trades, option prices and settings are saved only in your own browser (its local storage). They are
          not sent to or stored on our servers. Clearing your browser&apos;s site data deletes them.
        </p>
      </Section>

      <Section title="If you sign in with Google">
        <p>
          Signing in is optional. We ask Google only for your basic profile: a Google account ID, your email address and your
          name. We do not get access to your Gmail, Google Drive, contacts or anything else in your Google account.
        </p>
        <p>
          While you&apos;re signed in, we save a copy of your portfolio — your trades and any option prices you entered — to
          your {APP_NAME} account, so it&apos;s available on any device where you sign in. We also store your Google account
          ID, email, name, and when you created the account and last signed in. This is kept in a database hosted by our
          infrastructure provider, Railway.
        </p>
        <p>
          We use one cookie to keep you signed in (for up to 30 days) and a short-lived one during sign-in to protect against
          forged requests. We don&apos;t use advertising or tracking cookies.
        </p>
      </Section>

      <Section title="What other services see">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <span className="text-[color:var(--color-text)]">Market data providers</span> (Finnhub, Twelve Data, Alpaca)
            receive the ticker symbols we need prices, charts and news for. They don&apos;t receive your quantities, costs or
            identity.
          </li>
          <li>
            <span className="text-[color:var(--color-text)]">Anthropic</span> (Claude, our AI provider) receives what you
            send through <em>Ask Perch</em> and <em>Explain in plain English</em> — your question plus a short summary of your
            holdings for context — and any screenshots you upload to import holdings. {APP_NAME} doesn&apos;t store those
            images or chat messages.
          </li>
          <li>
            <span className="text-[color:var(--color-text)]">Google</span> handles sign-in if you choose to sign in.
          </li>
          <li>
            <span className="text-[color:var(--color-text)]">Railway</span> hosts the site and, for signed-in users, the
            database. Like any web host, it may keep standard server logs (such as IP addresses and request times) for
            security and reliability.
          </li>
        </ul>
      </Section>

      <Section title="How Google user data is used">
        <p>
          {APP_NAME}&apos;s use of information received from Google APIs adheres to the{" "}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            className="text-[color:var(--color-brand-text)] hover:underline"
            target="_blank"
            rel="noreferrer"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. Your Google profile information is used only to sign you in and to label
          your account. It is not sold, not used for advertising, and not shared except with the providers above as needed to
          run {APP_NAME}.
        </p>
      </Section>

      <Section title="Deleting your data">
        <p>
          Signed in: open the account menu (your initial, top right) and choose <em>Delete account</em>. That permanently
          deletes your {APP_NAME} account and the portfolio saved in it. You can also choose <em>Sign out and remove from this
          device</em> to clear this browser&apos;s copy.
        </p>
        <p>Not signed in: clear this site&apos;s data in your browser settings.</p>
      </Section>

      <Section title="Not financial advice">
        <p>
          {APP_NAME} is an informational tool. Nothing in it is investment, tax or legal advice.
        </p>
      </Section>

      <Section title="Changes">
        <p>
          If what we collect or how we use it changes, we&apos;ll update this page and the date at the top before the change
          takes effect.
        </p>
      </Section>

      <p className="mt-10 text-xs text-[color:var(--color-faint)]">
        <Link href="/" className="hover:underline">
          ← Back to {APP_NAME}
        </Link>
      </p>
    </div>
  );
}
