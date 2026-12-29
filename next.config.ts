import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "pg", "cheerio", "undici"],
  devIndicators: false,
};

export default nextConfig;
