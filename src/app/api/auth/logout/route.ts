import { clearSessionCookie, destroySession, readSessionToken } from "@/lib/auth";
import { assertSameOriginMutation, json } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  await destroySession(readSessionToken(request));
  return json({ ok: true }, 200, { "set-cookie": clearSessionCookie(request) });
}
