import { requireUserFromRequest } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { DiagnosisResult } from "@/lib/geo/types";
import { json } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUserFromRequest(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const rows = await sql<{ url: string; created_at: string; result_json: unknown; status: string }>(
    "select url, created_at, result_json, status from diagnoses where id = $1 and user_id = $2",
    [id, user.id],
  );
  const row = rows[0];
  if (!row || row.status !== "done") return json({ error: "找不到可导出的诊断报告" }, 404);
  const result = (typeof row.result_json === "string" ? JSON.parse(row.result_json) : row.result_json) as DiagnosisResult;
  const lines = [
    `# 诊断报告`,
    ``,
    `- 网址：${result.finalUrl || row.url}`,
    `- 时间：${row.created_at}`,
    `- 综合分：${result.overallScore}（${result.scoreNote || "综合分不是引用效果"}）`,
    ``,
    `## 整改顺序`,
    ...(result.fixOrder ?? []).map((step) => `${step.step}. ${step.title}：${step.items.join("；")}`),
    ``,
    `## 收录说明`,
    ...(result.indexNotes ?? ["请到站长后台确认收录。"]),
    ``,
    `## 问题与修改方法`,
    ...result.findings.flatMap((item) => [
      `### ${item.title}`,
      item.detail,
      `修改方法：${item.fix}`,
      ``,
    ]),
  ];
  return new Response(lines.join("\n"), {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="diagnosis-${id}.md"`,
      "cache-control": "private, no-store",
    },
  });
}
