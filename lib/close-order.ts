import { PaymentMethod, Prisma } from "@prisma/client";
import { canAccessOrder, orderAccessMessage, type OrderActor } from "@/lib/order-access";

export class CloseOrderError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
  }
}

export async function closeOrder(
  tx: Prisma.TransactionClient,
  orderId: string,
  actor: OrderActor,
  paymentMethod?: PaymentMethod
) {
  // Serialize payment attempts so retries cannot deduct stock twice.
  await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;

  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: { table: true, items: { include: { product: true } } },
  });

  if (!order) throw new CloseOrderError("Comanda não encontrada", 404);
  const atCashier = actor.role === "CAIXA" && ["WAITING_PAYMENT", "CLOSED"].includes(order.status);
  if (!canAccessOrder(actor, order) && !atCashier) {
    throw new CloseOrderError(orderAccessMessage, 403);
  }
  if (order.status === "CANCELED") {
    throw new CloseOrderError("Esta comanda foi cancelada", 409);
  }

  const closedNow = order.status !== "CLOSED";
  let closed = order;

  if (closedNow) {
    const selectedPayment = paymentMethod ?? order.paymentMethod;
    if (!selectedPayment) {
      throw new CloseOrderError("Selecione a forma de pagamento");
    }

    const activeItems = order.items.filter((item) => !item.canceledAt);
    if (activeItems.length === 0) {
      throw new CloseOrderError("Adicione itens antes de fechar a comanda");
    }
    if (activeItems.some((item) => item.sentToKitchenAt && !item.preparedAt)) {
      throw new CloseOrderError("Aguarde a cozinha finalizar os itens enviados", 409);
    }

    const subtotalCents = activeItems.reduce((total, item) => total + item.qty * item.product.priceCents, 0);
    const serviceCents = order.serviceEnabled
      ? Math.round(subtotalCents * (order.serviceRateBps / 10000))
      : 0;

    const qtyByProduct = new Map<string, number>();
    for (const item of activeItems) {
      qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) ?? 0) + item.qty);
    }

    const productQuantities = Array.from(qtyByProduct).sort(([left], [right]) => left.localeCompare(right));
    for (const [productId, qty] of productQuantities) {
      const updated = await tx.product.updateMany({
        where: { id: productId, stockQty: { gte: qty } },
        data: { stockQty: { decrement: qty } },
      });
      if (updated.count === 0) {
        throw new CloseOrderError("Estoque insuficiente para finalizar a comanda", 409);
      }
    }

    closed = await tx.order.update({
      where: { id: orderId },
      data: {
        status: "CLOSED",
        paymentMethod: selectedPayment,
        closedAt: new Date(),
        subtotalCents,
        serviceCents,
        totalCents: subtotalCents + serviceCents,
      },
      include: { table: true, items: { include: { product: true } } },
    });
  }

  const existingReceipt = await tx.printJob.findFirst({
    where: { orderId, type: "CUSTOMER_RECEIPT" },
    orderBy: { createdAt: "asc" },
  });
  const printJob = existingReceipt ?? await tx.printJob.create({
    data: { orderId, type: "CUSTOMER_RECEIPT", status: "PENDING" },
  });

  return { closed, printJob, closedNow };
}
