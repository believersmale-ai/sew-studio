import type { Metadata, Viewport } from "next";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/playfair-display/500.css";
import "@fontsource/playfair-display/600.css";
import "./globals.css";
import "./atelier-refinement.css";
import "./atelier-motion.css";
import "./atelier-soft-surfaces.css";
import "./studio-professional.css";
import "./studio-disclosures.css";
import "./seasonal.css";
import { SeasonalTheme } from "@/components/SeasonalTheme";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as SonnerToaster } from "@/components/ui/sonner";
import { MobileViewport } from "@/components/MobileViewport";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";

export const metadata: Metadata = {
  title: { default: "Sewsiness", template: "%s | Sewsiness" },
  applicationName: "Sewsiness",
  description:
    "Business coaching, training, tools and an app for people who sew for a living. Learn to price properly, keep good records and pay yourself.",
  keywords: [
    "sewing business",
    "fashion business",
    "tailoring",
    "pricing for tailors",
    "fashion business training",
    "Ghana",
  ],
  authors: [{ name: "Sewsiness" }],
  manifest: process.env.SEW_DEPLOYMENT_MODE === "website" ? undefined : "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/logo.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: process.env.SEW_DEPLOYMENT_MODE === "website" ? undefined : {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Sewsiness",
  },
  openGraph: {
    siteName: "Sewsiness",
    title: "Sewsiness",
    description:
      "Business coaching, training, tools and an app for people who sew for a living. Learn to price properly, keep good records and pay yourself.",
  },
};

// viewport-fit=cover lets fixed headers/nav bars extend under the notch /
// home-indicator on iOS while we pad them back out with env(safe-area-inset-*).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#800020",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased font-body">
        <SeasonalTheme />
        {children}
        <MobileViewport />
        {process.env.SEW_DEPLOYMENT_MODE !== "website" && <ServiceWorkerRegister />}
        <Toaster />
        <SonnerToaster position="top-right" richColors closeButton />
      </body>
    </html>
  );
}
