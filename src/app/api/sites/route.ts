import { requireUserFromRequest } from "@/lib/auth";
import { normalizeDomain } from "@/lib/classify";
import { sql } from "@/lib/db";
import { assertSameOriginMutation, json } from "@/lib/http";
import { newId, newSiteKey } from "@/lib/ids";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const rows = await sql<{ id: string; name: string; domain: string; site_key: string; created_at: string }>(
    "select id, name, domain, site_key, created_at from sites where user_id = $1 order by created_at desc",
    [user.id],
  );
  return json({ items: rows });
}

export async function POST(request: Request) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const body = (await request.json().catch(() => null)) as { name?: string; domain?: string } | null;
  const name = body?.name?.trim() ?? "";
  if (!name || name.length > 60) return json({ error: "请填写站点名称" }, 400);
  let domain = "";
  try {
    domain = normalizeDomain(body?.domain ?? "");
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "域名无效" }, 400);
  }
  const count = await sql<{ n: string }>("select count(*)::text as n from sites where user_id = $1", [user.id]);
  if (Number(count[0]?.n ?? "0") >= 20) return json({ error: "每个账号最多添加 20 个站点" }, 400);

  const site = {
    id: newId("site_"),
    name,
    domain,
    site_key: newSiteKey(),
  };
  await sql(
    "insert into sites (id, user_id, name, domain, site_key) values ($1, $2, $3, $4, $5)",
    [site.id, user.id, site.name, site.domain, site.site_key],
  );
  return json({ item: site });
}
