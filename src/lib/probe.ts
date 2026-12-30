import { fetch as undiciFetch } from "undici";
import { assertAiUrl } from "./ai";
import { analyzeCitationsSafe } from "./probe-analyze";
import type { EngineConfig } from "./engines";

export type ProbeReply = {
  text: string;
  citations: string[];
};

function completionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) return trimmed;
  if (trimmed.endsWith("/v1")) return `${trimmed}/chat/completions`;
  return `${trimmed}/chat/completions`;
}

function anthropicUrl(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, "");
  if (trimmed.endsWith("/v1/messages")) return trimmed;
  if (trimmed.endsWith("/v1")) return `${trimmed}/messages`;
  return `${trimmed}/v1/messages`;
}

const SYSTEM = "你是问答引擎。请直接回答用户的问题。如果你依据了网站或品牌，请写出对应域名。不要编造你并不掌握的来源；不确定时请明确说明不确定。每次都是一次新的对话。";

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
      const body = JSON.parse(text) as { content?: { text?: string }[] };
      return { text: (body.content ?? []).map((item) => item.text ?? "").join("\n").slice(0, 8000), citations: [] };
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
    const body = JSON.parse(text) as {
      choices?: { message?: { content?: string } }[];
      citations?: string[];
    };
    return {
      text: (body.choices?.[0]?.message?.content ?? "").slice(0, 8000),
      citations: Array.isArray(body.citations) ? body.citations.map(String).slice(0, 20) : [],
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error(`${engine.name} 回答超时`);
    throw error instanceof Error ? error : new Error(`${engine.name} 提问失败`);
  } finally {
    clearTimeout(timer);
  }
}

export { analyzeCitationsSafe };
