# EngiLab — Neon (PostgreSQL)

> **Estado**: base de dados PostgreSQL do EngiLab **criada e populada** no projecto Neon `EngiLab` (30/12/2026). A API local continua a usar SQLite (`apps/api/data/engilab.db`); a adaptação do runtime da API para Postgres/Neon é o passo seguinte (ver «Limitações»).

## 1. Projecto Neon

| Campo | Valor |
|-------|-------|
| Projecto | `EngiLab` — `raspy-sunset-54261633` |
| Organização | `Tech_Solutions` — `org-odd-rice-39620427` (plano Free) |
| Região | `aws-us-east-2` |
| Versão PostgreSQL | 18.7 |
| Branch | `production` — `br-steep-sunset-boos3frj` |
| Base de dados | `EngiLabdb` (esquema `public`) |
| Consola | <https://console.neon.tech/app/projects/raspy-sunset-54261633/> |

> O projecto `dawn-night-35628362` (`my-neon-project`, `aws-eu-central-1`) existe na mesma organização, mas **não** é o projecto do EngiLab e não foi alterado. O projecto criado pelo utilizador com o nome «EngiLab» é `raspy-sunset-54261633`.

### Ligação e ficheiros gerados

Configuração feita com:

```bash
npx --yes neon@latest init -y --agent opencode \
  --org-id org-odd-rice-39620427 \
  --project-id raspy-sunset-54261633
```

O `neon init` criou/actualizou:

- `.env.local` (na raiz, **ignorado pelo Git**) — credenciais do branch `production`: `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `NEON_BRANCH`, `NEON_BRANCH_ID`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, `NEON_REALTIME_URL`, `NEON_REALTIME_SECRET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `NEON_FUNCTION_HOST_SUFFIX`.
- `.neon` (**ignorado pelo Git**) — `orgId`, `projectId`, `branch`.
- `neon.ts` (versionado) — configuração declarativa `@neon/config/v1` (preview realtime, auth, bucket privado `uploads`). Os serviços declarados **ainda não foram provisionados** (`neon deploy` não foi executado).
- `package.json` / `package-lock.json` — dependências `@neon/config`, `@neon/env` e `pg`.
- Configuração global do OpenCode (`~/.config/opencode/opencode.jsonc`) — servidor MCP `Neon` e skills `neon`, `neon-postgres`, `neon-auth`, `neon-functions`, `neon-object-storage`, `neon-realtime`, `neon-ai-gateway`.
- Perfil `DEFAULT` da CLI Neon (`~/.config/neon/credentials.json`) — autenticado com a API key da conta `goldenwine07@gmail.com` (fora do repositório).

> Nunca versionar `.env.local`, `.neon` ou chaves. O `.gitignore` já exclui `.env`, `.env.local`, `.env.*.local` e `.neon`.

## 2. Esquema e dados

O esquema está em `neon/schema.sql` e replica em PostgreSQL o modelo operacional da API local (`apps/api/src/db.ts`): mesmos nomes de tabelas/colunas, ids textuais e datas em texto ISO 8601. Diferenças: e-mails em `citext` (equivalente ao `COLLATE NOCASE` do SQLite), booleanos em `INTEGER` (0/1) e notas em `DOUBLE PRECISION`. Inclui `users.avatar_url` (URL da foto de perfil) e um `ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT` para bases criadas antes das fotos de perfil.

- **14 tabelas**: `institutions`, `courses`, `users`, `classes`, `class_enrollments`, `invitations`, `projects`, `experiments`, `materials`, `activities`, `submissions`, `notifications`, `password_resets`, `audit_logs`.
- **35 índices**, **28 chaves estrangeiras** e as restrições `CHECK` do modelo (perfis, estados, planos, tipos de material, convite de estudante exige turma).
- Índice único parcial `idx_invitations_pending_email` em `invitations(email) WHERE status = 'pending'`.
- **213 registos** importados da BD SQLite live (`apps/api/data/engilab.db`), com contagens coincidentes: 2 instituições, 5 cursos, 16 utilizadores, 7 turmas, 12 inscrições, 4 convites, 5 projectos, 7 experiências, 10 materiais, 6 actividades, 5 submissões, 21 notificações, 1 pedido de reposição e 112 registos de auditoria. Última sincronização em 30/12/2026, após a remoção de uma conta de estudante antiga (com a respectiva notificação em cascata), a alteração do e-mail do superadmin (`superadmin@engilab.app` → `goldenwine07@gmail.com`), a adição da coluna `users.avatar_url`, o carregamento da foto de perfil do superadmin na interface e os últimos inícios de sessão registados durante a verificação.
- **Fotos de perfil**: apenas o URL em `users.avatar_url` é replicado na Neon; os ficheiros de imagem ficam no disco local da API (`apps/api/data/uploads/avatars/`). A conta do superadmin tem uma foto WebP alojada localmente e o respectivo URL sincronizado em `users.avatar_url`.
- Hashes scrypt das palavras-passe copiados tal e qual; verificação de login validada para contas de exemplo (superadmin, docente e estudantes).
- Instituições com licença activa sem prazo: `inst-uem` (Universidade Agostinho Neto) e `inst-ispt` (Instituto Superior Politécnico de Katangoji).

> A cópia para Neon é um **retrato** da BD SQLite no momento da sincronização. Alterações posteriores na API local (SQLite) só passam para Neon com `npm run db:neon:sync`.

## 3. Comandos

O script `scripts/neon-db.mjs` lê a ligação de `NEON_DATABASE_URL`, `DATABASE_URL_UNPOOLED` ou `DATABASE_URL` (ambiente, `.env.local` ou `.env`) e nunca imprime credenciais.

```bash
# Aplicar o esquema e importar o SQLite se a base Neon estiver vazia
npm run db:neon:init

# Limpar as tabelas e reimportar tudo da BD SQLite local
npm run db:neon:sync

# Apenas verificar contagens, integridade e estado do modelo
npm run db:neon:verify

# Opções adicionais
node scripts/neon-db.mjs --schema-only
node scripts/neon-db.mjs --sqlite apps/api/data/engilab.db --replace
```

## 4. Limitações e próximos passos

- **A API ainda corre sobre SQLite.** `apps/api/src/db.ts` usa `node:sqlite` (`DatabaseSync`) de forma síncrona em ~198 chamadas; passar a API para Postgres exige tornar as rotas/consultas assíncronas com `pg` (ou `@neondatabase/serverless`), traduzir placeholders `?` para `$n` e rever transacções. O esquema `neon/schema.sql` foi desenhado para minimizar esse trabalho.
- **Serviços Neon Auth / Realtime / Object Storage** declarados em `neon.ts` não estão provisionados nem integrados; a autenticação continua a ser JWT própria da API com hashes scrypt.
- **Sem RLS no esquema Neon**: o isolamento institucional é garantido pelas queries da API (testado na suite); o RLS existe apenas nas migrações Supabase (`supabase/migrations/`), também não aplicadas.
- **Sem backups/CI-CD** configurados para o projecto Neon; o plano Free permite ramos e restore do lado da Neon.
