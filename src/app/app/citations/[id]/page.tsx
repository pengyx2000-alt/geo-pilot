"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams } from "next/navigation";

type Rate = { numerator: number; denominator: number; rate: number | null };
type Summary = {
  mentionRate?: Rate;
  recommendRate?: Rate;
  citationRate?: Rate;
  presence?: number | null;
  branded?: { answers: number; mentioned: number; recommended: number; officialCited: number };
  sourcesUnobserved?: number;
  negativeMentions?: number;
  note?: string;
  simulated?: boolean;
  engines?: { name: string; answers: number; mentioned?: number; cited?: number }[];
  competitors?: { name?: string; domain?: string; hits: number }[];
};

type Run = {
  id: string;
  status: string;
  summary_json: Summary | string | null;
  error_message: string | null;
  started_at: string;
  trigger?: string;
  simulated?: boolean;
};

type Answer = {
  id: string;
  prompt_text: string;
  engine_name: string;
  status: string;
  answer_text: string | null;
  brand_mentioned?: boolean;
  recommended?: boolean;
  official_cited?: boolean;
  sources_returned?: boolean;
  source_urls?: string[] | string;
  model?: string | null;
  channel?: string | null;
  prompt_kind?: string;
  fact_notes?: string[] | string;
  error_message: string | null;
};

function summaryOf(run: Run | null): Summary | null {
  if (!run?.summary_json) return null;
  return typeof run.summary_json === "string" ? JSON.parse(run.summary_json) as Summary : run.summary_json;
}

function rateText(rate?: Rate | null, fallback?: number | null) {
  if (rate && rate.rate != null) return `${rate.rate}%（${rate.numerator}/${rate.denominator}）`;
  if (typeof fallback === "number") return `${fallback}%`;
  return "—";
}

function listOf(value: string[] | string | undefined): string[] {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

const kindLabel: Record<string, string> = { branded: "点名题", recommend: "选型推荐题", organic: "无品牌题" };

export default function CitationDetailPage() {
  const params = useParams<{ id: string }>();
  const [error, setError] = useState("");
  const [project, setProject] = useState<{ name: string; brand: string; domain: string; topic: string; schedule_enabled?: boolean; schedule_hours?: number } | null>(null);
  const [prompts, setPrompts] = useState<{ id: string; prompt: string; kind?: string }[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [latest, setLatest] = useState<Run | null>(null);
  const [engines, setEngines] = useState<{ name: string; configured: boolean }[]>([]);
  const [previousDiagnosis, setPreviousDiagnosis] = useState<{ id: string; created_at: string } | null>(null);
  const [prompt, setPrompt] = useState("");
  const [running, setRunning] = useState(false);
  const [scheduleHours, setScheduleHours] = useState(24);

  async function load(runId?: string) {
    const response = await fetch(`/api/citations/${params.id}${runId ? `?runId=${runId}` : ""}`);
    const data = await response.json();
    if (!response.ok) {
      setError(data.error || "无法读取项目");
      return;
    }
    setProject(data.project);
    setPrompts(data.prompts ?? []);
    setRuns(data.runs ?? []);
    setLatest(data.latest ?? null);
    setAnswers(data.answers ?? []);
    setEngines(data.engines ?? []);
    setPreviousDiagnosis(data.previousDiagnosis ?? null);
    setScheduleHours(data.project?.schedule_hours ?? 24);
  }

  useEffect(() => {
    load();
    // Reload when the project id changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id]);

  async function addPrompt(event: FormEvent) {
    event.preventDefault();
    const response = await fetch(`/api/citations/${params.id}/prompts`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt }),
    });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error || "添加失败");
      return;
    }
    setPrompt("");
    await load(latest?.id);
  }

  async function removePrompt(promptId: string) {
    await fetch(`/api/citations/${params.id}/prompts?promptId=${promptId}`, { method: "DELETE" });
    await load(latest?.id);
  }

  async function runNow() {
    setRunning(true);
    setError("");
    const response = await fetch(`/api/citations/${params.id}/run`, { method: "POST" });
    const data = await response.json();
    setRunning(false);
    if (!response.ok) {
      setError(data.error || "探测失败");
      return;
    }
    await load(data.runId);
  }

  async function saveSchedule(enabled: boolean) {
    const response = await fetch(`/api/citations/${params.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scheduleEnabled: enabled, scheduleHours }),
    });
    const data = await response.json();
    if (!response.ok) setError(data.error || "保存复测设置失败");
    else await load(latest?.id);
  }

  if (error && !project) return <p className="error">{error}</p>;
  if (!project) return <p className="muted">正在载入项目…</p>;
  const summary = summaryOf(latest);
  const missing = engines.filter((engine) => !engine.configured);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: 32 }}>{project.name}</h1>
          <p className="muted">{project.brand} · {project.domain}{project.topic ? ` · ${project.topic}` : ""}</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {latest ? <a className="btn btn-ghost" href={`/api/citations/${params.id}/export?runId=${latest.id}`}>导出这次记录</a> : null}
          <button className="btn btn-primary" onClick={runNow} disabled={running}>{running ? "正在向引擎提问…" : "立即探测"}</button>
        </div>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {missing.length > 0 ? <p className="notice">未配置：{missing.map((engine) => engine.name).join("、")}。没有密钥时不会生成这些引擎的结果。</p> : null}
      <p className="small muted">每次记录都会写明平台、模型和是否返回来源链接。接口结果不等于 App 或网页回答。失败的回答不进入比率分母。</p>
      {summary?.simulated ? <p className="error">这是模拟结果，不能当作真实引用率。</p> : null}
      {summary?.note ? <p className="small muted">{summary.note}</p> : null}

      <div className="grid-3" style={{ marginTop: 16 }}>
        <div className="card stat"><span className="muted small">自然提及率</span><b>{rateText(summary?.mentionRate, summary?.presence)}</b></div>
        <div className="card stat"><span className="muted small">选型推荐率</span><b>{rateText(summary?.recommendRate)}</b></div>
        <div className="card stat"><span className="muted small">官网引用率</span><b>{rateText(summary?.citationRate)}</b></div>
      </div>
      <p className="small muted" style={{ marginTop: 8 }}>
        点名题单独统计：{summary?.branded ? `${summary.branded.answers} 次有效回答，提及 ${summary.branded.mentioned}，推荐 ${summary.branded.recommended}，引用官网 ${summary.branded.officialCited}` : "尚无"}。
        来源不可观察 {summary?.sourcesUnobserved ?? "—"} 次。负面提及 {summary?.negativeMentions ?? "—"} 次。
      </p>

      {previousDiagnosis && latest ? (
        <p className="notice" style={{ marginTop: 12 }}>
          最近一次诊断在 {new Date(previousDiagnosis.created_at).toLocaleString("zh-CN")}。
          {new Date(latest.started_at) > new Date(previousDiagnosis.created_at)
            ? "这次探测发生在该诊断之后。这只是时间上的先后，不能直接说成是那次修改带来的。"
            : "这次探测不晚于该诊断，不能用来判断诊断之后的变化。"}
        </p>
      ) : null}

      <div className="grid-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>问题清单</h3>
          <p className="small muted">每个项目最多 8 个问题。带品牌名的题会标成点名题。</p>
          <ul>
            {prompts.map((item) => (
              <li key={item.id} style={{ margin: "8px 0", display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span>{item.prompt} <span className="small muted">{kindLabel[item.kind ?? ""] || ""}</span></span>
                <button className="btn btn-ghost" type="button" onClick={() => removePrompt(item.id)}>删除</button>
              </li>
            ))}
          </ul>
          <form onSubmit={addPrompt} style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <input className="url-input" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="添加一个买家会问的问题" />
            <button className="btn btn-ghost" style={{ flex: "0 0 auto", whiteSpace: "nowrap" }}>添加</button>
          </form>
        </div>
        <div className="card">
          <h3>定时复测</h3>
          <p className="small muted">最短间隔 24 小时。每次定时复测最多 6 个问题、3 个引擎。线上需要配置定时任务和 CRON_SECRET 后才会自动运行。</p>
          <label className="field"><span>间隔小时</span><input type="number" min={24} max={168} value={scheduleHours} onChange={(e) => setScheduleHours(Number(e.target.value))} /></label>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-primary" type="button" onClick={() => saveSchedule(true)}>{project.schedule_enabled ? "保持开启并保存" : "开启定时复测"}</button>
            <button className="btn btn-ghost" type="button" onClick={() => saveSchedule(false)}>关闭</button>
          </div>
          <h3 style={{ marginTop: 16 }}>本次引擎</h3>
          {!summary?.engines ? <p className="muted">还没有完成的探测。</p> : summary.engines.map((engine) => (
            <p key={engine.name}>{engine.name}：提及 {engine.mentioned ?? engine.cited ?? 0} / {engine.answers}</p>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>这次回答</h3>
        {answers.length === 0 ? <p className="muted">运行探测后，这里会显示每个问题和每个引擎的完整回答。</p> : answers.map((answer) => (
          <article className="finding" key={answer.id}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span className={`badge ${answer.brand_mentioned ? "src-ai" : "src-other"}`}>{answer.brand_mentioned ? "已提及" : "未提及"}</span>
              <span className={`badge ${answer.recommended ? "src-ai" : "src-other"}`}>{answer.recommended ? "明确推荐" : "未明确推荐"}</span>
              <span className={`badge ${answer.official_cited ? "src-ai" : "src-other"}`}>{answer.official_cited ? "引用官网" : "未引用官网"}</span>
              <span className="small muted">{answer.engine_name} · {answer.model || "模型未记录"} · {answer.channel || "api"}</span>
              <span className="small muted">{answer.sources_returned ? "已返回来源链接" : "未返回来源链接"}</span>
              <span className="small muted">{kindLabel[answer.prompt_kind ?? ""] || ""}</span>
            </div>
            <p><b>{answer.prompt_text}</b></p>
            {answer.status === "ok" ? <p style={{ lineHeight: 1.7, whiteSpace: "pre-wrap" }}>{answer.answer_text}</p> : <p className="error">{answer.error_message}</p>}
            {listOf(answer.source_urls).length > 0 ? <p className="small">来源：{listOf(answer.source_urls).join("、")}</p> : null}
            {listOf(answer.fact_notes).map((note) => <p key={note} className="small muted">{note}</p>)}
          </article>
        ))}
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>探测历史</h3>
        {runs.length === 0 ? <p className="muted">还没有历史记录。</p> : (
          <table className="table">
            <thead><tr><th>时间</th><th>状态</th><th>提及率</th><th>推荐率</th><th>引用率</th><th></th></tr></thead>
            <tbody>
              {runs.map((run) => {
                const item = summaryOf(run);
                return (
                  <tr key={run.id}>
                    <td>{new Date(run.started_at).toLocaleString("zh-CN")}</td>
                    <td>{run.status === "done" ? "完成" : run.status === "running" ? "进行中" : run.error_message || "失败"}</td>
                    <td>{rateText(item?.mentionRate, item?.presence)}</td>
                    <td>{rateText(item?.recommendRate)}</td>
                    <td>{rateText(item?.citationRate)}</td>
                    <td><button className="btn btn-ghost" type="button" onClick={() => load(run.id)}>查看回答</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
