import { OrderStatus, type Role } from "@prisma/client";

const activeStatuses: OrderStatus[] = [OrderStatus.OPEN, OrderStatus.SENT_TO_KITCHEN, OrderStatus.READY, OrderStatus.WAITING_PAYMENT];

export const activeOrderWhere = {
  closedAt: null,
  status: { in: activeStatuses },
};

export type OrderActor = { id: string; role: Role };

export function canAccessOrder(user: OrderActor, order: { userId: string | null }) {
  return user.role === "ADMIN" || (user.role === "GARCOM" && user.id === order.userId);
}

export const orderAccessMessage = "Somente quem abriu esta comanda e o administrador podem acessá-la.";

export function orderAccessDenied() {
  return new Response(orderAccessMessage, { status: 403 });
}
