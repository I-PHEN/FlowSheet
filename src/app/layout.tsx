import type { Metadata } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { Providers } from "./providers";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const newsreader = Newsreader({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "ProcessX — Interactive Distillation Lab",
  description:
    "Inspect a 3D sieve-tray distillation column, run a deterministic Peng-Robinson & McCabe-Thiele solver, investigate Column Autopsy disturbances, and ask Gibbs for evidence-grounded explanations.",
  keywords: [
    "ProcessX",
    "distillation",
    "McCabe-Thiele",
    "chemical engineering",
    "process simulation",
    "3D laboratory",
    "education",
  ],
  authors: [{ name: "ProcessX" }],
  icons: {
    icon: "/logo.svg",
  },
  openGraph: {
    title: "ProcessX — Interactive Distillation Lab",
    description:
      "Inspect a 3D sieve-tray distillation column, run a deterministic Peng-Robinson & McCabe-Thiele solver, investigate Column Autopsy disturbances, and ask Gibbs for evidence-grounded explanations.",
    type: "website",
    siteName: "ProcessX",
  },
  twitter: {
    card: "summary_large_image",
    title: "ProcessX — Interactive Distillation Lab",
    description:
      "Inspect a 3D sieve-tray distillation column, run a deterministic Peng-Robinson & McCabe-Thiele solver, investigate Column Autopsy disturbances, and ask Gibbs for evidence-grounded explanations.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${newsreader.variable} antialiased`}
        style={{ background: 'var(--fs-canvas)', color: 'var(--fs-ink)' }}
      >
        <Providers>
          {children}
          <Toaster />
        </Providers>
      </body>
    </html>
  );
}
