import type { NextConfig } from "next";

// Cache Components is intentionally disabled for now: every screen of this app is
// per-user and per-workspace, so nothing benefits from a static shell yet.
// See docs/ARCHITECTURE.md ("Next.js rendering") for the migration note.
const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // CSV uploads go through a server action (5 MB file limit + form overhead).
  experimental: { authInterrupts: true, serverActions: { bodySizeLimit: "6mb" } },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
