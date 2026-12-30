import { requireUserFromRequest } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json } from "@/lib/http";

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
    created_at: string;
  }>(
    "select id, name, brand, domain, topic, competitors, created_at from citation_projects where id = $1 and user_id = $2",
    [id, user.id],
  );
  const project = projects[0];
  if (!project) return json({ error: "找不到这个监测项目" }, 404);

  const prompts = await sql<{ id: string; prompt: string }>(
    "select id, prompt from citation_prompts where project_id = $1 order by created_at",
    [id],
  );
  const runs = await sql<{
    id: string;
    status: string;
    summary_json: unknown;
    error_message: string | null;
    started_at: string;
    finished_at: string | null;
  }>(
    `select id, status, summary_json, error_message, started_at, finished_at
     from citation_runs where project_id = $1 order by started_at desc limit 20`,
    [id],
  );
  const latest = runs.find((run) => run.status === "done") ?? runs[0] ?? null;
  const answers = latest
    ? await sql(
        `select id, prompt_text, engine_name, status, answer_text, cited, brand_mentioned, cite_position, cited_domains, competitor_hits, error_message
         from citation_answers where run_id = $1 order by prompt_text, engine_name`,
        [latest.id],
      )
    : [];

  return json({ project, prompts, runs, latest, answers });
}
