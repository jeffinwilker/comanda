import type { NextRequest } from "next/server";
import { generateUniqueCode } from "@/lib/codes";
import { activeOrderWhere, canAccessOrder } from "@/lib/order-access";
import { getAuthenticatedTenant } from "@/lib/tenant";

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedTenant(req, ["GARCOM", "ADMIN"]);
    if (ctx instanceof Response) return ctx;

    const { tableId } = (await req.json().catch(() => null)) ?? {};
    if (!tableId || typeof tableId !== "string" || tableId.trim() === "") {
      return new Response("Informe a mesa.", { status: 400 });
    }

    return await ctx.tenant.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Table" WHERE "id" = ${tableId} FOR UPDATE`;

      const table = await tx.table.findFirst({ where: { id: tableId, companyId: ctx.company.id, isActive: true } });
      if (!table) {
        return new Response("Mesa não encontrada.", { status: 404 });
      }

      const existing = await tx.order.findFirst({
        where: { tableId, ...activeOrderWhere },
        include: { table: true, items: { include: { product: true }, orderBy: { createdAt: "asc" } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });

      if (existing) {
        if (!canAccessOrder(ctx.user, existing)) {
          return new Response("Esta mesa já está em atendimento por outro garçom.", { status: 403 });
        }
        return Response.json(existing);
      }

      const code = await generateUniqueCode(tx, "order");
      const created = await tx.order.create({
        data: {
          tableId,
          companyId: ctx.company.id,
          code,
          userId: ctx.user.id,
          status: "OPEN",
          serviceEnabled: true,
          serviceRateBps: 1000,
        },
        include: { table: true, items: { include: { product: true } } },
      });

      return Response.json(created);
    });

  } catch (error) {
    console.error("Erro em POST /api/orders/open:", error);
    return new Response("Erro ao abrir comanda.", { status: 500 });
  }
}
