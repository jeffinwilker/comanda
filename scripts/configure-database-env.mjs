import fs from "node:fs";
import { fileURLToPath } from "node:url";

try {
  const password = process.env.COMANDA_DB_PASSWORD;
  if (!password) throw new Error("Senha vazia. O arquivo .env foi preservado.");

  const envPath = fileURLToPath(new URL("../.env", import.meta.url));
  const original = fs.readFileSync(envPath, "utf8");
  const encoded = encodeURIComponent(password).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
  const prefix = `postgresql://comanda_app:${encoded}@127.0.0.1:5432/`;
  const lines = original.split(/\r?\n/).filter((line) =>
    !/^\s*(?:export\s+)?(?:MASTER_DATABASE_URL|TENANT_DATABASE_URL_TEMPLATE)\s*=/.test(line)
  );
  lines.push(
    `MASTER_DATABASE_URL="${prefix}comanda_master?schema=public"`,
    `TENANT_DATABASE_URL_TEMPLATE="${prefix}{db}?schema=public"`,
    ""
  );

  const backupPath = `${envPath}.backup-${Date.now()}`;
  fs.copyFileSync(envPath, backupPath, fs.constants.COPYFILE_EXCL);
  fs.chmodSync(backupPath, 0o600);
  fs.writeFileSync(envPath, lines.join("\n"), { mode: 0o600 });
  fs.chmodSync(envPath, 0o600);
  console.log("Conexoes da Comanda atualizadas. Backup do .env preservado.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
