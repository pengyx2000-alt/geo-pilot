import { requireUserFromRequest } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const projects = await sql<{ id: string; name: string; brand: string; domain: string }>(
    "select id, name, brand, domain from citation_projects where id = $1 and user_id = $2",
    [id, user.id],
  );
  const project = projects[0];
  if (!project) return json({ error: "找不到这个监测项目" }, 404);
  const runId = new URL(request.url).searchParams.get("runId");
  const runs = await sql<{ id: string; started_at: string; summary_json: unknown; simulated: boolean }>(
    `select id, started_at, summary_json, simulated from citation_runs
     where project_id = $1 and status = 'done' ${runId ? "and id = $2" : ""}
     order by started_at desc limit 1`,
    runId ? [id, runId] : [id],
  );
  const run = runs[0];
  if (!run) return json({ error: "还没有可导出的探测记录" }, 404);
  const answers = await sql<{
    prompt_text: string;
    engine_name: string;
    model: string | null;
    channel: string | null;
    status: string;
    answer_text: string | null;
    brand_mentioned: boolean;
    recommended: boolean;
    official_cited: boolean;
    sources_returned: boolean;
    source_urls: unknown;
    prompt_kind: string;
    error_message: string | null;
  }>(
    `select prompt_text, engine_name, model, channel, status, answer_text, brand_mentioned, recommended,
            official_cited, sources_returned, source_urls, prompt_kind, error_message
     from citation_answers where run_id = $1 order by prompt_text, engine_name`,
    [run.id],
  );
  const summary = typeof run.summary_json === "string" ? JSON.parse(run.summary_json) : run.summary_json;
  const lines = [
    `# 引用监测记录`,
    ``,
    `- 项目：${project.name}`,
    `- 品牌：${project.brand}`,
    `- 域名：${project.domain}`,
    `- 探测时间：${run.started_at}`,
    `- 说明：接口探测不等于 App 或网页里的回答。${run.simulated ? "这是模拟结果，不能当作真实引用率。" : ""}`,
    `- 汇总：${JSON.stringify(summary)}`,
    ``,
  ];
  for (const answer of answers) {
    const sources = Array.isArray(answer.source_urls) ? answer.source_urls.join(" , ") : String(answer.source_urls ?? "");
    lines.push(`## ${answer.engine_name} · ${answer.prompt_text}`);
    lines.push(`- 平台：${answer.engine_name}`);
    lines.push(`- 模型：${answer.model || "未记录"}`);
    lines.push(`- 入口：${answer.channel || "api"}`);
    lines.push(`- 问题类型：${answer.prompt_kind}`);
    lines.push(`- 是否返回来源链接：${answer.sources_returned ? "是" : "否"}`);
    lines.push(`- 品牌提及：${answer.brand_mentioned ? "是" : "否"}`);
    lines.push(`- 明确推荐：${answer.recommended ? "是" : "否"}`);
    lines.push(`- 引用官网：${answer.official_cited ? "是" : "否"}`);
    lines.push(`- 来源链接：${sources || "无"}`);
    lines.push(``);
    lines.push(answer.status === "ok" ? (answer.answer_text || "") : `失败：${answer.error_message || ""}`);
    lines.push(``);
  }
  return new Response(lines.join("\n"), {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="citation-${run.id}.md"`,
      "cache-control": "private, no-store",
    },
  });
}
