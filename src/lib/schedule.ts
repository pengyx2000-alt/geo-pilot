import { sql } from "./db";
import { runCitationProbe } from "./run-probe";

const MAX_PROJECTS_PER_TICK = 3;

export async function runDueCitationSchedules(): Promise<{ ran: string[]; skipped: string[] }> {
  const due = await sql<{ id: string; user_id: string; schedule_hours: number }>(
    `select id, user_id, schedule_hours
     from citation_projects
     where schedule_enabled = true
       and (
         last_scheduled_at is null
         or last_scheduled_at <= now() - make_interval(hours => greatest(schedule_hours, 24))
       )
     order by last_scheduled_at nulls first
     limit $1`,
    [MAX_PROJECTS_PER_TICK],
  );
  const ran: string[] = [];
  const skipped: string[] = [];
  for (const project of due) {
    try {
      await runCitationProbe(project.id, project.user_id, {
        trigger: "schedule",
        maxPrompts: 6,
        maxEngines: 3,
      });
      await sql("update citation_projects set last_scheduled_at = now() where id = $1", [project.id]);
      ran.push(project.id);
    } catch (error) {
      skipped.push(`${project.id}: ${error instanceof Error ? error.message : "复测失败"}`);
    }
  }
  return { ran, skipped };
}
