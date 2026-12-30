"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Brand } from "@/components/Brand";

type Me = { user: { name: string; email: string; role: string }; aiEnabled: boolean };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (response) => {
        if (!response.ok) {
          router.push("/login");
          return;
        }
        setMe(await response.json());
      })
      .catch(() => router.push("/login"));
  }, [router]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  const links = [
    { href: "/app", label: "总览" },
    { href: "/app/diagnose", label: "网址诊断" },
    { href: "/app/diagnoses", label: "诊断历史" },
    { href: "/app/sites", label: "站点与流量" },
    { href: "/app/citations", label: "引用监测" },
  ];
  if (me?.user.role === "admin") links.push({ href: "/app/settings", label: "AI 设置" });

  return (
    <div className="app-frame">
      <aside className="side">
        <Brand href="/app" />
        <p className="small muted" style={{ margin: "14px 8px" }}>
          {me ? `${me.user.email} · ${me.user.role === "admin" ? "管理员" : "客户账号"}` : "正在载入账号…"}
        </p>
        <nav style={{ display: "grid", gap: 4 }}>
          {links.map((link) => {
            const active = link.href === "/app"
              ? pathname === "/app"
              : link.href === "/app/diagnose"
                ? pathname === "/app/diagnose"
                : pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link key={link.href} href={link.href} className={active ? "active" : ""}>
                {link.label}
              </Link>
            );
          })}
        </nav>
        <button className="linkish" onClick={logout} style={{ marginTop: 18 }}>退出登录</button>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
