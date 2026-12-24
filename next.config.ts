import type { NextConfig } from "next";
import { cacheHeaders, crawlerRedirects } from "./lib/edge-rules";

const isDev = process.env.NODE_ENV !== "production";

// Next.js injects inline bootstrap scripts, so script-src needs 'unsafe-inline'
// unless every page moves to nonces. Vercel Analytics and Speed Insights load
// from this origin (/_vercel/*). vercel.live is the preview-deployment toolbar.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://vercel.live`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://vercel.live wss://ws-us3.pusher.com",
  "frame-src https://vercel.live",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

// Hosts that serve the production site but are not canonical. Preview
// deployments use other *.vercel.app hosts and are left alone. /api/* is not
// redirected: schedulers call /api/poll on the vercel.app host, and curl and
// pg_net do not follow redirects.
const NON_CANONICAL_HOSTS = ["www.landlog.io", "npsalerthistory.vercel.app"];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }, ...cacheHeaders];
  },
  async redirects() {
    // Old links opened an alert inside the park page; alerts now have their own URL.
    const legacyAlertLinks = [
      // The activity feed became /changes (U2); query strings carry over.
      { source: "/feed", destination: "/changes", permanent: true },
      // Legacy analytics routes now live at /trends.
      { source: "/insights", destination: "/trends", permanent: true },
      { source: "/numbers", destination: "/trends", permanent: true },
      {
        source: "/parks/:code",
        has: [{ type: "query" as const, key: "alertId", value: "(?<alertId>[A-Za-z0-9-]{1,64})" }],
        destination: "/parks/:code/alerts/:alertId",
        permanent: true,
      },
    ];
    return [...crawlerRedirects, ...legacyAlertLinks, ...NON_CANONICAL_HOSTS.map((host) => ({
      source: "/:path((?!api/).*)",
      has: [{ type: "host" as const, value: host }],
      destination: "https://landlog.io/:path*",
      permanent: true,
    }))];
  },
};

export default nextConfig;
