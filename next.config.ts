import type { NextConfig } from "next";

// Read at build/dev-server start. Restart after filling Cloudinary env vars.
const cloudinaryCloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
const cloudinaryImagePattern = cloudinaryCloudName
  ? [
      {
        protocol: "https" as const,
        hostname: "res.cloudinary.com",
        pathname: `/${cloudinaryCloudName}/image/upload/**`,
        // Stored URLs are path-based; block query strings from other assets.
        search: "",
      },
    ]
  : [];

// Baseline security headers applied to every response. We deliberately do
// NOT ship a full restrictive `script-src`/`connect-src` CSP here — that
// needs nonce-based CSP + report-only rollout to avoid breaking Next.js,
// Supabase Realtime and Cloudinary. `frame-ancestors 'none'` (+ X-Frame-
// Options) closes clickjacking; HSTS/nosniff/Referrer-Policy harden
// transport, MIME sniffing and referrer leakage.
// serverActions.allowedOrigins: CSRF defense-in-depth (Next already
// enforces same-origin). Trust the configured site origin + local dev.
const allowedOrigins: string[] = [];
try {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) allowedOrigins.push(new URL(siteUrl).host);
} catch {
  // ignore malformed NEXT_PUBLIC_SITE_URL
}
for (const host of ["localhost:3000", "localhost:3001", "127.0.0.1:3000"]) {
  if (!allowedOrigins.includes(host)) allowedOrigins.push(host);
}

// Strict CSP. Shipped as Report-Only first so nothing breaks; promote
// `Content-Security-Policy-Report-Only` → `Content-Security-Policy`
// after reviewing reports. `frame-ancestors 'none'` is already enforced.
const strictCsp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.supabase.in wss://*.supabase.in https://res.cloudinary.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), interest-cohort=()",
  },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Content-Security-Policy-Report-Only", value: strictCsp },
];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  experimental: {
    globalNotFound: true,
    serverActions: {
      // Verification evidence and campaign photos are validated up to
      // 8-10 MB; leave room for multipart overhead. MIME/size checks
      // still run server-side.
      bodySizeLimit: "12mb",
      // S1/S3 hardening: restrict which origins may invoke Server Actions.
      allowedOrigins,
    },
  },
  images: {
    // Supabase Storage (avatars, portfolio media)
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      ...cloudinaryImagePattern,
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
