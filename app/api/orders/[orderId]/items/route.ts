import type { NextRequest } from "next/server";
import { canAccessOrder, orderAccessDenied } from "@/lib/order-access";
import { getAuthenticatedTenant } from "@/lib/tenant";

const editableStatuses = ["OPEN", "SENT_TO_KITCHEN", "READY"];

export async function POST(req: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const ctx = await getAuthenticatedTenant(req, ["GARCOM", "ADMIN"]);
  if (ctx instanceof Response) return ctx;

  const { orderId } = await params;
  const { productId, qty, note, repeatItemId } = (await req.json().catch(() => null)) ?? {};
  const repeating = repeatItemId !== undefined;
  const quantity = repeating ? 1 : Number(qty);

  if (repeating && (typeof repeatItemId !== "string" || !repeatItemId.trim())) {
    return new Response("Informe o item que deseja repetir", { status: 400 });
  }
  if (!repeating && (typeof productId !== "string" || !productId.trim() || !Number.isInteger(quantity) || quantity <= 0)) {
    return new Response("productId e qty validos sao obrigatorios", { status: 400 });
  }

  return ctx.tenant.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;

    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) return new Response("Pedido nao encontrado", { status: 400 });
    if (!canAccessOrder(ctx.user, order)) return orderAccessDenied();
    if (!editableStatuses.includes(order.status)) {
      return new Response("Pedido nao esta aberto para alteracoes", { status: 400 });
    }

    const source = repeating
      ? await tx.orderItem.findFirst({ where: { id: repeatItemId, orderId, canceledAt: null } })
      : null;
    if (repeating && !source) {
      return new Response("Item ativo não encontrado na comanda", { status: 404 });
    }

    const product = await tx.product.findUnique({ where: { id: source?.productId ?? productId } });
    if (!product || !product.isActive) {
      return new Response("Produto indisponivel", { status: 400 });
    }
    if (product.stockQty <= 0) {
      return new Response("Produto sem estoque", { status: 400 });
    }
    const existingQuantity = await tx.orderItem.aggregate({
      where: { orderId, productId: product.id, canceledAt: null },
      _sum: { qty: true },
    });
    if ((existingQuantity._sum.qty ?? 0) + quantity > product.stockQty) {
      return new Response("Estoque insuficiente para a quantidade", { status: 400 });
    }

    const itemNote = source ? source.note : note ? String(note) : null;
    if (source) {
      // Once an item reaches the kitchen, keep its quantity fixed and add to a pending line.
      const pending = !source.sentToKitchenAt && !source.preparedAt
        ? source
        : await tx.orderItem.findFirst({
            where: {
              orderId,
              productId: product.id,
              note: itemNote,
              canceledAt: null,
              sentToKitchenAt: null,
              preparedAt: null,
            },
            orderBy: { createdAt: "desc" },
          });
      if (pending) {
        const item = await tx.orderItem.update({
          where: { id: pending.id },
          data: { qty: { increment: quantity } },
          include: { product: true },
        });
        return Response.json(item);
      }
    }

    const item = await tx.orderItem.create({
      data: {
        orderId,
        productId: product.id,
        qty: quantity,
        note: itemNote,
        sentToKitchenAt: null,
        preparedAt: null,
      },
      include: { product: true },
    });

    return Response.json(item);
  });

}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const ctx = await getAuthenticatedTenant(req, ["GARCOM", "ADMIN", "COZINHA"]);
  if (ctx instanceof Response) return ctx;

  const { orderId } = await params;
  const { itemId, reason } = (await req.json().catch(() => null)) ?? {};
  const isKitchen = ctx.user.role === "COZINHA";

  return ctx.tenant.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;

    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) return new Response("Pedido nao encontrado", { status: 400 });
    if (!canAccessOrder(ctx.user, order) && !isKitchen) return orderAccessDenied();
    if (!editableStatuses.includes(order.status)) {
      return new Response("Pedido nao esta aberto", { status: 400 });
    }

    const item = await tx.orderItem.findUnique({ where: { id: String(itemId) } });
    if (!item || item.orderId !== orderId) {
      return new Response("Item nao encontrado", { status: 404 });
    }
    if (isKitchen && !item.sentToKitchenAt) {
      return new Response("Este item ainda não foi enviado para a cozinha.", { status: 403 });
    }
    if (item.canceledAt) {
      return new Response("Item ja foi cancelado", { status: 400 });
    }
    if (item.preparedAt) {
      return new Response("Item ja foi preparado", { status: 400 });
    }

    await tx.orderItem.update({
      where: { id: String(itemId) },
      data: {
        canceledAt: new Date(),
        canceledReason: reason ? String(reason).slice(0, 280) : null,
        canceledBy: isKitchen ? "COZINHA" : ctx.user.id,
      },
    });
    return new Response(null, { status: 204 });
  });

}
