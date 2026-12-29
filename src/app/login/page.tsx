"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";
import { Brand } from "@/components/Brand";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await response.json();
    setPending(false);
    if (!response.ok) {
      setError(data.error || "登录失败");
      return;
    }
    router.push(params.get("next") || "/app");
    router.refresh();
  }

  return (
    <div className="shell" style={{ maxWidth: 460, paddingTop: 48 }}>
      <Brand />
      <form className="panel" style={{ padding: 24, marginTop: 24 }} onSubmit={onSubmit}>
        <h1 style={{ fontSize: 28, marginBottom: 8 }}>登录工作台</h1>
        <p className="muted small" style={{ marginBottom: 16 }}>使用注册邮箱进入你的诊断记录与流量看板。</p>
        <label className="field"><span>邮箱</span><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required /></label>
        <label className="field"><span>密码</span><input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required /></label>
        {error ? <p className="error">{error}</p> : null}
        <button className="btn btn-primary" disabled={pending} style={{ width: "100%" }}>{pending ? "正在登录…" : "登录"}</button>
        <p className="small muted" style={{ marginTop: 14 }}>还没有账号？<Link href="/register">注册</Link></p>
      </form>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
