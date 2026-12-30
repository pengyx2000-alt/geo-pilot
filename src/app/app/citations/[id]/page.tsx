"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams } from "next/navigation";

type Summary = {
  answers: number;
  cited: number;
  presence: number;
  averagePosition: number | null;
  shareOfVoice: number;
  engines: { name: string; answers: number; cited: number }[];
  competitors: { domain: string; hits: number }[];
};

type Run = {
  id: string;
  status: string;
  summary_json: Summary | string | null;
  error_message: string | null;
  started_at: string;
};

type Answer = {
  id: string;
  prompt_text: string;
  engine_name: string;
  status: string;
  answer_text: string | null;
  cited: boolean;
  cite_position: number | null;
  competitor_hits: string[] | string;
  error_message: string | null;
};

function summaryOf(run: Run | null): Summary | null {
  if (!run?.summary_json) return null;
  return typeof run.summary_json === "string" ? JSON.parse(run.summary_json) as Summary : run.summary_json;
}

export default function CitationDetailPage() {
  const params = useParams<{ id: string }>();
  const [error, setError] = useState("");
  const [project, setProject] = useState<{ name: string; brand: string; domain: string; topic: string } | null>(null);
  const [prompts, setPrompts] = useState<{ id: string; prompt: string }[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [latest, setLatest] = useState<Run | null>(null);
  const [prompt, setPrompt] = useState("");
  const [running, setRunning] = useState(false);

  async function load() {
    const response = await fetch(`/api/citations/${params.id}`);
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
    await load();
  }

  async function removePrompt(promptId: string) {
    await fetch(`/api/citations/${params.id}/prompts?promptId=${promptId}`, { method: "DELETE" });
    await load();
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
    await load();
  }

  if (error && !project) return <p className="error">{error}</p>;
  if (!project) return <p className="muted">正在载入项目…</p>;
  const summary = summaryOf(latest);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: 32 }}>{project.name}</h1>
          <p className="muted">{project.brand} · {project.domain}{project.topic ? ` · ${project.topic}` : ""}</p>
        </div>
        <button className="btn btn-primary" onClick={runNow} disabled={running}>{running ? "正在向引擎提问…" : "立即探测"}</button>
      </div>
      {error ? <p className="error">{error}</p> : null}
      <p className="small muted">每次探测都会重新提问。单次结果会波动，请看多次记录形成的趋势。结果来自引擎真实回答，不是估算流量。</p>

      <div className="grid-3" style={{ marginTop: 16 }}>
        <div className="card stat"><span className="muted small">引用出现率</span><b>{summary ? `${summary.presence}%` : "—"}</b></div>
        <div className="card stat"><span className="muted small">平均引用位置</span><b>{summary?.averagePosition ?? "—"}</b></div>
        <div className="card stat"><span className="muted small">相对竞品声量</span><b>{summary ? `${summary.shareOfVoice}%` : "—"}</b></div>
      </div>

      <div className="grid-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>问题清单</h3>
          <ul>
            {prompts.map((item) => (
              <li key={item.id} style={{ margin: "8px 0", display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span>{item.prompt}</span>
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
          <h3>本次引擎与竞品</h3>
          {!summary ? <p className="muted">还没有完成的探测。</p> : (
            <>
              {summary.engines.map((engine) => (
                <p key={engine.name}>{engine.name}：{engine.cited} / {engine.answers} 次提到你</p>
              ))}
              <h3 style={{ marginTop: 12 }}>竞品被提及</h3>
              {summary.competitors.length === 0 ? <p className="muted">这次没有识别到竞品。</p> : summary.competitors.map((item) => (
                <p key={item.domain}>{item.domain} · {item.hits} 次</p>
              ))}
            </>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>最近一次回答</h3>
        {answers.length === 0 ? <p className="muted">运行探测后，这里会显示每个问题和每个引擎的回答。</p> : answers.map((answer) => (
          <article className="finding" key={answer.id}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span className={`badge ${answer.cited ? "src-ai" : "src-other"}`}>{answer.cited ? "已引用" : "未引用"}</span>
              <span className="small muted">{answer.engine_name}</span>
              {answer.cite_position ? <span className="small muted">位置 {answer.cite_position}</span> : null}
            </div>
            <p><b>{answer.prompt_text}</b></p>
            {answer.status === "ok" ? <p style={{ lineHeight: 1.7, whiteSpace: "pre-wrap" }}>{answer.answer_text}</p> : <p className="error">{answer.error_message}</p>}
          </article>
        ))}
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>探测历史</h3>
        {runs.length === 0 ? <p className="muted">还没有历史记录。</p> : (
          <table className="table">
            <thead><tr><th>时间</th><th>状态</th><th>引用率</th><th>声量</th></tr></thead>
            <tbody>
              {runs.map((run) => {
                const item = summaryOf(run);
                return (
                  <tr key={run.id}>
                    <td>{new Date(run.started_at).toLocaleString("zh-CN")}</td>
                    <td>{run.status === "done" ? "完成" : run.status === "running" ? "进行中" : run.error_message || "失败"}</td>
                    <td>{item ? `${item.presence}%` : "—"}</td>
                    <td>{item ? `${item.shareOfVoice}%` : "—"}</td>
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
