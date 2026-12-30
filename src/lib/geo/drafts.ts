import type { DiagnosisDrafts } from "./types";

export function buildDrafts(input: {
  origin: string;
  siteName: string;
  pages: { url: string; title: string }[];
}): DiagnosisDrafts {
  const urls = [...new Set(input.pages.map((item) => item.url).filter(Boolean))].slice(0, 20);
  const robotsTxt = [
    "User-agent: *",
    "Allow: /",
    "",
    "User-agent: Baiduspider",
    "Allow: /",
    "",
    "User-agent: Googlebot",
    "Allow: /",
    "",
    "User-agent: bingbot",
    "Allow: /",
    "",
    "User-agent: OAI-SearchBot",
    "Allow: /",
    "",
    "User-agent: PerplexityBot",
    "Allow: /",
    "",
    "User-agent: Claude-SearchBot",
    "Allow: /",
    "",
    "# 如需限制训练，可保留搜索爬虫并单独屏蔽训练爬虫。不要覆盖站点原有的后台限制。",
    "# User-agent: GPTBot",
    "# Disallow: /",
    "# User-agent: ClaudeBot",
    "# Disallow: /",
    "# User-agent: Google-Extended",
    "# Disallow: /",
    "",
    `Sitemap: ${input.origin}/sitemap.xml`,
    "",
  ].join("\n");

  const sitemapXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((url) => `  <url><loc>${url}</loc></url>`),
    "</urlset>",
    "",
  ].join("\n");

  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Organization",
    name: input.siteName || new URL(input.origin).hostname,
    url: input.origin,
  }, null, 2);

  return { robotsTxt, sitemapXml, jsonLd };
}

export function buildLlmsDraft(input: { siteName: string; origin: string; pages: { url: string; title: string }[] }): string {
  const lines = [
    `# ${input.siteName || new URL(input.origin).hostname}`,
    "",
    "> 这是按本次诊断发现的页面生成的可选导航稿。llms.txt 不是搜索排名条件，缺失不扣分。",
    "",
  ];
  for (const page of input.pages.slice(0, 12)) {
    lines.push(`- [${page.title || page.url}](${page.url})`);
  }
  lines.push("");
  return lines.join("\n");
}
