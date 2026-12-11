import { NextResponse } from "next/server";
import { clearSession } from "@/lib/session";

export function POST() {
  const response = new NextResponse(null, { status: 204 });
  clearSession(response, "comanda_session");
  return response;
}
