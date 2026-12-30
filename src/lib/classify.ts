export type SourceType = "ai" | "search" | "other";

export type Classification = {
  sourceType: SourceType;
  sourceName: string;
  referrerHost: string | null;
};

const AI_HOSTS: { match: string; name: string }[] = [
  { match: "chatgpt.com", name: "ChatGPT" },
  { match: "chat.openai.com", name: "ChatGPT" },
  { match: "openai.com", name: "ChatGPT" },
  { match: "perplexity.ai", name: "Perplexity" },
  { match: "gemini.google.com", name: "Gemini" },
  { match: "bard.google.com", name: "Gemini" },
  { match: "claude.ai", name: "Claude" },
  { match: "anthropic.com", name: "Claude" },
  { match: "copilot.microsoft.com", name: "Copilot" },
  { match: "copilot.cloud.microsoft", name: "Copilot" },
  { match: "edgeservices.bing.com", name: "Copilot" },
  { match: "chat.deepseek.com", name: "DeepSeek" },
  { match: "deepseek.com", name: "DeepSeek" },
  { match: "doubao.com", name: "豆包" },
  { match: "kimi.com", name: "Kimi" },
  { match: "kimi.moonshot.cn", name: "Kimi" },
  { match: "moonshot.cn", name: "Kimi" },
  { match: "yuanbao.tencent.com", name: "腾讯元宝" },
  { match: "yuanbao.qq.com", name: "腾讯元宝" },
  { match: "yiyan.baidu.com", name: "文心一言" },
  { match: "wenxin.baidu.com", name: "文心一言" },
  { match: "tongyi.aliyun.com", name: "通义千问" },
  { match: "qianwen.aliyun.com", name: "通义千问" },
  { match: "chatglm.cn", name: "智谱清言" },
  { match: "zhipuai.cn", name: "智谱清言" },
  { match: "xinghuo.xfyun.cn", name: "讯飞星火" },
  { match: "tiangong.cn", name: "天工" },
  { match: "poe.com", name: "Poe" },
  { match: "you.com", name: "You.com" },
  { match: "meta.ai", name: "Meta AI" },
  { match: "grok.com", name: "Grok" },
  { match: "x.ai", name: "Grok" },
  { match: "character.ai", name: "Character.AI" },
  { match: "huggingface.co", name: "HuggingChat" },
];

const SEARCH_HOSTS: { match: string; name: string }[] = [
  { match: "google.", name: "Google" },
  { match: "bing.com", name: "Bing" },
  { match: "baidu.com", name: "百度" },
  { match: "sogou.com", name: "搜狗" },
  { match: "so.com", name: "360搜索" },
  { match: "so.360.cn", name: "360搜索" },
  { match: "360.cn", name: "360搜索" },
  { match: "sm.cn", name: "神马" },
  { match: "duckduckgo.com", name: "DuckDuckGo" },
  { match: "yahoo.com", name: "Yahoo" },
  { match: "yandex.", name: "Yandex" },
  { match: "toutiao.com", name: "头条搜索" },
  { match: "quark.cn", name: "夸克" },
];

function hostOf(referrer: string): string | null {
  const value = referrer.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.hostname.replace(/\.$/, "").toLowerCase();
  } catch {
    return null;
  }
}

function hostMatches(host: string, match: string): boolean {
  if (match.endsWith(".")) return host === match.slice(0, -1) || host.includes(`.${match}`) || host.startsWith(match);
  return host === match || host.endsWith(`.${match}`);
}

const AI_UTM: { match: string; name: string }[] = [
  { match: "chatgpt", name: "ChatGPT" },
  { match: "openai", name: "ChatGPT" },
  { match: "perplexity", name: "Perplexity" },
  { match: "gemini", name: "Gemini" },
  { match: "claude", name: "Claude" },
  { match: "copilot", name: "Copilot" },
  { match: "deepseek", name: "DeepSeek" },
  { match: "doubao", name: "豆包" },
  { match: "kimi", name: "Kimi" },
  { match: "yuanbao", name: "腾讯元宝" },
  { match: "qwen", name: "通义千问" },
  { match: "tongyi", name: "通义千问" },
  { match: "yiyan", name: "文心一言" },
];

export function classifyLanding(referrer: string, landingUrl: string, landingHost?: string): Classification {
  const fromReferrer = classifyReferrer(referrer, landingHost);
  if (fromReferrer.sourceType !== "other" || fromReferrer.sourceName === "站内跳转") return fromReferrer;
  try {
    const url = new URL(landingUrl);
    const source = (url.searchParams.get("utm_source") ?? "").trim().toLowerCase();
    const medium = (url.searchParams.get("utm_medium") ?? "").trim().toLowerCase();
    if (!source && medium !== "ai" && medium !== "geo") return fromReferrer;
    const hit = AI_UTM.find((item) => source === item.match || source.includes(item.match));
    if (hit || medium === "ai" || medium === "geo" || source === "ai") {
      return {
        sourceType: "ai",
        sourceName: hit?.name ?? (source || "AI 来源"),
        referrerHost: fromReferrer.referrerHost,
      };
    }
  } catch {
    return fromReferrer;
  }
  return fromReferrer;
}

export function classifyReferrer(referrer: string, landingHost?: string): Classification {
  const host = hostOf(referrer);
  if (!host) {
    return { sourceType: "other", sourceName: "直接访问或其他", referrerHost: null };
  }
  if (landingHost && (host === landingHost || host.endsWith(`.${landingHost}`))) {
    return { sourceType: "other", sourceName: "站内跳转", referrerHost: host };
  }
  for (const item of AI_HOSTS) {
    if (hostMatches(host, item.match)) {
      return { sourceType: "ai", sourceName: item.name, referrerHost: host };
    }
  }
  for (const item of SEARCH_HOSTS) {
    if (hostMatches(host, item.match)) {
      return { sourceType: "search", sourceName: item.name, referrerHost: host };
    }
  }
  return { sourceType: "other", sourceName: host, referrerHost: host };
}

export function normalizeDomain(input: string): string {
  let value = input.trim().toLowerCase();
  value = value.replace(/^https?:\/\//, "");
  value = value.split("/")[0] ?? "";
  value = value.split(":")[0] ?? "";
  value = value.replace(/\.$/, "");
  if (value.startsWith("www.")) value = value.slice(4);
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(value) && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(value)) {
    throw new Error("请填写有效域名，例如 example.com");
  }
  if (value.length > 253) throw new Error("域名过长");
  return value;
}

export function hostMatchesDomain(host: string, domain: string): boolean {
  const normalized = host.replace(/\.$/, "").toLowerCase().replace(/^www\./, "");
  return normalized === domain || normalized.endsWith(`.${domain}`);
}
