import { requireUserFromRequest } from "@/lib/auth";
import { sql } from "@/lib/db";
import { runAiDiagnosis } from "@/lib/ai";
import { diagnoseUrl } from "@/lib/geo/diagnose";
import { assertSameOriginMutation, json } from "@/lib/http";
import { newId } from "@/lib/ids";
import { rateLimit } from "@/lib/rate-limit";
import { aiConfigured } from "@/lib/settings";
import { SafeFetchError } from "@/lib/ssrf";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: Request) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;

  const limited = rateLimit(`diagnose:${user.id}`, 20, 60 * 60_000);
  if (!limited.ok) return json({ error: "本小时诊断次数已用完，请稍后再试" }, 429);

  const body = (await request.json().catch(() => null)) as { url?: string } | null;
  const url = body?.url?.trim() ?? "";
  if (!url || url.length > 2000) return json({ error: "请输入要诊断的网址" }, 400);

  const id = newId("dia_");
  try {
    const result = await diagnoseUrl(url);
    if (await aiConfigured()) {
      try {
        result.ai = await runAiDiagnosis(result);
        result.aiStatus = "ok";
        result.aiMessage = "已完成 AI 深度诊断。";
      } catch (error) {
        result.ai = null;
        result.aiStatus = "error";
        result.aiMessage = error instanceof Error ? error.message : "AI 分析失败，已保留规则诊断结果。";
      }
    }
    await sql(
      `insert into diagnoses (id, user_id, url, final_url, status, overall_score, result_json)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [id, user.id, result.url, result.finalUrl, "done", result.overallScore, JSON.stringify(result)],
    );
    return json({ id, result });
  } catch (error) {
    const message = error instanceof SafeFetchError || error instanceof Error ? error.message : "诊断失败";
    await sql(
      `insert into diagnoses (id, user_id, url, status, error_message)
       values ($1, $2, $3, $4, $5)`,
      [id, user.id, url.slice(0, 2000), "error", message.slice(0, 300)],
    );
    return json({ error: message, id }, 400);
  }
}
