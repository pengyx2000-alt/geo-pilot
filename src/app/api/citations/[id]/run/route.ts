import { requireUserFromRequest } from "@/lib/auth";
import { assertSameOriginMutation, json } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { runCitationProbe } from "@/lib/run-probe";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const limited = rateLimit(`cite-run:${user.id}`, 6, 60 * 60_000);
  if (!limited.ok) return json({ error: "本小时探测次数已用完，请稍后再试" }, 429);
  const { id } = await context.params;
  try {
    const runId = await runCitationProbe(id, user.id);
    return json({ runId });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "探测失败" }, 400);
  }
}
