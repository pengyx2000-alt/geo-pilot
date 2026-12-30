import { fetch as undiciFetch } from "undici";
import { assertAiUrl } from "./ai";
import { analyzeCitationsSafe } from "./probe-analyze";
import type { EngineConfig } from "./engines";

export type ProbeReply = {
  text: string;
  citations: string[];
  model: string;
};

function completionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) return trimmed;
  if (trimmed.endsWith("/v1") || trimmed.endsWith("/v3")) return `${trimmed}/chat/completions`;
  return `${trimmed}/chat/completions`;
}

function anthropicUrl(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, "");
  if (trimmed.endsWith("/v1/messages")) return trimmed;
  if (trimmed.endsWith("/v1")) return `${trimmed}/messages`;
  return `${trimmed}/v1/messages`;
}

const SYSTEM = "你是问答引擎。请直接回答用户的问题。只根据你实际掌握的信息作答；不确定时请明确说明不确定。不要为了回答而补写网址或域名。每次都是一次新的对话。";

function collectCitations(body: unknown): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value === "string" && /^https?:\/\//i.test(value) && !seen.has(value)) {
      seen.add(value);
      found.push(value);
    } else if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      add(record.url);
      add(record.link);
      add(record.uri);
    }
  };
  const visit = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if (Array.isArray(record.citations)) record.citations.forEach(add);
    if (Array.isArray(record.search_results)) record.search_results.forEach(add);
    if (Array.isArray(record.references)) record.references.forEach(add);
  };
  visit(body);
  return found.slice(0, 20);
}

export async function askEngine(engine: EngineConfig, prompt: string): Promise<ProbeReply> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    if (engine.apiStyle === "anthropic") {
      const endpoint = anthropicUrl(engine.baseUrl);
      assertAiUrl(endpoint);
      const response = await undiciFetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          "x-api-key": engine.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: engine.model,
          max_tokens: 800,
          system: SYSTEM,
          messages: [{ role: "user", content: prompt }],
        }),
      });
      const text = await response.text();
      if (!response.ok) throw new Error(`${engine.name} 返回 ${response.status}`);
      const body = JSON.parse(text) as { content?: { text?: string }[]; model?: string };
      return {
        text: (body.content ?? []).map((item) => item.text ?? "").join("\n").slice(0, 8000),
        citations: collectCitations(body),
        model: body.model || engine.model,
      };
    }

    const endpoint = completionsUrl(engine.baseUrl);
    assertAiUrl(endpoint);
    const response = await undiciFetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${engine.apiKey}`,
      },
      body: JSON.stringify({
        model: engine.model,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: prompt },
        ],
      }),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${engine.name} 返回 ${response.status}`);
    const body = JSON.parse(text) as { model?: string };
    const message = (body as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content ?? "";
    return {
      text: message.slice(0, 8000),
      citations: collectCitations(body),
      model: body.model || engine.model,
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error(`${engine.name} 回答超时`);
    throw error instanceof Error ? error : new Error(`${engine.name} 提问失败`);
  } finally {
    clearTimeout(timer);
  }
}

export { analyzeCitationsSafe };
