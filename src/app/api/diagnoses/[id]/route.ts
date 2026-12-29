import { requireUserFromRequest } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const rows = await sql<{
    id: string;
    url: string;
    status: string;
    error_message: string | null;
    result_json: unknown;
    created_at: string;
  }>(
    `select id, url, status, error_message, result_json, created_at
     from diagnoses where id = $1 and user_id = $2`,
    [id, user.id],
  );
  const row = rows[0];
  if (!row) return json({ error: "找不到这条诊断记录" }, 404);
  return json({ item: row });
}
