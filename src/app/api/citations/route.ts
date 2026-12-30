import { requireUserFromRequest } from "@/lib/auth";
import { defaultPrompts, parseCompetitors } from "@/lib/citations";
import { normalizeDomain } from "@/lib/classify";
import { sql } from "@/lib/db";
import { getConfiguredEngines } from "@/lib/engines";
import { assertSameOriginMutation, json } from "@/lib/http";
import { newId } from "@/lib/ids";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const items = await sql<{
    id: string;
    name: string;
    brand: string;
    domain: string;
    created_at: string;
    last_presence: number | null;
    last_run_at: string | null;
  }>(
    `select p.id, p.name, p.brand, p.domain, p.created_at,
            (r.summary_json->>'presence')::float as last_presence,
            r.started_at as last_run_at
     from citation_projects p
     left join lateral (
       select summary_json, started_at from citation_runs
       where project_id = p.id and status = 'done'
       order by started_at desc limit 1
     ) r on true
     where p.user_id = $1
     order by p.created_at desc`,
    [user.id],
  );
  const engines = await getConfiguredEngines();
  return json({ items, enginesReady: engines.length, engineNames: engines.map((engine) => engine.name) });
}

export async function POST(request: Request) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const body = (await request.json().catch(() => null)) as {
    name?: string;
    brand?: string;
    domain?: string;
    topic?: string;
    competitors?: string;
  } | null;

  const brand = body?.brand?.trim() ?? "";
  const name = body?.name?.trim() || brand;
  const topic = body?.topic?.trim() ?? "";
  if (!brand || brand.length > 60) return json({ error: "请填写品牌名" }, 400);
  if (!name || name.length > 60) return json({ error: "项目名称过长" }, 400);
  let domain = "";
  try {
    domain = normalizeDomain(body?.domain ?? "");
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "域名无效" }, 400);
  }
  let competitors: { brand: string; domain: string }[] = [];
  try {
    competitors = parseCompetitors(body?.competitors ?? "");
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "竞品域名无效" }, 400);
  }

  const count = await sql<{ n: string }>("select count(*)::text as n from citation_projects where user_id = $1", [user.id]);
  if (Number(count[0]?.n ?? "0") >= 10) return json({ error: "每个账号最多创建 10 个引用监测项目" }, 400);

  const id = newId("cit_");
  await sql(
    `insert into citation_projects (id, user_id, name, brand, domain, topic, competitors)
     values ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
    [id, user.id, name, brand, domain, topic.slice(0, 60), JSON.stringify(competitors)],
  );
  for (const prompt of defaultPrompts(brand, topic)) {
    await sql(
      "insert into citation_prompts (id, project_id, prompt) values ($1,$2,$3)",
      [newId("prm_"), id, prompt],
    );
  }
  return json({ id });
}
