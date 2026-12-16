import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, Sora } from "next/font/google";
import { AppNav } from "./AppNav";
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
  description: "Train, track progress, and keep your gym log simple",
  appleWebApp: {
    capable: true,
    title: "Workout",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0f14",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sora.variable} ${plex.variable}`}>
      <body>
        <div className="app-shell min-h-screen">
          <AppNav />
          <main className="app-main mx-auto w-full max-w-3xl px-4 pb-28 pt-7 sm:px-6 sm:pt-9 md:pb-12 lg:max-w-5xl lg:px-8 xl:max-w-6xl">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
