import { clearSession } from "@/lib/session";
import { NextResponse } from "next/server";

export function POST() {
  const response = new NextResponse(null, { status: 204 });
  clearSession(response, "comanda_super_admin_session");
  return response;
}
