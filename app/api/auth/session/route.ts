import type { NextRequest } from "next/server";
import { getAuthenticatedTenant } from "@/lib/tenant";

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedTenant(request);
  if (ctx instanceof Response) return ctx;

  return Response.json({
    ...ctx.user,
    companyId: ctx.company.id,
    companyName: ctx.company.name,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
