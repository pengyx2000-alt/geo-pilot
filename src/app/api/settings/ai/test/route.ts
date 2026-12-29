import { testAiConnection } from "@/lib/ai";
import { requireUserFromRequest } from "@/lib/auth";
import { assertSameOriginMutation, json } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  if (user.role !== "admin") return json({ error: "只有管理员可以测试 AI 连接" }, 403);
  const limited = rateLimit(`ai-test:${user.id}`, 10, 60 * 60_000);
  if (!limited.ok) return json({ error: "测试次数过多，请稍后再试" }, 429);
  try {
    const reply = await testAiConnection();
    return json({ ok: true, reply });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "连接失败" }, 400);
  }
}
