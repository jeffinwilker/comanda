import type { NextRequest } from "next/server";
import { getAuthenticatedTenant } from "@/lib/tenant";

export async function GET(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedTenant(req, ["COZINHA", "ADMIN"]);
    if (ctx instanceof Response) return ctx;

    const orders = await ctx.tenant.order.findMany({
      where: {
        status: {
          in: ["SENT_TO_KITCHEN", "READY"],
        },
      },
      include: {
        table: true,
        items: {
          where: { canceledAt: null, sentToKitchenAt: { not: null } },
          include: { product: true },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    return Response.json(orders, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error: any) {
    console.error("Erro em GET /api/orders/kitchen:", error);
    return new Response(JSON.stringify({ error: "Erro ao carregar pedidos" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
