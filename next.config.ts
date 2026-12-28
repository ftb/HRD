import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Only over HTTPS (the browser ignores it on http); production only so a local http server is not pinned.
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
    : []),
];

// The one page Microsoft Teams may show in a frame (the personal tab of the Teams app): it has no X-Frame-Options, and the
// Content-Security-Policy of src/proxy.ts lets only Microsoft 365 frame it. Every other path stays DENY.
const withoutFrameDeny = securityHeaders.filter((h) => h.key !== "X-Frame-Options");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/teams-tab", headers: withoutFrameDeny },
      { source: "/:path((?!teams-tab$).*)", headers: securityHeaders },
    ];
  },
};

export default nextConfig;
