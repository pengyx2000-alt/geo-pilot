import type { DiagnosisResult } from "@/lib/geo/types";

const severityLabel = { critical: "严重", high: "高", medium: "中", low: "低" } as const;

export function DiagnosisReport({ result, diagnosisId }: { result: DiagnosisResult; diagnosisId?: string }) {
  const findingsByCategory = (category: string) => result.findings.filter((item) => item.category === category || (!item.category && category === "content"));
  const sections = result.fixOrder
    ? [
        { id: "crawl", title: "抓取" },
        { id: "index", title: "收录" },
        { id: "content", title: "内容" },
        { id: "advice", title: "建议" },
      ]
    : null;

  return (
    <div>
      {result.fixOrder ? (
        <div className="card">
          <h3>整改顺序</h3>
          <p className="muted" style={{ lineHeight: 1.7 }}>先修打不开的页面，再修被拦住的搜索爬虫，再修读不到的正文，最后改正信息错误。</p>
          <ol>
            {result.fixOrder.map((step) => (
              <li key={step.step} style={{ margin: "8px 0", lineHeight: 1.7 }}>
                <b>{step.title}</b>
                <div className="muted">{step.items.join("；")}</div>
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      <div className="grid-2" style={{ marginTop: 16 }}>
        <div className="card" style={{ display: "flex", gap: 20, alignItems: "center" }}>
          <div className="score-ring" style={{ ["--score" as string]: result.overallScore }}>
            <div style={{ textAlign: "center" }}>
              <b style={{ fontSize: 32 }}>{result.overallScore}</b>
              <div className="small muted">{result.grade}</div>
            </div>
          </div>
          <div>
            <div className="small muted">诊断页面</div>
            <h2 style={{ fontSize: 22, margin: "6px 0" }}>{result.facts.title || "未识别到标题"}</h2>
            <p className="small muted" style={{ wordBreak: "break-all" }}>{result.finalUrl}</p>
            <p className="small muted">正文约 {result.facts.wordCount} 字 · 状态码 {result.facts.status}</p>
            <p className="small" style={{ lineHeight: 1.6 }}>{result.scoreNote || "综合分不是引用效果。AI 有没有引用，请看引用监测。"}</p>
          </div>
        </div>
        <div className="card">
          <h3>分项与扣分规则</h3>
          <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
            {result.categories.map((category) => (
              <div key={category.id}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                  <span>{category.name}{category.weight === 0 ? "（不计分）" : ""}</span><b>{category.weight === 0 ? "—" : category.score}</b>
                </div>
                {category.weight > 0 ? <div className="bar"><i style={{ width: `${category.score}%` }} /></div> : null}
              </div>
            ))}
          </div>
          {(result.scoreRules ?? []).map((rule) => <p key={rule} className="small muted" style={{ lineHeight: 1.6 }}>{rule}</p>)}
        </div>
      </div>

      {result.diff ? (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>和上次诊断相比</h3>
          <p className="muted">对照时间：{result.diff.previousAt ? new Date(result.diff.previousAt).toLocaleString("zh-CN") : "上次"}</p>
          <p>已消失：{result.diff.resolved.length ? result.diff.resolved.map((item) => item.title).join("；") : "无"}</p>
          <p>仍然存在：{result.diff.remaining.length ? result.diff.remaining.map((item) => item.title).join("；") : "无"}</p>
          <p>新出现：{result.diff.added.length ? result.diff.added.map((item) => item.title).join("；") : "无"}</p>
        </div>
      ) : null}

      {result.pages && result.pages.length > 0 ? (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>这次检查的页面</h3>
          {result.pages.map((page) => (
            <p key={page.url} className="small" style={{ wordBreak: "break-all" }}>{page.role} · {page.status} · {page.title || "无标题"} · {page.url}</p>
          ))}
        </div>
      ) : null}

      <div className="card" style={{ marginTop: 16 }}>
        <h3>补充诊断</h3>
        {result.aiStatus === "ok" && result.ai ? (
          <div style={{ marginTop: 10 }}>
            <p style={{ lineHeight: 1.7 }}>{result.ai.summary}</p>
            <p className="muted" style={{ lineHeight: 1.7 }}>{result.ai.citationReadiness}</p>
            <ul>
              {result.ai.priorities.map((item) => (
                <li key={item.title} style={{ marginBottom: 8 }}>
                  <b>{item.priority} · {item.title}</b>
                  <div className="muted">{item.detail}</div>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="notice" style={{ marginTop: 10 }}>{result.aiMessage}</p>
        )}
      </div>

      {sections ? sections.map((section) => (
        <div className="card" style={{ marginTop: 16 }} key={section.id}>
          <h3>{section.title}</h3>
          {section.id === "index" ? (
            <div>
              {(result.indexNotes ?? []).map((note) => <p key={note} style={{ lineHeight: 1.7 }}>{note}</p>)}
            </div>
          ) : null}
          {findingsByCategory(section.id).length === 0 && section.id !== "index" ? <p className="muted">这一部分暂未发现问题。</p> : null}
          {findingsByCategory(section.id).map((finding) => (
            <FindingCard key={finding.id} finding={finding} />
          ))}
        </div>
      )) : (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>问题与修改方法</h3>
          {result.findings.map((finding) => <FindingCard key={finding.id} finding={finding} />)}
        </div>
      )}

      {result.drafts ? (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>修改稿</h3>
          <p className="muted">这些是根据本次诊断生成的草稿，发布前请按站点原有规则核对，不要直接覆盖仍需保留的限制。</p>
          <Draft title="robots.txt 修改稿" text={result.drafts.robotsTxt} />
          <Draft title="sitemap.xml 修改稿" text={result.drafts.sitemapXml} />
          <Draft title="结构化数据修改稿" text={result.drafts.jsonLd} />
          {diagnosisId ? <LlmsDraft diagnosisId={diagnosisId} /> : null}
        </div>
      ) : null}
    </div>
  );
}

function FindingCard({ finding }: { finding: DiagnosisResult["findings"][number] }) {
  return (
    <article className="finding">
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span className={`badge sev-${finding.severity}`}>{severityLabel[finding.severity]}</span>
        <span className="small muted">{finding.categoryName}</span>
      </div>
      <h3 style={{ fontSize: 18, margin: "8px 0" }}>{finding.title}</h3>
      <p style={{ lineHeight: 1.7 }}>{finding.detail}</p>
      <p style={{ lineHeight: 1.7 }}><b>修改方法：</b>{finding.fix}</p>
    </article>
  );
}

function Draft({ title, text }: { title: string; text: string }) {
  return (
    <details style={{ marginTop: 12 }}>
      <summary>{title}</summary>
      <pre style={{ whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{text}</pre>
    </details>
  );
}

function LlmsDraft({ diagnosisId }: { diagnosisId: string }) {
  return (
    <p style={{ marginTop: 12 }}>
      <a className="btn btn-ghost" href={`/api/diagnoses/${diagnosisId}/llms`} target="_blank" rel="noreferrer">需要时再生成 llms.txt 修改稿</a>
    </p>
  );
}
