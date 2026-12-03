import { NextResponse } from "next/server";
import { clearWaiterSession } from "@/lib/waiter-session";

export function POST() {
  const response = new NextResponse(null, { status: 204 });
  clearWaiterSession(response);
  return response;
}
