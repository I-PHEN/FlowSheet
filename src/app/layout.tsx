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
});

export const metadata: Metadata = {
  title: "ProcessX — Interactive 3D Process Engineering Lab",
  description:
    "Inspect cutaway 3D process equipment, run first-principles thermodynamic solvers, diagnose plant upsets in Equipment Autopsy, and interrogate live engineering telemetry with Gibbs.",
  keywords: [
    "ProcessX",
    "process engineering",
    "distillation",
    "heat exchanger",
    "McCabe-Thiele",
    "chemical engineering",
    "process simulation",
    "3D laboratory",
    "WebXR",
  ],
  authors: [{ name: "ProcessX" }],
  icons: {
    icon: [
      { url: "/logo.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "ProcessX — Interactive 3D Process Engineering Lab",
    description:
      "Inspect cutaway 3D process equipment, run first-principles thermodynamic solvers, diagnose plant upsets in Equipment Autopsy, and interrogate live engineering telemetry with Gibbs.",
    type: "website",
    siteName: "ProcessX",
    images: [
      {
        url: "/og-processx.png",
        width: 1200,
        height: 630,
        alt: "ProcessX — Interactive 3D Process Engineering Lab",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ProcessX — Interactive 3D Process Engineering Lab",
    description:
      "Inspect cutaway 3D process equipment, run first-principles thermodynamic solvers, diagnose plant upsets in Equipment Autopsy, and interrogate live engineering telemetry with Gibbs.",
    images: ["/og-processx.png"],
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
