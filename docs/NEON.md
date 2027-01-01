# EngiLab — Neon (PostgreSQL)

> **Estado**: a base de dados PostgreSQL do EngiLab está no projecto Neon `EngiLab` e **a API usa-a em runtime** (data layer assíncrono com `pg`, sem SQLite). O esquema operacional está em `neon/schema.sql` e é aplicado de forma idempotente e aditiva por `scripts/neon-db.mjs`.

## 1. Projecto Neon

| Campo | Valor |
|-------|-------|
| Projecto | `EngiLab` — `raspy-sunset-54261633` |
| Organização | `Tech_Solutions` — `org-odd-rice-39620427` (plano Free) |
| Região | `aws-us-east-2` |
| Versão PostgreSQL | 18.7 |
| Branch | `production` — `br-steep-sunset-boos3frj` |
| Bases de dados | `EngiLabdb` (esquema `public`, operacional da API) e `engilab_supabase` (compatibilidade Supabase: migrações 0001–0004 + RLS validada, sem dados) |
| Consola | <https://console.neon.tech/app/projects/raspy-sunset-54261633/> |

> O projecto `dawn-night-35628362` (`my-neon-project`, `aws-eu-central-1`) existe na mesma organização, mas **não** é o projecto do EngiLab e não foi alterado.

### Ligação e ficheiros gerados

Configuração inicial feita com:

```bash
npx --yes neon@latest init -y --agent opencode \
  --org-id org-odd-rice-39620427 \
  --project-id raspy-sunset-54261633
```

O `neon init` criou/actualizou:

- `.env.local` (na raiz, **ignorado pelo Git**) — credenciais do branch `production`: `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `NEON_BRANCH`, `NEON_BRANCH_ID`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, `NEON_REALTIME_URL`, `NEON_REALTIME_SECRET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `NEON_FUNCTION_HOST_SUFFIX`.
- `.neon` (**ignorado pelo Git**) — `orgId`, `projectId`, `branch`.
- `neon.ts` (versionado) — configuração declarativa `@neon/config/v1` (preview realtime, auth, bucket privado `uploads`). Os serviços declarados **ainda não foram provisionados** (`neon deploy` não foi executado).
- `package.json` / `package-lock.json` — dependências `@neon/config`, `@neon/env` e `pg` (usado pela API e pelos scripts).
- Configuração global do OpenCode (`~/.config/opencode/opencode.jsonc`) — servidor MCP `Neon` e skills `neon`, `neon-postgres`, `neon-auth`, `neon-functions`, `neon-object-storage`, `neon-realtime`, `neon-ai-gateway`.
- Perfil `DEFAULT` da CLI Neon (`~/.config/neon/credentials.json`) — autenticado com a API key da conta Neon do proprietário do projecto (fora do repositório).

> Nunca versionar `.env.local`, `.neon` ou chaves. O `.gitignore` já exclui `.env`, `.env.local`, `.env.*.local` e `.neon`.

## 2. Runtime da API sobre PostgreSQL

- `apps/api/src/db.ts` usa `pg` (`Pool`/`Client`) com helpers assíncronos `all`, `get`, `run` e `transaction` (contexto por `AsyncLocalStorage`). Os placeholders `?` das consultas são traduzidos para `$1, $2, …`; `BIGINT`/`COUNT(*)` são convertidos para `number`; booleanos continuam em `INTEGER` (0/1); notas em `DOUBLE PRECISION`; e-mails em `citext`.
- A API liga a `DATABASE_URL` (ou `NEON_DATABASE_URL`); se a ligação não indicar `sslmode`, o cliente activa SSL para hosts remotos. Sem ligação configurada a API não arranca.
- `migrate()` aplica `SCHEMA_SQL` (idêntico a `neon/schema.sql`, idempotente e aditivo) no início do servidor, salvo quando `buildApp` é chamado nos testes com `skipMigrate: true`.
- Os testes (`apps/api/test/api.test.ts`) correm contra a Neon num **esquema temporário por suite**: criam um esquema-modelo semeado uma vez, clonam-no por `setup()` (via `search_path`) e apagam os esquemas no `after()`. Nunca tocam no esquema `public`.
- `scripts/neon-db.mjs` aplica o esquema e verifica integridade directamente na ligação indicada por `NEON_DATABASE_URL`, `DATABASE_URL_UNPOOLED` ou `DATABASE_URL` (lida de `.env.local`/`.env`); nunca imprime credenciais.

## 3. Esquema e dados

`neon/schema.sql` é o esquema operacional (também embutido em `apps/api/src/db.ts`):

- **17 tabelas**: `institutions`, `courses`, `users`, `user_avatars`, `classes`, `class_enrollments`, `invitations`, `projects`, `experiments`, `materials`, `activities`, `submissions`, `notifications`, `password_resets`, `email_verifications`, `email_outbox`, `audit_logs`.
- **40 índices**, **30 chaves estrangeiras** e as restrições `CHECK` do modelo (perfis, estados, planos, tipos de material, convite de estudante exige turma).
- Índice único parcial `idx_invitations_pending_email` em `invitations(email) WHERE status = 'pending'`.
- **Fotos de perfil na base**: `user_avatars` guarda `user_id` (PK/FK para `users`), `mime_type`, `data BYTEA`, `size_bytes`, `sha256` e `updated_at`; `users.avatar_url` guarda o URL versionado `/uploads/avatars/<userId>?v=<timestamp>`. A rota pública `GET /uploads/avatars/:userId` lê os bytes da base e devolve `404` para versões antigas (o URL muda a cada substituição).
- **Confirmação de e-mail**: `users.email_verified_at` (`NULL` = por confirmar), `users.token_version` (versão das sessões JWT), `email_verifications` (tokens de confirmação com hash, validade de 24 h e uso único) e `email_outbox` (registo dos envios: destinatário, assunto, tipo, fornecedor, estado `sent`/`logged`/`failed` e erro; não guarda o corpo nem o token).
- Os dados da base live (`public`) foram migrados da antiga base SQLite e **actualizados por migração aditiva**: as contas existentes foram marcadas como verificadas (`email_verified_at = created_at`), `token_version` tem valor por omissão `0`, e a foto legada do superadmin foi importada para `user_avatars` (`--import-avatars`). Contagens actuais: 2 instituições licenciadas, 16 utilizadores (1 superadmin global + 10 UEM + 5 ISPT), 5 cursos, 7 turmas, 12 inscrições, 4 convites, 5 projectos, 7 experiências, 10 materiais, 6 actividades, 5 submissões, 21 notificações, 2 pedidos de reposição, 122 registos de auditoria, 1 foto em `user_avatars`, 0 contas por verificar e 1 e-mail registado em `email_outbox` (envio de consola).

> A partir desta versão **a base live é a Neon**; já não existe sincronização a partir de SQLite. A API usa `DATABASE_URL` de `.env.local` em desenvolvimento e a mesma variável em produção.

## 4. Comandos

O script `scripts/neon-db.mjs` lê a ligação de `NEON_DATABASE_URL`, `DATABASE_URL_UNPOOLED` ou `DATABASE_URL` (ambiente, `.env.local` ou `.env`) e nunca imprime credenciais.

```bash
# Aplicar/actualizar o esquema (idempotente e aditivo) e verificar
npm run db:neon:init

# O mesmo que init (migração aditiva, sem apagar dados)
npm run db:neon:migrate

# Apenas verificar tabelas/colunas, contagens, integridade e avisos
npm run db:neon:verify

# Importar fotos legadas de apps/api/data/uploads/avatars para user_avatars
node scripts/neon-db.mjs --import-avatars

# Outras opções
node scripts/neon-db.mjs --help
node scripts/neon-db.mjs migrate --import-avatars
```

O `verify` verifica as 17 tabelas e colunas obrigatórias (incluindo `user_avatars`, `email_verifications`, `email_outbox`, `users.email_verified_at`, `users.token_version`), chaves estrangeiras, convites pendentes duplicados, contas por verificar, e-mails falhados e avatares legados em disco. Termina com código `1` se detectar divergências.

## 5. Testes contra Neon

A suite usa a mesma ligação (`DATABASE_URL_UNPOOLED` se existir, senão `DATABASE_URL` da configuração) e cria um esquema temporário `engilab_test_*` / `engilab_tpl_*` por execução. O schema-modelo é semeado uma vez e clonado por cada teste, o que mantém o isolamento entre testes sem tocar nos dados de `public`. Por isso `npm test` requer ligação à Neon (definida em `.env.local` ou no ambiente) e demora alguns minutos devido à latência.

## 6. Limitações e próximos passos

- **Serviços Neon Auth / Realtime / Object Storage** declarados em `neon.ts` não estão provisionados nem integrados; a autenticação continua a ser JWT própria da API com hashes scrypt e as fotos de perfil são guardadas em `user_avatars` na própria base (não no bucket S3).
- **Sem RLS na base operacional (`EngiLabdb`)**: o isolamento institucional é garantido pelas queries da API (testado na suite). As migrações Supabase (`supabase/migrations/`, 0001–0004) foram aplicadas e validadas numa base separada do mesmo projecto Neon, `engilab_supabase`, com camada de compatibilidade Supabase (`auth.users`, `auth.uid()`, papéis `anon`/`authenticated`/`service_role`, JWT simulado via `request.jwt.claims`): 13 tabelas com RLS, 57 políticas, 13 triggers e 59 verificações (`npm run db:supabase:apply` / `db:supabase:verify`). A base operacional não foi alterada. Não foi aplicado a um projecto Supabase Cloud (sem credenciais).
- **Sem backups/CI-CD** configurados para o projecto Neon; o plano Free permite ramos e restore do lado da Neon.
- **Sem credenciais de e-mail reais** configuradas: com `MAIL_TRANSPORT=auto` e sem `RESEND_API_KEY`/`SMTP_HOST`, os e-mails ficam registados em `email_outbox`/consola e as ligações de confirmação são expostas em `devConfirmationUrl` quando `EXPOSE_RESET_TOKENS=true`. Configure SMTP ou Resend para envio real (ver `.env.example`).
