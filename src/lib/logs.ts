export type CrawlLogSummary = {
  lines: number;
  parsed: number;
  searchCrawlers: { name: string; count: number }[];
  aiCrawlers: { name: string; count: number }[];
  otherBots: number;
  note: string;
};

const SEARCH = [
  { token: "baiduspider", name: "Baiduspider" },
  { token: "googlebot", name: "Googlebot" },
  { token: "bingbot", name: "bingbot" },
  { token: "oai-searchbot", name: "OAI-SearchBot" },
  { token: "perplexitybot", name: "PerplexityBot" },
  { token: "claude-searchbot", name: "Claude-SearchBot" },
];

const AI = [
  { token: "gptbot", name: "GPTBot" },
  { token: "claudebot", name: "ClaudeBot" },
  { token: "google-extended", name: "Google-Extended" },
  { token: "bytespider", name: "Bytespider" },
  { token: "chatgpt-user", name: "ChatGPT-User" },
  { token: "claude-user", name: "Claude-User" },
];

function bump(map: Map<string, number>, name: string) {
  map.set(name, (map.get(name) ?? 0) + 1);
}

export function parseCrawlLogs(raw: string): CrawlLogSummary {
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 5000);
  const search = new Map<string, number>();
  const ai = new Map<string, number>();
  let parsed = 0;
  let otherBots = 0;
  for (const line of lines) {
    const lower = line.toLowerCase();
    const searchHit = SEARCH.find((item) => lower.includes(item.token));
    const aiHit = AI.find((item) => lower.includes(item.token));
    if (!/"[^"]*"|user-agent|mozilla|bot|spider/i.test(line) && !searchHit && !aiHit) continue;
    parsed += 1;
    if (searchHit) bump(search, searchHit.name);
    else if (aiHit) bump(ai, aiHit.name);
    else if (/bot|spider|crawl/i.test(line)) otherBots += 1;
  }
  const toList = (map: Map<string, number>) =>
    [...map.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  return {
    lines: lines.length,
    parsed,
    searchCrawlers: toList(search),
    aiCrawlers: toList(ai),
    otherBots,
    note: "这是服务器日志里的抓取记录，不是访客打开页面的次数。前端追踪脚本看不到不执行 JavaScript 的爬虫。日志里的 User-Agent 可以伪造，重要结论还要结合来源核对。",
  };
}
