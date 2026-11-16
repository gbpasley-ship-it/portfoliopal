import type { Metadata } from "next";
import type { ReactNode } from "react";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import "./globals.css";
import { AppHeader } from "@/components/AppHeader";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { SiteFooter } from "@/components/SiteFooter";
import { AssistantProvider } from "@/components/assistant/AssistantProvider";
import { CloudSyncProvider } from "@/components/account/CloudSyncProvider";
import { AccountNotice } from "@/components/account/AccountMenu";
import { APP_NAME, APP_TAGLINE } from "@/lib/config";

const plexSans = IBM_Plex_Sans({ variable: "--font-plex-sans", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const plexMono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: `${APP_NAME} — Portfolio tracker`,
  description: APP_TAGLINE,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plexSans.variable} ${plexMono.variable} h-full antialiased`}
      // data-theme is set by THEME_INIT_SCRIPT before React hydrates
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-[color:var(--color-bg)] text-[color:var(--color-text)]">
        <CloudSyncProvider>
          <AssistantProvider>
            <AppHeader />
            <AccountNotice />
            <main className="flex-1 w-full">{children}</main>
            <SiteFooter />
          </AssistantProvider>
        </CloudSyncProvider>
      </body>
    </html>
  );
}
