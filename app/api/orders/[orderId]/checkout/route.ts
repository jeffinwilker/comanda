import type { NextRequest } from "next/server";
import { activeOrderWhere, canAccessOrder, orderAccessDenied } from "@/lib/order-access";
import { getAuthenticatedTenant } from "@/lib/tenant";

export async function POST(req: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const ctx = await getAuthenticatedTenant(req, ["GARCOM", "ADMIN"]);
  if (ctx instanceof Response) return ctx;

  const { orderId } = await params;

  return ctx.tenant.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;

    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });

    if (!order) {
      return new Response("Pedido nao encontrado", { status: 404 });
    }
    if (!canAccessOrder(ctx.user, order)) return orderAccessDenied();

    if (order.status === "CLOSED" || order.status === "CANCELED") {
      return new Response("Pedido ja foi finalizado", { status: 400 });
    }

    const activeItems = (order.items || []).filter((it) => !it.canceledAt);
    if (activeItems.length === 0) {
      return new Response("Pedido sem itens", { status: 400 });
    }

    const hasPendingKitchen = activeItems.some((it) => it.sentToKitchenAt && !it.preparedAt);
    if (hasPendingKitchen) {
      return new Response("Pedido so pode ir para o caixa apos a cozinha finalizar", { status: 400 });
    }

    const existing = await tx.printJob.findFirst({
      where: { orderId, status: "PENDING" },
    });

    if (existing) {
      return Response.json(existing);
    }

    await tx.order.update({
      where: { id: orderId },
      data: { status: "WAITING_PAYMENT" },
    });

    await tx.order.updateMany({
      where: {
        tableId: order.tableId,
        ...activeOrderWhere,
        id: { not: orderId },
      },
      data: { status: "CANCELED", closedAt: new Date() },
    });

    const printJob = await tx.printJob.create({
      data: { orderId, type: "CUSTOMER_RECEIPT", status: "PENDING" },
    });
    return Response.json(printJob);
  });
}
