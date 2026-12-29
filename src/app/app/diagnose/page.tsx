"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

export default function DiagnosePage() {
  const router = useRouter();
  const [url, setUrl] = useState("https://");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const response = await fetch("/api/diagnose", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = await response.json();
    setPending(false);
    if (!response.ok) {
      setError(data.error || "诊断失败");
      return;
    }
    router.push(`/app/diagnoses/${data.id}`);
  }

  return (
    <div style={{ maxWidth: 760 }}>
      <h1 style={{ fontSize: 32 }}>网址 GEO 诊断</h1>
      <p className="muted">输入公开网页地址。系统会抓取页面、robots.txt 与 llms.txt，并给出问题与修改方法。</p>
      <form className="panel" style={{ padding: 22, marginTop: 18 }} onSubmit={onSubmit}>
        <label className="field">
          <span>网页地址</span>
          <input className="url-input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.example.com/page" required />
        </label>
        {error ? <p className="error">{error}</p> : null}
        <button className="btn btn-primary" disabled={pending}>{pending ? "正在诊断，请稍候…" : "开始诊断"}</button>
        <p className="small muted" style={{ marginTop: 12 }}>仅支持公开的 http/https 页面。内网、本机和云厂商元数据地址会被拒绝。</p>
      </form>
    </div>
  );
}
