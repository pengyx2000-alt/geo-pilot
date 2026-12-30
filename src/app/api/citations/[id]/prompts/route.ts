import { requireUserFromRequest } from "@/lib/auth";
import { sql } from "@/lib/db";
import { assertSameOriginMutation, json } from "@/lib/http";
import { newId } from "@/lib/ids";

export const runtime = "nodejs";

async function owned(projectId: string, userId: string) {
  const rows = await sql<{ id: string }>(
    "select id from citation_projects where id = $1 and user_id = $2",
    [projectId, userId],
  );
  return Boolean(rows[0]);
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  if (!(await owned(id, user.id))) return json({ error: "找不到这个监测项目" }, 404);
  const body = (await request.json().catch(() => null)) as { prompt?: string } | null;
  const prompt = body?.prompt?.trim() ?? "";
  if (prompt.length < 4 || prompt.length > 300) return json({ error: "问题长度需为 4 到 300 字" }, 400);
  const count = await sql<{ n: string }>("select count(*)::text as n from citation_prompts where project_id = $1", [id]);
  if (Number(count[0]?.n ?? "0") >= 8) return json({ error: "每个项目最多 8 个问题" }, 400);
  const promptId = newId("prm_");
  await sql("insert into citation_prompts (id, project_id, prompt) values ($1,$2,$3)", [promptId, id, prompt]);
  return json({ id: promptId });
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
