export const SEARCH_CRAWLERS = [
  { token: "Baiduspider", label: "Baiduspider（百度搜索）", userAgent: "Mozilla/5.0 (compatible; Baiduspider/2.0; +http://www.baidu.com/search/spider.html)" },
  { token: "Googlebot", label: "Googlebot", userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" },
  { token: "bingbot", label: "bingbot", userAgent: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)" },
  { token: "OAI-SearchBot", label: "OAI-SearchBot（ChatGPT 搜索）", userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot" },
  { token: "PerplexityBot", label: "PerplexityBot", userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)" },
  { token: "Claude-SearchBot", label: "Claude-SearchBot", userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +https://www.anthropic.com)" },
] as const;

export const TRAINING_CRAWLERS = [
  { token: "GPTBot", label: "GPTBot（训练）" },
  { token: "ClaudeBot", label: "ClaudeBot（训练）" },
  { token: "Google-Extended", label: "Google-Extended（训练）" },
] as const;

export const AI_CRAWLERS = [...SEARCH_CRAWLERS, ...TRAINING_CRAWLERS];

type Group = {
  agents: string[];
  rules: { allow: boolean; path: string }[];
};

function parseRobots(text: string): Group[] {
  const groups: Group[] = [];
  let current: Group | null = null;
  let sawRule = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === "user-agent") {
      if (!current || sawRule) {
        current = { agents: [], rules: [] };
        groups.push(current);
        sawRule = false;
      }
      current.agents.push(value.toLowerCase());
      continue;
    }
    if (!current) continue;
    if (key === "allow" || key === "disallow") {
      sawRule = true;
      current.rules.push({ allow: key === "allow", path: value });
    }
  }
  return groups;
}

function pathMatches(rulePath: string, target: string): boolean {
  if (!rulePath) return false;
  if (rulePath === "/") return true;
  const escaped = rulePath.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  try {
    return new RegExp(`^${escaped}`).test(target);
  } catch {
    return target.startsWith(rulePath);
  }
}

function allowedByGroup(group: Group | undefined, path: string): boolean | null {
  if (!group) return null;
  let decision: boolean | null = null;
  let matchedLength = -1;
  for (const rule of group.rules) {
    if (!rule.path && !rule.allow) {
      if (matchedLength < 0) {
        decision = true;
        matchedLength = 0;
      }
      continue;
    }
    if (!pathMatches(rule.path || "/", path) && rule.path !== "") continue;
    const length = rule.path.length;
    if (length > matchedLength || (length === matchedLength && rule.allow)) {
      matchedLength = length;
      decision = rule.allow;
    }
  }
  return decision;
}

function evaluateList(
  robotsTxt: string | null,
  pagePath: string,
  crawlers: readonly { token: string; label: string }[],
): { blocked: { token: string; label: string }[]; allowed: { token: string; label: string }[] } {
  if (!robotsTxt) {
    return {
      blocked: [],
      allowed: crawlers.map((item) => ({ token: item.token, label: item.label })),
    };
  }
  const groups = parseRobots(robotsTxt);
  const star = groups.find((group) => group.agents.includes("*"));
  const blocked: { token: string; label: string }[] = [];
  const allowed: { token: string; label: string }[] = [];
  for (const crawler of crawlers) {
    const specific = groups.find((group) => group.agents.includes(crawler.token.toLowerCase()));
    const decision = allowedByGroup(specific, pagePath) ?? allowedByGroup(star, pagePath);
    if (decision === false) blocked.push({ token: crawler.token, label: crawler.label });
    else allowed.push({ token: crawler.token, label: crawler.label });
  }
  return { blocked, allowed };
}

export function sitemapDeclared(robotsTxt: string | null): boolean {
  if (!robotsTxt) return false;
  return /^\s*sitemap\s*:/im.test(robotsTxt);
}

export function evaluateRobots(robotsTxt: string | null, pagePath: string): {
  blocked: { token: string; label: string }[];
  allowed: { token: string; label: string }[];
  searchBlocked: { token: string; label: string }[];
  trainingBlocked: { token: string; label: string }[];
  missing: boolean;
  sitemapDeclared: boolean;
} {
  const search = evaluateList(robotsTxt, pagePath, SEARCH_CRAWLERS);
  const training = evaluateList(robotsTxt, pagePath, TRAINING_CRAWLERS);
  return {
    blocked: search.blocked,
    allowed: search.allowed,
    searchBlocked: search.blocked,
    trainingBlocked: training.blocked,
    missing: !robotsTxt,
    sitemapDeclared: sitemapDeclared(robotsTxt),
  };
}
