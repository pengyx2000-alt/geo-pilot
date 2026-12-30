import { requireUserFromRequest } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getConfiguredEngines, listEnginesPublic } from "@/lib/engines";
import { assertSameOriginMutation, json } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const projects = await sql<{
    id: string;
    name: string;
    brand: string;
    domain: string;
    topic: string;
    competitors: unknown;
    brand_aliases: unknown;
    schedule_enabled: boolean;
    schedule_hours: number;
    last_scheduled_at: string | null;
    created_at: string;
  }>(
    `select id, name, brand, domain, topic, competitors, brand_aliases, schedule_enabled, schedule_hours, last_scheduled_at, created_at
     from citation_projects where id = $1 and user_id = $2`,
    [id, user.id],
  );
  const project = projects[0];
  if (!project) return json({ error: "找不到这个监测项目" }, 404);

  const prompts = await sql<{ id: string; prompt: string; kind: string }>(
    "select id, prompt, kind from citation_prompts where project_id = $1 order by created_at",
    [id],
  );
  const runs = await sql<{
    id: string;
    status: string;
    summary_json: unknown;
    error_message: string | null;
    started_at: string;
    finished_at: string | null;
    trigger: string;
    simulated: boolean;
  }>(
    `select id, status, summary_json, error_message, started_at, finished_at, trigger, simulated
     from citation_runs where project_id = $1 order by started_at desc limit 20`,
    [id],
  );
  const requested = new URL(request.url).searchParams.get("runId");
  const selected = (requested ? runs.find((run) => run.id === requested) : null)
    ?? runs.find((run) => run.status === "done")
    ?? runs[0]
    ?? null;
  const answers = selected
    ? await sql(
        `select id, prompt_text, engine_name, status, answer_text, cited, brand_mentioned, cite_position, cited_domains,
                competitor_hits, error_message, recommended, negative_mention, official_cited, sources_returned,
                source_urls, model, channel, prompt_kind, simulated, fact_notes
         from citation_answers where run_id = $1 order by prompt_text, engine_name`,
        [selected.id],
      )
    : [];
  const engines = await listEnginesPublic();
  const configured = await getConfiguredEngines();
  const previousDiagnosis = await sql<{ id: string; created_at: string; url: string }>(
    `select id, created_at, url from diagnoses
     where user_id = $1 and status = 'done' and (domain = $2 or url ilike $3)
     order by created_at desc limit 1`,
    [user.id, project.domain, `%${project.domain}%`],
  );

  return json({
    project,
    prompts,
    runs,
    latest: selected,
    answers,
    engines: engines.map((engine) => ({ name: engine.name, configured: engine.configured })),
    enginesReady: configured.length,
    previousDiagnosis: previousDiagnosis[0] ?? null,
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const owned = await sql<{ id: string }>(
    "select id from citation_projects where id = $1 and user_id = $2",
    [id, user.id],
  );
  if (!owned[0]) return json({ error: "找不到这个监测项目" }, 404);
  const body = (await request.json().catch(() => null)) as { scheduleEnabled?: boolean; scheduleHours?: number } | null;
  const hours = Number(body?.scheduleHours ?? 24);
  if (!Number.isFinite(hours) || hours < 24 || hours > 168) {
    return json({ error: "复测间隔需为 24 到 168 小时" }, 400);
  }
  await sql(
    "update citation_projects set schedule_enabled = $3, schedule_hours = $4 where id = $1 and user_id = $2",
    [id, user.id, Boolean(body?.scheduleEnabled), Math.round(hours)],
  );
  return json({ ok: true });
}
