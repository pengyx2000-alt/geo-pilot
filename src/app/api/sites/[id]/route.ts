import { requireUserFromRequest } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const rows = await sql<{ id: string; name: string; domain: string; site_key: string; created_at: string }>(
    "select id, name, domain, site_key, created_at from sites where id = $1 and user_id = $2",
    [id, user.id],
  );
  if (!rows[0]) return json({ error: "找不到该站点" }, 404);
  return json({ item: rows[0] });
}
