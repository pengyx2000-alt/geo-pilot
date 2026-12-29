import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { sql } from "./db";
import { newId, newToken } from "./ids";

const scrypt = promisify(scryptCb);
const COOKIE = "yh_session";
const SESSION_DAYS = 14;

export type User = {
  id: string;
  email: string;
  name: string;
  role: "admin" | "customer";
};

type UserRow = User & { password_hash: string };

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  const expected = Buffer.from(hash, "hex");
  if (expected.length !== derived.length) return false;
  return timingSafeEqual(expected, derived);
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 120;
}

export async function createUser(input: { email: string; name: string; password: string }): Promise<User> {
  const email = normalizeEmail(input.email);
  const existing = await sql<{ id: string }>("select id from users where email = $1", [email]);
  if (existing[0]) {
    throw new Error("该邮箱已注册");
  }
  const count = await sql<{ n: string }>("select count(*)::text as n from users");
  const role = Number(count[0]?.n ?? "0") === 0 ? "admin" : "customer";
  const user: User = {
    id: newId("usr_"),
    email,
    name: input.name.trim().slice(0, 40) || email.split("@")[0] || "用户",
    role,
  };
  await sql(
    "insert into users (id, email, name, password_hash, role) values ($1, $2, $3, $4, $5)",
    [user.id, user.email, user.name, await hashPassword(input.password), user.role],
  );
  return user;
}

export async function authenticate(email: string, password: string): Promise<User | null> {
  const rows = await sql<UserRow>(
    "select id, email, name, role, password_hash from users where email = $1",
    [normalizeEmail(email)],
  );
  const row = rows[0];
  if (!row) return null;
  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) return null;
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}

export async function createSession(userId: string): Promise<string> {
  const token = newToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await sql(
    "insert into sessions (id, user_id, token_hash, expires_at) values ($1, $2, $3, $4)",
    [newId("ses_"), userId, hashToken(token), expires.toISOString()],
  );
  return token;
}

export async function destroySession(token: string | undefined): Promise<void> {
  if (!token) return;
  await sql("delete from sessions where token_hash = $1", [hashToken(token)]);
}

export async function userFromToken(token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const rows = await sql<User>(
    `select u.id, u.email, u.name, u.role
     from sessions s
     join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()`,
    [hashToken(token)],
  );
  return rows[0] ?? null;
}

export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  return userFromToken(jar.get(COOKIE)?.value);
}

export async function requireUser(): Promise<User | Response> {
  const user = await currentUser();
  if (!user) {
    return Response.json({ error: "请先登录" }, { status: 401, headers: { "cache-control": "private, no-store" } });
  }
  return user;
}

export function sessionCookie(token: string, request: Request): string {
  const proto = request.headers.get("x-forwarded-proto");
  const secure = proto === "https" || new URL(request.url).protocol === "https:";
  const parts = [
    `${COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_DAYS * 24 * 60 * 60}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookie(request: Request): string {
  const proto = request.headers.get("x-forwarded-proto");
  const secure = proto === "https" || new URL(request.url).protocol === "https:";
  const parts = [`${COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function readSessionToken(request: Request): string | undefined {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(/(?:^|;\s*)yh_session=([^;]+)/);
  return match?.[1];
}

export async function requireUserFromRequest(request: Request): Promise<User | Response> {
  const user = await userFromToken(readSessionToken(request));
  if (!user) {
    return Response.json({ error: "请先登录" }, { status: 401, headers: { "cache-control": "private, no-store" } });
  }
  return user;
}
