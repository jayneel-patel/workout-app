"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const PRIMARY = [
  { href: "/session", label: "Train" },
  { href: "/templates", label: "Plans" },
  { href: "/analytics", label: "Progress" },
  { href: "/workouts", label: "History" },
];

const MORE = [
  { href: "/workouts/new", label: "Log workout" },
  { href: "/exercises", label: "Exercises" },
  { href: "/import", label: "Import notes" },
  { href: "/onboarding", label: "Setup profile" },
  { href: "/catalog", label: "Gyms & setups" },
];

export function AppNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  function active(href: string) {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--line)]/70 bg-[color-mix(in_srgb,var(--bg-elevated)_82%,transparent)] pt-[env(safe-area-inset-top)] backdrop-blur-xl">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:max-w-5xl xl:max-w-6xl">
        <Link
          href="/"
          className="font-[family-name:var(--font-sora)] text-lg font-semibold tracking-tight text-[var(--ink)]"
          onClick={() => setOpen(false)}
        >
          Workout
        </Link>

        <nav className="hidden items-center gap-0.5 md:flex">
          {PRIMARY.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`rounded-lg px-3 py-2 text-sm transition ${
                active(item.href)
                  ? "bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              {item.label}
            </Link>
          ))}
          <details className="relative">
            <summary className="cursor-pointer list-none rounded-lg px-3 py-2 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)] [&::-webkit-details-marker]:hidden">
              More
            </summary>
            <div className="absolute right-0 z-50 mt-1.5 min-w-[12rem] overflow-hidden rounded-[0.75rem] border border-[var(--line)] bg-[var(--bg-elevated)] py-1 shadow-[var(--shadow)]">
              {MORE.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="block px-3 py-2.5 text-sm text-[var(--ink)] hover:bg-[var(--accent-soft)]"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </details>
        </nav>

        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--bg-elevated)] text-[var(--ink)] md:hidden"
          aria-expanded={open}
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="sr-only">Menu</span>
          <span aria-hidden className="text-lg leading-none">
            {open ? "✕" : "☰"}
          </span>
        </button>
      </div>

      {open ? (
        <nav className="border-t border-[var(--line)]/70 bg-[var(--bg-elevated)]/95 px-4 py-3 md:hidden">
          <ul className="space-y-1">
            {[...PRIMARY, ...MORE].map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={`block rounded-lg px-3 py-3 text-base ${
                    active(item.href)
                      ? "bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                      : "text-[var(--ink)]"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--line)]/70 bg-[color-mix(in_srgb,var(--bg-elevated)_90%,transparent)] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
        aria-label="Primary"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-4 gap-1 px-2 py-1.5">
          {PRIMARY.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className={`flex min-h-[48px] flex-col items-center justify-center rounded-lg px-1 text-[11px] font-medium ${
                  active(item.href) ? "text-[var(--accent)]" : "text-[var(--ink-muted)]"
                }`}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
