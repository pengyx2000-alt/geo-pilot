"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Diagnosis = { id: string; url: string; status: string; overall_score: number | null; created_at: string };
type Site = { id: string; name: string; domain: string };

export default function DashboardPage() {
  const [diagnoses, setDiagnoses] = useState<Diagnosis[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/diagnoses").then((r) => r.json()),
      fetch("/api/sites").then((r) => r.json()),
      fetch("/api/auth/me").then((r) => r.json()),
    ]).then(([d, s, me]) => {
      setDiagnoses(d.items ?? []);
      setSites(s.items ?? []);
      setAiEnabled(Boolean(me.aiEnabled));
    });
  }, []);

  return (
    <div>
      <h1 style={{ fontSize: 32 }}>工作台</h1>
      <p className="muted">从这里开始一次网址诊断，或按站点查看引用监测和访客来源。诊断分数不是引用效果。</p>
      {aiEnabled === false ? <p className="notice" style={{ marginTop: 16 }}>AI 深度分析尚未启用。规则诊断可以正常使用。管理员可在 AI 设置中接入模型。</p> : null}
      <div className="grid-3" style={{ marginTop: 20 }}>
        <div className="card stat"><span className="muted small">历史诊断</span><b>{aiEnabled === null ? "—" : diagnoses.length}</b></div>
        <div className="card stat"><span className="muted small">监测站点</span><b>{aiEnabled === null ? "—" : sites.length}</b></div>
        <div className="card stat"><span className="muted small">AI 分析</span><b>{aiEnabled === null ? "—" : aiEnabled ? "已启用" : "未启用"}</b></div>
      </div>
      <div style={{ display: "flex", gap: 12, margin: "20px 0" }}>
        <Link href="/app/diagnose" className="btn btn-primary">诊断一个网址</Link>
        <Link href="/app/sites" className="btn btn-ghost">管理监测站点</Link>
        <Link href="/app/citations" className="btn btn-ghost">查看 AI 引用</Link>
      </div>
      <div className="card">
        <h3>最近诊断</h3>
        {diagnoses.length === 0 ? <p className="muted">还没有诊断记录。</p> : (
          <table className="table">
            <thead><tr><th>网址</th><th>得分</th><th>时间</th></tr></thead>
            <tbody>
              {diagnoses.slice(0, 6).map((item) => (
                <tr key={item.id}>
                  <td><Link href={`/app/diagnoses/${item.id}`}>{item.url}</Link></td>
                  <td>{item.status === "done" ? item.overall_score : "失败"}</td>
                  <td className="muted">{new Date(item.created_at).toLocaleString("zh-CN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
