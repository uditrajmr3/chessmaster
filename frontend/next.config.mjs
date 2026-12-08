import createNextIntlPlugin from "next-intl/plugin";

/** @type {import('next').NextConfig} */

// Single-origin proxy: the browser only ever talks to this app's own origin
// (NEXT_PUBLIC_API_URL=/api), and Next forwards /api/* to the backend
// server-side. This keeps the auth cookie first-party — no CORS / SameSite=None.
//
// BACKEND_URL is the backend service address, available at BUILD time
// (compose: http://api:8000). Locally it falls back to the dev backend.
const backend = process.env.BACKEND_URL || "http://localhost:8000";

const nextConfig = {
  // Standalone runtime output: bundles a minimal server + only the
  // node_modules each page actually needs into .next/standalone, so the
  // production Docker image doesn't have to ship the full node_modules
  // tree. Required by frontend/Dockerfile's copy-standalone-output stage.
  output: "standalone",
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${backend}/api/:path*` },
    ];
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
