import { requireUserFromRequest } from "@/lib/auth";
import { listEnginesPublic, saveEngines } from "@/lib/engines";
import { assertSameOriginMutation, json } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  if (user.role !== "admin") return json({ error: "只有管理员可以查看引擎配置" }, 403);
  return json({ engines: await listEnginesPublic() });
}

export async function POST(request: Request) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  if (user.role !== "admin") return json({ error: "只有管理员可以修改引擎配置" }, 403);
  const body = (await request.json().catch(() => null)) as { engines?: { id: string; baseUrl?: string; model?: string; apiStyle?: string; apiKey?: string }[] } | null;
  try {
    await saveEngines(body?.engines ?? []);
    return json({ ok: true, engines: await listEnginesPublic() });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "保存失败" }, 400);
  }
}
