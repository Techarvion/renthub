/** @type {import('next').NextConfig} */
const nextConfig = {
  // Allow a production build beside the dev server without clobbering .next
  // (set NEXT_DIST_DIR when verifying a build while `next dev` is running).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  eslint: { ignoreDuringBuilds: true },
  images: {
    // Next optimises local photos on demand and emits AVIF/WebP where the
    // browser supports it. sharp is installed for self-hosted production.
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048],
    imageSizes: [64, 96, 128, 256, 384],
  },
  // Allow up to 6 × 12 MB photos (72 MB) through middleware before the handler;
  // the upload route still enforces 12 MB per file and a 6-photo limit.
  experimental: { middlewareClientMaxBodySize: "80mb" },
  outputFileTracingRoot: process.cwd(),
  // Keep app screenshots clean for QA: no dev overlay bubble.
  devIndicators: false,
  // Do not advertise the framework in responses.
  poweredByHeader: false,
  // Baseline security headers for HTML documents and static assets. CSP is
  // applied only in production builds (Next's dev server needs inline eval).
  async headers() {
    const base = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
    ];
    if (process.env.NODE_ENV === "production") {
      base.push({
        key: "Content-Security-Policy",
        value: [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline'",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "img-src 'self' data: blob: https://*.tile.openstreetmap.org",
          "font-src 'self' data: https://fonts.gstatic.com",
          "connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com",
          "frame-ancestors 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join("; "),
      });
    }
    const rules = [{ source: "/:path*", headers: base }];
    // User-uploaded media gets a stricter, sandboxed document context. This
    // rule is listed last so it overrides the general CSP on /uploads/*.
    if (process.env.NODE_ENV === "production") {
      rules.push({
        source: "/uploads/:file*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "default-src 'none'; style-src 'unsafe-inline'; sandbox",
          },
        ],
      });
    }
    return rules;
  },
};

export default nextConfig;
