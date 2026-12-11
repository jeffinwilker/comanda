import { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { canAccessOrder, orderAccessDenied } from "@/lib/order-access";
import { getAuthenticatedTenant } from "@/lib/tenant";

function calcTotals(subtotalCents: number, serviceEnabled: boolean, serviceRateBps: number) {
  const serviceCents = serviceEnabled ? Math.round(subtotalCents * (serviceRateBps / 10000)) : 0;
  return { serviceCents, totalCents: subtotalCents + serviceCents };
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const ctx = await getAuthenticatedTenant(req);
  if (ctx instanceof Response) return ctx;

  const { orderId } = await params;
  const body = await req.json().catch(() => null);
  if (!body || (body.enabled === undefined && !body.status)) {
    return new Response("Informe a alteração da comanda.", { status: 400 });
  }

  return ctx.tenant.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;

    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: { include: { product: true } } },
    });
    if (!order) return new Response("Pedido nao encontrado", { status: 400 });

    const canMarkReady = ctx.user.role === "COZINHA" && body.status === "READY" && body.enabled === undefined
      && ["SENT_TO_KITCHEN", "READY"].includes(order.status);
    const canUpdateService = ctx.user.role === "CAIXA" && !body.status && ["WAITING_PAYMENT", "CLOSED"].includes(order.status);
    if (!canAccessOrder(ctx.user, order) && !canMarkReady && !canUpdateService) return orderAccessDenied();

    const updateData: Prisma.OrderUpdateInput = {};

    if (body.enabled !== undefined) {
      if (!["OPEN", "SENT_TO_KITCHEN", "READY", "WAITING_PAYMENT", "CLOSED"].includes(order.status)) {
        return new Response("Pedido nao pode ser alterado", { status: 400 });
      }
      const enabled = Boolean(body.enabled);
      const subtotalCents = order.items
        .filter((it) => !it.canceledAt)
        .reduce((acc, it) => acc + it.qty * it.product.priceCents, 0);
      const { serviceCents, totalCents } = calcTotals(subtotalCents, enabled, order.serviceRateBps);
      updateData.serviceEnabled = enabled;
      updateData.subtotalCents = subtotalCents;
      updateData.serviceCents = serviceCents;
      updateData.totalCents = totalCents;
    }

    if (body.status) {
      if (body.status !== "READY" || !["OPEN", "SENT_TO_KITCHEN", "READY"].includes(order.status)) {
        return new Response("Pedido nao pode ser marcado como pronto", { status: 400 });
      }
      updateData.status = "READY";
    }

    const updatedOrder = await tx.order.update({
      where: { id: orderId },
      data: updateData,
    });

    if (body.status === "READY") {
      await tx.orderItem.updateMany({
        where: { orderId, sentToKitchenAt: { not: null }, preparedAt: null, canceledAt: null },
        data: { preparedAt: new Date() },
      });
    }

    return Response.json(updatedOrder);
  });
}
