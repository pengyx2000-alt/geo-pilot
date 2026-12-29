"use client";

import { FormEvent, useEffect, useState } from "react";

export default function SettingsPage() {
  const [baseUrl, setBaseUrl] = useState("https://api.openai.com/v1");
  const [model, setModel] = useState("gpt-4o-mini");
  const [apiKey, setApiKey] = useState("");
  const [masked, setMasked] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/settings/ai").then(async (response) => {
      const data = await response.json();
      if (!response.ok) {
        setAllowed(false);
        setError(data.error || "无法读取设置");
        return;
      }
      setAllowed(true);
      if (data.baseUrl) setBaseUrl(data.baseUrl);
      if (data.model) setModel(data.model);
      setMasked(data.apiKeyMasked || "");
    });
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    const response = await fetch("/api/settings/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ baseUrl, model, apiKey }),
    });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error || "保存失败");
      return;
    }
    setApiKey("");
    setMasked(data.apiKeyMasked || "");
    setMessage(data.configured ? "已保存。之后的诊断会调用该模型。" : "已保存，但还缺少完整配置。");
  }

  async function test() {
    setError("");
    setMessage("正在测试连接…");
    const response = await fetch("/api/settings/ai/test", { method: "POST" });
    const data = await response.json();
    if (!response.ok) {
      setMessage("");
      setError(data.error || "连接失败");
      return;
    }
    setMessage(`连接成功：${data.reply}`);
  }

  if (allowed === false) {
    return (
      <div>
        <h1 style={{ fontSize: 32 }}>AI 设置</h1>
        <p className="error">只有管理员可以查看和修改 AI 配置。</p>
      </div>
    );
  }

  if (allowed === null) return <p className="muted">正在确认权限…</p>;

  return (
    <div style={{ maxWidth: 680 }}>
      <h1 style={{ fontSize: 32 }}>AI 设置</h1>
      <p className="muted">接入任意 OpenAI 兼容接口。API Key 只保存在服务器，页面只会显示掩码。</p>
      {error ? <p className="error">{error}</p> : null}
      <form className="panel" style={{ padding: 22, marginTop: 16 }} onSubmit={onSubmit}>
        <label className="field"><span>API Base URL</span><input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.openai.com/v1" /></label>
        <label className="field"><span>模型名</span><input value={model} onChange={(e) => setModel(e.target.value)} placeholder="gpt-4o-mini" /></label>
        <label className="field"><span>API Key {masked ? `（当前 ${masked}，留空则保持不变）` : ""}</span><input value={apiKey} onChange={(e) => setApiKey(e.target.value)} type="password" placeholder="只在服务器保存" /></label>
        {message ? <p className="muted">{message}</p> : null}
        <div style={{ display: "flex", gap: 10 }}>
          <button className="btn btn-primary">保存配置</button>
          <button className="btn btn-ghost" type="button" onClick={test}>测试连接</button>
        </div>
      </form>
    </div>
  );
}
