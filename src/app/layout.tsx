import type { Metadata } from "next";
import { IBM_Plex_Sans, Sora } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
  display: "swap",
});

const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Workout",
  description: "Personal training history and adaptive workouts",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sora.variable} ${plex.variable}`}>
      <body>
        <div className="min-h-screen">
          <header className="border-b border-[var(--line)]/80 bg-[var(--bg-elevated)]/80 backdrop-blur-md">
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-6 px-5 py-4">
              <Link href="/" className="font-[family-name:var(--font-sora)] text-lg font-semibold tracking-tight text-[var(--ink)]">
                Workout
              </Link>
              <nav className="flex items-center gap-5 text-sm text-[var(--ink-muted)]">
                <Link href="/" className="transition hover:text-[var(--accent)]">
                  Home
                </Link>
                <Link href="/analytics" className="transition hover:text-[var(--accent)]">
                  Analytics
                </Link>
                <Link href="/demo" className="transition hover:text-[var(--accent)]">
                  Demo
                </Link>
                <Link href="/session" className="transition hover:text-[var(--accent)]">
                  Session
                </Link>
                <Link href="/templates" className="transition hover:text-[var(--accent)]">
                  Templates
                </Link>
                <Link href="/workouts" className="transition hover:text-[var(--accent)]">
                  Workouts
                </Link>
                <Link href="/workouts/new" className="transition hover:text-[var(--accent)]">
                  New
                </Link>
                <Link href="/exercises" className="transition hover:text-[var(--accent)]">
                  Exercises
                </Link>
                <Link href="/catalog" className="transition hover:text-[var(--accent)]">
                  Catalog
                </Link>
                <Link href="/import" className="transition hover:text-[var(--accent)]">
                  Import
                </Link>
                <Link href="/onboarding" className="transition hover:text-[var(--accent)]">
                  Onboard
                </Link>
              </nav>
            </div>
          </header>
          <main className="mx-auto max-w-5xl px-5 py-10">{children}</main>
        </div>
      </body>
    </html>
  );
}
