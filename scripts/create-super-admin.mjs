import { PrismaClient } from "@prisma/client";

async function main() {
  const databaseUrl = process.env.MASTER_DATABASE_URL;
  const username = String(process.env.SUPER_ADMIN_USERNAME || "").trim().toLowerCase();
  const pin = String(process.env.SUPER_ADMIN_PIN || "").trim();

  if (!databaseUrl || !username || !/^\d{6,}$/.test(pin)) {
    throw new Error(
      "Preencha MASTER_DATABASE_URL, SUPER_ADMIN_USERNAME e SUPER_ADMIN_PIN (ao menos 6 digitos) no .env."
    );
  }

  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    const existing = await db.superAdmin.findUnique({ where: { username } });
    if (existing) {
      console.log("Este administrador ja existe. As credenciais foram preservadas.");
      return;
    }

    await db.superAdmin.create({
      data: { name: "Administrador", username, pin, isActive: true },
    });
    console.log("Administrador criado. Acesse /super-admin/login para cadastrar a empresa.");
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
