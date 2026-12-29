export const AI_CRAWLERS = [
  { token: "GPTBot", label: "GPTBot（OpenAI 训练/抓取）" },
  { token: "OAI-SearchBot", label: "OAI-SearchBot（ChatGPT 搜索）" },
  { token: "ChatGPT-User", label: "ChatGPT-User（用户触发访问）" },
  { token: "PerplexityBot", label: "PerplexityBot" },
  { token: "ClaudeBot", label: "ClaudeBot" },
  { token: "anthropic-ai", label: "anthropic-ai" },
  { token: "Google-Extended", label: "Google-Extended（Gemini / AI 概览）" },
  { token: "Googlebot", label: "Googlebot" },
  { token: "Bytespider", label: "Bytespider（豆包等）" },
  { token: "Applebot-Extended", label: "Applebot-Extended" },
  { token: "CCBot", label: "CCBot" },
  { token: "meta-externalagent", label: "meta-externalagent" },
] as const;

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
      // Empty Disallow means allow all.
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

export function evaluateRobots(robotsTxt: string | null, pagePath: string): {
  blocked: { token: string; label: string }[];
  allowed: { token: string; label: string }[];
  missing: boolean;
} {
  if (!robotsTxt) {
    return {
      blocked: [],
      allowed: AI_CRAWLERS.map((item) => ({ token: item.token, label: item.label })),
      missing: true,
    };
  }
  const groups = parseRobots(robotsTxt);
  const star = groups.find((group) => group.agents.includes("*"));
  const blocked: { token: string; label: string }[] = [];
  const allowed: { token: string; label: string }[] = [];
  for (const crawler of AI_CRAWLERS) {
    const specific = groups.find((group) => group.agents.includes(crawler.token.toLowerCase()));
    const decision = allowedByGroup(specific, pagePath) ?? allowedByGroup(star, pagePath);
    if (decision === false) blocked.push({ token: crawler.token, label: crawler.label });
    else allowed.push({ token: crawler.token, label: crawler.label });
  }
  return { blocked, allowed, missing: false };
}
