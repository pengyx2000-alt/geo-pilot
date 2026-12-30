import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "pg", "cheerio", "undici"],
  outputFileTracingIncludes: {
    "/*": ["./migrations/**/*"],
    "/api/**/*": ["./migrations/**/*"],
  },
  devIndicators: false,
};

export default nextConfig;
