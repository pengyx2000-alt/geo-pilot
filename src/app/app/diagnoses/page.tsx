"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Item = {
  id: string;
  url: string;
  status: string;
  overall_score: number | null;
  error_message: string | null;
  created_at: string;
};

export default function HistoryPage() {
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    fetch("/api/diagnoses").then((r) => r.json()).then((data) => setItems(data.items ?? []));
  }, []);

  return (
    <div>
      <h1 style={{ fontSize: 32 }}>诊断历史</h1>
      <p className="muted">这里只显示当前账号做过的诊断。</p>
      <div className="card" style={{ marginTop: 16 }}>
        {items.length === 0 ? <p className="muted">暂无记录。</p> : (
          <table className="table">
            <thead><tr><th>网址</th><th>结果</th><th>时间</th></tr></thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td><Link href={`/app/diagnoses/${item.id}`}>{item.url}</Link></td>
                  <td>{item.status === "done" ? `${item.overall_score} 分` : item.error_message || "失败"}</td>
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
