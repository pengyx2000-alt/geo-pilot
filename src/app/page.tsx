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
          <div className="eyebrow">面向企业的 GEO 诊断与监测</div>
          <h1>先确认网页能被找到、读懂，再核对 AI 有没有说对</h1>
          <p className="lead">
            输入网址后，引航按抓取、收录、内容给出整改顺序：先修打不开的页面、被拦住的搜索爬虫、读不到的正文和信息错误。收录请到站长后台确认。AI 有没有提到、推荐或引用官网，用引用监测单独核对。访客追踪统计的是打开了页面的人，不是爬虫抓取。
          </p>
          <div style={{ display: "flex", gap: 12, marginTop: 24, flexWrap: "wrap" }}>
            <Link href="/register" className="btn btn-primary">创建账号并诊断</Link>
            <Link href="/login" className="btn btn-ghost">已有账号，进入工作台</Link>
          </div>
        </div>
        <div className="panel" style={{ padding: 22 }}>
          <div className="small muted">一次诊断会给出</div>
          <div style={{ margin: "16px 0" }}>
            <h3>整改顺序，而不是引用承诺</h3>
            <p className="muted small" style={{ lineHeight: 1.7 }}>
              报告先列出打不开、拦爬虫、正文读不到和信息缺项。综合分如果展示，会公开扣分规则，并写明它不是引用效果。
            </p>
          </div>
          <div className="grid-3" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
            <div className="card"><div className="small muted">抓取</div><b>搜索爬虫</b></div>
            <div className="card"><div className="small muted">内容</div><b>事实是否写清</b></div>
            <div className="card"><div className="small muted">监测</div><b>分开记录</b></div>
          </div>
        </div>
      </section>

      <section id="features" className="grid-2" style={{ paddingBottom: 28, gridTemplateColumns: "1fr 1fr" }}>
        <article className="card">
          <h3>网址诊断</h3>
          <p className="muted" style={{ lineHeight: 1.7 }}>
            检查页面能否打开，Baiduspider、Googlebot、bingbot、OAI-SearchBot、PerplexityBot、Claude-SearchBot 是否被拦，以及公司介绍、产品、服务、案例和文章有没有写清该有的事实。llms.txt 和训练爬虫限制不是主要扣分项。
          </p>
        </article>
        <article className="card">
          <h3>后台补充诊断</h3>
          <p className="muted" style={{ lineHeight: 1.7 }}>
            管理员可接入模型，按同样的整改顺序补充说明。密钥只保存在服务器。未配置时，规则诊断仍然可用。
          </p>
        </article>
        <article className="card" id="monitor">
          <h3>访客来源，不是爬虫抓取</h3>
          <p className="muted" style={{ lineHeight: 1.7 }}>
            嵌入追踪代码后，看板统计打开了页面的访客来自哪里。很多 AI 跳转不会带来源，这部分会落在其他。可以用约定的 UTM 标记补识别。爬虫抓取要另看服务器日志。
          </p>
        </article>
        <article className="card" id="citations">
          <h3>提及、推荐、引用官网分开记</h3>
          <p className="muted" style={{ lineHeight: 1.7 }}>
            向已配置的接口提问，并写明平台和模型。这不等于用户在 App 或网页里看到的回答。带品牌名的问题单独统计。没有返回来源链接时，正文里的域名不算官网引用。
          </p>
        </article>
      </section>

      <footer className="muted small" style={{ padding: "24px 0 40px" }}>
        引航 GEO · 客户数据按账号隔离 · 诊断抓取已限制内网地址
      </footer>
    </div>
  );
}
