import { requireUserFromRequest } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json } from "@/lib/http";

export const runtime = "nodejs";

type VisitRow = {
  id: string;
  occurred_at: string;
  landing_url: string;
  landing_path: string;
  referrer_host: string | null;
  source_type: "ai" | "search" | "other";
  source_name: string;
};

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const site = await sql<{ id: string }>("select id from sites where id = $1 and user_id = $2", [id, user.id]);
  if (!site[0]) return json({ error: "找不到该站点" }, 404);

  const url = new URL(request.url);
  const range = url.searchParams.get("range") ?? "24h";
  const hours = range === "7d" ? 24 * 7 : range === "30d" ? 24 * 30 : 24;

  const visits = await sql<VisitRow>(
    `select id, occurred_at, landing_url, landing_path, referrer_host, source_type, source_name
     from visits
     where site_id = $1 and occurred_at >= now() - make_interval(hours => $2::int)
     order by occurred_at desc
     limit 2000`,
    [id, hours],
  );

  const counts = { ai: 0, search: 0, other: 0, total: visits.length };
  const aiPlatforms = new Map<string, number>();
  const searchEngines = new Map<string, number>();
  const pages = new Map<string, number>();
  const buckets = new Map<string, { ai: number; search: number; other: number }>();

  for (const visit of visits) {
    counts[visit.source_type] += 1;
    if (visit.source_type === "ai") aiPlatforms.set(visit.source_name, (aiPlatforms.get(visit.source_name) ?? 0) + 1);
    if (visit.source_type === "search") {
      searchEngines.set(visit.source_name, (searchEngines.get(visit.source_name) ?? 0) + 1);
    }
    pages.set(visit.landing_path, (pages.get(visit.landing_path) ?? 0) + 1);
    const stamp = new Date(visit.occurred_at);
    const key =
      hours <= 24
        ? `${stamp.getUTCHours().toString().padStart(2, "0")}:00`
        : stamp.toISOString().slice(0, 10);
    const bucket = buckets.get(key) ?? { ai: 0, search: 0, other: 0 };
    bucket[visit.source_type] += 1;
    buckets.set(key, bucket);
  }

  const toList = (map: Map<string, number>) =>
    [...map.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

  const timeline: { label: string; ai: number; search: number; other: number }[] = [];
  const now = new Date();
  if (hours <= 24) {
    for (let i = 23; i >= 0; i -= 1) {
      const stamp = new Date(now.getTime() - i * 60 * 60 * 1000);
      const label = `${stamp.getUTCHours().toString().padStart(2, "0")}:00`;
      timeline.push({ label, ...(buckets.get(label) ?? { ai: 0, search: 0, other: 0 }) });
    }
  } else {
    const days = hours / 24;
    for (let i = days - 1; i >= 0; i -= 1) {
      const stamp = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const label = stamp.toISOString().slice(0, 10);
      timeline.push({ label, ...(buckets.get(label) ?? { ai: 0, search: 0, other: 0 }) });
    }
  }

  return json({
    range,
    counts,
    share: {
      ai: counts.total ? Math.round((counts.ai / counts.total) * 1000) / 10 : 0,
      search: counts.total ? Math.round((counts.search / counts.total) * 1000) / 10 : 0,
      other: counts.total ? Math.round((counts.other / counts.total) * 1000) / 10 : 0,
    },
    aiPlatforms: toList(aiPlatforms),
    searchEngines: toList(searchEngines),
    topPages: toList(pages),
    timeline,
    recent: visits.slice(0, 30),
    generatedAt: new Date().toISOString(),
  });
}
