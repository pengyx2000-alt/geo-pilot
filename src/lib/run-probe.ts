import {
  analyzeAnswer,
  normalizeCompetitors,
  summarizeRun,
  type PromptKind,
} from "./citations";
import { sql } from "./db";
import { getConfiguredEngines, MAX_ENGINES_PER_RUN, unconfiguredEngineNames } from "./engines";
import { checkAnswerAgainstFacts, listFacts } from "./facts";
import { newId } from "./ids";
import { askEngine } from "./probe";

type ProjectRow = {
  id: string;
  user_id: string;
  brand: string;
  domain: string;
  competitors: unknown;
  brand_aliases: unknown;
};

type PromptRow = { id: string; prompt: string; kind: string };

function aliasesOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  try {
    const parsed = JSON.parse(String(value || "[]")) as unknown;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function competitorsOf(value: unknown) {
  if (typeof value === "string") {
    try {
      return normalizeCompetitors(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return normalizeCompetitors(value);
}

async function mapPool<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let index = 0;
  async function next(): Promise<void> {
    const current = index;
    index += 1;
    if (current >= items.length) return;
    results[current] = await worker(items[current]);
    await next();
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => next()));
  return results;
}

export async function runCitationProbe(
  projectId: string,
  userId: string,
  options?: { trigger?: "manual" | "schedule"; maxPrompts?: number; maxEngines?: number },
): Promise<string> {
  const projects = await sql<ProjectRow>(
    "select id, user_id, brand, domain, competitors, brand_aliases from citation_projects where id = $1 and user_id = $2",
    [projectId, userId],
  );
  const project = projects[0];
  if (!project) throw new Error("找不到这个监测项目");

  const promptLimit = Math.min(options?.maxPrompts ?? 8, 8);
  const prompts = await sql<PromptRow>(
    "select id, prompt, kind from citation_prompts where project_id = $1 order by created_at limit $2",
    [projectId, promptLimit],
  );
  if (prompts.length === 0) throw new Error("请先添加至少一个问题");

  const configured = await getConfiguredEngines();
  if (configured.length === 0) {
    const missing = await unconfiguredEngineNames();
    throw new Error(`还没有可用的引擎接口。未配置：${missing.join("、") || "全部引擎"}。没有密钥时不会生成探测结果。`);
  }
  const engineLimit = Math.min(options?.maxEngines ?? MAX_ENGINES_PER_RUN, MAX_ENGINES_PER_RUN);
  const engines = configured.slice(0, engineLimit);
  const skipped = configured.slice(engineLimit).map((engine) => engine.name);

  const runId = newId("run_");
  await sql(
    "insert into citation_runs (id, project_id, status, trigger) values ($1, $2, $3, $4)",
    [runId, projectId, "running", options?.trigger ?? "manual"],
  );

  const competitors = competitorsOf(project.competitors);
  const aliases = aliasesOf(project.brand_aliases);
  const facts = await listFacts(userId, project.domain);
  const jobs = prompts.flatMap((prompt) => engines.map((engine) => ({ prompt, engine })));

  try {
    const answers = await mapPool(jobs, 3, async ({ prompt, engine }) => {
      const id = newId("ans_");
      const kind = (prompt.kind === "branded" || prompt.kind === "recommend" ? prompt.kind : "organic") as PromptKind;
      try {
        const reply = await askEngine(engine, prompt.prompt);
        const hit = analyzeAnswer({
          answer: reply.text,
          citations: reply.citations,
          brand: project.brand,
          aliases,
          domain: project.domain,
          competitors,
          promptKind: kind,
        });
        const factNotes = kind === "branded" ? checkAnswerAgainstFacts(reply.text, project.brand, facts) : [];
        await sql(
          `insert into citation_answers
           (id, run_id, prompt_id, prompt_text, engine_id, engine_name, status, answer_text, cited, brand_mentioned,
            cite_position, cited_domains, competitor_hits, recommended, negative_mention, official_cited, sources_returned,
            source_urls, model, channel, prompt_kind, simulated, fact_notes)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14,$15,$16,$17,$18::jsonb,$19,$20,$21,$22,$23::jsonb)`,
          [
            id, runId, prompt.id, prompt.prompt, engine.id, engine.name, "ok", reply.text,
            hit.officialCited, hit.brandMentioned, hit.citePosition,
            JSON.stringify(hit.citedDomains), JSON.stringify(hit.competitorHits),
            hit.recommended, hit.negativeMention, hit.officialCited, hit.sourcesReturned,
            JSON.stringify(reply.citations), reply.model, "api", kind, false, JSON.stringify(factNotes),
          ],
        );
        return {
          status: "ok",
          cited: hit.officialCited,
          brand_mentioned: hit.brandMentioned,
          negative_mention: hit.negativeMention,
          recommended: hit.recommended,
          official_cited: hit.officialCited,
          sources_returned: hit.sourcesReturned,
          prompt_kind: kind,
          cite_position: hit.citePosition,
          engine_name: engine.name,
          competitor_hits: hit.competitorHits,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "提问失败";
        await sql(
          `insert into citation_answers
           (id, run_id, prompt_id, prompt_text, engine_id, engine_name, status, error_message, model, channel, prompt_kind)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [id, runId, prompt.id, prompt.prompt, engine.id, engine.name, "error", message.slice(0, 300), engine.model, "api", kind],
        );
        return {
          status: "error",
          cited: false,
          cite_position: null,
          engine_name: engine.name,
          competitor_hits: [] as string[],
          prompt_kind: kind,
        };
      }
    });

    const summary = summarizeRun(answers, false);
    if (skipped.length > 0) {
      summary.note += ` 本次最多询问 ${engineLimit} 个引擎，未纳入：${skipped.join("、")}。`;
    }
    const okCount = answers.filter((item) => item.status === "ok").length;
    await sql(
      `update citation_runs
       set status = $2, summary_json = $3::jsonb, error_message = $4, finished_at = now()
       where id = $1`,
      [
        runId,
        okCount > 0 ? "done" : "error",
        JSON.stringify(summary),
        okCount > 0 ? null : "所有引擎都没有返回可用回答",
      ],
    );
    return runId;
  } catch (error) {
    const message = error instanceof Error ? error.message : "探测失败";
    await sql(
      "update citation_runs set status = $2, error_message = $3, finished_at = now() where id = $1",
      [runId, "error", message.slice(0, 300)],
    );
    throw error;
  }
}
