import type { NextConfig } from "next";

// The contact form posts to this address, and it is passed on to the API, as each app does in its vercel.json.
const GATEWAY =
  process.env.GATEWAY_URL?.trim().replace(/\/+$/, "") ||
  (process.env.NODE_ENV === "production" ? "https://hirevine-gateway.vercel.app" : "http://localhost:8080");

const nextConfig: NextConfig = {
  transpilePackages: ["@hirevine/ui"],
  // Linting runs as its own task (turbo lint) with the shared flat config.
  eslint: { ignoreDuringBuilds: true },
  poweredByHeader: false,
  // AVIF first: the product screens are the heaviest thing on the site.
  images: { formats: ["image/avif", "image/webp"] },
  async rewrites() {
    return [{ source: "/v1/support/contact", destination: `${GATEWAY}/v1/support/contact` }];
  },
  async redirects() {
    return [
      { source: "/", has: [{ type: "query", key: "for", value: "jobseekers" }], destination: "/jobseekers", permanent: true },
      { source: "/candidates", destination: "/jobseekers", permanent: true },
    ];
  },
};

export default nextConfig;
