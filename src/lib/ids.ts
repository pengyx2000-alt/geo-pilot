import { randomBytes } from "node:crypto";

export function newId(prefix = ""): string {
  return `${prefix}${randomBytes(12).toString("hex")}`;
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function newSiteKey(): string {
  return `yh_${randomBytes(18).toString("base64url")}`;
}
