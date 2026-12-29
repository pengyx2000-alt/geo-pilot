import { requireUserFromRequest } from "@/lib/auth";
import { json } from "@/lib/http";
import { aiConfigured } from "@/lib/settings";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  return json({ user, aiEnabled: await aiConfigured() });
}
