import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

type WaiterIdentity = { userId: string; companyId: string };
type WaiterSession = WaiterIdentity & { expiresAt: number };

const cookieName = "comanda_waiter_session";
const sessionDuration = 24 * 60 * 60;
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/api/garcom/faturamento",
};

// The PM2 deployment runs one process. Keep a shared key across route modules.
const sessionState = globalThis as typeof globalThis & { comandaWaiterSessionKey?: Buffer };
const signingKey = (sessionState.comandaWaiterSessionKey ??= randomBytes(32));

function sign(payload: string) {
  return createHmac("sha256", signingKey).update(payload).digest();
}

export function setWaiterSession(response: NextResponse, identity: WaiterIdentity) {
  const session = { ...identity, expiresAt: Date.now() + sessionDuration * 1000 };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  const token = `${payload}.${sign(payload).toString("base64url")}`;
  response.cookies.set(cookieName, token, { ...cookieOptions, maxAge: sessionDuration });
}

export function clearWaiterSession(response: NextResponse) {
  response.cookies.set(cookieName, "", { ...cookieOptions, maxAge: 0 });
}

export function readWaiterSession(request: NextRequest): WaiterSession | null {
  const token = request.cookies.get(cookieName)?.value;
  if (!token) return null;

  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const actual = Buffer.from(signature, "base64url");
  const expected = sign(payload);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  const session: WaiterSession = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  return session.expiresAt > Date.now() ? session : null;
}
