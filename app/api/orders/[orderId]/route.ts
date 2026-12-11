import type { NextRequest } from "next/server";
import { activeOrderWhere, canAccessOrder, orderAccessDenied } from "@/lib/order-access";
import { getAuthenticatedTenant } from "@/lib/tenant";

type OrderParams = { params: Promise<{ orderId: string }> };

export async function GET(req: NextRequest, { params }: OrderParams) {
  try {
    const ctx = await getAuthenticatedTenant(req, ["GARCOM", "ADMIN", "CAIXA"]);
    if (ctx instanceof Response) return ctx;

    const { orderId } = await params;

    const order = await ctx.tenant.order.findUnique({
      where: { id: orderId },
      include: {
        table: true,
        items: {
          include: { product: true },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!order) {
      return new Response("Pedido nao encontrado", { status: 404 });
    }

    const canPrint = ctx.user.role === "CAIXA" && order.status === "CLOSED";
    if (!canAccessOrder(ctx.user, order) && !canPrint) return orderAccessDenied();

    return Response.json(order, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error: any) {
    console.error(error);
    return new Response("Erro ao buscar pedido", { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: OrderParams) {
  const ctx = await getAuthenticatedTenant(req, ["GARCOM", "ADMIN"]);
  if (ctx instanceof Response) return ctx;

  const { orderId } = await params;
  return ctx.tenant.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: { where: { canceledAt: null }, select: { id: true }, take: 1 } },
    });
    if (!order) return new Response("Comanda não encontrada.", { status: 404 });
    if (!canAccessOrder(ctx.user, order)) return orderAccessDenied();
    if (order.status === "CANCELED") return new Response(null, { status: 204 });
    if (order.closedAt || !activeOrderWhere.status.in.includes(order.status) || order.items.length) {
      return new Response("Somente comandas abertas e sem itens podem ser liberadas.", { status: 409 });
    }

    await tx.order.update({ where: { id: orderId }, data: { status: "CANCELED" } });
    return new Response(null, { status: 204 });
  });
}
