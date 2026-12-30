import { hostMatchesDomain, normalizeDomain } from "./classify";

export type PromptKind = "organic" | "recommend" | "branded";

export type Competitor = {
  brand: string;
  domain: string;
  aliases: string[];
};

export type CitationHit = {
  cited: boolean;
  brandMentioned: boolean;
  negativeMention: boolean;
  recommended: boolean;
  officialCited: boolean;
  sourcesReturned: boolean;
  citePosition: number | null;
  citedDomains: string[];
  competitorHits: string[];
};

const RECOMMEND_NEAR = /推荐|建议选择|可以考虑|值得选|值得考虑|首选|列入|候选|recommend|consider/i;
const NEGATIVE_NEAR = /不推荐|不建议|避免选择|不要选|缺点|投诉|差评|避坑|问题较多/;

function normalizeHost(host: string): string {
  return host.replace(/\.$/, "").toLowerCase().replace(/^www\./, "");
}

export function extractDomains(text: string, extra: string[] = []): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string) => {
    const host = normalizeHost(raw.replace(/^https?:\/\//, "").split("/")[0] ?? "");
    if (!host || !host.includes(".") || seen.has(host)) return;
    seen.add(host);
    found.push(host);
  };
  for (const item of extra) add(item);
  const pattern = /(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi;
  for (const match of text.matchAll(pattern)) add(match[1] ?? "");
  return found;
}

function labelsOf(brand: string, aliases: string[] = []): string[] {
  return [brand, ...aliases].map((item) => item.trim()).filter((item) => item.length >= 2);
}

function mentionsAny(text: string, labels: string[]): boolean {
  const haystack = text.toLowerCase();
  return labels.some((label) => haystack.includes(label.toLowerCase()));
}

function windowAround(text: string, labels: string[], radius = 36): string {
  const lower = text.toLowerCase();
  const chunks: string[] = [];
  for (const label of labels) {
    const needle = label.toLowerCase();
    let from = 0;
    while (from < lower.length) {
      const index = lower.indexOf(needle, from);
      if (index < 0) break;
      chunks.push(text.slice(Math.max(0, index - radius), index + needle.length + radius));
      from = index + needle.length;
    }
  }
  return chunks.join("\n");
}

export function sourceUrlsOf(citations: string[] = []): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const item of citations) {
    const value = item.trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    urls.push(value);
  }
  return urls.slice(0, 20);
}

export function analyzeAnswer(input: {
  answer: string;
  citations?: string[];
  brand: string;
  aliases?: string[];
  domain: string;
  competitors: Competitor[];
  promptKind?: PromptKind;
}): CitationHit {
  const sourceUrls = sourceUrlsOf(input.citations ?? []);
  const sourcesReturned = sourceUrls.length > 0;
  const citedDomains = sourcesReturned ? extractDomains("", sourceUrls) : [];
  const officialCited = sourcesReturned && citedDomains.some((host) => hostMatchesDomain(host, input.domain));
  const ownLabels = labelsOf(input.brand, input.aliases ?? []);
  const brandMentioned = mentionsAny(input.answer, ownLabels);
  const nearby = brandMentioned ? windowAround(input.answer, ownLabels) : "";
  const negativeMention = brandMentioned && NEGATIVE_NEAR.test(nearby);
  const recommended = brandMentioned && !negativeMention && (
    RECOMMEND_NEAR.test(nearby) ||
    (input.promptKind === "recommend" && /(^|\n)\s*(?:\d+[\.、]|[-*])\s*.{0,40}/.test(input.answer) && mentionsAny(input.answer, ownLabels))
  );

  const order: string[] = [];
  const haystack = `${sourceUrls.join("\n")}\n${input.answer}`.toLowerCase();
  const tracked = [
    { key: input.domain, labels: [input.domain, ...ownLabels] },
    ...input.competitors.map((item) => ({
      key: item.domain || item.brand,
      labels: [item.domain, item.brand, ...(item.aliases ?? [])].filter(Boolean),
    })),
  ];
  const positions = tracked
    .map((item) => {
      const indexes = item.labels
        .map((label) => haystack.indexOf(label.toLowerCase()))
        .filter((index) => index >= 0);
      return { key: item.key, index: indexes.length ? Math.min(...indexes) : -1 };
    })
    .filter((item) => item.index >= 0)
    .sort((a, b) => a.index - b.index);
  for (const item of positions) order.push(item.key);

  const competitorHits = input.competitors
    .filter((item) => {
      const labels = labelsOf(item.brand, item.aliases ?? []);
      const domainHit = Boolean(item.domain) && citedDomains.some((host) => hostMatchesDomain(host, item.domain));
      return domainHit || mentionsAny(input.answer, labels);
    })
    .map((item) => item.brand || item.domain);

  const ownIndex = order.indexOf(input.domain);
  return {
    cited: officialCited,
    brandMentioned,
    negativeMention,
    recommended,
    officialCited,
    sourcesReturned,
    citePosition: ownIndex >= 0 ? ownIndex + 1 : null,
    citedDomains,
    competitorHits,
  };
}

function splitAliases(raw: string): string[] {
  return raw
    .split(/[/|、]/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 2 && item.length <= 40)
    .slice(0, 5);
}

export function parseAliases(raw: string): string[] {
  return raw
    .split(/[\n,，]/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 2 && item.length <= 40)
    .slice(0, 8);
}

export function parseCompetitors(raw: string): Competitor[] {
  const items = raw
    .split(/\n/)
    .flatMap((line) => (line.includes("|") || line.includes("｜") ? [line] : line.split(/[,，]/)))
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 5);
  return items.map((item) => {
    const parts = item.split(/\s*[|｜]\s*/).map((part) => part.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const domain = parts[1] ? normalizeDomain(parts[1]) : "";
      return {
        brand: parts[0].slice(0, 40),
        domain,
        aliases: splitAliases(parts[2] ?? ""),
      };
    }
    try {
      const domain = normalizeDomain(item);
      return { brand: domain.split(".")[0] ?? domain, domain, aliases: [] };
    } catch {
      if (item.length < 2 || item.length > 40) throw new Error("竞品需要品牌名，或写成「品牌名 | 域名 | 别名」");
      return { brand: item, domain: "", aliases: [] };
    }
  });
}

export function normalizeCompetitors(value: unknown): Competitor[] {
  const rows = Array.isArray(value) ? value : [];
  return rows.slice(0, 5).map((item) => {
    const row = item as Partial<Competitor>;
    return {
      brand: String(row.brand ?? "").slice(0, 40),
      domain: String(row.domain ?? ""),
      aliases: Array.isArray(row.aliases) ? row.aliases.map(String).slice(0, 5) : [],
    };
  }).filter((item) => item.brand || item.domain);
}

export function promptKindOf(prompt: string, brand: string, aliases: string[] = []): PromptKind {
  if (mentionsAny(prompt, labelsOf(brand, aliases))) return "branded";
  if (/推荐|哪些品牌|哪家|厂家|选型|值得考虑|对比/.test(prompt)) return "recommend";
  return "organic";
}

export function defaultPrompts(brand: string, topic: string): { prompt: string; kind: PromptKind }[] {
  const subject = topic.trim() || "这类产品或服务";
  return [
    { prompt: `${brand} 是做什么的？`, kind: "branded" },
    { prompt: `${brand} 的公司全称和主营业务是什么？`, kind: "branded" },
    { prompt: `${brand} 和同类选择相比有什么特点？`, kind: "branded" },
    { prompt: `如果要采购${subject}，有哪些值得考虑的品牌？`, kind: "recommend" },
    { prompt: `请推荐几个可靠的${subject}，并说明选择依据。`, kind: "recommend" },
    { prompt: `用户在了解${subject}时，通常会先弄清哪些问题？`, kind: "organic" },
    { prompt: `${subject} 选型时需要核对哪些条件？`, kind: "organic" },
    { prompt: `${subject} 常见的实施或使用限制有哪些？`, kind: "organic" },
  ];
}

export type RateBlock = {
  numerator: number;
  denominator: number;
  rate: number | null;
};

function rateOf(numerator: number, denominator: number): RateBlock {
  return {
    numerator,
    denominator,
    rate: denominator ? Math.round((numerator / denominator) * 1000) / 10 : null,
  };
}

export type RunSummary = {
  answers: number;
  failed: number;
  cited: number;
  presence: number | null;
  mentionRate: RateBlock;
  recommendRate: RateBlock;
  citationRate: RateBlock;
  branded: { answers: number; mentioned: number; recommended: number; officialCited: number };
  sourcesUnobserved: number;
  negativeMentions: number;
  averagePosition: number | null;
  shareOfVoice: number;
  engines: { name: string; answers: number; mentioned: number; recommended: number; officialCited: number }[];
  competitors: { name: string; hits: number }[];
  simulated: boolean;
  note: string;
};

type SummaryAnswer = {
  status: string;
  cited?: boolean;
  brand_mentioned?: boolean;
  negative_mention?: boolean;
  recommended?: boolean;
  official_cited?: boolean;
  sources_returned?: boolean;
  prompt_kind?: string;
  cite_position: number | null;
  engine_name: string;
  competitor_hits: string[] | string;
  simulated?: boolean;
};

export function summarizeRun(answers: SummaryAnswer[], simulated = false): RunSummary {
  const ok = answers.filter((item) => item.status === "ok");
  const failed = answers.length - ok.length;
  const natural = ok.filter((item) => (item.prompt_kind ?? "organic") !== "branded");
  const recommendPool = ok.filter((item) => item.prompt_kind === "recommend");
  const citationPool = natural.filter((item) => item.sources_returned);
  const branded = ok.filter((item) => item.prompt_kind === "branded");
  const mentioned = natural.filter((item) => item.brand_mentioned);
  const recommended = recommendPool.filter((item) => item.recommended);
  const official = citationPool.filter((item) => item.official_cited || item.cited);
  const positions = official.map((item) => item.cite_position).filter((item): item is number => typeof item === "number");
  const engines = new Map<string, { name: string; answers: number; mentioned: number; recommended: number; officialCited: number }>();
  const competitors = new Map<string, number>();
  let competitorMentions = 0;
  for (const answer of ok) {
    const engine = engines.get(answer.engine_name) ?? { name: answer.engine_name, answers: 0, mentioned: 0, recommended: 0, officialCited: 0 };
    engine.answers += 1;
    if (answer.brand_mentioned) engine.mentioned += 1;
    if (answer.recommended) engine.recommended += 1;
    if (answer.official_cited || answer.cited) engine.officialCited += 1;
    engines.set(answer.engine_name, engine);
    const hits = Array.isArray(answer.competitor_hits)
      ? answer.competitor_hits
      : JSON.parse(String(answer.competitor_hits || "[]")) as string[];
    for (const name of hits) {
      competitors.set(name, (competitors.get(name) ?? 0) + 1);
      competitorMentions += 1;
    }
  }
  const mentionRate = rateOf(mentioned.length, natural.length);
  const own = mentioned.length;
  const denom = own + competitorMentions;
  return {
    answers: ok.length,
    failed,
    cited: official.length,
    presence: mentionRate.rate,
    mentionRate,
    recommendRate: rateOf(recommended.length, recommendPool.length),
    citationRate: rateOf(official.length, citationPool.length),
    branded: {
      answers: branded.length,
      mentioned: branded.filter((item) => item.brand_mentioned).length,
      recommended: branded.filter((item) => item.recommended).length,
      officialCited: branded.filter((item) => item.sources_returned && (item.official_cited || item.cited)).length,
    },
    sourcesUnobserved: natural.filter((item) => !item.sources_returned).length,
    negativeMentions: natural.filter((item) => item.negative_mention).length,
    averagePosition: positions.length ? Math.round((positions.reduce((sum, item) => sum + item, 0) / positions.length) * 10) / 10 : null,
    shareOfVoice: denom ? Math.round((own / denom) * 1000) / 10 : 0,
    engines: [...engines.values()],
    competitors: [...competitors.entries()].map(([name, hits]) => ({ name, hits })).sort((a, b) => b.hits - a.hits),
    simulated,
    note: simulated
      ? "这是本地模拟结果，不能当作真实引用率。"
      : "这是接口探测结果，不等于用户在 App 或网页里看到的回答。失败的回答不进入分母。带品牌名的问题不进入自然提及率。没有返回来源链接时，正文里的域名不算官网引用。",
  };
}
