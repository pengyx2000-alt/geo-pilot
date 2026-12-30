import dns from "node:dns/promises";
import net from "node:net";
import { Agent, fetch as undiciFetch } from "undici";

const MAX_REDIRECTS = 5;
const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 10_000;

export class SafeFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SafeFetchError";
  }
}

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function inCidr(ip: string, base: string, bits: number): boolean {
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

export function isBlockedIp(ip: string): boolean {
  const value = ip.trim().toLowerCase();
  if (net.isIP(value) === 4) {
    return (
      inCidr(value, "0.0.0.0", 8) ||
      inCidr(value, "10.0.0.0", 8) ||
      inCidr(value, "100.64.0.0", 10) ||
      inCidr(value, "127.0.0.0", 8) ||
      inCidr(value, "169.254.0.0", 16) ||
      inCidr(value, "172.16.0.0", 12) ||
      inCidr(value, "192.0.0.0", 24) ||
      inCidr(value, "192.0.2.0", 24) ||
      inCidr(value, "192.168.0.0", 16) ||
      inCidr(value, "198.51.100.0", 24) ||
      inCidr(value, "203.0.113.0", 24) ||
      inCidr(value, "224.0.0.0", 4) ||
      inCidr(value, "240.0.0.0", 4) ||
      value === "255.255.255.255"
    );
  }
  if (net.isIP(value) === 6) {
    if (value === "::" || value === "::1") return true;
    if (value.startsWith("fc") || value.startsWith("fd")) return true;
    if (value.startsWith("fe8") || value.startsWith("fe9") || value.startsWith("fea") || value.startsWith("feb")) {
      return true;
    }
    if (value.startsWith("ff")) return true;
    const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isBlockedIp(mapped[1]);
    const mappedHex = value.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = Number.parseInt(mappedHex[1], 16);
      const lo = Number.parseInt(mappedHex[2], 16);
      const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      return isBlockedIp(ipv4);
    }
    return false;
  }
  return true;
}

function blockedHostname(hostname: string): boolean {
  const host = hostname.replace(/\.$/, "").toLowerCase();
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".lan")) return true;
  if (host === "metadata.google.internal" || host.endsWith(".metadata.google.internal")) return true;
  if (host === "metadata" || host.endsWith(".metadata")) return true;
  return false;
}

export function parsePublicHttpUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new SafeFetchError("网址格式不正确");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SafeFetchError("只支持 http 或 https 网址");
  }
  if (url.username || url.password) {
    throw new SafeFetchError("网址不能包含账号信息");
  }
  if (url.port && url.port !== "80" && url.port !== "443") {
    throw new SafeFetchError("只允许访问 80 或 443 端口");
  }
  if (blockedHostname(url.hostname)) {
    throw new SafeFetchError("不能诊断内网或本机地址");
  }
  if (net.isIP(url.hostname) && isBlockedIp(url.hostname)) {
    throw new SafeFetchError("不能诊断内网或本机地址");
  }
  return url;
}

async function assertPublicHost(hostname: string): Promise<void> {
  if (blockedHostname(hostname)) {
    throw new SafeFetchError("不能诊断内网或本机地址");
  }
  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) throw new SafeFetchError("不能诊断内网或本机地址");
    return;
  }
  let records: { address: string }[];
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new SafeFetchError("无法解析该域名");
  }
  if (records.length === 0) throw new SafeFetchError("无法解析该域名");
  if (records.some((record) => isBlockedIp(record.address))) {
    throw new SafeFetchError("不能诊断内网或本机地址");
  }
}

const dispatcher = new Agent({
  connect: {
    lookup(hostname, options, callback) {
      dns
        .lookup(hostname, { all: true, verbatim: true })
        .then((records) => {
          if (records.length === 0 || records.some((record) => isBlockedIp(record.address))) {
            callback(new Error("blocked address"), "", 4);
            return;
          }
          if (options.all) {
            callback(
              null,
              records.map((record) => ({ address: record.address, family: record.family })),
            );
            return;
          }
          const chosen = records[0];
          callback(null, chosen.address, chosen.family);
        })
        .catch((error: Error) => callback(error, "", 4));
    },
  },
});

export type SafeResponse = {
  url: string;
  status: number;
  headers: Record<string, string>;
  body: string;
  contentType: string;
};

async function readLimited(response: Awaited<ReturnType<typeof undiciFetch>>): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new SafeFetchError("页面内容过大，已停止读取");
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

export async function safeFetch(
  rawUrl: string,
  accept = "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
  options?: { userAgent?: string },
): Promise<SafeResponse> {
  let current = parsePublicHttpUrl(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertPublicHost(current.hostname);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response: Awaited<ReturnType<typeof undiciFetch>>;
    try {
      response = await undiciFetch(current, {
        method: "GET",
        redirect: "manual",
        dispatcher,
        signal: controller.signal,
        headers: {
          "user-agent": options?.userAgent?.trim() || "YinhangGEO/1.0 (+https://geo-pilot.local; website diagnosis)",
          accept,
        },
      });
    } catch (error) {
      clearTimeout(timer);
      if (error instanceof SafeFetchError) throw error;
      const message = error instanceof Error ? error.message : "";
      if (message.includes("blocked") || message.includes("abort")) {
        throw new SafeFetchError(message.includes("abort") ? "抓取超时" : "不能诊断内网或本机地址");
      }
      throw new SafeFetchError("无法访问该网址");
    }
    clearTimeout(timer);

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel().catch(() => undefined);
      if (!location) throw new SafeFetchError("跳转地址无效");
      let next: URL;
      try {
        next = new URL(location, current);
      } catch {
        throw new SafeFetchError("跳转地址无效");
      }
      current = parsePublicHttpUrl(next.toString());
      continue;
    }

    const body = await readLimited(response);
    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });
    return {
      url: current.toString(),
      status: response.status,
      headers,
      body,
      contentType: headers["content-type"] ?? "",
    };
  }
  throw new SafeFetchError("跳转次数过多");
}

export async function safeFetchOptional(rawUrl: string): Promise<SafeResponse | null> {
  try {
    const result = await safeFetch(rawUrl, "text/plain,text/markdown,*/*;q=0.5");
    if (result.status >= 400) return null;
    return result;
  } catch {
    return null;
  }
}
