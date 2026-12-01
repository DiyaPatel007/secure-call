import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Produces a small self-contained server in .next/standalone for the Docker image.
  output: "standalone",
  // Don't advertise the framework in response headers.
  poweredByHeader: false,
  // Hide the Next.js "N" badge that `npm run dev` shows in the corner.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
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
