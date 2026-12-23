import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@hirevine/ui"],
  // Linting runs as its own task (turbo lint) with the shared flat config.
  eslint: { ignoreDuringBuilds: true },
  poweredByHeader: false,
  async redirects() {
    return [
      { source: "/", has: [{ type: "query", key: "for", value: "jobseekers" }], destination: "/jobseekers", permanent: true },
      { source: "/candidates", destination: "/jobseekers", permanent: true },
    ];
  },
};

export default nextConfig;
