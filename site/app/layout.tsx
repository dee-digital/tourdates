import type { Metadata, Viewport } from "next";
import { Footer, Freshness, Header } from "@/components/Chrome";
import { SITE_URL } from "@/lib/format";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Live music and gigs on the Northern Beaches | tourdates.info",
    template: "%s | tourdates.info",
  },
  description:
    "Every gig on Sydney's Northern Beaches in one place: pubs, breweries, RSLs and clubs from Manly to Avalon, checked weekly against the venues' own listings.",
  alternates: { canonical: "/" },
  openGraph: { siteName: "tourdates.info", locale: "en_AU", type: "website" },
  robots: { index: true, follow: true, "max-snippet": -1, "max-image-preview": "large" },
};

export const viewport: Viewport = { themeColor: "#141414" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-AU">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Archivo:wght@500;700;800;900&family=Inter:wght@400;500;600;700&display=swap"
        />
      </head>
      <body>
        <Header />
        <Freshness />
        {children}
        <Footer />
      </body>
    </html>
  );
}
