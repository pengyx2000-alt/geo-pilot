import { runDueCitationSchedules } from "@/lib/schedule";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 300;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim() ?? "";
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  return header === `Bearer ${secret}`;
}

export async function GET(request: Request) {
  if (!authorized(request)) return json({ error: "未授权" }, 401);
  const result = await runDueCitationSchedules();
  return json({ ok: true, ...result });
}
