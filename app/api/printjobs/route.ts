import { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { closeOrder, CloseOrderError } from "@/lib/close-order";
import { getAuthenticatedTenant } from "@/lib/tenant";

export async function GET(req: NextRequest) {
  const ctx = await getAuthenticatedTenant(req, ["CAIXA", "ADMIN"]);
  if (ctx instanceof Response) return ctx;

  const { searchParams } = new URL(req.url);
  const status = (searchParams.get("status") || "PENDING").toUpperCase();
  const where: Prisma.PrintJobWhereInput = status === "PRINTED"
    ? { order: { status: "CLOSED" } }
    : { status, order: { status: { not: "CLOSED" } } };

  const jobs = await ctx.tenant.printJob.findMany({
    where,
    include: {
      order: {
        include: {
          table: true,
          items: {
            where: { canceledAt: null },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return Response.json(jobs, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedTenant(req, ["CAIXA", "ADMIN"]);
  if (ctx instanceof Response) return ctx;

  const body = await req.json();
  const orderId = String(body?.orderId || "").trim();
  if (!orderId) {
    return new Response(JSON.stringify({ error: "orderId obrigatorio" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const { closed, printJob } = await ctx.tenant.$transaction((tx) => closeOrder(tx, orderId, ctx.user));
    return Response.json({ closed, printJob });
  } catch (error) {
    if (error instanceof CloseOrderError) {
      return new Response(error.message, { status: error.status });
    }
    console.error("Erro ao fechar comanda", error);
    return new Response("Erro ao fechar a comanda", { status: 500 });
  }
}
