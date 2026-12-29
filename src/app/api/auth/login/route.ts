import { authenticate, createSession, sessionCookie } from "@/lib/auth";
import { assertSameOriginMutation, json } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const limited = rateLimit(`login:${clientIp(request)}`, 12, 15 * 60_000);
  if (!limited.ok) return json({ error: "登录尝试过多，请稍后再试" }, 429);

  const body = (await request.json().catch(() => null)) as { email?: string; password?: string } | null;
  const user = await authenticate(body?.email ?? "", body?.password ?? "");
  if (!user) return json({ error: "邮箱或密码不正确" }, 401);
  const token = await createSession(user.id);
  return json({ user }, 200, { "set-cookie": sessionCookie(token, request) });
}
