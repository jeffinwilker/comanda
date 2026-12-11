import type { NextRequest } from "next/server";
import { canAccessOrder, orderAccessDenied } from "@/lib/order-access";
import { getAuthenticatedTenant } from "@/lib/tenant";

export async function POST(req: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const ctx = await getAuthenticatedTenant(req, ["GARCOM", "ADMIN"]);
  if (ctx instanceof Response) return ctx;

  const { orderId } = await params;

  return ctx.tenant.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;

    const order = await tx.order.findUnique({
      where: { id: orderId },
    });

    if (!order) {
      return new Response("Pedido nao encontrado", { status: 404 });
    }
    if (!canAccessOrder(ctx.user, order)) return orderAccessDenied();

    if (!["OPEN", "SENT_TO_KITCHEN", "READY"].includes(order.status)) {
      return new Response("Pedido nao pode ser enviado para a cozinha", { status: 400 });
    }

    const updatedItems = await tx.orderItem.updateMany({
      where: { orderId, sentToKitchenAt: null, canceledAt: null },
      data: { sentToKitchenAt: new Date(), preparedAt: null },
    });

    if (updatedItems.count === 0) {
      return new Response("Nenhum item novo para enviar", { status: 400 });
    }

    if (order.status !== "SENT_TO_KITCHEN") {
      await tx.order.update({
        where: { id: orderId },
        data: { status: "SENT_TO_KITCHEN" },
      });
    }

    const updated = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });

    return Response.json(updated);
  });

}
