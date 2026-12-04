import type { NextConfig } from "next";

const extraDevOrigins = (process.env.DEV_ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  allowedDevOrigins: Array.from(
    new Set(["127.0.0.1", "localhost", ...extraDevOrigins])
  ),
};

export default nextConfig;
