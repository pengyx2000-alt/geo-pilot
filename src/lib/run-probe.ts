import { analyzeAnswer, summarizeRun } from "./citations";
import { sql } from "./db";
import { getConfiguredEngines } from "./engines";
import { newId } from "./ids";
import { askEngine } from "./probe";

type ProjectRow = {
  id: string;
  user_id: string;
  brand: string;
  domain: string;
  competitors: { brand: string; domain: string }[] | string;
};

type PromptRow = { id: string; prompt: string };

function competitorsOf(value: ProjectRow["competitors"]): { brand: string; domain: string }[] {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value) as { brand: string; domain: string }[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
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

export async function runCitationProbe(projectId: string, userId: string): Promise<string> {
  const projects = await sql<ProjectRow>(
    "select id, user_id, brand, domain, competitors from citation_projects where id = $1 and user_id = $2",
    [projectId, userId],
  );
  const project = projects[0];
  if (!project) throw new Error("找不到这个监测项目");

  const prompts = await sql<PromptRow>(
    "select id, prompt from citation_prompts where project_id = $1 order by created_at",
    [projectId],
  );
  if (prompts.length === 0) throw new Error("请先添加至少一个问题");

  const engines = await getConfiguredEngines();
  if (engines.length === 0) throw new Error("还没有可用的引擎接口。请管理员先配置 ChatGPT、Perplexity、Gemini 或 Claude。");

  const runId = newId("run_");
  await sql(
    "insert into citation_runs (id, project_id, status) values ($1, $2, $3)",
    [runId, projectId, "running"],
  );

  const competitors = competitorsOf(project.competitors);
  const jobs = prompts.flatMap((prompt) => engines.map((engine) => ({ prompt, engine })));

  try {
    const answers = await mapPool(jobs, 3, async ({ prompt, engine }) => {
      const id = newId("ans_");
      try {
        const reply = await askEngine(engine, prompt.prompt);
        const hit = analyzeAnswer({
          answer: reply.text,
          citations: reply.citations,
          brand: project.brand,
          domain: project.domain,
          competitors,
        });
        await sql(
          `insert into citation_answers
           (id, run_id, prompt_id, prompt_text, engine_id, engine_name, status, answer_text, cited, brand_mentioned, cite_position, cited_domains, competitor_hits)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb)`,
          [
            id, runId, prompt.id, prompt.prompt, engine.id, engine.name, "ok", reply.text,
            hit.cited, hit.brandMentioned, hit.citePosition,
            JSON.stringify(hit.citedDomains), JSON.stringify(hit.competitorHits),
          ],
        );
        return {
          status: "ok",
          cited: hit.cited,
          cite_position: hit.citePosition,
          engine_name: engine.name,
          competitor_hits: hit.competitorHits,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "提问失败";
        await sql(
          `insert into citation_answers
           (id, run_id, prompt_id, prompt_text, engine_id, engine_name, status, error_message)
           values ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [id, runId, prompt.id, prompt.prompt, engine.id, engine.name, "error", message.slice(0, 300)],
        );
        return {
          status: "error",
          cited: false,
          cite_position: null,
          engine_name: engine.name,
          competitor_hits: [] as string[],
        };
      }
    });

    const summary = summarizeRun(answers);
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
