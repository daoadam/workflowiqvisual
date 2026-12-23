import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Turbopack builds CSS (PostCSS/Tailwind) in helpers. By default each is its own node process, and on a PC
    // short of memory `next dev` kept starting more (about 600 on 16 Dec 2026) until it ran out. Threads can't.
    turbopackPluginRuntimeStrategy: "workerThreads",
  },
  /* config options here */
};

export default nextConfig;
