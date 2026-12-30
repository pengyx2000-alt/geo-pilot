import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { sql } from "./db";
import { getAiSettings, maskKey } from "./settings";

export type EngineId =
  | "chatgpt"
  | "perplexity"
  | "gemini"
  | "claude"
  | "doubao"
  | "deepseek"
  | "kimi"
  | "qwen"
  | "yuanbao";

export type EngineConfig = {
  id: EngineId;
  name: string;
  apiStyle: "openai" | "anthropic";
  baseUrl: string;
  model: string;
  apiKey: string;
};

export type EnginePublic = Omit<EngineConfig, "apiKey"> & {
  apiKeyMasked: string;
  configured: boolean;
};

const DEFAULTS: EngineConfig[] = [
  { id: "chatgpt", name: "ChatGPT", apiStyle: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", apiKey: "" },
  { id: "perplexity", name: "Perplexity", apiStyle: "openai", baseUrl: "https://api.perplexity.ai", model: "sonar", apiKey: "" },
  { id: "gemini", name: "Gemini", apiStyle: "openai", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.0-flash", apiKey: "" },
  { id: "claude", name: "Claude", apiStyle: "anthropic", baseUrl: "https://api.anthropic.com", model: "claude-3-5-haiku-latest", apiKey: "" },
  { id: "doubao", name: "豆包", apiStyle: "openai", baseUrl: "https://ark.cn-beijing.volces.com/api/v3", model: "doubao-pro-32k", apiKey: "" },
  { id: "deepseek", name: "DeepSeek", apiStyle: "openai", baseUrl: "https://api.deepseek.com", model: "deepseek-chat", apiKey: "" },
  { id: "kimi", name: "Kimi", apiStyle: "openai", baseUrl: "https://api.moonshot.cn/v1", model: "moonshot-v1-8k", apiKey: "" },
  { id: "qwen", name: "通义千问", apiStyle: "openai", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-plus", apiKey: "" },
  { id: "yuanbao", name: "腾讯元宝", apiStyle: "openai", baseUrl: "https://api.hunyuan.cloud.tencent.com/v1", model: "hunyuan-turbos-latest", apiKey: "" },
];

export const MAX_ENGINES_PER_RUN = 4;

async function kvGet(key: string): Promise<string | null> {
  const rows = await sql<{ value: string }>("select value from app_kv where key = $1", [key]);
  return rows[0]?.value ?? null;
}

async function kvSet(key: string, value: string): Promise<void> {
  await sql(
    `insert into app_kv (key, value, updated_at) values ($1, $2, now())
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [key, value],
  );
}

async function appSecret(): Promise<Buffer> {
  const existing = await kvGet("app_secret");
  if (existing) return Buffer.from(existing, "base64");
  const secret = randomBytes(32);
  await kvSet("app_secret", secret.toString("base64"));
  return secret;
}

async function encrypt(plain: string): Promise<string> {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", await appSecret(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${tag.toString("base64")}.${encrypted.toString("base64")}`;
}

async function decrypt(payload: string): Promise<string> {
  const [iv, tag, data] = payload.split(".");
  if (!iv || !tag || !data) return "";
  const decipher = createDecipheriv("aes-256-gcm", await appSecret(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

function isEngineId(value: string): value is EngineId {
  return DEFAULTS.some((item) => item.id === value);
}

export async function getEngines(): Promise<EngineConfig[]> {
  const engines: EngineConfig[] = [];
  for (const fallback of DEFAULTS) {
    const raw = await kvGet(`engine_${fallback.id}`);
    let saved: Partial<EngineConfig> = {};
    if (raw) {
      try {
        saved = JSON.parse(raw) as Partial<EngineConfig>;
      } catch {
        saved = {};
      }
    }
    const packed = await kvGet(`engine_${fallback.id}_key`);
    let apiKey = "";
    if (packed) {
      try {
        apiKey = await decrypt(packed);
      } catch {
        apiKey = "";
      }
    }
    engines.push({
      id: fallback.id,
      name: fallback.name,
      apiStyle: saved.apiStyle === "anthropic" || fallback.apiStyle === "anthropic" ? (saved.apiStyle ?? fallback.apiStyle) : "openai",
      baseUrl: (saved.baseUrl || fallback.baseUrl).replace(/\/+$/, ""),
      model: saved.model || fallback.model,
      apiKey,
    });
  }
  return engines;
}

export async function getConfiguredEngines(): Promise<EngineConfig[]> {
  const engines = (await getEngines()).filter((engine) => engine.baseUrl && engine.model && engine.apiKey);
  if (engines.length > 0) return engines;
  const fallback = await getAiSettings();
  if (fallback.baseUrl && fallback.model && fallback.apiKey) {
    return [{
      id: "chatgpt",
      name: "已配置模型（接口探测）",
      apiStyle: "openai",
      baseUrl: fallback.baseUrl,
      model: fallback.model,
      apiKey: fallback.apiKey,
    }];
  }
  return [];
}

export async function listEnginesPublic(): Promise<EnginePublic[]> {
  return (await getEngines()).map((engine) => ({
    id: engine.id,
    name: engine.name,
    apiStyle: engine.apiStyle,
    baseUrl: engine.baseUrl,
    model: engine.model,
    apiKeyMasked: maskKey(engine.apiKey),
    configured: Boolean(engine.baseUrl && engine.model && engine.apiKey),
  }));
}

export async function unconfiguredEngineNames(): Promise<string[]> {
  return (await listEnginesPublic()).filter((engine) => !engine.configured).map((engine) => engine.name);
}

export async function saveEngines(input: { id: string; baseUrl?: string; model?: string; apiStyle?: string; apiKey?: string }[]): Promise<void> {
  for (const item of input) {
    if (!isEngineId(item.id)) throw new Error("未知引擎");
    const current = (await getEngines()).find((engine) => engine.id === item.id);
    if (!current) continue;
    const baseUrl = (item.baseUrl ?? current.baseUrl).trim().replace(/\/+$/, "");
    const model = (item.model ?? current.model).trim();
    const apiStyle = item.apiStyle === "anthropic" ? "anthropic" : "openai";
    if (baseUrl.length > 300 || model.length > 120) throw new Error("配置内容过长");
    await kvSet(`engine_${item.id}`, JSON.stringify({ baseUrl, model, apiStyle }));
    if (typeof item.apiKey === "string" && item.apiKey.trim() && !item.apiKey.includes("•")) {
      await kvSet(`engine_${item.id}_key`, await encrypt(item.apiKey.trim()));
    }
  }
}
