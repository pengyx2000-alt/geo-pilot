import type { DiagnosisResult } from "@/lib/geo/types";

const severityLabel = { critical: "严重", high: "高", medium: "中", low: "低" } as const;

export function DiagnosisReport({ result }: { result: DiagnosisResult }) {
  return (
    <div>
      <div className="grid-2">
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
            <p className="small muted">正文约 {result.facts.wordCount} 字 · 结构化类型 {result.facts.schemaTypes.join("、") || "无"}</p>
          </div>
        </div>
        <div className="card">
          <h3>分项得分</h3>
          <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
            {result.categories.map((category) => (
              <div key={category.id}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                  <span>{category.name}</span><b>{category.score}</b>
                </div>
                <div className="bar"><i style={{ width: `${category.score}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>AI 深度诊断</h3>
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

      <div className="card" style={{ marginTop: 16 }}>
        <h3>问题与修改方法</h3>
        {result.findings.length === 0 ? <p className="muted">未发现明显问题。</p> : result.findings.map((finding) => (
          <article className="finding" key={finding.id}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <span className={`badge sev-${finding.severity}`}>{severityLabel[finding.severity]}</span>
              <span className="small muted">{finding.categoryName}</span>
            </div>
            <h3 style={{ fontSize: 18, margin: "8px 0" }}>{finding.title}</h3>
            <p style={{ lineHeight: 1.7 }}>{finding.detail}</p>
            <p style={{ lineHeight: 1.7 }}><b>修改方法：</b>{finding.fix}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
