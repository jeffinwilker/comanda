import { NextResponse } from "next/server";
import { getTenantContextByCode } from "@/lib/tenant";
import { clearWaiterSession, setWaiterSession } from "@/lib/waiter-session";

export async function POST(req: Request) {
  try {
    const { pin, companyCode, username } = await req.json();

    if (!pin || typeof pin !== "string") {
      return new Response(JSON.stringify({ error: "PIN obrigatório" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (!companyCode || typeof companyCode !== "string") {
      return new Response(JSON.stringify({ error: "Código da empresa obrigatório" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (!username || typeof username !== "string") {
      return new Response(JSON.stringify({ error: "Usuário obrigatório" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const tenantCtx = await getTenantContextByCode(companyCode);
    if (!tenantCtx) {
      return new Response(JSON.stringify({ error: "Empresa não encontrada" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { company, tenant } = tenantCtx;

    const user = await tenant.user.findFirst({
      where: { pin, username: String(username).trim().toLowerCase(), isActive: true },
    });

    if (!user) {
      return new Response(JSON.stringify({ error: "Credenciais inválidas" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const response = NextResponse.json({
      id: user.id,
      name: user.name,
      role: user.role,
      companyId: company.id,
      companyName: company.name,
    });

    if (user.role === "GARCOM") {
      setWaiterSession(response, { userId: user.id, companyId: company.id });
    } else {
      clearWaiterSession(response);
    }
    return response;
  } catch (error) {
    console.error("Erro em POST /api/auth/login:", error);
    return new Response(JSON.stringify({ error: "Erro ao fazer login" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
