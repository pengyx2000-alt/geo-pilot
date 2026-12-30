"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";

type Traffic = {
  counts: { ai: number; search: number; other: number; total: number };
  share: { ai: number; search: number; other: number };
  aiPlatforms: { name: string; count: number }[];
  searchEngines: { name: string; count: number }[];
  topPages: { name: string; count: number }[];
  timeline: { label: string; ai: number; search: number; other: number }[];
  recent: {
    id: string;
    occurred_at: string;
    landing_path: string;
    landing_url?: string;
    source_type: "ai" | "search" | "other";
    source_name: string;
    referrer_host: string | null;
  }[];
  generatedAt: string;
};

type Overview = {
  diagnoses: { id: string; url: string; overall_score: number | null; created_at: string }[];
  citations: { id: string; name: string; last_run_at: string | null }[];
  comparison: { diagnosisAt: string; laterRuns: { id: string; started_at: string }[]; note: string } | null;
};

const sourceLabel = { ai: "AI 来源", search: "自然搜索", other: "其他" };

export default function TrafficPage() {
  const params = useParams<{ id: string }>();
  const [range, setRange] = useState("24h");
  const [data, setData] = useState<Traffic | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [siteName, setSiteName] = useState("");
  const [domain, setDomain] = useState("");
  const [error, setError] = useState("");
  const [logText, setLogText] = useState("");
  const [logNote, setLogNote] = useState("");
  const [factTitle, setFactTitle] = useState("");
  const [factBody, setFactBody] = useState("");
  const [facts, setFacts] = useState<{ id: string; title: string }[]>([]);

  useEffect(() => {
    fetch(`/api/sites/${params.id}`).then((r) => r.json()).then((payload) => {
      if (payload.item) {
        setSiteName(payload.item.name);
        setDomain(payload.item.domain);
      } else setError(payload.error || "找不到站点");
    });
    fetch(`/api/sites/${params.id}/overview`).then((r) => r.json()).then((payload) => {
      if (payload.site) setOverview(payload);
    });
  }, [params.id]);

  useEffect(() => {
    if (!domain) return;
    fetch(`/api/facts?domain=${encodeURIComponent(domain)}`).then((r) => r.json()).then((payload) => setFacts(payload.items ?? []));
  }, [domain]);

  useEffect(() => {
    let stopped = false;
    async function load() {
      const response = await fetch(`/api/sites/${params.id}/traffic?range=${range}`);
      const payload = await response.json();
      if (stopped) return;
      if (!response.ok) setError(payload.error || "无法读取流量");
      else setData(payload);
    }
    load();
    const timer = setInterval(load, 2500);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [params.id, range]);

  async function importLogs(event: FormEvent) {
    event.preventDefault();
    const response = await fetch(`/api/sites/${params.id}/logs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: logText }),
    });
    const payload = await response.json();
    if (!response.ok) {
      setLogNote(payload.error || "导入失败");
      return;
    }
    const summary = payload.summary;
    setLogNote(`${summary.note} 搜索爬虫 ${summary.searchCrawlers.map((item: { name: string; count: number }) => `${item.name} ${item.count}`).join("、") || "无"}；AI 爬虫 ${summary.aiCrawlers.map((item: { name: string; count: number }) => `${item.name} ${item.count}`).join("、") || "无"}。`);
  }

  async function saveFact(event: FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/facts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ domain, title: factTitle, body: factBody }),
    });
    const payload = await response.json();
    if (!response.ok) {
      setError(payload.error || "资料保存失败");
      return;
    }
    setFactTitle("");
    setFactBody("");
    const list = await fetch(`/api/facts?domain=${encodeURIComponent(domain)}`).then((r) => r.json());
    setFacts(list.items ?? []);
  }

  if (error) return <p className="error">{error}</p>;

  const maxBar = Math.max(1, ...(data?.timeline.map((item) => item.ai + item.search + item.other) ?? [1]));

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: 32 }}>{siteName || "站点"}</h1>
          <p className="muted">同一域名下的诊断、引用监测和访客来源。看板每 2.5 秒刷新。最近更新：{data ? new Date(data.generatedAt).toLocaleTimeString("zh-CN") : "正在载入…"}</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {["24h", "7d", "30d"].map((item) => (
            <button key={item} className={`btn ${range === item ? "btn-primary" : "btn-ghost"}`} onClick={() => setRange(item)}>
              {item === "24h" ? "近 24 小时" : item === "7d" ? "近 7 天" : "近 30 天"}
            </button>
          ))}
          <Link href={`/app/sites/${params.id}/install`} className="btn btn-ghost">安装说明</Link>
        </div>
      </div>

      <p className="notice" style={{ marginTop: 16 }}>这里统计的是打开了页面的访客来源，不是 AI 爬虫来抓取。很多 AI 跳转不会带来源信息，这部分会算进其他。落地地址会保留问号后面的参数，可用 utm_source=chatgpt、deepseek、doubao 等约定值，或 utm_medium=ai 识别 AI 来源。</p>

      <div className="grid-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>网址诊断</h3>
          {(overview?.diagnoses ?? []).length === 0 ? <p className="muted">这个域名还没有诊断记录。</p> : overview?.diagnoses.map((item) => (
            <p key={item.id}><Link href={`/app/diagnoses/${item.id}`}>{item.url}</Link> · {item.overall_score ?? "—"} · {new Date(item.created_at).toLocaleString("zh-CN")}</p>
          ))}
        </div>
        <div className="card">
          <h3>引用监测</h3>
          {(overview?.citations ?? []).length === 0 ? <p className="muted">这个域名还没有引用监测项目。</p> : overview?.citations.map((item) => (
            <p key={item.id}><Link href={`/app/citations/${item.id}`}>{item.name}</Link> · {item.last_run_at ? new Date(item.last_run_at).toLocaleString("zh-CN") : "尚未探测"}</p>
          ))}
          {overview?.comparison ? <p className="small muted">{overview.comparison.note} 诊断之后的探测 {overview.comparison.laterRuns.length} 次。</p> : null}
        </div>
      </div>

      <div className="grid-3" style={{ marginTop: 18 }}>
        <div className="card stat"><span className="muted small">AI 来源访客</span><b>{data ? data.counts.ai : "—"}</b><span className="small muted">{data ? `${data.share.ai}%` : "载入中"}</span></div>
        <div className="card stat"><span className="muted small">自然搜索访客</span><b>{data ? data.counts.search : "—"}</b><span className="small muted">{data ? `${data.share.search}%` : "载入中"}</span></div>
        <div className="card stat"><span className="muted small">其他 / 直接访问</span><b>{data ? data.counts.other : "—"}</b><span className="small muted">{data ? `${data.share.other}%` : "载入中"}</span></div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>来源走势</h3>
        <div className="timeline" style={{ marginTop: 12 }}>
          {(data?.timeline ?? []).map((item) => (
            <div className="col" key={item.label} title={`${item.label} AI ${item.ai} / 搜索 ${item.search} / 其他 ${item.other}`}>
              <div className="seg seg-other" style={{ height: `${item.other ? Math.max(6, (item.other / maxBar) * 84) : 0}px` }} />
              <div className="seg seg-search" style={{ height: `${item.search ? Math.max(6, (item.search / maxBar) * 84) : 0}px` }} />
              <div className="seg seg-ai" style={{ height: `${item.ai ? Math.max(6, (item.ai / maxBar) * 84) : 0}px` }} />
            </div>
          ))}
        </div>
        <div className="timeline-labels">
          <span>{data?.timeline[0]?.label ?? ""}</span>
          <span>{data?.timeline.at(-1)?.label ?? ""}</span>
        </div>
      </div>

      <div className="grid-3" style={{ marginTop: 16 }}>
        <Breakdown title="AI 平台" items={data?.aiPlatforms ?? []} />
        <Breakdown title="搜索引擎" items={data?.searchEngines ?? []} />
        <Breakdown title="热门落地页" items={data?.topPages ?? []} />
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>实时访问</h3>
        <table className="table">
          <thead><tr><th>时间</th><th>来源</th><th>落地页</th><th>来源域名</th></tr></thead>
          <tbody>
            {(data?.recent ?? []).map((visit) => (
              <tr key={visit.id}>
                <td>{new Date(visit.occurred_at).toLocaleTimeString("zh-CN")}</td>
                <td><span className={`badge src-${visit.source_type}`}>{sourceLabel[visit.source_type]} · {visit.source_name}</span></td>
                <td style={{ wordBreak: "break-all" }}>{visit.landing_url || visit.landing_path}</td>
                <td className="muted">{visit.referrer_host || "未带来源"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.recent.length === 0 ? <p className="muted">还没有访问。安装追踪代码后，这里会实时出现。</p> : null}
      </div>

      <form className="card" style={{ marginTop: 16 }} onSubmit={importLogs}>
        <h3>服务器日志补充</h3>
        <p className="muted">如果能提供服务器日志，可以另外统计搜索爬虫和 AI 爬虫的抓取。这不替代上面的访客追踪。前端脚本看不到不执行 JavaScript 的爬虫。</p>
        <textarea value={logText} onChange={(e) => setLogText(e.target.value)} rows={5} placeholder="粘贴访问日志" />
        <button className="btn btn-ghost" style={{ marginTop: 8 }}>导入日志</button>
        {logNote ? <p className="small" style={{ marginTop: 8 }}>{logNote}</p> : null}
      </form>

      <form className="card" style={{ marginTop: 16 }} onSubmit={saveFact}>
        <h3>企业事实资料</h3>
        <p className="muted">上传公司介绍、参数和资质后，点名品牌的回答会用来做基础核对。这是辅助检查，不能代替人工确认。</p>
        <label className="field"><span>标题</span><input value={factTitle} onChange={(e) => setFactTitle(e.target.value)} /></label>
        <label className="field"><span>正文</span><textarea value={factBody} onChange={(e) => setFactBody(e.target.value)} rows={5} /></label>
        <button className="btn btn-ghost">保存资料</button>
        {facts.map((item) => <p key={item.id} className="small">{item.title}</p>)}
      </form>
    </div>
  );
}

function Breakdown({ title, items }: { title: string; items: { name: string; count: number }[] }) {
  const max = Math.max(1, ...items.map((item) => item.count));
  return (
    <div className="card">
      <h3>{title}</h3>
      {items.length === 0 ? <p className="muted small">暂无数据</p> : items.map((item) => (
        <div key={item.name} style={{ marginTop: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span>{item.name}</span><b>{item.count}</b></div>
          <div className="bar"><i style={{ width: `${(item.count / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}
