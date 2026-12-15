import type { Metadata, Viewport } from "next";
import { Footer, Freshness, Header } from "@/components/Chrome";
import CloseMenus from "@/components/CloseMenus";
import { SITE_URL } from "@/lib/format";
import { coverage, liveRegions } from "@/lib/regions";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const regions = await liveRegions().catch(() => []);
  const r = regions.length === 1 ? regions[0] : null;
  const where = coverage(regions);
  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: `Live music and gigs ${r ? r.phrase : where} | tourdates.info`,
      template: "%s | tourdates.info",
    },
    description:
      `Every gig ${where} in one place: pubs, breweries, RSLs and clubs${r?.tagline ? ` from ${r.tagline.replace(" to ", " to ")}` : ""}, ` +
      "checked weekly against the venues' own listings.",
    alternates: { canonical: "/" },
    openGraph: { siteName: "tourdates.info", locale: "en_AU", type: "website" },
    robots: { index: true, follow: true, "max-snippet": -1, "max-image-preview": "large" },
  };
}

export const viewport: Viewport = { themeColor: "#FFFFFF" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-AU">
      <head>
        {/* Google tag (GTM-N3J2FNHZ, GA4) — keep first in <head>, one per page */}
        <script async src="https://www.googletagmanager.com/gtm.js?id=GTM-N3J2FNHZ" />
        <script
          dangerouslySetInnerHTML={{
            __html:
              "window.dataLayer = window.dataLayer || [];\nfunction gtag(){dataLayer.push(arguments);}\ngtag('js', new Date());",
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="preconnect" href="https://images.unsplash.com" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Figtree:ital,wght@0,300;0,400;0,600;0,700;0,800;1,400&display=swap"
        />
      </head>
      <body>
        <Header />
        <Freshness />
        {children}
        <Footer />
        <CloseMenus />
      </body>
    </html>
  );
}
