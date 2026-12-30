import { sql } from "./db";

export type BrandFact = {
  id: string;
  domain: string;
  title: string;
  body: string;
  created_at: string;
};

export async function listFacts(userId: string, domain?: string): Promise<BrandFact[]> {
  if (domain) {
    return sql<BrandFact>(
      "select id, domain, title, body, created_at from brand_facts where user_id = $1 and domain = $2 order by created_at desc",
      [userId, domain],
    );
  }
  return sql<BrandFact>(
    "select id, domain, title, body, created_at from brand_facts where user_id = $1 order by created_at desc limit 50",
    [userId],
  );
}

function factTokens(body: string): string[] {
  const tokens = new Set<string>();
  for (const match of body.matchAll(/20\d{2}|19\d{2}/g)) tokens.add(match[0]);
  for (const match of body.matchAll(/[\u4e00-\u9fff]{2,12}(?:公司|集团|工厂|有限)/g)) tokens.add(match[0]);
  for (const match of body.matchAll(/\d+(?:\.\d+)?\s*(?:mm|cm|m|kg|kW|V|%|℃)/gi)) tokens.add(match[0].replace(/\s+/g, ""));
  return [...tokens].slice(0, 20);
}

export function checkAnswerAgainstFacts(answer: string, brand: string, facts: BrandFact[]): string[] {
  if (!answer.includes(brand) || facts.length === 0) return [];
  const notes: string[] = [];
  const corpus = facts.map((item) => item.body).join("\n");
  const tokens = factTokens(corpus);
  const yearsInAnswer = [...answer.matchAll(/20\d{2}|19\d{2}/g)].map((item) => item[0]);
  const yearsInFacts = [...corpus.matchAll(/20\d{2}|19\d{2}/g)].map((item) => item[0]);
  if (yearsInFacts.length > 0 && yearsInAnswer.some((year) => !yearsInFacts.includes(year))) {
    notes.push("回答里出现了企业资料中没有的年份，需要人工核对是否说错。");
  }
  const missing = tokens.filter((token) => corpus.includes(token) && !answer.includes(token)).slice(0, 3);
  if (missing.length > 0) {
    notes.push(`点名回答没有提到资料中的这些事实：${missing.join("、")}。这只是待核对，不直接判定说错。`);
  }
  if (/认证|资质/.test(answer) && !/认证|资质/.test(corpus)) {
    notes.push("回答提到了认证或资质，但已上传资料里没有对应记录，需要单独核对。");
  }
  return notes.slice(0, 4);
}
