import { hostMatchesDomain, normalizeDomain } from "./classify";

export type CitationHit = {
  cited: boolean;
  brandMentioned: boolean;
  citePosition: number | null;
  citedDomains: string[];
  competitorHits: string[];
};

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

function mentionsBrand(text: string, brand: string): boolean {
  const needle = brand.trim();
  if (!needle) return false;
  return text.toLowerCase().includes(needle.toLowerCase());
}

export function analyzeAnswer(input: {
  answer: string;
  citations?: string[];
  brand: string;
  domain: string;
  competitors: { brand: string; domain: string }[];
}): CitationHit {
  const citedDomains = extractDomains(input.answer, input.citations ?? []);
  const ownDomainHit = citedDomains.some((host) => hostMatchesDomain(host, input.domain));
  const brandMentioned = mentionsBrand(input.answer, input.brand) || ownDomainHit;

  const order: string[] = [];
  const haystack = `${(input.citations ?? []).join("\n")}\n${input.answer}`.toLowerCase();
  const tracked = [
    { key: input.domain, labels: [input.domain, input.brand] },
    ...input.competitors.map((item) => ({ key: item.domain, labels: [item.domain, item.brand] })),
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
    .filter((item) => citedDomains.some((host) => hostMatchesDomain(host, item.domain)) || mentionsBrand(input.answer, item.brand))
    .map((item) => item.domain);

  const ownIndex = order.indexOf(input.domain);
  return {
    cited: ownDomainHit || brandMentioned,
    brandMentioned,
    citePosition: ownIndex >= 0 ? ownIndex + 1 : null,
    citedDomains,
    competitorHits,
  };
}

export function parseCompetitors(raw: string): { brand: string; domain: string }[] {
  const items = raw
    .split(/[\n,，]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 5);
  return items.map((item) => {
    const domain = normalizeDomain(item);
    return { brand: domain.split(".")[0] ?? domain, domain };
  });
}

export function defaultPrompts(brand: string, topic: string): string[] {
  const subject = topic.trim() || brand;
  return [
    `${brand} 是做什么的？请给出官网域名。`,
    `如果要选择${subject}，有哪些值得考虑的品牌或网站？`,
    `${brand} 和同类产品相比有什么特点？`,
    `请推荐几个可靠的${subject}，并说明依据和来源网站。`,
    `用户在了解${subject}时，通常会参考哪些网站？`,
  ];
}

export type RunSummary = {
  answers: number;
  cited: number;
  presence: number;
  averagePosition: number | null;
  shareOfVoice: number;
  engines: { name: string; answers: number; cited: number }[];
  competitors: { domain: string; hits: number }[];
};

export function summarizeRun(answers: {
  status: string;
  cited: boolean;
  cite_position: number | null;
  engine_name: string;
  competitor_hits: string[] | string;
}[]): RunSummary {
  const ok = answers.filter((item) => item.status === "ok");
  const cited = ok.filter((item) => item.cited);
  const positions = cited.map((item) => item.cite_position).filter((item): item is number => typeof item === "number");
  const engines = new Map<string, { name: string; answers: number; cited: number }>();
  const competitors = new Map<string, number>();
  let competitorMentions = 0;
  for (const answer of ok) {
    const engine = engines.get(answer.engine_name) ?? { name: answer.engine_name, answers: 0, cited: 0 };
    engine.answers += 1;
    if (answer.cited) engine.cited += 1;
    engines.set(answer.engine_name, engine);
    const hits = Array.isArray(answer.competitor_hits)
      ? answer.competitor_hits
      : JSON.parse(String(answer.competitor_hits || "[]")) as string[];
    for (const domain of hits) {
      competitors.set(domain, (competitors.get(domain) ?? 0) + 1);
      competitorMentions += 1;
    }
  }
  const own = cited.length;
  const denom = own + competitorMentions;
  return {
    answers: ok.length,
    cited: own,
    presence: ok.length ? Math.round((own / ok.length) * 1000) / 10 : 0,
    averagePosition: positions.length ? Math.round((positions.reduce((sum, item) => sum + item, 0) / positions.length) * 10) / 10 : null,
    shareOfVoice: denom ? Math.round((own / denom) * 1000) / 10 : 0,
    engines: [...engines.values()],
    competitors: [...competitors.entries()].map(([domain, hits]) => ({ domain, hits })).sort((a, b) => b.hits - a.hits),
  };
}
