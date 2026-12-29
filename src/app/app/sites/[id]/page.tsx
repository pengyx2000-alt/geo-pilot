"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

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
    source_type: "ai" | "search" | "other";
    source_name: string;
    referrer_host: string | null;
  }[];
  generatedAt: string;
};

const sourceLabel = { ai: "AI 来源", search: "自然搜索", other: "其他" };

export default function TrafficPage() {
  const params = useParams<{ id: string }>();
  const [range, setRange] = useState("24h");
  const [data, setData] = useState<Traffic | null>(null);
  const [siteName, setSiteName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/sites/${params.id}`).then((r) => r.json()).then((payload) => {
      if (payload.item) setSiteName(payload.item.name);
      else setError(payload.error || "找不到站点");
    });
  }, [params.id]);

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

  if (error) return <p className="error">{error}</p>;

  const maxBar = Math.max(1, ...(data?.timeline.map((item) => item.ai + item.search + item.other) ?? [1]));

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: 32 }}>{siteName || "实时流量"}</h1>
          <p className="muted">看板每 2.5 秒刷新。最近更新：{data ? new Date(data.generatedAt).toLocaleTimeString("zh-CN") : "正在载入实时数据…"}</p>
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

      <div className="grid-3" style={{ marginTop: 18 }}>
        <div className="card stat"><span className="muted small">AI 来源</span><b>{data ? data.counts.ai : "—"}</b><span className="small muted">{data ? `${data.share.ai}%` : "载入中"}</span></div>
        <div className="card stat"><span className="muted small">自然搜索</span><b>{data ? data.counts.search : "—"}</b><span className="small muted">{data ? `${data.share.search}%` : "载入中"}</span></div>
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
        <p className="small muted">绿色为 AI，紫色为自然搜索，灰色为其他。横轴按时间排列。</p>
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
                <td>{visit.landing_path}</td>
                <td className="muted">{visit.referrer_host || "直接访问"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.recent.length === 0 ? <p className="muted">还没有访问。安装追踪代码后，这里会实时出现。</p> : null}
      </div>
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
