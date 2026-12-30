"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { DiagnosisReport } from "@/components/DiagnosisReport";
import type { DiagnosisResult } from "@/lib/geo/types";

export default function DiagnosisDetailPage() {
  const params = useParams<{ id: string }>();
  const [error, setError] = useState("");
  const [result, setResult] = useState<DiagnosisResult | null>(null);
  const [failed, setFailed] = useState("");

  useEffect(() => {
    fetch(`/api/diagnoses/${params.id}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          setError(data.error || "无法读取诊断");
          return;
        }
        if (data.item.status !== "done") {
          setFailed(data.item.error_message || "这次诊断没有完成");
          return;
        }
        const raw = data.item.result_json;
        setResult(typeof raw === "string" ? JSON.parse(raw) : raw);
      })
      .catch(() => setError("无法读取诊断"));
  }, [params.id]);

  if (error) return <p className="error">{error}</p>;
  if (failed) return <p className="error">{failed}</p>;
  if (!result) return <p className="muted">正在载入报告…</p>;
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <h1 style={{ fontSize: 32 }}>诊断报告</h1>
        <a className="btn btn-ghost" href={`/api/diagnoses/${params.id}/export`}>导出报告</a>
      </div>
      <DiagnosisReport result={result} diagnosisId={params.id} />
    </div>
  );
}
