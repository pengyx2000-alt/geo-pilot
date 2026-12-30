import Link from "next/link";
import { Brand } from "@/components/Brand";

export default function HomePage() {
  return (
    <div className="shell">
      <header className="topbar">
        <Brand />
        <nav className="nav-links">
          <a href="#features">能力</a>
          <a href="#monitor">流量监测</a>
          <a href="#citations">引用监测</a>
        </nav>
        <div style={{ display: "flex", gap: 10 }}>
          <Link href="/login" className="btn btn-ghost">登录</Link>
          <Link href="/register" className="btn btn-primary">免费开始诊断</Link>
        </div>
      </header>

      <section className="hero">
        <div>
          <div className="eyebrow">面向内容团队与增长团队的 GEO 工作台</div>
          <h1>让网页被 AI 找到、读懂，并愿意引用</h1>
          <p className="lead">
            输入网址，引航会检查 AI 爬虫是否可达、llms.txt、结构化数据、正文是否写在 HTML 里，以及作者与来源信号。每条问题都附带可执行的修改方法。上线追踪代码后，还能实时看到访问来自 ChatGPT、Perplexity，还是百度与 Google。
          </p>
          <div style={{ display: "flex", gap: 12, marginTop: 24, flexWrap: "wrap" }}>
            <Link href="/register" className="btn btn-primary">创建账号并诊断</Link>
            <Link href="/login" className="btn btn-ghost">已有账号，进入工作台</Link>
          </div>
        </div>
        <div className="panel" style={{ padding: 22 }}>
          <div className="small muted">一次诊断会给出</div>
          <div style={{ display: "flex", gap: 18, alignItems: "center", margin: "16px 0" }}>
            <div className="score-ring" style={{ ["--score" as string]: 72 }}>
              <div style={{ textAlign: "center" }}>
                <b style={{ fontSize: 28 }}>72</b>
                <div className="small muted">综合分</div>
              </div>
            </div>
            <div>
              <h3>示例报告结构</h3>
              <p className="muted small" style={{ lineHeight: 1.7 }}>
                综合评分、分项得分、按严重程度排列的问题，以及每一项的修改步骤。配置 AI 后，后台还会补充更深一层的引用建议。
              </p>
            </div>
          </div>
          <div className="grid-3" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
            <div className="card"><div className="small muted">AI 爬虫</div><b>可达性</b></div>
            <div className="card"><div className="small muted">内容结构</div><b>可引用</b></div>
            <div className="card"><div className="small muted">流量来源</div><b>实时分</b></div>
          </div>
        </div>
      </section>

      <section id="features" className="grid-2" style={{ paddingBottom: 28, gridTemplateColumns: "1fr 1fr" }}>
        <article className="card">
          <h3>网址 GEO 诊断</h3>
          <p className="muted" style={{ lineHeight: 1.7 }}>
            检查 GPTBot、OAI-SearchBot、PerplexityBot、ClaudeBot、Google-Extended、Bytespider 等规则，并评估标题、摘要、标题层级、FAQ 与内链。
          </p>
        </article>
        <article className="card">
          <h3>后台 AI 深诊</h3>
          <p className="muted" style={{ lineHeight: 1.7 }}>
            管理员可接入任意 OpenAI 兼容接口。密钥只保存在服务器。未配置时，规则诊断仍然完整可用。
          </p>
        </article>
        <article className="card" id="monitor">
          <h3>AI 与搜索流量分流</h3>
          <p className="muted" style={{ lineHeight: 1.7 }}>
            嵌入一小段追踪代码后，工作台实时展示 AI 来源、自然搜索和其他访问的数量、占比、平台分布与落地页。
          </p>
        </article>
        <article className="card" id="citations">
          <h3>AI 回答里有没有你</h3>
          <p className="muted" style={{ lineHeight: 1.7 }}>
            准备买家会问的问题，向已接入的引擎提问，记录品牌或域名是否被引用、出现位置，以及竞品被提到的次数，并保留每次探测历史。
          </p>
        </article>
      </section>

      <footer className="muted small" style={{ padding: "24px 0 40px" }}>
        引航 GEO · 客户数据按账号隔离 · 诊断抓取已限制内网地址
      </footer>
    </div>
  );
}
