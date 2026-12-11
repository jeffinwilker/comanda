import type { NextRequest } from "next/server";
import { getAuthenticatedTenant } from "@/lib/tenant";

export async function GET(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedTenant(req, ["ADMIN"]);
    if (ctx instanceof Response) return ctx;

    const orders = await ctx.tenant.order.findMany({
      include: {
        table: true,
        user: { select: { id: true, name: true } },
        items: { include: { product: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return Response.json(orders, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error: any) {
    console.error("Erro em GET /api/orders:", error);
    return new Response(JSON.stringify({ error: "Erro ao carregar pedidos" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
