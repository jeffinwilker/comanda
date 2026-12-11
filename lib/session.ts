import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

type SessionIdentities = {
  comanda_session: { userId: string; companyId: string };
  comanda_super_admin_session: { userId: string };
};

type CookieName = keyof SessionIdentities;
const sessionDuration = 24 * 60 * 60;
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/api",
};

// The PM2 deployment runs one process. Keep a shared key across route modules.
const sessionState = globalThis as typeof globalThis & { comandaSessionKey?: Buffer };
const signingKey = (sessionState.comandaSessionKey ??= randomBytes(32));

function sign(name: CookieName, payload: string) {
  return createHmac("sha256", signingKey).update(`${name}.${payload}`).digest();
}

export function setSession<T extends CookieName>(response: NextResponse, name: T, identity: SessionIdentities[T]) {
  const session = { ...identity, expiresAt: Date.now() + sessionDuration * 1000 };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  const token = `${payload}.${sign(name, payload).toString("base64url")}`;
  response.cookies.set(name, token, { ...cookieOptions, maxAge: sessionDuration });
}

export function clearSession(response: NextResponse, name: CookieName) {
  response.cookies.set(name, "", { ...cookieOptions, maxAge: 0 });
}

export function readSession<T extends CookieName>(request: NextRequest, name: T): SessionIdentities[T] | null {
  const token = request.cookies.get(name)?.value;
  if (!token) return null;

  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const actual = Buffer.from(signature, "base64url");
  const expected = sign(name, payload);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  const session: SessionIdentities[T] & { expiresAt: number } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  return session.expiresAt > Date.now() ? session : null;
}
