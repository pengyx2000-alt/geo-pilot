import { requireUserFromRequest } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const sites = await sql<{ id: string; name: string; domain: string }>(
    "select id, name, domain from sites where id = $1 and user_id = $2",
    [id, user.id],
  );
  const site = sites[0];
  if (!site) return json({ error: "找不到该站点" }, 404);

  const diagnoses = await sql<{ id: string; url: string; overall_score: number | null; created_at: string; status: string }>(
    `select id, url, overall_score, created_at, status from diagnoses
     where user_id = $1 and status = 'done' and (site_id = $2 or domain = $3 or url ilike $4)
     order by created_at desc limit 8`,
    [user.id, site.id, site.domain, `%${site.domain}%`],
  );
  const citations = await sql<{ id: string; name: string; brand: string; last_run_at: string | null }>(
    `select p.id, p.name, p.brand, r.started_at as last_run_at
     from citation_projects p
     left join lateral (
       select started_at from citation_runs where project_id = p.id and status = 'done' order by started_at desc limit 1
     ) r on true
     where p.user_id = $1 and p.domain = $2
     order by p.created_at desc`,
    [user.id, site.domain],
  );
  const latestDiagnosis = diagnoses[0] ?? null;
  const laterRuns = latestDiagnosis
    ? await sql<{ id: string; project_id: string; started_at: string }>(
        `select r.id, r.project_id, r.started_at
         from citation_runs r
         join citation_projects p on p.id = r.project_id
         where p.user_id = $1 and p.domain = $2 and r.status = 'done' and r.started_at > $3
         order by r.started_at desc limit 5`,
        [user.id, site.domain, latestDiagnosis.created_at],
      )
    : [];

  return json({
    site,
    diagnoses,
    citations,
    comparison: latestDiagnosis
      ? {
          diagnosisId: latestDiagnosis.id,
          diagnosisAt: latestDiagnosis.created_at,
          laterRuns,
          note: "下面只列出这次诊断之后发生的引用探测。这是时间上的先后，不能直接说成是这次修改带来的变化。",
        }
      : null,
  });
}
