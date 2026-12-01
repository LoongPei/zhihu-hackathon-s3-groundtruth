import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  // Allow teammates on intranet IP to access Next.js dev server without cross-origin warnings
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;
