import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { FastifyRequest } from "fastify";
import type { Db } from "./db.ts";

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, keyHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !keyHex) return false;
  const want = Buffer.from(keyHex, "hex");
  const got = await scryptAsync(pw, Buffer.from(saltHex, "hex"), want.length);
  return timingSafeEqual(want, got);
}

/** The full key is shown once; only its SHA-256 is stored. */
export function newApiKey(): { key: string; hash: string; prefix: string } {
  const key = `trn_${randomBytes(30).toString("base64url")}`;
  return { key, hash: sha256(key), prefix: key.slice(0, 10) };
}

export interface KeyContext {
  apiKeyId: number;
  userId: number;
  walletId: number;
}

export async function authenticateKey(db: Db, req: FastifyRequest): Promise<KeyContext | null> {
  const header = req.headers.authorization ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(header);
  if (!m?.[1]) return null;
  const r = await db.query(
    `SELECT k.id AS api_key_id, k.user_id, w.id AS wallet_id
     FROM api_keys k JOIN wallets w ON w.user_id = k.user_id
     WHERE k.key_hash = $1 AND NOT k.revoked`,
    [sha256(m[1])],
  );
  const row = r.rows[0];
  if (!row) return null;
  return { apiKeyId: row.api_key_id, userId: row.user_id, walletId: row.wallet_id };
}

export const SESSION_COOKIE = "terreno_session";
const SESSION_DAYS = 14;

export async function createSession(db: Db, userId: number): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))",
    [sha256(token), userId, SESSION_DAYS],
  );
  return token;
}

export function sessionCookie(token: string, secure: boolean, clear = false): string {
  const parts = [
    `${SESSION_COOKIE}=${clear ? "" : token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${clear ? 0 : SESSION_DAYS * 86400}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function readSessionToken(req: FastifyRequest): string | null {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === SESSION_COOKIE) return v.join("=") || null;
  }
  return null;
}

export interface SessionUser {
  userId: number;
  walletId: number;
  email: string;
}

export async function authenticateSession(db: Db, req: FastifyRequest): Promise<SessionUser | null> {
  const token = readSessionToken(req);
  if (!token) return null;
  const r = await db.query(
    `SELECT u.id AS user_id, u.email, w.id AS wallet_id
     FROM sessions s JOIN users u ON u.id = s.user_id JOIN wallets w ON w.user_id = u.id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [sha256(token)],
  );
  const row = r.rows[0];
  return row ? { userId: row.user_id, walletId: row.wallet_id, email: row.email } : null;
}
