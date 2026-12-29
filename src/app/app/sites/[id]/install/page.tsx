"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

type Site = { id: string; name: string; domain: string; site_key: string };

export default function InstallPage() {
  const params = useParams<{ id: string }>();
  const [site, setSite] = useState<Site | null>(null);
  const [origin, setOrigin] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    fetch(`/api/sites/${params.id}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) setError(data.error || "无法读取站点");
        else setSite(data.item);
      });
  }, [params.id]);

  if (error) return <p className="error">{error}</p>;
  if (!site) return <p className="muted">正在载入…</p>;

  const snippet = `<script src="${origin}/tracker.js" data-site="${site.site_key}" async></script>`;

  return (
    <div style={{ maxWidth: 820 }}>
      <h1 style={{ fontSize: 32 }}>安装追踪代码</h1>
      <p className="muted">{site.name} · {site.domain}</p>
      <div className="card" style={{ marginTop: 16 }}>
        <h3>1. 复制这段代码</h3>
        <p className="muted">把它放到网站每一个需要统计的页面里，建议放在 <code>&lt;/body&gt;</code> 之前。代码只上报当前页地址和来源页，不采集姓名、邮箱或账号信息。</p>
        <pre className="code">{snippet}</pre>
        <button className="btn btn-ghost" onClick={() => navigator.clipboard.writeText(snippet)}>复制代码</button>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3>2. 确认域名一致</h3>
        <p className="muted" style={{ lineHeight: 1.7 }}>
          上报页面的域名必须是 {site.domain} 或其子域名，例如 www.{site.domain}。其他域名的访问会被拒绝，避免追踪代码被挪到别人的网站上。
        </p>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3>3. 打开实时看板</h3>
        <p className="muted">发布后访问一次页面，看板会在几秒内出现这条访问，并标记它来自 AI、自然搜索，还是直接访问或其他来源。</p>
        <Link href={`/app/sites/${site.id}`} className="btn btn-primary">查看实时看板</Link>
      </div>
    </div>
  );
}
