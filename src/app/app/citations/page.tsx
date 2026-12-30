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

type Engine = { name: string; configured: boolean };

export default function CitationsPage() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [engines, setEngines] = useState<Engine[]>([]);
  const [brand, setBrand] = useState("");
  const [aliases, setAliases] = useState("");
  const [domain, setDomain] = useState("");
  const [topic, setTopic] = useState("");
  const [competitors, setCompetitors] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function load() {
    const response = await fetch("/api/citations");
    const data = await response.json();
    setItems(data.items ?? []);
    setEngines(data.engines ?? []);
  }

  useEffect(() => { load(); }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const response = await fetch("/api/citations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ brand, aliases, domain, topic, competitors, name: brand }),
    });
    const data = await response.json();
    setPending(false);
    if (!response.ok) {
      setError(data.error || "创建失败");
      return;
    }
    router.push(`/app/citations/${data.id}`);
  }

  const ready = engines.filter((engine) => engine.configured);
  const missing = engines.filter((engine) => !engine.configured);

  return (
    <div>
      <h1 style={{ fontSize: 32 }}>引用监测</h1>
      <p className="muted">向已配置的接口提问，分别记录品牌提及、明确推荐和引用官网。结果来自接口，不等于用户在 App 或网页里看到的回答。带品牌名的问题不进入自然提及率。</p>
      {ready.length === 0 ? (
        <p className="notice" style={{ marginTop: 16 }}>还没有可用的引擎接口。未配置的引擎会显示为未配置，系统不会伪造探测结果。</p>
      ) : (
        <p className="notice" style={{ marginTop: 16 }}>当前可提问的引擎：{ready.map((engine) => engine.name).join("、")}。每次最多询问 4 个引擎。</p>
      )}
      {missing.length > 0 ? <p className="small muted">未配置：{missing.map((engine) => engine.name).join("、")}。</p> : null}

      <form className="card" style={{ marginTop: 16 }} onSubmit={onSubmit}>
        <h3>新建监测项目</h3>
        <div className="grid-2" style={{ marginTop: 12 }}>
          <label className="field"><span>品牌名</span><input value={brand} onChange={(e) => setBrand(e.target.value)} required /></label>
          <label className="field"><span>官网域名</span><input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" required /></label>
        </div>
        <label className="field"><span>品牌别名（可选，逗号分隔）</span><input value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="简称、英文名" /></label>
        <label className="field"><span>业务主题（可选）</span><input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="例如：工业除湿机" /></label>
        <label className="field"><span>竞品（可选，每行一个：品牌名 | 域名 | 别名）</span><textarea value={competitors} onChange={(e) => setCompetitors(e.target.value)} rows={3} placeholder={"竞品甲 | other.com | 别名\n只有品牌名也可以"} /></label>
        {error ? <p className="error">{error}</p> : null}
        <button className="btn btn-primary" disabled={pending}>{pending ? "正在创建…" : "创建并生成问题清单"}</button>
      </form>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>我的项目</h3>
        {items.length === 0 ? <p className="muted">还没有引用监测项目。</p> : (
          <table className="table">
            <thead><tr><th>项目</th><th>最近自然提及率</th><th>最近探测</th></tr></thead>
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
