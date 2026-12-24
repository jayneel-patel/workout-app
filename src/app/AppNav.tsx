"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const PRIMARY = [
  { href: "/session", label: "Train", icon: TrainIcon },
  { href: "/templates", label: "Plans", icon: PlansIcon },
  { href: "/analytics", label: "Progress", icon: ProgressIcon },
  { href: "/workouts", label: "History", icon: HistoryIcon },
] as const;

const MORE = [
  { href: "/nutrition", label: "Food" },
  { href: "/goals", label: "Goals" },
  { href: "/rotation", label: "Split" },
  { href: "/workouts/new", label: "Log workout" },
  { href: "/account", label: "Account" },
];

export function AppNav() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const hideNav = pathname === "/login" || pathname === "/signup" || pathname === "/recover";

  function active(href: string) {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    function onPointer(event: MouseEvent) {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMoreOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  if (hideNav) return null;

  return (
    <>
      <header
        ref={moreRef}
        className="sticky top-0 z-40 border-b border-[var(--line)]/70 bg-[color-mix(in_srgb,var(--bg-elevated)_82%,transparent)] pt-[env(safe-area-inset-top)] backdrop-blur-xl"
      >
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:max-w-5xl xl:max-w-6xl">
          <Link
            href="/"
            className="font-[family-name:var(--font-sora)] text-lg font-semibold tracking-tight text-[var(--ink)]"
            onClick={() => setMoreOpen(false)}
          >
            Workout
          </Link>

          <nav className="hidden items-center gap-0.5 md:flex">
            {PRIMARY.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active(item.href) ? "page" : undefined}
                className={`rounded-lg px-3 py-2 text-sm transition ${
                  active(item.href)
                    ? "bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                }`}
              >
                {item.label}
              </Link>
            ))}
            <div className="relative">
              <button
                type="button"
                aria-expanded={moreOpen}
                aria-controls="desktop-more-menu"
                onClick={() => setMoreOpen((open) => !open)}
                className="cursor-pointer rounded-lg px-3 py-2 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                More
              </button>
              {moreOpen ? (
                <div
                  id="desktop-more-menu"
                  className="absolute right-0 z-50 mt-1.5 min-w-[12rem] overflow-hidden rounded-[0.75rem] border border-[var(--line)] bg-[var(--bg-elevated)] py-1 shadow-[var(--shadow)]"
                >
                  {MORE.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMoreOpen(false)}
                      className="block px-3 py-2.5 text-sm text-[var(--ink)] hover:bg-[var(--accent-soft)]"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          </nav>

          <button
            type="button"
            className="inline-flex h-11 min-w-[4.5rem] items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] px-3 text-sm font-medium text-[var(--ink)] md:hidden"
            aria-expanded={moreOpen}
            aria-controls="mobile-more-menu"
            onClick={() => setMoreOpen((v) => !v)}
          >
            {moreOpen ? "Close" : "More"}
          </button>
        </div>

        {moreOpen ? (
          <nav
            id="mobile-more-menu"
            className="border-t border-[var(--line)]/70 bg-[var(--bg-elevated)]/95 px-4 py-3 md:hidden"
          >
            <ul className="space-y-1">
              {MORE.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className={`block min-h-[48px] rounded-xl px-3 py-3 text-base ${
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
      </header>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--line)]/70 bg-[color-mix(in_srgb,var(--bg-elevated)_92%,transparent)] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
        aria-label="Primary"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-4 gap-1 px-2 py-1.5">
          {PRIMARY.map((item) => {
            const isActive = active(item.href);
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => setMoreOpen(false)}
                  className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-medium ${
                    isActive
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "text-[var(--ink-muted)]"
                  }`}
                >
                  <Icon active={isActive} />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

function TrainIcon({ active }: { active: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden className={active ? "opacity-100" : "opacity-80"}>
      <path d="M4 10.5h3.5V19H4v-8.5Zm12.5 0H20V19h-3.5v-8.5ZM8.5 7h7v10h-7V7Z" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function PlansIcon({ active }: { active: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden className={active ? "opacity-100" : "opacity-80"}>
      <path d="M7 4h10v16H7V4Zm3 4h4M10 12h4M10 16h3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function ProgressIcon({ active }: { active: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden className={active ? "opacity-100" : "opacity-80"}>
      <path d="M4 17 9 11l4 3 7-9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function HistoryIcon({ active }: { active: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden className={active ? "opacity-100" : "opacity-80"}>
      <path d="M5 6.5h14M5 12h14M5 17.5h9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
