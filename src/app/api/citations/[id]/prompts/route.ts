import { requireUserFromRequest } from "@/lib/auth";
import { promptKindOf } from "@/lib/citations";
import { sql } from "@/lib/db";
import { assertSameOriginMutation, json } from "@/lib/http";
import { newId } from "@/lib/ids";

export const runtime = "nodejs";

async function owned(projectId: string, userId: string) {
  const rows = await sql<{ id: string; brand: string; brand_aliases: unknown }>(
    "select id, brand, brand_aliases from citation_projects where id = $1 and user_id = $2",
    [projectId, userId],
  );
  return rows[0] ?? null;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const project = await owned(id, user.id);
  if (!project) return json({ error: "找不到这个监测项目" }, 404);
  const body = (await request.json().catch(() => null)) as { prompt?: string } | null;
  const prompt = body?.prompt?.trim() ?? "";
  if (prompt.length < 4 || prompt.length > 300) return json({ error: "问题长度需为 4 到 300 字" }, 400);
  const count = await sql<{ n: string }>("select count(*)::text as n from citation_prompts where project_id = $1", [id]);
  if (Number(count[0]?.n ?? "0") >= 8) return json({ error: "每个项目最多 8 个问题" }, 400);
  const aliases = Array.isArray(project.brand_aliases) ? project.brand_aliases.map(String) : [];
  const kind = promptKindOf(prompt, project.brand, aliases);
  const promptId = newId("prm_");
  await sql("insert into citation_prompts (id, project_id, prompt, kind) values ($1,$2,$3,$4)", [promptId, id, prompt, kind]);
  return json({ id: promptId, kind });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  if (!(await owned(id, user.id))) return json({ error: "找不到这个监测项目" }, 404);
  const promptId = new URL(request.url).searchParams.get("promptId") ?? "";
  await sql("delete from citation_prompts where id = $1 and project_id = $2", [promptId, id]);
  return json({ ok: true });
}
