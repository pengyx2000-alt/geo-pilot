import { classifyLanding, hostMatchesDomain } from "@/lib/classify";
import { sql } from "@/lib/db";
import { publicJson } from "@/lib/http";
import { newId } from "@/lib/ids";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type",
      "access-control-max-age": "86400",
    },
  });
}

function parsePayload(raw: string): { siteKey: string; url: string; referrer: string } | null {
  try {
    const data = JSON.parse(raw) as { siteKey?: string; k?: string; url?: string; u?: string; referrer?: string; r?: string };
    const siteKey = String(data.siteKey ?? data.k ?? "").trim();
    const url = String(data.url ?? data.u ?? "").trim();
    const referrer = String(data.referrer ?? data.r ?? "").trim();
    if (!siteKey || !url) return null;
    return { siteKey, url, referrer };
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const ip = clientIp(request);
  const ipLimit = rateLimit(`collect-ip:${ip}`, 120, 60_000);
  if (!ipLimit.ok) return publicJson({ error: "rate_limited" }, 429);

  const raw = await request.text();
  if (raw.length > 4000) return publicJson({ error: "payload_too_large" }, 413);
  const payload = parsePayload(raw);
  if (!payload) return publicJson({ error: "invalid_payload" }, 400);
  if (!/^yh_[A-Za-z0-9_-]{16,40}$/.test(payload.siteKey)) return publicJson({ error: "invalid_site" }, 400);
  if (payload.url.length > 2000 || payload.referrer.length > 2000) return publicJson({ error: "invalid_payload" }, 400);

  let landing: URL;
  try {
    landing = new URL(payload.url);
  } catch {
    return publicJson({ error: "invalid_url" }, 400);
  }
  if (landing.protocol !== "http:" && landing.protocol !== "https:") {
    return publicJson({ error: "invalid_url" }, 400);
  }

  const sites = await sql<{ id: string; domain: string }>(
    "select id, domain from sites where site_key = $1",
    [payload.siteKey],
  );
  const site = sites[0];
  if (!site) return publicJson({ error: "unknown_site" }, 404);
  if (!hostMatchesDomain(landing.hostname, site.domain)) {
    return publicJson({ error: "domain_mismatch" }, 400);
  }

  const siteLimit = rateLimit(`collect-site:${site.id}`, 2000, 60 * 60_000);
  if (!siteLimit.ok) return publicJson({ error: "rate_limited" }, 429);

  const landingUrl = `${landing.origin}${landing.pathname || "/"}${landing.search}`.slice(0, 2000);
  const classified = classifyLanding(payload.referrer, landingUrl, site.domain);
  const landingPath = `${landing.pathname || "/"}${landing.search}`.slice(0, 500);

  await sql(
    `insert into visits (id, site_id, landing_url, landing_path, referrer_host, source_type, source_name)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      newId("vis_"),
      site.id,
      landingUrl,
      landingPath,
      classified.referrerHost,
      classified.sourceType,
      classified.sourceName.slice(0, 80),
    ],
  );

  return publicJson({ ok: true });
}
