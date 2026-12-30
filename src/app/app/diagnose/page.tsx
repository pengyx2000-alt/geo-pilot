"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

export default function DiagnosePage() {
  const router = useRouter();
  const [url, setUrl] = useState("https://");
  const [extraUrls, setExtraUrls] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const response = await fetch("/api/diagnose", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, extraUrls }),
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
      <h1 style={{ fontSize: 32 }}>网址诊断</h1>
      <p className="muted">先检查你输入的页面，并尽量带上同站的首页、公司介绍、产品页、案例页和 FAQ。报告按抓取、收录、内容排列。收录请到站长后台确认。AI 有没有引用，请到引用监测查看。</p>
      <form className="panel" style={{ padding: 22, marginTop: 18 }} onSubmit={onSubmit}>
        <label className="field">
          <span>网页地址</span>
          <input className="url-input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.example.com/page" required />
        </label>
        <label className="field">
          <span>补充网址（可选，每行一个，需为同一站点）</span>
          <textarea value={extraUrls} onChange={(e) => setExtraUrls(e.target.value)} rows={4} placeholder="https://www.example.com/about" />
        </label>
        {error ? <p className="error">{error}</p> : null}
        <button className="btn btn-primary" disabled={pending}>{pending ? "正在诊断，请稍候…" : "开始诊断"}</button>
        <p className="small muted" style={{ marginTop: 12 }}>仅支持公开的 http/https 页面。内网、本机和云厂商元数据地址会被拒绝。页面返回 401、403、429 或 5xx 时，仍会给出排查结果。</p>
      </form>
    </div>
  );
}
