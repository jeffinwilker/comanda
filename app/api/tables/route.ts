import type { NextRequest } from "next/server";
import { activeOrderWhere, canAccessOrder } from "@/lib/order-access";
import { getAuthenticatedTenant } from "@/lib/tenant";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedTenant(req, ["GARCOM", "ADMIN"]);
    if (ctx instanceof Response) return ctx;

    const tables = await ctx.tenant.table.findMany({
      where: { companyId: ctx.company.id, isActive: true },
      orderBy: { name: "asc" },
      include: {
        orders: {
          where: activeOrderWhere,
          select: { status: true, userId: true },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 1,
        },
      },
    });
    // Uma mesa ocupada só aparece para quem abriu a comanda; o admin vê todas.
    const payload = tables.flatMap((table) => {
      const [activeOrder] = table.orders;
      if (activeOrder && !canAccessOrder(ctx.user, activeOrder)) return [];
      return [{
        id: table.id,
        name: table.name,
        isActive: table.isActive,
        activeOrder: activeOrder ? { status: activeOrder.status } : null,
      }];
    });
    return Response.json(payload, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Erro em GET /api/tables:", error);
    return new Response(JSON.stringify({ error: "Erro ao carregar tabelas" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedTenant(req, ["ADMIN"]);
    if (ctx instanceof Response) return ctx;

    const body = await req.json();
    const name = String(body?.name || "").trim();
    if (!name) return new Response("name obrigatorio", { status: 400 });

    const table = await ctx.tenant.table.create({
      data: { name, isActive: true, companyId: ctx.company.id },
    });

    return Response.json(table);
  } catch (error) {
    console.error("Erro em POST /api/tables:", error);
    return new Response(JSON.stringify({ error: "Erro ao criar tabela" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
