# EngiLab — Arquitetura Detalhada

> Este documento complementa o `README.md` com detalhes técnicos sobre decisões, contratos e implementação.

## 1. Monorepo e workspaces

- `apps/api` — Servidor Fastify + TypeScript + **PostgreSQL/Neon em runtime** (`pg`, `apps/api/src/db.ts`; `neon/schema.sql`, aplicado por `scripts/neon-db.mjs`); migrações Supabase entregues como artefacto
- `apps/web` — Aplicação React + Vite + Tailwind v4
- `packages/*` — Bibliotecas partilhadas de domínio:
  - `@engilab/simulation-core` — Tipos e utilidades base (`LabMetadata`, `ParamValues`, `SummaryItem`, `assertValid`, `requireInRange`)
  - `@engilab/electronics` — Simuladores: `lei-ohm-associacoes`, `circuito-rc`, `divisor-wheatstone`, `filtro-rc`
  - `@engilab/informatics` — Simuladores: `portas-logicas`, `subnetting-ipv4`, `ordenacao`, `representacao-inteiros`
  - `@engilab/mechanics` — Simuladores: `plano-inclinado`, `movimento-projectil`, `sistema-massa-mola`, `viga-biapoiada`, `conducao-calor`
  - `@engilab/shared` — Tipos e schemas partilhados (`Role`, `MaterialType`, `MaterialArea`, `Permission`, format helpers)

## 2. Backend (API Fastify)

### 2.1. Pilha

- **Framework**: Fastify 5 (type-projected, low overhead)
- **Base de dados**: PostgreSQL 18 (Neon) via `pg` (`Pool`/`Client`); data layer assíncrono em `apps/api/src/db.ts` (`all`/`get`/`run`/`transaction` com `AsyncLocalStorage`, tradução `?`→`$n`, `BIGINT`→`number`, `citext` para e-mails). Sem SQLite em runtime.
- **Autenticação**: `@fastify/jwt` — JWT de 12h com `{ sub, ver }`; `ver` comparado com `users.token_version` (revogação de sessões); login exige `email_verified_at` preenchido (`403 EMAIL_NOT_VERIFIED`); `exposeResetTokens` em dev
- **E-mail**: `apps/api/src/mailer.ts` — transporte configurável por env (`resend` via HTTP, `smtp` via `nodemailer`, `console`; em `auto` escolhe Resend → SMTP → consola). Todos os envios (confirmação de conta, reposição de palavra-passe, convites) ficam registados em `email_outbox` (sem corpo/token); falhas do fornecedor não quebram a operação. `emailFlows.ts` gera tokens opacos (hash na BD), validades de 24 h (confirmação) e 1 h (reposição).
- **Fotos de perfil**: `@fastify/multipart` (limite 2 MB, 1 ficheiro), validação por assinatura mágica JPG/PNG/WebP em `avatars.ts`, armazenamento em `user_avatars` (`BYTEA`, `mime_type`, `sha256`, `updated_at`) e `users.avatar_url` versionado (`/uploads/avatars/<userId>?v=<timestamp>`); rota pública `GET /uploads/avatars/:userId` com cache imutável e `404` para versões antigas.
- **Validação**: Zod (schemas em `validation.ts`)
- **HTTP**: Respostas padronizadas `{message, details?, code?}`; códigos 400/401/403/404/409/413
- **Static/spa**: `@fastify/static` com `wildcard: false` + fallback SPA em `setNotFoundHandler`
- **Variáveis de ambiente**: `apps/api/src/config.ts` lê `.env.local` (prioridade) e `.env` na raiz; `DATABASE_URL`/`NEON_DATABASE_URL`, `APP_URL`, `MAIL_*`, `EXPOSE_RESET_TOKENS`, `SEED_ON_START`

### 2.2. Rotas principais (resumo)

| Grupo | Endpoints críticos |
|-------|-------------------|
| Auth | `POST /api/auth/register` (só por convite; sem auto-login), `POST /api/auth/verify-email`, `POST /api/auth/resend-confirmation`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/me`, `POST /api/auth/me/photo`, `DELETE /api/auth/me/photo`, `POST /api/auth/change-password` (token novo), `POST /api/auth/change-email` (revoga sessões e exige confirmação), `POST /api/auth/logout-all` (token novo), `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`; público: `GET /uploads/avatars/:userId` |
| Instituições | `GET /api/public/institutions` (activas e licenciadas), `GET /api/institution`, `PATCH /api/institution`, `GET /api/institutions`, `POST /api/institutions`, `PATCH /api/institutions/:id` (licença) |
| Utilizadores | `GET /api/users`, `POST /api/users` (cria convite de docente/director, não conta), `PATCH /api/users/:id` (sem alteração de perfil) |
| Plataforma (superadmin) | `GET /api/platform/users` (filtros `institutionId`, `role`, `q`), `POST /api/platform/users` (conta directa em instituição licenciada), `PATCH /api/platform/users/:id` (nome, e-mail, estado, palavra-passe; perfil/instituição imutáveis) |
| Convites | `GET /api/invitations`, `DELETE /api/invitations/:id`, `POST /api/invitations/:id/resend` |
| Cursos | `GET /api/courses`, `POST /api/courses`, `PATCH /api/courses/:id`, `DELETE /api/courses/:id` |
| Turmas | `GET /api/classes`, `POST /api/classes`, `GET /api/classes/:id`, `PATCH /api/classes/:id`, `DELETE /api/classes/:id`, `POST /api/classes/:id/students`, `DELETE /api/classes/:id/students/:studentId` |
| Actividades | `GET /api/activities`, `GET /api/activities/:id`, `POST /api/activities`, `PATCH /api/activities/:id`, `DELETE /api/activities/:id`, `POST /api/activities/:id/submissions`, `PATCH /api/submissions/:id/grade` |
| Projectos | `GET /api/projects`, `GET /api/projects/:id`, `POST /api/projects`, `PATCH /api/projects/:id`, `DELETE /api/projects/:id` |
| Experiências | `GET /api/experiments`, `POST /api/experiments`, `DELETE /api/experiments/:id` |
| Materiais | `GET /api/materials`, `POST /api/materials`, `PATCH /api/materials/:id`, `DELETE /api/materials/:id` |
| Dashboard | `GET /api/dashboard` |
| Notificações | `GET /api/notifications`, `POST /api/notifications/read-all`, `PATCH /api/notifications/:id/read` |
| Pesquisa | `GET /api/search?q=` |

### 2.3. Segurança

- **Autorização no servidor**: Cada rota usa `requireInstitution(request)` ou `roleGuard(role)` para validar que o utilizador pertence à instituição correcta.
- **Modelo de contas fechado**: não há auto-registo. O director institucional convida docentes/directores (`POST /api/users` → `Invitation`); qualquer professor da instituição (não apenas o titular) pode adicionar/remover estudantes de qualquer turma da instituição (`POST/DELETE /api/classes/:id/students` → inscrição directa se já existir conta, ou convite ligado à turma) e revogar/reenviar convites de estudante; editar/eliminar a turma continua reservado ao titular e ao admin. A conta só é criada em `POST /api/auth/register` com o e-mail convidado; papel, instituição e turma vêm do convite. O perfil é imutável após a criação.
- **Confirmação de e-mail**: contas criadas via `/registo` nascem com `email_verified_at = NULL` e só podem iniciar sessão após `POST /api/auth/verify-email` (token de 24 h, uso único, guardado em hash). `POST /api/auth/resend-confirmation` reenvia a ligação. Contas directas (seed/demo, criação pelo director ou superadmin, instituições) já nascem verificadas.
- **Sessões**: o JWT inclui `ver` (versão do token). Alterar palavra-passe (`change-password` devolve token novo para a sessão actual), alterar e-mail, terminar sessões (`logout-all` devolve token novo), repor palavra-passe (self-service, admin ou superadmin) e suspender a conta incrementam `users.token_version` e revogam os tokens anteriores. Alterar o e-mail obriga a confirmar o novo endereço.
- **Licenças institucionais**: o superadministrador concede/revoga a licença em `institutions` (`license_status`, `licensed_until`, `licensed_at`). O `authenticate` e o login verificam a licença em cada pedido; sem licença activa, a instituição não pode ter contas, convites, registos nem acesso (`403`). A criação de instituição (`POST /api/institutions`) concede automaticamente licença activa (com prazo opcional). O superadministrador é uma conta global (`institution_id` nulo), pelo que as verificações de licença não se lhe aplicam; pode alterar o próprio e-mail em `POST /api/auth/change-email` (com confirmação da palavra-passe actual e confirmação do novo e-mail) e a palavra-passe em `POST /api/auth/change-password`.
- **Fotos de perfil**: endpoints autenticados actuam apenas sobre a própria conta (`account.id`); o ficheiro é identificado pela assinatura real (não pelo nome/MIME), máximo 2 MB, guardado em `user_avatars` na base de dados (sem disco); a substituição gera um URL versionado novo e o URL antigo passa a `404`; remover apaga a linha e limpa `avatar_url`. A rota pública valida a versão (`?v=`), envia `X-Content-Type-Options: nosniff` + cache imutável. `users.avatar_url` é devolvido em `AuthUser`, `/api/users` e nos estudantes da turma.
- **Colaboração entre docentes**: qualquer docente da instituição pode ler turmas e actividades publicadas/encerradas de colegas (sem submissões nem rascunhos); a gestão de actividades, notas e submissões continua restrita ao docente titular/admin.
- **Gestão global do superadministrador**: as rotas `/api/platform/users` usam exclusivamente `superadminOnly` e filtram alvos a contas institucionais (`institution_id IS NOT NULL` e perfil `admin`/`teacher`/`student`), pelo que o superadmin nunca se altera a si próprio por esta via e não toca no perfil nem na instituição de cada conta. A criação directa exige licença activa e revoga convites pendentes do mesmo e-mail; alterações de e-mail/palavra-passe e suspensões ficam auditadas (`platform.user.*`). O isolamento institucional das restantes rotas mantém-se intacto: o superadmin recupera contas, mas cursos, turmas, actividades e submissões continuam a ser geridos dentro de cada instituição.
- **Row Level Security (Supabase)**: Migração `0002_rls.sql` define políticas por instituição/perfil; `0003_licenses_invitations.sql` acrescenta as colunas de licença, a tabela `invitations` com RLS, o trigger `handle_new_user` por convite e o bloqueio total quando a licença não está activa; `0004_fix_rls_returning.sql` reescreve `activities_select`/`projects_select` sem auto-consulta (compatível com `INSERT/UPDATE ... RETURNING`). As 4 migrações foram aplicadas e validadas (59 verificações de RLS/triggers) num PostgreSQL 18.7 real na Neon — base dedicada `engilab_supabase` com camada de compatibilidade Supabase (`scripts/supabase-db.mjs`) — mas não num projecto Supabase Cloud. O esquema operacional da API (`neon/schema.sql`, base `EngiLabdb`) não tem RLS: o isolamento é garantido nas queries da API.
- **Neon (PostgreSQL)**: projecto `EngiLab` (`raspy-sunset-54261633`), branch `production`, base `EngiLabdb`; **17 tabelas** (inclui `user_avatars`, `email_verifications`, `email_outbox`), 40 índices e 30 chaves estrangeiras; **a API usa Postgres em runtime** (`DATABASE_URL`). O esquema é aplicado por migração idempotente/aditiva (`npm run db:neon:migrate`/`db:neon:verify`). Os testes correm em esquemas temporários clonados na Neon. Ver `docs/NEON.md`.
- **Triggers de guarda**: Impedem alteração de `institution_id`, `owner_id`, `author_id`, `user_id`, `student_id`, `activity_id`, `class_id` após criação.
- **Palavras-passe**: Hash scrypt via `apps/api/src/security.ts`; nunca guardadas em texto plano.
- **JWT e e-mail**: JWT de 12 h com versão de sessão; senhas em hash scrypt; tokens de confirmação/reposição opacos guardados apenas em hash; `exposeResetTokens` só verdadeiro fora de produção (devolve `devConfirmationUrl`/`resetToken` em dev/testes). Não há credenciais SMTP/Resend no repositório — configurar por ambiente.

## 3. Frontend (React + Vite + Tailwind v4)

### 3.1. Pilha

- **React 19.3**, **react-router-dom 7.18**, **lucide-react 1.96.0**
- **R3F 9.8 / Drei 10.7 / three 0.188** (scene 3D no simulador massa-mola)
- **Tailwind v4** via `@tailwindcss/vite` (plugin Vite)
- **ESLint**: override `react-refresh/only-export-components` para `src/contexts/*.tsx`; regras `react-hooks` v7 respeitadas
- **Vite 8.4.6** com proxy `/api` e `/uploads` → API porta 3333 em dev
- **Avatar**: componente `components/Avatar.tsx` mostra a foto (`object-cover`, quadrado arredondado) com fallback para as iniciais; usado no Header, Configurações, Administração e lista de estudantes da turma (upload em Configurações via `FormData`)

### 3.2. Rotas (BrowserRouter)

Públicas: `/login`, `/registo`, `/confirmar-email`, `/recuperar-password`, `/redefinir-password`
Protegidas: `/`, `/engenharias`, `/laboratorios`, `/laboratorios/:labId`, `/laboratorios/:labId/simulador`, `/projectos`, `/projectos/:id`, `/turmas`, `/materiais`, `/actividades`, `/actividades/:id`, `/relatorios`, `/administracao`, `/instituicoes`, `/utilizadores` (só superadmin), `/configuracoes`, `/pesquisa`

### 3.3. Hooks principais

- **`useApi`**: estado `{key, data, error}` com `key = tick:path`; `loading` derivado (`state.key !== key`); dados antigos mantidos durante recarga; erro limpo ao mudar de path; `setData` funcional.
- **`AuthProvider`**: contexto de sessão JWT, `login/logout`, `register` (devolve `RegisterResponse` sem iniciar sessão), `logoutAll` (actualiza o token), `updateUser`, `refreshUser`; trata o evento global `engilab:unauthorized` quando a API devolve `401`.
- **`ToastProvider`**: mensagens de sucesso/erro across the app.

### 3.4. Componentes notáveis

- **`Header.tsx`**: fetch inicial de notificações inline no efeito; menus fecham por handlers/click-outside (não por `location.pathname`).
- **`LabCanvas`** (canvas.tsx): redraw em efeito após render + `ResizeObserver` com deps `[height]`.
- **`OscillatorScene3D`**: `dataRef` atualizado em `useEffect`; canvas redraw dependente de state.
- **`Login.tsx`**: mostra apenas três contas demo (Estudante, Professor e Director institucional da UEM); a conta de superadministrador existe na BD mas não é apresentada na página inicial.
- **`Register.tsx`**: sem selecção de instituição; formulário com nome, e-mail convidado, palavra-passe e confirmação. Após criar a conta mostra o ecrã «Confirme o seu e-mail» (sem entrar no dashboard), com o estado do envio (`sent`/`logged`/`failed`) e, em desenvolvimento, o botão para abrir a ligação de confirmação.
- **`ConfirmEmail.tsx`** (`/confirmar-email`): valida o token da query (`POST /api/auth/verify-email`) e em caso de erro permite reenviar a confirmação (`POST /api/auth/resend-confirmation`), com a ligação de desenvolvimento quando exposta.
- **`Login.tsx`**: quando o login devolve `EMAIL_NOT_VERIFIED`, mostra o aviso e o botão «Reenviar e-mail de confirmação»; apresenta mensagens de confirmação de novo e-mail após `change-email` (com ligação de desenvolvimento).
- **`Settings.tsx`**: foto de perfil na base (URL versionado), e-mail de acesso (confirma palavra-passe, termina sessão e envia confirmação para o novo endereço), palavra-passe (actualiza o token da sessão actual) e «Terminar outras sessões».
- **`ClassDetail.tsx`**: formulário «Adicionar estudante» com nome + e-mail e acções de remoção/revogação disponíveis a **qualquer professor** da instituição; editar/eliminar a turma continua restrito ao docente titular e ao admin. **`Classes.tsx`**: docentes vêem todas as turmas da instituição.
- **`Administration.tsx`**: modal «Convidar utilizador» (professor/director, sem palavra-passe), lista de convites pendentes com revogação, perfil só-leitura na edição e estado da licença na tab Instituição.
- **`Institutions.tsx`**: painel do superadmin com estado da licença por instituição, conceder/revogar licença, validade (`licensedUntil`), edição da licença e contador de instituições licenciadas; cada cartão tem o atalho «Utilizadores» que abre `/utilizadores?instituicao=<id>`.
- **`PlatformUsers.tsx`**: página do superadmin (`/utilizadores`) com estatísticas por perfil, pesquisa e filtros por instituição/perfil, tabela com avatar, modais de criação directa e edição (nome, e-mail, estado, nova palavra-passe) e diálogo de suspensão/reactivação; avisa quando a instituição filtrada está suspensa ou sem licença.

## 4. Simuladores (13 labs em 3 áreas)

### Área: Electrónica (4)

| ID | Título | Mode | Difficulty |
|----|--------|------|------------|
| `lei-ohm-associacoes` | Lei de Ohm e Associações de Resistências | 2D | Iniciante |
| `circuito-rc` | Circuito RC: Carga e Descarga do Condensador | 2D | Intermédio |
| `divisor-wheatstone` | Divisor de Tensão e Ponte de Wheatstone | 2D | Intermédio |
| `filtro-rc` | Filtro RC Passa-Baixo em Corrente Alternada | 2D | Avançado |

### Área: Informática (4)

| ID | Título | Mode |
|---- | ------ | ---- |
| `portas-logicas` | Portas Lógicas | — |
| `subnetting-ipv4` | Subnetting IPv4 | — |
| `ordenacao` | Algoritmos de Ordenação | — |
| `representacao-inteiros` | Representação de Inteiros | — |

### Área: Mecânica (5)

| ID | Título | Mode |
|---- | ------ | ---- |
| `plano-inclinado` | Plano Inclinado | — |
| `movimento-projectil` | Movimento Projectil | — |
| `sistema-massa-mola` | Sistema Massa-Mola | 3D (default) |
| `viga-biapoiada` | Viga Biapoiada | — |
| `conducao-calor` | Condução de Calor | 2D |

### 4.1. Motor de simulação

- Todos os simuladores exportam `LabMetadata` (id, area, mode, difficulty, durationMinutes, title, summary, objectives, theory, procedure, formulas, references, parameters)
- Cálculo no cliente (frontend), mas **backend valida `labId` e guarda `parameters/results/summary`** na BD.
- `packages/shared/src/types.ts` define `SimulationRecord` com `labId`, `parameters`, `results`, `summary`, `submittedAt`, `status`.
- `packages/shared/src/index.ts` reexporta todos os tipos e functions úteis.

### 4.2. Integração API ↔ Frontend

- Quando o utilizador abre um simulador, o frontend calcula o resultado usando o modelo matemático do pacote correspondente.
- O resultado é enviado via `POST /api/activities/:id/submissions {content, projectId}` ou guardado num `POST /api/experiments`.
- O backend valida que o `labId` corresponde à instituição do utilizador e persiste os dados.

## 5. Estratégia de isolamento institucional

- **API (PostgreSQL/Neon em runtime)**: queries `requireInstitution(request)` filtram por `account.institutionId` adicionado ao JWT; os testes de isolamento correm em esquemas temporários na Neon.
- **Postgres + RLS (Supabase)**: políticas em todas as 13 tabelas com funções `private.current_institution_id()`, `private.current_user_role()`, etc. O service_role ignora RLS; pedidos com JWT autenticado são sujeitos a todas as políticas. Validado num Postgres real (Neon `engilab_supabase`) com JWT simulado (`request.jwt.claims`); não validado contra Supabase Cloud/PostgREST.
- **Funções auxiliares** no esquema `private` (migração 0002_rls.sql) são `SECURITY DEFINER` com `search_path = ''` para evitar recursão em políticas da tabela `profiles`.

## 6. Migrações e deployment

- Migrações SQL no `supabase/migrations/`:
  - `0001_schema.sql` — esquema relacional completo (artefacto Supabase; o esquema operacional da API é `neon/schema.sql`)
  - `0002_rls.sql` — helpers, RLS, guards, grants
  - `0003_licenses_invitations.sql` — licenças institucionais, tabela `invitations` (RLS + guardas), criação de contas apenas por convite e bloqueio por licença
  - `0004_fix_rls_returning.sql` — políticas `SELECT` de `activities`/`projects` sem auto-consulta (corrige `INSERT/UPDATE ... RETURNING`)
- **Aplicação real**: as 4 migrações foram aplicadas no PostgreSQL 18.7 da Neon, base dedicada `engilab_supabase`, via `scripts/supabase-db.mjs` (`npm run db:supabase:apply` / `db:supabase:verify`): 13 tabelas, 57 políticas, 13 triggers, 25 funções e 59 verificações passaram; instalação limpa também testada. **Limitação**: não foram aplicadas a um projecto Supabase Cloud (sem `SUPABASE_ACCESS_TOKEN`/sessão `supabase login`; projecto existente inactivo e limite de projectos gratuitos). Para Supabase Cloud: `supabase db push` ou colar os 4 ficheiros no SQL Editor.
- A API usa PostgreSQL/Neon em runtime (`DATABASE_URL`; sem SQLite). Build `npm run build:api` compila o TypeScript para `dist/server.js`.

## 7. Variáveis de ambiente relevantes

| Variável | Descrição | Padrão dev |
|---|---|---|
| `PORT` | Porta do servidor API | `3333` |
| `HOST` | Endereço do servidor | `0.0.0.0` |
| `NODE_ENV` | Modo produção/dev | `development` |
| `JWT_SECRET` | Segredo para assinar JWT | `engilab-dev-secret-altere-em-producao` |
| `DATABASE_URL` | Ligação PostgreSQL/Neon (ou `NEON_DATABASE_URL`); obrigatória | fornecida por `.env.local` (`neon init`) |
| `APP_URL` | URL público usado nas ligações dos e-mails | `http://localhost:5173` |
| `WEB_DIST` | Pasta do build frontend | `apps/web/dist` |
| `EXPOSE_RESET_TOKENS` | Expor ligações/tokens de confirmação/reposição na API (só dev/testes) | `true` (false em produção) |
| `SEED_ON_START` | Seed demo no arranque se a base estiver vazia | `true` |
| `CORS_ORIGIN` | Origem permitida CORS | vazio (dev) |
| `MAIL_TRANSPORT` | `auto` \| `resend` \| `smtp` \| `console` | `auto` |
| `MAIL_FROM` | Remetente dos e-mails | `EngiLab <no-reply@engilab.app>` |
| `RESEND_API_KEY` | Chave da API Resend (transporte `resend`) | vazio |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | Servidor SMTP (transporte `smtp`) | vazio / `587` / `false` |
| `SMTP_USER` / `SMTP_PASS` | Credenciais SMTP (opcionais) | vazio |

---

Próximos passos (próximos commits/itens da checklist):

1. ✅ Criar migrações Supabase (`0001_schema.sql`, `0002_rls.sql`, `0003_licenses_invitations.sql`)
2. ✅ Criar `README.md`, `.env.example`, `.gitignore`
3. ✅ Remover dirs vazios `apps/web/src/{data,hooks,services,types}`
4. ✅ Modelo fechado de contas por convite + licenças institucionais (API, UI, migração de esquema, testes)
5. ✅ Criar contas reais via API e executar fluxos académicos completos
6. ✅ Build final + smoke test no browser
7. ✅ Publicação no GitHub (ver README)
8. ✅/⚠️ Supabase: migrações 0001–0004 aplicadas e validadas em PostgreSQL real (Neon `engilab_supabase`, 59 verificações); falta acesso à conta Supabase Cloud (`SUPABASE_ACCESS_TOKEN`/login) para as aplicar num projecto Supabase
