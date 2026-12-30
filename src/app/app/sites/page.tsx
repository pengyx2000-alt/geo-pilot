"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";

type Site = { id: string; name: string; domain: string; site_key: string };

export default function SitesPage() {
  const [items, setItems] = useState<Site[]>([]);
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const response = await fetch("/api/sites");
    const data = await response.json();
    setItems(data.items ?? []);
  }

  useEffect(() => { load(); }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const response = await fetch("/api/sites", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, domain }),
    });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error || "添加失败");
      return;
    }
    setName("");
    setDomain("");
    await load();
  }

  return (
    <div>
      <h1 style={{ fontSize: 32 }}>站点与流量</h1>
      <p className="muted">登记你自己的网站。站点页会按同一个域名放上诊断、引用监测和访客来源。这里统计的是打开了页面的访客，不是爬虫抓取。</p>
      <form className="card sites-form" style={{ marginTop: 16, display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 12, alignItems: "end" }} onSubmit={onSubmit}>
        <label className="field" style={{ margin: 0 }}><span>站点名称</span><input value={name} onChange={(e) => setName(e.target.value)} required /></label>
        <label className="field" style={{ margin: 0 }}><span>域名</span><input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" required /></label>
        <button className="btn btn-primary">添加站点</button>
      </form>
      {error ? <p className="error">{error}</p> : null}
      <div className="card" style={{ marginTop: 16 }}>
        {items.length === 0 ? <p className="muted">还没有监测站点。</p> : (
          <table className="table">
            <thead><tr><th>站点</th><th>域名</th><th></th></tr></thead>
            <tbody>
              {items.map((site) => (
                <tr key={site.id}>
                  <td>{site.name}</td>
                  <td>{site.domain}</td>
                  <td style={{ display: "flex", gap: 10 }}>
                    <Link href={`/app/sites/${site.id}`}>实时看板</Link>
                    <Link href={`/app/sites/${site.id}/install`}>安装说明</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
