import { getAuthenticatedTenant } from "@/lib/tenant";
import { NextRequest, NextResponse } from "next/server";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  try {
    const ctx = await getAuthenticatedTenant(request, ["ADMIN"]);
    if (ctx instanceof Response) return ctx;

    const { productId } = await params;
    const { name, priceCents, imageUrl, categoryId, stockQty, stockMin } = await request.json();

    const existing = await ctx.tenant.product.findUnique({ where: { id: productId } });
    if (!existing) return NextResponse.json({ error: "Produto nao encontrado" }, { status: 404 });

    const product = await ctx.tenant.product.update({
      where: { id: productId },
      data: {
        name,
        priceCents,
        imageUrl: imageUrl || null,
        categoryId: categoryId === undefined ? undefined : categoryId ? String(categoryId) : null,
        stockQty: Number.isFinite(stockQty) ? Math.max(0, Math.floor(Number(stockQty))) : undefined,
        stockMin: Number.isFinite(stockMin) ? Math.max(0, Math.floor(Number(stockMin))) : undefined,
      },
    });

    return NextResponse.json(product);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Erro ao atualizar produto" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ productId: string }> }) {
  try {
    const ctx = await getAuthenticatedTenant(request, ["ADMIN"]);
    if (ctx instanceof Response) return ctx;

    const { productId } = await params;

    const result = await ctx.tenant.product.updateMany({
      where: { id: productId, companyId: ctx.company.id },
      data: { isActive: false },
    });
    if (!result.count) return NextResponse.json({ error: "Produto não encontrado" }, { status: 404 });

    return NextResponse.json({ message: "Produto removido do cardápio" });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Erro ao excluir produto" }, { status: 500 });
  }
}
