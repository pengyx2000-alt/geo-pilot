import { requireUserFromRequest } from "@/lib/auth";
import { sql } from "@/lib/db";
import { buildLlmsDraft } from "@/lib/geo/drafts";
import type { DiagnosisResult } from "@/lib/geo/types";
import { json } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const rows = await sql<{ result_json: unknown; status: string }>(
    "select result_json, status from diagnoses where id = $1 and user_id = $2",
    [id, user.id],
  );
  const row = rows[0];
  if (!row || row.status !== "done") return json({ error: "找不到这条诊断记录" }, 404);
  const result = (typeof row.result_json === "string" ? JSON.parse(row.result_json) : row.result_json) as DiagnosisResult;
  const origin = new URL(result.finalUrl || result.url).origin;
  const text = buildLlmsDraft({
    siteName: result.facts.title || origin,
    origin,
    pages: (result.pages ?? []).map((item) => ({ url: item.url, title: item.title })),
  });
  return json({ text, note: "llms.txt 是可选项。只有你需要时才使用这份修改稿，缺失不扣分。" });
}
