import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "引航 GEO · 生成式引擎优化诊断",
  description: "输入网址即可诊断网页能否被 ChatGPT、Perplexity、Gemini 等 AI 引擎理解与引用，并实时区分 AI 流量与自然搜索流量。",
  verification: {
    google: "wg2zDj1_OtE6r0rV2mKn_Ul3xB8zkSEusHQgBCbNiBA",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
