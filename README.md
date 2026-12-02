# Comanda

Sistema de mesas, pedidos, cozinha e caixa em Next.js e PostgreSQL.

## Producao na VPS

O repositorio inclui `ecosystem.config.js` para iniciar somente o processo
`comanda`, por padrao em `127.0.0.1:3020`, e um exemplo de variaveis em
`.env.production.example`.

Siga o [guia de deploy com PM2 e PostgreSQL](docs/deploy-vps.md), que contempla
uma VPS compartilhada com outras aplicacoes e bancos.

## Desenvolvimento

Configure o `.env` com as conexoes do banco e execute:

```bash
npm ci --include=dev
npx prisma generate
npm run dev -- --port 3001
```
