"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { Brand } from "@/components/Brand";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });
    const data = await response.json();
    setPending(false);
    if (!response.ok) {
      setError(data.error || "注册失败");
      return;
    }
    router.push("/app");
    router.refresh();
  }

  return (
    <div className="shell" style={{ maxWidth: 460, paddingTop: 48 }}>
      <Brand />
      <form className="panel" style={{ padding: 24, marginTop: 24 }} onSubmit={onSubmit}>
        <h1 style={{ fontSize: 28, marginBottom: 8 }}>创建客户账号</h1>
        <p className="muted small">第一个注册的账号会成为平台管理员，可配置 AI 诊断接口。之后注册的账号只能看到自己的数据。</p>
        <label className="field"><span>称呼</span><input value={name} onChange={(e) => setName(e.target.value)} required /></label>
        <label className="field"><span>邮箱</span><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required /></label>
        <label className="field"><span>密码（至少 8 位）</span><input value={password} onChange={(e) => setPassword(e.target.value)} type="password" minLength={8} required /></label>
        {error ? <p className="error">{error}</p> : null}
        <button className="btn btn-primary" disabled={pending} style={{ width: "100%" }}>{pending ? "正在创建…" : "注册并进入"}</button>
        <p className="small muted" style={{ marginTop: 14 }}>已有账号？<Link href="/login">登录</Link></p>
      </form>
    </div>
  );
}
