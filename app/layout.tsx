import type { Metadata } from "next";
import { National_Park, Public_Sans, Source_Serif_4 } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import SiteFooter from "@/app/components/SiteFooter";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

// Interface text.
const publicSans = Public_Sans({
  variable: "--font-public-sans",
  subsets: ["latin"],
  display: "swap",
});

// Headings, wordmark and big numerals: drawn from the routed wooden trail
// signs at Rocky Mountain National Park (SIL Open Font License).
const nationalPark = National_Park({
  variable: "--font-national-park",
  subsets: ["latin"],
  display: "swap",
});

// Quoted NPS wording, so it reads as a document.
const sourceSerif = Source_Serif_4({
  variable: "--font-source-serif",
  subsets: ["latin"],
  display: "swap",
});

const description =
  "Every version of every National Park Service alert since January 2, 2026, word for word, with what changed.";

// Pages set their own title and canonical URL; this is the homepage default.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Landlog: National Park alert history",
    template: `%s | ${SITE_NAME}`,
  },
  description,
  applicationName: SITE_NAME,
  openGraph: { siteName: SITE_NAME, type: "website", url: "/", description },
  twitter: { card: "summary_large_image" },
};

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  alternateName: "Landlog.io",
  url: `${SITE_URL}/`,
  description,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${publicSans.variable} ${sourceSerif.variable} ${nationalPark.variable}`}>
      <body className="flex min-h-screen flex-col">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-paper focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        <div className="flex-1">{children}</div>
        <SiteFooter />
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
