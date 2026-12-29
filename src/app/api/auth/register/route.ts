import { createSession, createUser, sessionCookie, validEmail } from "@/lib/auth";
import { json, assertSameOriginMutation } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const limited = rateLimit(`register:${clientIp(request)}`, 8, 15 * 60_000);
  if (!limited.ok) return json({ error: "注册过于频繁，请稍后再试" }, 429);

  const body = (await request.json().catch(() => null)) as { email?: string; password?: string; name?: string } | null;
  const email = body?.email?.trim() ?? "";
  const password = body?.password ?? "";
  const name = body?.name?.trim() ?? "";
  if (!validEmail(email)) return json({ error: "请填写有效邮箱" }, 400);
  if (password.length < 8 || password.length > 72) return json({ error: "密码长度需为 8 到 72 位" }, 400);
  if (name.length > 40) return json({ error: "名称过长" }, 400);

  try {
    const user = await createUser({ email, password, name });
    const token = await createSession(user.id);
    return json(
      { user },
      200,
      { "set-cookie": sessionCookie(token, request) },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "注册失败";
    return json({ error: message }, 400);
  }
}
