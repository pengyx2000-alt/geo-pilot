import { requireUserFromRequest } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const rows = await sql<{
    id: string;
    url: string;
    final_url: string | null;
    status: string;
    overall_score: number | null;
    error_message: string | null;
    created_at: string;
  }>(
    `select id, url, final_url, status, overall_score, error_message, created_at
     from diagnoses
     where user_id = $1
     order by created_at desc
     limit 50`,
    [user.id],
  );
  return json({ items: rows });
}
