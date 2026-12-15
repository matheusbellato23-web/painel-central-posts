# Central de Redação — Painel Central de Posts

Plataforma editorial centralizada para criar matérias em um único painel e distribuir automaticamente para múltiplos portais em **WordPress** (REST API v2) ou **Código Interno** (Next.js / Prisma / Webhook), com o módulo de **Automação Posts** embutido para varredura, importação, envio em lote e Auto-Sync com validade programada.

## Stack

- **Framework**: Next.js 14 (App Router) + TypeScript + Tailwind CSS
- **Banco de Dados**: Prisma ORM + SQLite
- **Editor Visual**: TipTap (alinhamento editorial, legendas, vídeo/embed, colagem de imagens, código HTML)
- **Deploy**: Docker / Coolify com suporte a domínio raiz ou subpath (`NEXT_PUBLIC_BASE_PATH`)

## Execução Local

```bash
cp .env.example .env
npm install
npm run dev
```

Acesse `http://localhost:3000`.

### Credenciais Iniciais (Seed)
Definidas no `.env` (padrão local):
- **Login**: `shirlei` *(ou `shirlei@centralposts.com.br` quando `ADMIN_EMAIL` estiver configurado)*
- **Senha**: `Shirlei@2026`

## Deploy no Coolify

1. Crie uma aplicação a partir deste repositório utilizando o `Dockerfile` da raiz.
2. Configure um **Persistent Volume** montado em `/app/data` (para preservar o banco SQLite `central.db`) e opcionalmente em `/app/public/uploads`.
3. Defina as variáveis de ambiente no Coolify:
   - `DATABASE_URL="file:/app/data/central.db"`
   - `JWT_SECRET="<chave-aleatoria-longa>"`
   - `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_NAME` *(e `ADMIN_EMAIL` opcional)*
   - `NEXT_PUBLIC_BASE_PATH="/portal/admin"` (padrão no `Dockerfile` para `https://webcolabs.com.br/portal/admin`; defina `""` na build variable se for usar domínio raiz)
   - No campo **Domains** do Coolify, informe sempre com `https://` (ex.: `https://webcolabs.com.br/portal/admin`) e **Ports Exposes** = `3000`.
4. Caso use subpath no Traefik/Coolify, o servidor customizado (`server.js`) compatibiliza rotas com ou sem strip-prefix automaticamente.
