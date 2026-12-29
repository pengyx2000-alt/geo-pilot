import { requireUserFromRequest } from "@/lib/auth";
import { assertSameOriginMutation, json } from "@/lib/http";
import { getAiSettings, maskKey, saveAiSettings } from "@/lib/settings";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  if (user.role !== "admin") return json({ error: "只有管理员可以查看 AI 配置" }, 403);
  const settings = await getAiSettings();
  return json({
    baseUrl: settings.baseUrl,
    model: settings.model,
    apiKeyMasked: maskKey(settings.apiKey),
    configured: Boolean(settings.baseUrl && settings.model && settings.apiKey),
  });
}

export async function POST(request: Request) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  if (user.role !== "admin") return json({ error: "只有管理员可以修改 AI 配置" }, 403);
  const body = (await request.json().catch(() => null)) as { baseUrl?: string; model?: string; apiKey?: string } | null;
  try {
    await saveAiSettings({
      baseUrl: body?.baseUrl ?? "",
      model: body?.model ?? "",
      apiKey: body?.apiKey,
    });
    const settings = await getAiSettings();
    return json({
      ok: true,
      configured: Boolean(settings.baseUrl && settings.model && settings.apiKey),
      apiKeyMasked: maskKey(settings.apiKey),
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "保存失败" }, 400);
  }
}
