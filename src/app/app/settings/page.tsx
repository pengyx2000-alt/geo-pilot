"use client";

import { FormEvent, useEffect, useState } from "react";

type EngineForm = {
  id: string;
  name: string;
  apiStyle: string;
  baseUrl: string;
  model: string;
  apiKey: string;
  apiKeyMasked: string;
  configured: boolean;
};

export default function SettingsPage() {
  const [baseUrl, setBaseUrl] = useState("https://api.openai.com/v1");
  const [model, setModel] = useState("gpt-4o-mini");
  const [apiKey, setApiKey] = useState("");
  const [masked, setMasked] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [engines, setEngines] = useState<EngineForm[]>([]);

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
    fetch("/api/settings/engines").then(async (response) => {
      const data = await response.json();
      if (response.ok) {
        setEngines((data.engines ?? []).map((engine: EngineForm) => ({ ...engine, apiKey: "" })));
      }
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

  async function saveEngines(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    const response = await fetch("/api/settings/engines", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        engines: engines.map((engine) => ({
          id: engine.id,
          baseUrl: engine.baseUrl,
          model: engine.model,
          apiStyle: engine.apiStyle,
          apiKey: engine.apiKey,
        })),
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error || "引擎配置保存失败");
      return;
    }
    setEngines((data.engines ?? []).map((engine: EngineForm) => ({ ...engine, apiKey: "" })));
    setMessage("引擎配置已保存。引用监测会向已填写密钥的引擎提问。");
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
    <div style={{ maxWidth: 760 }}>
      <h1 style={{ fontSize: 32 }}>AI 设置</h1>
      <p className="muted">上面的接口用于页面补充诊断。下面的引擎用于引用监测，包括豆包、DeepSeek、Kimi、通义千问和腾讯元宝。没有填写密钥的引擎会显示未配置，探测时不会伪造结果。API Key 只保存在服务器，页面只会显示掩码。</p>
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

      <form className="panel" style={{ padding: 22, marginTop: 16 }} onSubmit={saveEngines}>
        <h2 style={{ fontSize: 22, marginBottom: 8 }}>引用监测引擎</h2>
        <p className="muted small">多数引擎使用 OpenAI 兼容的 chat/completions。Claude 使用 Anthropic Messages 接口。国内引擎的默认地址和模型名可以按你的账号改掉。只配置你实际拥有密钥的引擎。接口回答不等于 App 或网页里的回答。</p>
        {engines.map((engine, index) => (
          <div key={engine.id} className="card" style={{ marginTop: 12 }}>
            <h3>{engine.name} {engine.configured ? "· 已配置" : "· 未配置"}</h3>
            <label className="field"><span>接口地址</span><input value={engine.baseUrl} onChange={(e) => setEngines((current) => current.map((item, i) => i === index ? { ...item, baseUrl: e.target.value } : item))} /></label>
            <label className="field"><span>模型名</span><input value={engine.model} onChange={(e) => setEngines((current) => current.map((item, i) => i === index ? { ...item, model: e.target.value } : item))} /></label>
            <label className="field"><span>API Key {engine.apiKeyMasked ? `（当前 ${engine.apiKeyMasked}，留空则保持不变）` : ""}</span><input type="password" value={engine.apiKey} onChange={(e) => setEngines((current) => current.map((item, i) => i === index ? { ...item, apiKey: e.target.value } : item))} /></label>
          </div>
        ))}
        {message ? <p className="muted">{message}</p> : null}
        <button className="btn btn-primary" style={{ marginTop: 12 }}>保存引擎配置</button>
      </form>
    </div>
  );
}
