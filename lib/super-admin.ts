import type { NextRequest } from "next/server";
import { masterPrisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";

export async function requireSuperAdmin(req: NextRequest) {
  const session = readSession(req, "comanda_super_admin_session");
  if (!session) return null;
  const admin = await masterPrisma.superAdmin.findUnique({ where: { id: session.userId } });
  if (!admin || !admin.isActive) return null;
  return admin;
}
