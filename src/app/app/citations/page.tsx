"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";

type Item = {
  id: string;
  name: string;
  brand: string;
  domain: string;
  last_presence: number | null;
  last_run_at: string | null;
};

export default function CitationsPage() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [enginesReady, setEnginesReady] = useState(0);
  const [engineNames, setEngineNames] = useState<string[]>([]);
  const [brand, setBrand] = useState("");
  const [domain, setDomain] = useState("");
  const [topic, setTopic] = useState("");
  const [competitors, setCompetitors] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function load() {
    const response = await fetch("/api/citations");
    const data = await response.json();
    setItems(data.items ?? []);
    setEnginesReady(data.enginesReady ?? 0);
    setEngineNames(data.engineNames ?? []);
  }

  useEffect(() => { load(); }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const response = await fetch("/api/citations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ brand, domain, topic, competitors, name: brand }),
    });
    const data = await response.json();
    setPending(false);
    if (!response.ok) {
      setError(data.error || "创建失败");
      return;
    }
    router.push(`/app/citations/${data.id}`);
  }

  return (
    <div>
      <h1 style={{ fontSize: 32 }}>引用监测</h1>
      <p className="muted">向已配置的问答引擎提出买家问题，记录回答里有没有出现你的品牌或域名，以及竞品被提到的情况。</p>
      {enginesReady === 0 ? (
        <p className="notice" style={{ marginTop: 16 }}>还没有可用的引擎接口。管理员需要先在 AI 设置里配置至少一个引擎，探测才能开始。</p>
      ) : (
        <p className="notice" style={{ marginTop: 16 }}>当前可提问的引擎：{engineNames.join("、")}。</p>
      )}

      <form className="card" style={{ marginTop: 16 }} onSubmit={onSubmit}>
        <h3>新建监测项目</h3>
        <div className="grid-2" style={{ marginTop: 12 }}>
          <label className="field"><span>品牌名</span><input value={brand} onChange={(e) => setBrand(e.target.value)} required /></label>
          <label className="field"><span>官网域名</span><input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" required /></label>
        </div>
        <label className="field"><span>业务主题（可选）</span><input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="例如：GEO 诊断工具" /></label>
        <label className="field"><span>竞品域名（可选，逗号分隔，最多 5 个）</span><input value={competitors} onChange={(e) => setCompetitors(e.target.value)} placeholder="competitor.com, other.com" /></label>
        {error ? <p className="error">{error}</p> : null}
        <button className="btn btn-primary" disabled={pending}>{pending ? "正在创建…" : "创建并生成问题清单"}</button>
      </form>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>我的项目</h3>
        {items.length === 0 ? <p className="muted">还没有引用监测项目。</p> : (
          <table className="table">
            <thead><tr><th>项目</th><th>最近引用率</th><th>最近探测</th></tr></thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td><Link href={`/app/citations/${item.id}`}>{item.name}</Link><div className="small muted">{item.domain}</div></td>
                  <td>{item.last_presence == null ? "尚未探测" : `${item.last_presence}%`}</td>
                  <td className="muted">{item.last_run_at ? new Date(item.last_run_at).toLocaleString("zh-CN") : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
