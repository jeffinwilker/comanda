# Deploy em VPS com PM2 e PostgreSQL

Este guia usa Linux, uma pasta exclusiva para a Comanda e o mesmo usuario Linux
que administra o PM2 existente. A aplicacao inicia em `127.0.0.1:3020`, com um
processo chamado `comanda`. O PostgreSQL fica na VPS, com bancos proprios para
esta aplicacao.

## 1. Conferir o servidor antes de instalar

Execute apenas as consultas abaixo e confira os resultados antes de prosseguir:

```bash
cat /etc/os-release
node --version
pm2 list
ss -ltnp
free -h
df -h .
psql --version
```

Verifique a versao do Node exigida em `node_modules/next/package.json` (Next.js
16 exige no minimo Node 20.9). Use uma versao LTS compativel para este projeto.
Uma troca global do Node ou uma atualizacao global do PM2 pode afetar os demais
projetos; a configuracao fixa o interpretador Node utilizado ao iniciar a Comanda.

Confirme que ha memoria e disco suficientes para instalar as dependencias e
compilar o projeto antes de rodar o build na VPS compartilhada. Se os recursos
estiverem apertados, prepare o build em outro ambiente Linux compativel.

A porta 3020 e o nome `comanda` precisam estar livres. Se o nome ja existir,
confira a pasta desse processo antes de usar qualquer comando de reinicio. Para
uma porta diferente, informe `COMANDA_PORT` ao iniciar e ao reiniciar o PM2.

O caminho usado nos exemplos e `/var/www/comanda`; ajuste-o conforme a VPS. A
pasta precisa ser exclusiva e permitir escrita pelo usuario da aplicacao.

## 2. Preparar o projeto e o ambiente

Para uma pasta nova:

```bash
git clone https://github.com/jeffinwilker/comanda.git /var/www/comanda
cd /var/www/comanda
```

Se a pasta do projeto ja existir, entre nela e use `git pull --ff-only origin
main`, preservando o `.env` e `public/uploads` existentes.

Em uma instalacao nova, crie o `.env` sem sobrescrever um arquivo existente:

```bash
cp -n .env.production.example .env
chmod 600 .env
nano .env
npm ci --include=dev
npx prisma generate
```

Preencha `MASTER_DATABASE_URL` e `TENANT_DATABASE_URL_TEMPLATE` com usuario,
senha e porta do PostgreSQL da VPS. O template precisa manter `{db}`. Caracteres
especiais da senha precisam ser codificados para URL. Preencha tambem
`SUPER_ADMIN_USERNAME` e um `SUPER_ADMIN_PIN` proprio, com ao menos 6 digitos.

O Prisma CLI permanece instalado porque a aplicacao o utiliza ao provisionar
os bancos das empresas. Mantenha as dependencias de desenvolvimento instaladas
neste modelo de deploy.

## 3. PostgreSQL local e bancos exclusivos

Se a VPS ja possui PostgreSQL, use a instancia existente e crie apenas o usuario
e os bancos da Comanda. A instalacao de um PostgreSQL ausente depende do sistema
operacional e das portas identificadas na etapa 1.

Na instancia escolhida, conecte como administrador do PostgreSQL. O exemplo
abaixo usa a porta 5432; ajuste para a porta real da instancia:

```bash
sudo -u postgres psql -p 5432
```

Somente se `comanda_app` e `comanda_master` ainda nao existirem, execute no psql:

```sql
CREATE ROLE comanda_app LOGIN NOSUPERUSER NOCREATEROLE CREATEDB;
\password comanda_app
CREATE DATABASE comanda_master OWNER comanda_app;
\q
```

`\password` pede a senha sem inclui-la no historico do comando SQL. Atualize o
`.env` com essa mesma senha. O privilegio `CREATEDB` e necessario para o cadastro
de empresas: o codigo atual cria um banco separado para cada empresa, usando
`TENANT_DATABASE_URL_TEMPLATE`. O usuario da Comanda nao precisa ser superusuario
nem receber permissao sobre bancos de outras aplicacoes.

Em um banco `comanda_master` **novo e vazio**, crie as tabelas do schema atual:

```bash
npx prisma db push --skip-generate
node --env-file=.env scripts/create-super-admin.mjs
```

O historico em `prisma/migrations` ainda e de SQLite; portanto, `prisma migrate
deploy` nao inicializa corretamente este PostgreSQL. O `db push` acima se aplica
somente ao primeiro preparo de um banco vazio. Para bancos com dados, revise a
evolucao do schema e o backup antes de qualquer alteracao. Atualizacoes da tela
do garcom deste commit nao exigem alteracao de schema.

O comando de criacao do administrador preserva as credenciais se o usuario ja
existir. Depois, entre em `/super-admin/login`, cadastre a empresa e crie sua
equipe. Esse fluxo cria o banco da empresa na mesma instancia PostgreSQL.

Mantenha o PostgreSQL acessivel localmente; este fluxo nao exige abrir sua porta
para a internet. Inclua o banco mestre e os bancos das empresas no backup.

### Corrigir a senha nas URLs do ambiente

Para esta instalacao local (`comanda_app`, porta 5432 e banco `comanda_master`),
se o login com `psql` funcionar mas o Prisma retornar P1000, execute na pasta
da Comanda:

```bash
bash scripts/configure-database-env.sh
```

Digite a mesma senha que funcionou no `psql`. O comando oculta a digitacao,
codifica os caracteres especiais e atualiza somente `MASTER_DATABASE_URL` e
`TENANT_DATABASE_URL_TEMPLATE` no `.env` desta instalacao. As demais variaveis
sao preservadas, e uma copia anterior e salva em `.env.backup-<timestamp>` com
permissoes restritas. O comando nao altera a senha do usuario no PostgreSQL.

## 4. Build e inicio de somente esta aplicacao

Depois de conferir os recursos livres, compile e inicie somente a Comanda:

```bash
npm run build
pm2 start ecosystem.config.js --only comanda
pm2 logs comanda --lines 50 --nostream
curl --fail --silent --output /dev/null http://127.0.0.1:3020/login
```

Se a porta 3020 estiver ocupada, escolha uma porta livre, por exemplo 3021:

```bash
COMANDA_PORT=3021 pm2 start ecosystem.config.js --only comanda
```

O processo escuta apenas em localhost, para receber o acesso por um dominio e
proxy reverso. Configure um virtual host exclusivo no proxy existente apontando
para a porta escolhida. Preserve as configuracoes dos outros sites e valide a
nova configuracao antes de uma recarga do proxy.

Para o dominio `www.mesafy.shop`, o arquivo
`deploy/nginx-mesafy.conf.example` contem um virtual host HTTP exclusivo que
aponta para `127.0.0.1:3020` e serve os uploads da pasta `/var/www/comanda`.
Confirme primeiro que o proxy atual e Nginx e que esse dominio nao esta em outro
virtual host. Instale o arquivo em um caminho novo, valide com `nginx -t` e
somente depois recarregue a configuracao. O exemplo nao instala nem substitui
certificados: configure o HTTPS desse dominio antes de abrir o uso da equipe.

No proxy da Comanda, bloqueie o acesso publico a `/api/seed`: essa rota cria dados
de demonstracao e pode redefinir a credencial do super administrador. Para
imagens enviadas apos o inicio da aplicacao, sirva `/uploads/` a partir da pasta
`public/uploads/` deste projeto, mantendo-a gravavel e persistente.

Depois de confirmar o funcionamento, `pm2 save` salva a lista atual de processos
para o proximo boot; ele nao reinicia as aplicacoes. Confira o servico de
inicializacao ja existente antes de alterar a configuracao de startup do PM2.

## 5. Atualizacoes seguintes

Na pasta exclusiva da Comanda, com o `.env` preservado:

```bash
git pull --ff-only origin main
npm ci --include=dev
npx prisma generate
npm run build
pm2 restart ecosystem.config.js --only comanda --update-env
pm2 logs comanda --lines 50 --nostream
```

Use a mesma `COMANDA_PORT` escolhida no primeiro inicio. Esse fluxo reinicia
somente a Comanda e pode causar uma breve interrupcao nela. Planeje atualizacoes
em uma janela adequada, pois a instalacao e o build na mesma pasta tambem podem
afetar a instancia da Comanda que esta rodando. Preserve `public/uploads` e os
bancos. Mudancas futuras de schema precisam de um plano proprio de migracao.

Referencias: [arquivo de processos do PM2](https://pm2.keymetrics.io/docs/usage/application-declaration/),
[persistencia do PM2](https://pm2.keymetrics.io/docs/usage/startup/),
[self-hosting do Next.js](https://nextjs.org/docs/app/guides/self-hosting) e
[privilegios de roles do PostgreSQL](https://www.postgresql.org/docs/current/sql-createrole.html).

## Importar o cardapio do Espetinho do Jardim

O arquivo `scripts/data/espetinho-do-jardim.json` contem os 48 itens com preco
definido nas fotos: Espetinhos, Porcoes, Refrigerantes, Cervejas, Sucos e Doses.
As marcas agrupadas na mesma linha da foto permanecem no mesmo produto. Os
drinks de preco variavel ficaram para cadastro posterior, conforme solicitado.

Na VPS, dentro da pasta da Comanda, confira a previa para a empresa `0001`:

```bash
node --env-file=.env scripts/import-menu.mjs --company 0001 --stock 10
```

Para cadastrar no banco da empresa:

```bash
node --env-file=.env scripts/import-menu.mjs --company 0001 --stock 10 --apply
```

O importador identifica a empresa no banco mestre, confere a identidade do banco
da empresa e grava em uma unica transacao. Cada produto novo recebe 10 unidades.
Produtos ja existentes sao preservados, inclusive o estoque e o preco atuais;
repetir o comando nao cria outra copia nem repoe unidades ja vendidas. A importacao
nao altera usuarios, mesas, pedidos ou as outras empresas. Basta atualizar o painel
para visualizar os produtos; a importacao nao exige reinicio do PM2 nem novo build.
