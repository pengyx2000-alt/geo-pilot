import { requireUserFromRequest } from "@/lib/auth";
import { normalizeDomain } from "@/lib/classify";
import { sql } from "@/lib/db";
import { listFacts } from "@/lib/facts";
import { assertSameOriginMutation, json } from "@/lib/http";
import { newId } from "@/lib/ids";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const domain = new URL(request.url).searchParams.get("domain") ?? "";
  return json({ items: await listFacts(user.id, domain || undefined) });
}

export async function POST(request: Request) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const body = (await request.json().catch(() => null)) as { domain?: string; title?: string; body?: string } | null;
  let domain = "";
  try {
    domain = normalizeDomain(body?.domain ?? "");
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "域名无效" }, 400);
  }
  const title = body?.title?.trim() ?? "";
  const text = body?.body?.trim() ?? "";
  if (title.length < 2 || title.length > 80) return json({ error: "请填写资料标题" }, 400);
  if (text.length < 10 || text.length > 20000) return json({ error: "资料正文需为 10 到 20000 字" }, 400);
  const count = await sql<{ n: string }>("select count(*)::text as n from brand_facts where user_id = $1", [user.id]);
  if (Number(count[0]?.n ?? "0") >= 30) return json({ error: "每个账号最多保存 30 份资料" }, 400);
  const id = newId("fact_");
  await sql(
    "insert into brand_facts (id, user_id, domain, title, body) values ($1,$2,$3,$4,$5)",
    [id, user.id, domain, title, text],
  );
  return json({ id });
}
