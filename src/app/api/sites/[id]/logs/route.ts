import { requireUserFromRequest } from "@/lib/auth";
import { sql } from "@/lib/db";
import { assertSameOriginMutation, json } from "@/lib/http";
import { newId } from "@/lib/ids";
import { parseCrawlLogs } from "@/lib/logs";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const site = await sql<{ id: string }>("select id from sites where id = $1 and user_id = $2", [id, user.id]);
  if (!site[0]) return json({ error: "找不到该站点" }, 404);
  const rows = await sql<{ id: string; summary_json: unknown; created_at: string }>(
    "select id, summary_json, created_at from crawl_imports where site_id = $1 and user_id = $2 order by created_at desc limit 5",
    [id, user.id],
  );
  return json({ items: rows });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const limited = rateLimit(`logs:${user.id}`, 10, 60 * 60_000);
  if (!limited.ok) return json({ error: "本小时导入次数已用完" }, 429);
  const { id } = await context.params;
  const site = await sql<{ id: string }>("select id from sites where id = $1 and user_id = $2", [id, user.id]);
  if (!site[0]) return json({ error: "找不到该站点" }, 404);
  const body = (await request.json().catch(() => null)) as { text?: string } | null;
  const text = body?.text ?? "";
  if (text.trim().length < 10) return json({ error: "请粘贴服务器日志" }, 400);
  if (text.length > 400_000) return json({ error: "日志过长，请分段导入" }, 400);
  const summary = parseCrawlLogs(text);
  const importId = newId("log_");
  await sql(
    "insert into crawl_imports (id, site_id, user_id, summary_json) values ($1,$2,$3,$4::jsonb)",
    [importId, id, user.id, JSON.stringify(summary)],
  );
  return json({ id: importId, summary });
}
