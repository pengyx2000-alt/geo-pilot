import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { sql } from "./db";

export type AiSettings = {
  baseUrl: string;
  model: string;
  apiKey: string;
};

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

export async function getAiSettings(): Promise<AiSettings> {
  const baseUrl = (await kvGet("ai_base_url")) ?? "";
  const model = (await kvGet("ai_model")) ?? "";
  const packed = await kvGet("ai_api_key");
  let apiKey = "";
  if (packed) {
    try {
      apiKey = await decrypt(packed);
    } catch {
      apiKey = "";
    }
  }
  return { baseUrl, model, apiKey };
}

export async function aiConfigured(): Promise<boolean> {
  const settings = await getAiSettings();
  return Boolean(settings.baseUrl && settings.model && settings.apiKey);
}

export async function saveAiSettings(input: { baseUrl: string; model: string; apiKey?: string }): Promise<void> {
  const baseUrl = input.baseUrl.trim().replace(/\/+$/, "");
  const model = input.model.trim();
  if (baseUrl.length > 300 || model.length > 120) {
    throw new Error("配置内容过长");
  }
  await kvSet("ai_base_url", baseUrl);
  await kvSet("ai_model", model);
  if (typeof input.apiKey === "string" && input.apiKey.trim() && !input.apiKey.includes("•")) {
    await kvSet("ai_api_key", await encrypt(input.apiKey.trim()));
  }
}

export function maskKey(apiKey: string): string {
  if (!apiKey) return "";
  if (apiKey.length <= 8) return "••••••••";
  return `${apiKey.slice(0, 3)}••••${apiKey.slice(-2)}`;
}
