import { fetch as undiciFetch } from "undici";
import type { AiDiagnosis, DiagnosisResult } from "./geo/types";
import { getAiSettings } from "./settings";
import { parsePublicHttpUrl, SafeFetchError } from "./ssrf";

function completionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) return trimmed;
  return `${trimmed}/chat/completions`;
}

function allowLocalAi(): boolean {
  return process.env.NODE_ENV !== "production";
}

export function assertAiUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("AI 接口地址无效");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("AI 接口只支持 http 或 https");
  }
  const host = url.hostname.toLowerCase();
  const local = host === "127.0.0.1" || host === "localhost" || host === "::1";
  if (local) {
    if (!allowLocalAi()) throw new Error("线上环境不能把 AI 接口指向本机地址");
    return url;
  }
  parsePublicHttpUrl(url.toString());
  return url;
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const source = fenced?.[1]?.trim() || trimmed;
  const start = source.indexOf("{");
  const end = source.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("模型没有返回可解析的结果");
  return JSON.parse(source.slice(start, end + 1));
}

function asDiagnosis(value: unknown): AiDiagnosis {
  const data = value as Partial<AiDiagnosis>;
  const priorities = Array.isArray(data.priorities)
    ? data.priorities.slice(0, 8).map((item) => ({
        title: String(item?.title ?? "").slice(0, 80),
        detail: String(item?.detail ?? "").slice(0, 500),
        priority: String(item?.priority ?? "中").slice(0, 10),
      }))
    : [];
  return {
    summary: String(data.summary ?? "").slice(0, 1200),
    citationReadiness: String(data.citationReadiness ?? "").slice(0, 800),
    priorities: priorities.filter((item) => item.title && item.detail),
  };
}

export async function runAiDiagnosis(result: DiagnosisResult): Promise<AiDiagnosis> {
  const settings = await getAiSettings();
  if (!settings.baseUrl || !settings.model || !settings.apiKey) {
    throw new Error("尚未配置 AI");
  }
  const endpoint = completionsUrl(settings.baseUrl);
  assertAiUrl(endpoint);

  const payload = {
    model: settings.model,
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content:
          "你是网站诊断顾问。根据给定的页面事实和规则诊断，用简体中文给出可执行建议。整改顺序是：先修打不开的页面，再修被拦住的搜索爬虫，再修读不到的正文，最后改正信息错误。不要把 llms.txt、FAQPage 或训练爬虫当成必须项。不要鼓励堆砌没有单位和条件的数字。不要判断 AI 是否已经引用该网站，那是引用监测的事。只输出 JSON，不要 Markdown。字段：summary（总评），citationReadiness（这里改写为收录与内容是否写清的说明，并写明这不是引用结果），priorities（数组，每项含 title、detail、priority，priority 为 高/中/低）。",
      },
      {
        role: "user",
        content: JSON.stringify({
          url: result.finalUrl,
          score: result.overallScore,
          categories: result.categories,
          findings: result.findings.map((item) => ({
            severity: item.severity,
            title: item.title,
            detail: item.detail,
          })),
          facts: {
            title: result.facts.title,
            description: result.facts.description,
            headings: result.facts.headings.slice(0, 20),
            schemaTypes: result.facts.schemaTypes,
            wordCount: result.facts.wordCount,
            robotsBlocked: result.facts.robotsBlocked,
            pages: result.pages ?? [],
            scoreNote: result.scoreNote ?? "",
            excerpt: result.facts.textExcerpt,
          },
        }),
      },
    ],
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await undiciFetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify(payload),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`AI 接口返回 ${response.status}`);
    }
    const body = JSON.parse(text) as { choices?: { message?: { content?: string } }[] };
    const content = body.choices?.[0]?.message?.content ?? "";
    return asDiagnosis(extractJson(content));
  } catch (error) {
    if (error instanceof SafeFetchError) throw new Error(error.message);
    if (error instanceof Error && error.name === "AbortError") throw new Error("AI 分析超时");
    throw error instanceof Error ? error : new Error("AI 分析失败");
  } finally {
    clearTimeout(timer);
  }
}

export async function testAiConnection(): Promise<string> {
  const settings = await getAiSettings();
  if (!settings.baseUrl || !settings.model || !settings.apiKey) {
    throw new Error("请先保存接口地址、模型名和 API Key");
  }
  const endpoint = completionsUrl(settings.baseUrl);
  assertAiUrl(endpoint);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await undiciFetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify({
        model: settings.model,
        temperature: 0,
        messages: [{ role: "user", content: "只回复：连接成功" }],
      }),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`接口返回 ${response.status}`);
    const body = JSON.parse(text) as { choices?: { message?: { content?: string } }[] };
    return (body.choices?.[0]?.message?.content ?? "连接成功").slice(0, 80);
  } finally {
    clearTimeout(timer);
  }
}
