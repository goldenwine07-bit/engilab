# EngiLab — Laboratório Virtual Multidisciplinar de Engenharia

> **Versão técnica**: 31 de Dezembro de 2026 (dados em Neon/PostgreSQL em runtime + fotos de perfil guardadas na base + confirmação de e-mail + envio real configurável por SMTP/Resend + professores a adicionar estudantes + gestão global de utilizadores pelo superadministrador + migrações Supabase 0001–0004 aplicadas e validadas em PostgreSQL real na Neon)

Plataforma de laboratório virtual multidisciplinar para engenharia, em português (pré-AO90). Abaixo encontrará o estado actual, o modelo de contas e licenças, requisitos, roadmap e instruções para executar a plataforma.

- **GitHub**: <https://github.com/goldenwine07-bit/engilab>
- **Aplicação local (build servido pela API)**: <http://localhost:3333>
- **Aplicação em desenvolvimento (Vite + HMR)**: <http://localhost:5173>

---

## 📦 Arquitectura

- **Monorepo** com `apps/*` + `packages/*`
- **Frontend**: React 19.3 + TypeScript + Vite 8.4.6 + Tailwind v4 + React Router 7.18
- **Backend**: Fastify 5 + TypeScript + PostgreSQL (`pg`) + JWT com versão de sessão + scrypt + upload de fotos de perfil (`@fastify/multipart`) + transporte de e-mail configurável (`nodemailer` SMTP, Resend HTTP ou consola)
- **Base de dados**: **PostgreSQL Neon em runtime** (`neon/schema.sql` / `apps/api/src/db.ts`, projecto `EngiLab`) — fotos de perfil, tokens de confirmação e registo de e-mails incluídos na base; **migrações Supabase 0001–0004 aplicadas e validadas (RLS/triggers) numa base PostgreSQL real dedicada `engilab_supabase` na Neon** (não aplicadas a um projecto Supabase Cloud por falta de credenciais)
- **Simuladores**: 13 labs em 3 áreas (Electrónica 4, Informática 4, Mecânica 5)
- **Renderização**: Canvas 2D + Three.js/R3F/Drei

---

## 🔐 Modelo de contas, convites e licenças

O acesso à plataforma é **fechado e hierárquico**: não existe auto-registo livre nem criação directa de contas.

| Quem | Como obtém conta / acesso | Regra aplicada na API |
|------|---------------------------|------------------------|
| **Superadministrador da plataforma** | Conta global criada no seed / `service_role` (não pertence a nenhuma instituição) | Gere instituições, **licenças** e **todas as contas institucionais** (directores, professores e estudantes), incluindo criação directa e reposição de acessos; não aparece na página inicial |
| **Director institucional** (`role: admin` na API) | É convidado pelo **director institucional** da instituição (`POST /api/users` → `Invitation`) e conclui o registo em `/registo` | Só existe se a instituição tiver **licença activa** |
| **Professor** | É convidado pelo **director institucional** (`POST /api/users` → `Invitation`) e conclui o registo em `/registo` | Só existe se a instituição tiver **licença activa** |
| **Estudante** | É pré-registado por **qualquer professor da instituição** (ou director) ao adicioná-lo a uma turma (`POST /api/classes/:id/students` com nome + e-mail) e conclui o registo em `/registo` | A conta só nasce com o **convite pendente**; é inscrito automaticamente na turma. Qualquer professor pode adicionar/remover estudantes de qualquer turma da instituição; editar/eliminar a turma continua reservado ao titular e ao director |
| **Instituição** | Só tem contas e acesso enquanto o **superadministrador** lhe conceder uma **licença activa** (`license_status = 'active'`, sem prazo ou com `licensed_until` ≥ hoje) | Gate no login, em `authenticate`, no registo, na criação de convites e nas rotas públicas |

Regras transversais:

- **Sem convite não há conta**: `POST /api/auth/register` responde `403` se não existir convite pendente para o e-mail; o perfil (`teacher`/`admin`/`student`), a instituição e a turma vêm exclusivamente do convite. O registo **não inicia sessão**: cria a conta com o e-mail por confirmar e envia uma ligação de confirmação (validade 24 h); o login só é permitido depois de confirmar (`POST /api/auth/verify-email`). Em desenvolvimento (`EXPOSE_RESET_TOKENS=true`) a resposta inclui `devConfirmationUrl` e a página `/registo` mostra a ligação.
- **Confirmação de e-mail e sessões**: contas criadas pelo registo ficam com `email_verified_at = NULL` e o login responde `403` com `code: "EMAIL_NOT_VERIFIED"`; `POST /api/auth/resend-confirmation` reenvia a ligação. Os JWT incluem `ver` (versão de sessão): alterar a palavra-passe, alterar o e-mail, usar «Terminar outras sessões», repor a palavra-passe (self-service, director ou superadmin) ou suspender a conta revoga sessões anteriores. Alterar o e-mail no próprio perfil revoga todas as sessões, marca o novo endereço como por confirmar e envia nova ligação de confirmação. Contas demo/seed e contas criadas directamente por director/superadmin nascem verificadas.
- **Perfil imutável**: `PATCH /api/users/:id` rejeita alteração de `role` (`400`); o director institucional edita apenas nome, estado e palavra-passe.
- **Convites**: `GET /api/invitations` lista os pendentes da instituição; `DELETE /api/invitations/:id` revoga e `POST /api/invitations/:id/resend` reenvia o e-mail (director institucional: todos; professor: convites de estudantes). Ao ser aceite, o convite desaparece da lista e o autor recebe notificação «Convite aceite». Os convites são enviados por e-mail (transporte configurável; em consola ficam registados em `email_outbox`).
- **Licenças**: o superadministrador concede/renova (`PATCH /api/institutions/:id` com `licenseStatus: 'active'`, `licensedUntil` opcional) ou revoga (`inactive`). Revogar bloqueia de imediato login, sessões já emitidas (o `authenticate` verifica a licença em cada pedido), criação de contas/convites e registos por convite. `POST /api/institutions` cria a instituição já com licença activa e a primeira conta de director institucional.
- **Gestão global do superadministrador (recuperação de acessos)**: em **Utilizadores** (`/utilizadores`, API `/api/platform/users`), o superadministrador lista e gere as contas de **todas as instituições** (directores institucionais, professores e estudantes), com filtros por instituição/perfil e pesquisa. Pode **criar contas directamente** (sem convite — ex.: novo director quando a instituição perdeu o acesso), **alterar nome e e-mail**, **repor a palavra-passe** e **suspender/reactivar** contas; todas as acções ficam em `audit_logs` (`platform.user.*`). A criação directa exige que a instituição esteja activa e licenciada e revoga convites pendentes para o mesmo e-mail. O perfil e a instituição de cada conta continuam imutáveis. A administração de cursos, turmas, actividades e materiais permanece dentro de cada instituição.
- **Interface**: `admin` é sempre apresentado como **«Director institucional»**. A página inicial mostra **apenas três contas demo** (Estudante UEM, Professor UEM, Director institucional UEM).
- **Fotos de perfil**: qualquer utilizador autenticado pode carregar, substituir ou remover a sua própria foto em **Configurações** (`/configuracoes`), através de `POST /api/auth/me/photo` (multipart, campo `photo`, JPG/PNG/WebP, máximo 2 MB) e `DELETE /api/auth/me/photo`. O servidor valida a assinatura real do ficheiro (não confia no MIME) e guarda os bytes **na base de dados** (`user_avatars`: `user_id`, `mime_type`, `data BYTEA`, `size_bytes`, `sha256`, `updated_at`), actualizando `users.avatar_url` com um URL versionado `/uploads/avatars/<userId>?v=<timestamp>`; a rota pública lê da base e devolve `404` para versões antigas. A foto aparece na barra superior, em Configurações, na Administração e nas listas de estudantes das turmas, com as iniciais como alternativa.
- **Colaboração entre docentes**: professores vêem todas as turmas da instituição e podem adicionar/remover estudantes e gerir convites de estudante em qualquer turma. Actividades publicadas/encerradas de colegas são visíveis em modo leitura (sem submissões); rascunhos, submissões, avaliações e edição/eliminação da turma continuam restritos ao titular e ao director institucional.
- **E-mail real**: o envio de confirmações, reposição de palavra-passe e convites usa transporte configurável por ambiente (`MAIL_TRANSPORT=auto|resend|smtp|console`): Resend via HTTP (`RESEND_API_KEY`), SMTP via `nodemailer` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`) ou consola (regista em `email_outbox`/consola). Sem credenciais configuradas, `auto` usa consola e regista o envio em `email_outbox` (sem corpo/token); cada envio fica registado na tabela com estado `sent`/`logged`/`failed`, e uma falha do fornecedor não quebra o fluxo.

---

## 🗺️ Roadmap (12 fases)

| Fase | Objectivo |
|------|-----------|
| 1. Fundação e interface | Layout comum, navegação, páginas-base, responsividade |
| 2. Backend e autenticação | API Fastify, perfis, sessão, validação, convites e licenças |
| 3. Modelo institucional | Várias instituições com isolamento (RLS) e licenças |
| 4. Gestão académica | Turmas, estudantes, materiais, actividades, avaliações |
| 5. Motor de simulação | simulation-core, parâmetros, estado, resultados |
| 6. Laboratórios de Electrónica | Circuitos, componentes, instrumentos |
| 7. Laboratórios de Informática | Lógica digital, redes, arquitectura |
| 8. Laboratórios de Mecânica | Forças, movimento, mecanismos |
| 9. Projectos e avaliação | Guardar projectos, relatórios, submissões |
| 10. 3D avançado e analytics | Cenas 3D, gráficos, histórico |
| 11. Piloto institucional | Testar em contexto real |
| 12. Lançamento e escala | Hospedagem, backups, monitorização |

---

## 📁 Estrutura de pastas

```
engilab/
├─ apps/           # Aplicações (api, web)
├─ packages/       # Bibliotecas partilhadas (electronics, informatics, mechanics, shared, simulation-2d, simulation-3d, simulation-core)
├─ supabase/       # Migrações PostgreSQL (0001_schema.sql, 0002_rls.sql, 0003_licenses_invitations.sql, 0004_fix_rls_returning.sql)
├─ neon/           # Esquema PostgreSQL operacional para Neon (schema.sql — 17 tabelas)
├─ scripts/        # dev.mjs, test.mjs, neon-db.mjs (migração/verificação Neon), supabase-db.mjs (migrações Supabase em Postgres real)
├─ neon.ts         # Configuração declarativa @neon/config (serviços Neon; ainda não provisionados)
├─ docs/           # Documentação detalhada (ARQUITECTURA.md, API.md, MODELOS_VALIDACAO.md, ROADMAP_12_FASES.md, SUPABASE.md, NEON.md)
├─ .env.example    # Variáveis de ambiente
├─ .env.local      # Credenciais Neon geradas por `neon init` (IGNORADO pelo Git)
└─ .gitignore      # Padrões de ignore (inclui apps/api/data/, *.db, .env*, .neon, dist/)
```

---

## 🐳 Variáveis de ambiente (`.env.example`)

Copie `.env.example` para `.env` na raiz e ajuste os valores:

```
# Servidor
PORT=3333
HOST=0.0.0.0
NODE_ENV=development

# Segredo JWT (OBRIGATÓRIO alterar em produção)
JWT_SECRET=engilab-dev-secret-altere-em-producao

# URL público da aplicação (usado nas ligações dos e-mails)
APP_URL=http://localhost:5173

# Pasta do build do frontend servido pela API
WEB_DIST=apps/web/dist

# Ligação PostgreSQL/Neon (em dev é fornecida por .env.local via `neon init`)
# DATABASE_URL=postgresql://...        # ou NEON_DATABASE_URL

# Expor ligações/tokens de confirmação e reposição na API (só dev/testes!)
EXPOSE_RESET_TOKENS=true

# Criar demonstração no arranque se a base estiver vazia
SEED_ON_START=true

# Origem CORS (deixar vazio em dev; Vite usa proxy)
CORS_ORIGIN=

# E-mail (auto | resend | smtp | console)
MAIL_TRANSPORT=auto
MAIL_FROM=EngiLab <no-reply@engilab.app>
# RESEND_API_KEY=re_...
# SMTP_HOST=smtp.exemplo.com
# SMTP_PORT=587
# SMTP_SECURE=false
# SMTP_USER=...
# SMTP_PASS=...
```

> **Nota**: Em produção, `EXPOSE_RESET_TOKENS` deve ser `false` e `DATABASE_URL`/`APP_URL`/credenciais de e-mail devem vir do ambiente. Sem `RESEND_API_KEY`/`SMTP_HOST`, o transporte `auto` usa consola: os e-mails não saem, ficam registados em `email_outbox` e as ligações de confirmação são devolvidas em `devConfirmationUrl` (apenas em dev/testes).
>
> O ficheiro `.env.local` (gerado por `neon init`, ignorado pelo Git) contém as credenciais do projecto Neon (`DATABASE_URL`, `DATABASE_URL_UNPOOLED` e outras). A API e os scripts lêem `.env.local` (com prioridade) e `.env`.

---

## 🗄️ Migrações Supabase

Existem quatro migrações em `supabase/migrations/`:

- **0001_schema.sql**: Esquema relacional base (institutions, profiles, courses, classes, class_enrollments, projects, experiments, materials, activities, submissions, notifications, audit_logs; triggers `set_updated_at`, `handle_new_user`).
- **0002_rls.sql**: Funções auxiliares (`current_institution_id`, `current_user_role`, `is_superadmin`, etc.), políticas Row Level Security (RLS) em todas as tabelas e triggers de guarda contra escalada de privilégios.
- **0003_licenses_invitations.sql**: Licenças institucionais (`license_status`, `licensed_until`, `licensed_at`), tabela `invitations` (com índice único parcial em `lower(email)` para convites pendentes e RLS), `handle_new_user` apenas por convite (com verificação de licença), bloqueio por licença em `current_institution_id()` e guardas actualizadas (perfil/email/instituição imutáveis; licença só pelo superadmin).
- **0004_fix_rls_returning.sql**: Correcção real detectada em Postgres: as políticas `SELECT` de `activities` e `projects` auto-consultavam a tabela, fazendo falhar `INSERT/UPDATE ... RETURNING` (usado pelo PostgREST/Supabase) com `42501 new row violates row-level security policy`; passam a avaliar as colunas da própria linha com as mesmas regras.

**Aplicação e validação num projecto real (31/12/2026)**: as 4 migrações foram aplicadas e validadas no **PostgreSQL 18.7 real do projecto Neon `EngiLab`**, numa **base dedicada `engilab_supabase`** (mesmo projecto/branch; a base operacional `EngiLabdb` não foi alterada), com uma camada de compatibilidade Supabase (`auth.users`, `auth.uid()`, `request.jwt.claims`, papéis `anon`/`authenticated`/`service_role`). Resultado: **13 tabelas com RLS, 57 políticas, 13 triggers, 25 funções auxiliares, 4 migrações registadas e 59/59 verificações** (convites/licenças, isolamento UEM vs ISPT, RLS por perfil, guardas, submissões/notas e `RETURNING`). A instalação limpa das 4 migrações também foi testada numa base temporária (removida). A base de compatibilidade fica sem dados de teste (a verificação usa uma transacção revertida).

```bash
npm run db:supabase:apply    # aplica as migrações pendentes em engilab_supabase (Neon)
npm run db:supabase:verify   # valida catálogo + 59 verificações de RLS/triggers (rollback)
```

> **Limitação honesta**: as migrações foram validadas contra PostgreSQL real (Neon) com JWT simulado, mas **ainda não contra um projecto Supabase Cloud** (Auth/PostgREST reais): não há `SUPABASE_ACCESS_TOKEN`/sessão `supabase login` nesta máquina; o projecto Supabase existente está inactivo e a organização atingiu o limite de projectos gratuitos. Quando houver acesso, aplique com `npx --yes supabase@latest login`, `supabase link --project-ref <ref>` e `supabase db push`, ou cole os 4 ficheiros por ordem no SQL Editor. O modelo Supabase também não inclui ainda as funcionalidades mais recentes da API (avatares, confirmação de e-mail, revogação de sessões, colaboração de professores). Ver `docs/SUPABASE.md`. (A base PostgreSQL operacional do EngiLab está na Neon — ver secção seguinte.)

---

## 🗄️ Base de dados Neon (PostgreSQL)

A base de dados do EngiLab foi criada no projecto Neon **`EngiLab`** (`raspy-sunset-54261633`, organização `org-odd-rice-39620427` / `Tech_Solutions`, região `aws-us-east-2`, PostgreSQL 18.7):

- **Branch**: `production` (`br-steep-sunset-boos3frj`) · **Bases**: `EngiLabdb` (esquema `public`, operacional da API) e `engilab_supabase` (compatibilidade Supabase: 4 migrações + RLS validada, 0 dados de teste).
- **Consola**: <https://console.neon.tech/app/projects/raspy-sunset-54261633/>
- **Esquema**: `neon/schema.sql` — **17 tabelas** (`institutions`, `courses`, `users`, `user_avatars`, `classes`, `class_enrollments`, `invitations`, `projects`, `experiments`, `materials`, `activities`, `submissions`, `notifications`, `password_resets`, `email_verifications`, `email_outbox`, `audit_logs`), com **40 índices**, **30 chaves estrangeiras**, e-mails em `citext` e índice único parcial dos convites pendentes.
- **Runtime**: **a API usa PostgreSQL/Neon em runtime** (`pg`); já não existe SQLite. `apps/api/src/db.ts` aplica migrações idempotentes/aditivas no arranque; a API lê `DATABASE_URL` (de `.env.local` em dev).
- **Dados**: base migrada da antiga BD SQLite e actualizada por migração aditiva (contas existentes marcadas como verificadas, `token_version=0`, foto legada do superadmin importada para `user_avatars`). Contagens actuais: 2 instituições licenciadas, 16 utilizadores, 5 cursos, 7 turmas, 12 inscrições, 4 convites, 5 projectos, 7 experiências, 10 materiais, 6 actividades, 5 submissões, 21 notificações, 2 pedidos de reposição, 122 registos de auditoria, 1 foto na base (`user_avatars`), 0 contas por verificar, 1 e-mail registado em `email_outbox` (envio de consola).
- **Fotos de perfil**: guardadas em `user_avatars` (BYTEA) e servidas por `/uploads/avatars/<userId>?v=<timestamp>`; o URL antigo devolve `404`. Sem ficheiros em disco.
- **Ligação**: `neon init -y --agent opencode --org-id org-odd-rice-39620427 --project-id raspy-sunset-54261633`; credenciais apenas em `.env.local` / `.neon` (ignorados pelo Git); CLI autenticada na conta Neon do proprietário do projecto; skills e MCP Neon instalados no OpenCode.

```bash
npm run db:neon:init     # aplicar/actualizar o esquema (idempotente e aditivo) e verificar
npm run db:neon:migrate  # o mesmo, sem importar fotos legadas
npm run db:neon:verify   # verificar tabelas/colunas, contagens, integridade e avisos
node scripts/neon-db.mjs migrate --import-avatars  # importar fotos legadas do disco (se existirem)
npm run db:supabase:apply   # aplicar migrações Supabase (0001–0004) em engilab_supabase
npm run db:supabase:verify  # validar RLS/triggers da base de compatibilidade (59 verificações)
```

> **Estado**: a base Neon é a base operacional da API. Os serviços declarados em `neon.ts` (auth, realtime, bucket `uploads`) continuam **não provisionados**; a autenticação é JWT próprio com scrypt e as fotos ficam em `user_avatars`. Detalhes em `docs/NEON.md`.

---

## 🔐 Autenticação e APIs principais

### Endpoints críticos

| Método | Endpoint | Descrição |
|--------|----------|-----------|
| `POST` | `/api/auth/register` | Registo **apenas com convite pendente** para o e-mail; cria conta por confirmar e envia e-mail (sem auto-login); devolve `RegisterResponse` (`devConfirmationUrl` em dev) |
| `POST` | `/api/auth/verify-email` | Confirmar e-mail com token (24 h, uso único) |
| `POST` | `/api/auth/resend-confirmation` | Reenviar ligação de confirmação (resposta genérica; `devConfirmationUrl` em dev) |
| `POST` | `/api/auth/login` | Login (retorna JWT; `401` credenciais inválidas; `403` conta/instituição suspensa, **sem licença activa** ou e-mail por confirmar com `code: EMAIL_NOT_VERIFIED`; superadmin global isento de licença) |
| `GET` | `/api/auth/me` | Perfil do utilizador autenticado (inclui `avatarUrl`) |
| `PATCH` | `/api/auth/me` | Actualizar nome |
| `POST` | `/api/auth/me/photo` | Carregar/substituir foto de perfil na base (multipart, campo `photo`, JPG/PNG/WebP até 2 MB); devolve `{user}` com URL versionado |
| `DELETE` | `/api/auth/me/photo` | Remover foto de perfil da base; devolve `{user}` (`avatarUrl: null`) |
| `GET` | `/uploads/avatars/:userId` | Servir a foto guardada na base (público, cache imutável; `404` sem foto ou versão antiga) |
| `POST` | `/api/auth/change-password` | Alterar palavra-passe; revoga outras sessões e devolve `{message, token}` novo |
| `POST` | `/api/auth/change-email` | Alterar o próprio e-mail (exige palavra-passe actual); revoga sessões, exige confirmar o novo e-mail; devolve `ChangeEmailResponse` |
| `POST` | `/api/auth/logout-all` | Terminar as outras sessões; devolve `{message, token}` novo |
| `POST` | `/api/auth/forgot-password` | Solicitar reposição (e-mail real/consola; `resetToken` em dev) |
| `POST` | `/api/auth/reset-password` | Repor palavra-passe (revoga todas as sessões) |
| `GET` | `/api/dashboard` | Dados do dashboard (contagens reais) |
| `GET` | `/api/activities` | Listar actividades (filtros por status/q/classId) |
| `POST` | `/api/activities/:id/submissions` | Submeter actividade (estudante) |
| `PATCH` | `/api/submissions/:id/grade` | Avaliar devolução (professor/director) |
| `GET` | `/api/projects` | Listar projectos |
| `POST` | `/api/experiments` | Criar experiência de simulador |
| `GET` | `/api/materials` | Listar materiais |
| `GET` | `/api/public/institutions` | Instituições activas **e licenciadas** (público) |
| `GET` | `/api/institutions` | Listar instituições com licença e contagens (superadmin) |
| `POST` | `/api/institutions` | Criar instituição com licença activa (prazo opcional) + director institucional (superadmin) |
| `PATCH` | `/api/institutions/:id` | Gerir plano/estado/**licença** (`licenseStatus`, `licensedUntil`) (superadmin) |
| `GET` | `/api/platform/users` | Listar contas de todas as instituições (filtros `institutionId`, `role`, `q`) (superadmin) |
| `POST` | `/api/platform/users` | Criar conta directamente numa instituição (`admin`/`teacher`/`student`), sem convite (superadmin) |
| `PATCH` | `/api/platform/users/:id` | Gerir nome/e-mail/estado/palavra-passe de qualquer conta institucional (superadmin) |
| `GET` | `/api/institution` | Instituição do utilizador (inclui `licenseStatus`, `licensedUntil`, `licenseActive`) |
| `PATCH` | `/api/institution` | Director institucional altera apenas o nome da instituição |
| `POST` | `/api/users` | Director institucional **convida** professor/director (`Invitation`, não cria conta) |
| `GET` | `/api/invitations` | Convites pendentes da instituição (director institucional) |
| `DELETE` | `/api/invitations/:id` | Revogar convite (director institucional: todos; professor: convites de estudantes) |
| `POST` | `/api/invitations/:id/resend` | Reenviar e-mail de convite pendente |
| `GET` | `/api/search` | Pesquisa global |
| `GET` | `/api/reports/overview` | Visão geral de relatórios |
| `GET` | `/api/labs` | Catálogo de laboratórios |

> **Contratos principais**:
> - `GET /api/auth/me` → `{user}` (com `avatarUrl: string | null`)
> - `PATCH /api/auth/me {name}` → `{user}`
> - `POST /api/auth/me/photo` (multipart/form-data, campo `photo`) → `{user}`; `400` sem ficheiro, ficheiro vazio ou formato inválido (assinatura JPG/PNG/WebP); `413` acima de 2 MB
> - `DELETE /api/auth/me/photo` → `{ user }` com `avatarUrl: null` (idempotente; remove a linha de `user_avatars`)
> - `POST /api/auth/register {name,email,password}` → `201 RegisterResponse` `{ message, email, requiresEmailVerification: true, emailDelivery: { provider, status }, devConfirmationUrl? }`; `403` sem convite pendente ou sem licença; `409` e-mail já registado; o login fica bloqueado (`403 EMAIL_NOT_VERIFIED`) até `POST /api/auth/verify-email {token}`
> - `POST /api/auth/change-password {currentPassword,newPassword}` → `{ message, token }` (token novo; outras sessões revogadas)
> - `POST /api/auth/change-email {newEmail,currentPassword}` → `ChangeEmailResponse` `{ message, email, requiresEmailVerification: true, emailDelivery, devConfirmationUrl? }`; `400` palavra-passe incorrecta, e-mail inválido ou igual ao actual; `409` e-mail já registado; revoga todas as sessões e o login com o novo e-mail exige confirmação
> - `POST /api/auth/logout-all` → `{ message, token }` (token novo; outras sessões revogadas)
> - `POST /api/users {name,email,role:'teacher'|'admin'}` (director institucional) → 201 `Invitation`; `400` para `student`/`superadmin`; `409` e-mail já existente ou convite pendente
> - `PATCH /api/users/:id {name?,status?,password?}` (director institucional) → `UserRow`; mudar `role` → `400`
> - `GET /api/platform/users?institutionId=&role=&q=` (superadmin) → `PlatformUser[]` (todas as contas institucionais, sem o superadmin)
> - `POST /api/platform/users {institutionId,role,name,email,password}` (superadmin) → 201 `PlatformUser` (conta directa; exige licença activa; revoga convite pendente do mesmo e-mail; `409` e-mail existente; `404` instituição inexistente)
> - `PATCH /api/platform/users/:id {name?,email?,status?,password?}` (superadmin) → `PlatformUser`; `role`/instituição imutáveis; e-mail duplicado → `409`; `404` para o superadmin ou conta inexistente
> - `PATCH /api/institutions/:id` (superadmin) gere nome, plano, estado e licença (`licenseStatus`, `licensedUntil`); `POST /api/institutions` cria instituição + primeiro director
> - `GET /api/classes/:id` → `ClassDetail` com `students` e `invitations` (pendentes)
> - `POST /api/classes/:id/students {email, name?}` (qualquer professor da instituição ou director) → `{students, invitations}`; e-mail existente é inscrito; inexistente com `name` gera convite de estudante e envia e-mail
> - `DELETE /api/classes/:id/students/:studentId` (qualquer professor da instituição ou director) → `{students, invitations}`
> - `GET /api/invitations` → `Invitation[]` (pendentes); `DELETE /api/invitations/:id` → `{message}`; `POST /api/invitations/:id/resend` → `{message}`
> - `GET /api/dashboard` → contagens reais da BD

Contratos completos em `docs/API.md`.

---

## 👥 Contas de demonstração

### Página inicial (3 contas demo)

A página de login (`/login`) apresenta **apenas três botões de conta demo** — todos da UEM, com palavra-passe `EngiLab#2026`:

| Botão | E-mail | Papel |
|-------|--------|-------|
| **Estudante** · UEM | `estudante@uem.ac.mz` | estudante |
| **Professor** · UEM | `docente@uem.ac.mz` | professor |
| **Director institucional** · UEM | `admin@uem.ac.mz` | director institucional (`role: admin`) |

> O superadministrador (`superadmin@engilab.app` no seed, palavra-passe `EngiLab#2026`; na BD live o e-mail e a palavra-passe de acesso são privados e não são documentados neste repositório) e as restantes contas do seed existem na base de dados mas **não são apresentados na página inicial**; podem ser usados escrevendo o e-mail manualmente. A conta de superadministrador é **global** (não pertence a nenhuma instituição) e por isso **não depende de nenhuma licença institucional**: entra mesmo que todas as instituições estejam sem licença. O e-mail do superadministrador nunca é devolvido pela API a outros utilizadores nem registado na auditoria.
>
> **Nota sobre a BD live**: o hash da palavra-passe e o e-mail de acesso do superadmin foram alterados em 29 e 30/12/2026 via `POST /api/auth/change-password` e `POST /api/auth/change-email`; por privacidade, o e-mail actual não é documentado aqui nem guardado em `audit_logs`. `EngiLab#2026` e `superadmin@engilab.app` continuam a ser os dados do seed para bases novas; a base Neon preserva as credenciais privadas actuais.
>
> **Como entrar como superadministrador e trocar os dados de acesso**: na BD live, em `/login`, escreva o e-mail privado do superadministrador (definido na base de dados, não documentado) e a palavra-passe actual (numa base nova criada pelo seed: `superadmin@engilab.app` / `EngiLab#2026`) → «Entrar na plataforma». Depois abra **Configurações** (`/configuracoes`), onde estão disponíveis para qualquer conta:
> - **«Foto de perfil»** — carregar, alterar ou remover a foto (JPG/PNG/WebP até 2 MB); a imagem fica guardada na base de dados (`user_avatars`) e é servida por URL versionado.
> - **«E-mail de acesso»** — indique o novo e-mail e a palavra-passe actual → «Alterar e-mail». A alteração revoga todas as sessões, envia uma ligação de confirmação para o novo endereço e só depois de confirmar é possível iniciar sessão com ele; sem e-mail real configurado, a ligação de desenvolvimento é mostrada no ecrã de início de sessão.
> - **«Palavra-passe»** — palavra-passe actual, nova palavra-passe e confirmação → «Alterar palavra-passe» (termina as outras sessões e mantém a actual).
> - **«Sessões activas»** — «Terminar outras sessões» encerra a conta nos restantes dispositivos.
>
> O superadministrador pode assim passar a usar o seu próprio e-mail e a sua própria palavra-passe sem intervenção técnica.
>
> **Gestão global de utilizadores (30/12/2026)**: no menu **Utilizadores** (`/utilizadores`) o superadministrador vê e gere todas as contas institucionais (directores institucionais, professores e estudantes) de todas as instituições: pesquisa e filtros por instituição/perfil, criação directa de contas, alteração de nome/e-mail, reposição de palavra-passe e suspensão/reactivação. É a via de recuperação quando uma instituição perde o acesso (ex.: esquecimento da palavra-passe do director, e-mail inacessível ou ausência de director activo). Cada cartão em **Instituições** tem também um atalho «Utilizadores» que abre a lista já filtrada por essa instituição.

### Contas do seed (10) — palavra-passe `EngiLab#2026`

| E-mail | Papel | Instituição |
|--------|-------|-------------|
| superadmin@engilab.app | superadmin | — (plataforma) — na BD live o e-mail é privado e não é documentado |
| admin@uem.ac.mz | director institucional | Universidade Agostinho Neto (inst-uem) |
| docente@uem.ac.mz | professor | Universidade Agostinho Neto (inst-uem) |
| docente2@uem.ac.mz | professor | Universidade Agostinho Neto (inst-uem) |
| estudante@uem.ac.mz | estudante | Universidade Agostinho Neto (inst-uem) |
| dina@uem.ac.mz | estudante | Universidade Agostinho Neto (inst-uem) |
| eduardo@uem.ac.mz | estudante | Universidade Agostinho Neto (inst-uem) |
| admin@ispt.ac.mz | director institucional | Instituto Superior Politécnico de Katangoji (inst-ispt) |
| docente@ispt.ac.mz | professora | Instituto Superior Politécnico de Katangoji (inst-ispt) |
| estudante@ispt.ac.mz | estudante | Instituto Superior Politécnico de Katangoji (inst-ispt) |

> Os nomes das instituições no seed foram alinhados com os da BD live (`Universidade Agostinho Neto` e `Instituto Superior Politécnico de Katangoji`), renomeados pelo superadmin através da interface em 29/12/2026. Ambas as instituições têm **licença activa sem prazo**.

### Contas reais criadas pelos fluxos (não seed)

Estas contas **não** vieram do seed; foram criadas através dos fluxos reais da aplicação ao longo de 29/12/2026:

| Nome | E-mail | Palavra-passe | Papel | Instituição | Como foi criada |
|------|--------|---------------|-------|-------------|-----------------|
| Amélia Nhantumbo | `amelia.nhantumbo@uem.ac.mz` | `EngiLab#Uem2026` | estudante | UEM | Registo público (modelo anterior ao convite obrigatório; hoje equivalente a convite de estudante) |
| Bruno Matsinhe | `bruno.matsinhe@ispt.ac.mz` | `EngiLab#Ispt2026` | estudante | ISPT | Registo público (modelo anterior ao convite obrigatório) |
| Nelson Cossa | `nelson.cossa@uem.ac.mz` | `EngiLab#Docente2026` | professor | UEM | Criado pelo director institucional UEM (`POST /api/users`, modelo anterior; hoje gera convite) |
| Sónia Guambe | `sonia.guambe@ispt.ac.mz` | `EngiLab#Docente2026` | professora | ISPT | Criada pelo director institucional ISPT (modelo anterior; hoje gera convite) |
| **Hélder Manjate** | `helder.manjate@uem.ac.mz` | `EngiLab#Uem2026` | professor | UEM | **Modelo novo**: convite do director institucional UEM (`POST /api/users` → `Invitation`) + registo em `/registo` (08:11) |
| **Rita Chissano** | `rita.chissano@uem.ac.mz` | `EngiLab#Uem2026` | estudante | UEM | **Modelo novo**: pré-registo pelo professor titular na turma (`POST /api/classes/:id/students` com nome + e-mail) + registo em `/registo`; inscrição automática na turma (08:11) |

### Estado actual da BD live (Neon/PostgreSQL, 31/12/2026 — `npm run db:neon:verify`)

| Tabela | Total | Notas |
|--------|-------|-------|
| institutions | 2 | inst-uem, inst-ispt — ambas com licença activa sem prazo |
| users | 16 | 10 seed + 6 criadas por fluxos (1 superadmin + 10 UEM + 5 ISPT); todas verificadas (`email_verified_at` preenchido); o superadmin tem foto de perfil WebP |
| user_avatars | 1 | foto do superadmin guardada na base (`BYTEA`), importada do disco legado |
| courses | 5 | 4 UEM + 1 ISPT (inclui `LIE` criado pelo director institucional UEM) |
| classes | 7 | 5 UEM + 2 ISPT (inclui a turma criada no fluxo ponta-a-ponta) |
| class_enrollments | 12 | 8 seed + 4 criadas nos fluxos reais |
| activities | 6 | 4 seed + 1 UEM + 1 ISPT criadas nos fluxos reais |
| submissions | 5 | 3 seed + 2 submetidas por Amélia e Bruno |
| projects | 5 | 3 seed + 2 partilhados (UEM e ISPT) |
| experiments | 7 | 6 criadas via API + 1 guardada pelo simulador na interface web |
| materials | 10 | 8 seed + 1 UEM + 1 ISPT criados nos fluxos reais |
| notifications | 21 | inclui boas-vindas, «Convite aceite» (Hélder, Rita) e «Actividade avaliada» |
| audit_logs | 122 | inclui eventos de licença, convites, registos, logins, alteração de palavra-passe/e-mail, carregamento da foto de perfil e migração/verificações |
| invitations | 4 | 2 aceites (Hélder Manjate, Rita Chissano) + 2 revogadas em testes da UI; 0 pendentes |
| password_resets | 2 | pedido antigo (expirado) + pedido de teste do fluxo de recuperação |
| email_verifications | 0 | sem confirmações pendentes na base live |
| email_outbox | 1 | envio de consola registado no teste do fluxo de recuperação (`password_reset`, `logged`) |

#### Dados e fluxos validados ao vivo (29–31/12/2026)

- **Runtime Neon (31/12/2026)**: a API foi convertida para PostgreSQL/Neon (`pg`, helpers assíncronos, transacções com `AsyncLocalStorage`, placeholders `?`→`$n`, `citext`, `BIGINT`→`number`). O esquema live foi migrado de forma aditiva (17 tabelas, 40 índices, 30 FKs) e o smoke test contra a Neon validou login, dashboard, convite → registo → confirmação → login, relatórios e `email_outbox`. A suite completa corre em esquemas temporários na Neon.
- **Confirmação de e-mail e sessões (31/12/2026)**: validadas na suite — registo cria conta por confirmar sem sessão, login bloqueado com `403 EMAIL_NOT_VERIFIED`, `verify-email` activa a conta, `resend-confirmation` emite nova ligação, `change-password` devolve token novo e revoga os restantes, `logout-all` idem, `change-email` revoga todas as sessões e envia confirmação para o novo endereço (incluindo superadmin), suspensão revoga sessões. Todos os envios ficam em `email_outbox` com estado `logged` no transporte consola; não há credenciais SMTP/Resend configuradas.
- **Fotos de perfil na base (31/12/2026)**: `POST/DELETE /api/auth/me/photo` validados na suite — upload JPG/PNG/WebP por assinatura, limite 2 MB → `413`, armazenamento em `user_avatars` (`BYTEA`, MIME, tamanho, SHA-256, `updated_at`), URL versionado `/uploads/avatars/<userId>?v=<timestamp>`, `404` para a versão antiga após substituição, remoção e visibilidade em `/api/users` e na turma. A foto do superadmin foi importada do disco legado para `user_avatars` (`--import-avatars`); não restam avatares legados.
- **Professores colaboradores (31/12/2026)**: validado na suite que qualquer professor da instituição consulta turmas de colegas, adiciona/remove estudantes e gere convites de estudante em turmas alheias; editar/eliminar a turma e gerir actividades/submissões/notas continua restrito ao titular/admin; actividades publicadas de colegas são legíveis em modo leitura sem submissões e rascunhos continuam `403`.
- **Gestão global de utilizadores pelo superadmin (30/12/2026)**: validada na suite (`GET/POST/PATCH /api/platform/users`): lista contas de UEM e ISPT sem o superadmin, filtros por instituição/perfil/pesquisa, criação directa de director/professor/estudante com login imediato (conta verificada), reposição de palavra-passe e alteração de e-mail (o login antigo deixa de funcionar; sessões revogadas), suspensão com invalidação imediata de sessões e reactivação, conflitos `409`, perfis/instituições imutáveis e bloqueio `403` enquanto a instituição não tem licença activa. Administradores, professores e estudantes continuam sem acesso a `/api/platform/*` (`403`).
- **Modelo de convites ponta-a-ponta (UEM)**:
  - Director institucional UEM convidou **Hélder Manjate** (professor) → `Invitation` `pending` visível em `/api/invitations` e na Administração; antes do registo o login devolvia `401` e a conta não existia.
  - Hélder concluiu `/registo` com o e-mail convidado → conta `teacher` na UEM (no modelo actual a conta fica por confirmar até abrir a ligação de confirmação; a conta seed/live já está verificada), convite aceite (desaparece dos pendentes), notificação «Convite aceite» para o director.
  - Hélder (professor titular) criou a turma **«Turma de Ensaio Ponta-a-Ponta»** no curso `LEI` e adicionou **Rita Chissano** (nome + e-mail, ainda sem conta) → convite de estudante pendente na turma («Aguarda registo»).
  - Rita concluiu `/registo` → conta `student` inscrita automaticamente na turma; convite desaparece; a turma passou a mostrar 1 aluna e 0 convites.
  - Hélder adicionou também `estudante@uem.ac.mz` (conta existente) por e-mail → inscrição directa na turma (2 estudantes).
  - Registo sem convite → `403`; convite duplicado → `409`; `PATCH` de `role` → `400`; estudante a tentar adicionar aluno → `403`.
- **Licenças**:
  - Superadmin revogou a licença da UEM na UI (`/instituicoes`) → cartão «Sem licença», contador «Instituições licenciadas» reduziu para 1 e apareceu «Conceder licença».
  - Com a licença revogada: login UEM → `403`; tokens UEM existentes em `/api/auth/me` e `/api/classes` → `403`; `POST /api/users` → `403`; registo por convite pendente → `403`; `/api/public/institutions` deixou de listar a UEM; ISPT continuou a funcionar normalmente.
  - Superadmin concedeu novamente a licença (`active`, sem prazo) → tudo reactivado e o convite pendente pôde ser aceite.
  - `licensedUntil` no passado ou formato inválido → `400`; data de hoje → activo; director institucional não altera licença (campos ignorados em `/api/institution`, `403` em `/api/institutions/:id`).
- **Interface validada no browser** (`http://127.0.0.1:5174` na altura; actualmente Vite em `http://localhost:5173`, 0 erros de consola):
  - Login com apenas 3 contas demo; `/registo` com nome + e-mail convidado + palavra-passe (erro claro sem convite).
  - Turma: adicionar estudante, bloco «Convites pendentes (1)» com «Aguarda registo», revogação com confirmação e toast.
  - Administração: modal «Convidar utilizador» (Professor / Director institucional), lista «Convites pendentes» com revogação, contagem de utilizadores sem contar convites, tab Instituição com «Licença: Activa (sem prazo)».
  - Superadmin `/instituicoes`: cartões com licença, «Revogar/Conceder licença», modal «Nova instituição» com «Licença válida até» opcional, modal «Editar instituição e licença», estatísticas de licenciamento.
- **Contagens reais nos dashboards após os fluxos**:
  - Amélia: 13 laboratórios, 1 turma inscrita, 1 projecto, 2 experiências, 0 actividades pendentes, média 17,5.
  - Bruno: 13 laboratórios, 1 turma inscrita, 1 projecto, 1 experiência, 0 actividades pendentes, média 18,2.
  - Hélder: 1 turma, 2 estudantes, 0 actividades publicadas, 0 submissões por avaliar, 2 projectos partilhados.
  - Rita: 13 laboratórios, 1 turma inscrita, 0 projectos, 0 experiências, 0 actividades pendentes, sem avaliações.
  - Director institucional UEM: 10 utilizadores, 5 turmas, 3 projectos, 5 experiências, 1 submissão por avaliar.
  - Director institucional ISPT: 6 utilizadores, 2 turmas, 2 projectos, 2 experiências, 1 submissão por avaliar.
  - Superadmin: 2 instituições, 17 contas activas, 7 turmas, 5 projectos, 7 experiências.
- **Isolamento e autorização verificados** (todos barrados pela API):
  - Bruno (ISPT) → actividade/turma/projecto da UEM: `404`; submissão em actividade da UEM: `404`.
  - Docente UEM → turma/actividade do ISPT: `404`; avaliação de submissão do ISPT: `404`.
  - Director UEM → alterar docente do ISPT: `404`; inscrever estudante do ISPT na sua turma: `404`.
  - Estudante UEM → criar actividade: `403`; avaliar a própria submissão: `403`.
  - Professor UEM → listar utilizadores/instituições/convites: `403`; consultar turma de outro docente da mesma instituição: `200` (só leitura); editar/eliminar essa turma, criar actividades nela ou ver rascunhos/submissões: `403`.
  - Instituição sem licença → login, sessões existentes, convites, registos e criação de contas: `403`.

---

## ▶️ Como executar

### 1. Variáveis de ambiente

Copie `.env.example` → `.env` e ajuste se necessário. Em desenvolvimento, os valores por defeito funcionam.

### 2. Instalar dependências

```bash
npm install
```

### 3. Base de dados PostgreSQL/Neon

A API usa **PostgreSQL/Neon em runtime** (`DATABASE_URL`, fornecida por `.env.local` em desenvolvimento) e já não usa SQLite. No arranque, `migrate()` aplica `neon/schema.sql` de forma idempotente e aditiva (tabelas novas `user_avatars`, `email_verifications`, `email_outbox`, colunas `email_verified_at`/`token_version`, etc.). Com `SEED_ON_START=true` e a base vazia, o seed cria as 2 instituições licenciadas, as 10 contas seed (todas verificadas) e os dados de demonstração. Para preparar/verificar a base:

```bash
npm run db:neon:migrate  # aplicar/actualizar esquema (aditivo, sem apagar dados)
npm run db:neon:verify   # contagens, integridade, avisos (avatares legados, e-mails falhados)
```

> A base live é o projecto Neon `EngiLab` (`raspy-sunset-54261633`, branch `production`, base `EngiLabdb`) — ver secção «Base de dados Neon» e `docs/NEON.md`. As credenciais ficam apenas em `.env.local`/`.neon` (ignorados pelo Git).

### 4. Build do frontend

```bash
npm run build:web
```

Isso gera `apps/web/dist/` (usado pela API via `@fastify/static`). `npm run build` compila também pacotes e API (`apps/api/dist`).

### 5. Iniciar servidores

**Modo desenvolvimento (API + Vite em conjunto)**:
```bash
npm run dev
# LANÇA: API via tsx watch (http://localhost:3333) + Vite dev (porta 5173 por omissão; usa 5174 se 5173 estiver ocupada)
```

**Ou em dois terminais separados**:

**Terminal A — API (Fastify)**:
```bash
npm run dev:api
# API em http://localhost:3333 (tsx watch; recarrega ao editar apps/api/src)
```

**Terminal B — Frontend (Vite dev)**:
```bash
npm run dev:web
# → http://localhost:5173 (proxy /api e /uploads → http://localhost:3333 definido em apps/web/vite.config.ts)
```

> **Nota**: O `vite.config.ts` define `server.port: 5173` e o proxy `/api` → `http://localhost:3333`. Se a porta 5173 estiver ocupada, o Vite usa a porta seguinte (ex.: 5174); ajuste `APP_URL` em conformidade para as ligações dos e-mails.

**Modo produção local (API serve o build do frontend)**:
```bash
npm run build
npm start
# → http://localhost:3333 serve a SPA (apps/web/dist) + API /api/*
```

### 6. Verificar saúde e testes

```bash
curl http://localhost:3333/api/health
# → 200 {"status":"ok",...}

npm test      # 28/28 (API: 10 grupos + 18 testes de simuladores)
npm run lint  # ESLint — 0 erros
npm run build # packages + API + web
npm run db:supabase:verify  # 59 verificações de RLS/triggers das migrações Supabase (Postgres real/Neon)
```

URLs activas neste ambiente:
- Aplicação (build servido pela API): **http://localhost:3333**
- Aplicação em desenvolvimento (Vite + HMR): **http://localhost:5173**
- API: **http://localhost:3333/api/***

---

## 📄 Documentação adicional

- `docs/ARQUITECTURA.md` — Arquitectura detalhada (decisões técnicas, contratos, RLS)
- `docs/API.md` — Contratos de endpoint completos
- `docs/MODELOS_VALIDACAO.md` — Modelos de validação (Zod schemas)
- `docs/ROADMAP_12_FASES.md` — Roadmap detalhado (tabela completa com critérios de conclusão)
- `docs/SUPABASE.md` — Detalhes das migrações Supabase, limitações e considerações
- `docs/NEON.md` — Projecto Neon `EngiLab`, runtime PostgreSQL, esquema `neon/schema.sql`, comandos de migração/verificação e limitações

---

## ⚠️ Limitações honestas

- **Neon**: A base PostgreSQL do projecto Neon `EngiLab` (`raspy-sunset-54261633`) é a base operacional da API desde 31/12/2026 (17 tabelas, 40 índices, 30 FKs, fotos de perfil em `user_avatars`, confirmação em `email_verifications`, registo de envios em `email_outbox`). Os serviços declarados em `neon.ts` (auth, realtime, bucket `uploads`) continuam **não provisionados** (`neon deploy` não foi executado); os testes correm em esquemas temporários na Neon.
- **Gestão global do superadmin**: abrange instituições e contas (directores, professores e estudantes). Cursos, turmas, actividades, materiais e submissões continuam a ser geridos dentro de cada instituição; o superadmin repõe o acesso e a instituição retoma a gestão académica. Não existe eliminação definitiva de contas pela plataforma (use a suspensão, que preserva os dados). Repor palavra-passe, alterar e-mail ou suspender uma conta revoga as sessões activas dessa conta.
- **Fotos de perfil**: guardadas na base de dados (`user_avatars`, `BYTEA`, máximo 2 MB, JPG/PNG/WebP validados por assinatura). Não há redimensionamento/recorte no servidor (o enquadramento quadrado é visual, via CSS `object-cover`), nem verificação antivírus; os URLs antigos devolvem `404` após substituição. Não são usados serviços de object storage.
- **Supabase**: As 4 migrações SQL (`0001`–`0004`) foram **aplicadas e validadas contra PostgreSQL real** (Neon, base dedicada `engilab_supabase`, 59 verificações de RLS/triggers com camada de compatibilidade Supabase). Ainda **não** foram aplicadas a um projecto Supabase Cloud (Auth/PostgREST reais) porque não há `SUPABASE_ACCESS_TOKEN`/sessão `supabase login` nesta máquina — o projecto Supabase existente está inactivo e a organização atingiu o limite de 2 projectos gratuitos. O modelo Supabase também não inclui ainda avatares, confirmação de e-mail, revogação de sessões nem colaboração de professores (essas funcionalidades estão na API/Neon). Ver `docs/SUPABASE.md`.
- **E-mail**: o transporte é configurável por ambiente (Resend HTTP, SMTP via `nodemailer` ou consola), mas **não há credenciais SMTP/Resend configuradas neste projecto**. Com `MAIL_TRANSPORT=auto` e sem chaves, os envios ficam no transporte de consola: são registados em `email_outbox` (sem corpo/token) e as ligações de confirmação/reposição são devolvidas em `devConfirmationUrl`/`resetToken` apenas quando `EXPOSE_RESET_TOKENS=true` (dev/testes). Para envio real, configure `RESEND_API_KEY` (com domínio remetente verificado) ou `SMTP_*` e `MAIL_FROM`; em produção use `EXPOSE_RESET_TOKENS=false`.
- **3D**: Apenas o simulador `sistema-massa-mola` usa Three.js/R3F. Os outros simuladores são 2D (Canvas).
- **Pagamentos/planos**: Apenas metadados (`plan` em institutions); as licenças são concedidas/revogadas manualmente pelo superadmin — não há gateway de pagamento nem renovação automática.
- **Backups/monitorização**: Não implementados.
- **Armazenamento de ficheiros**: as fotos de perfil são o único upload real e ficam na tabela `user_avatars` na Neon; os URLs em materials continuam a ser apenas strings e não há upload para Storage Supabase/Neon Object Storage.
- **Publicação**: O código está publicado no GitHub em <https://github.com/goldenwine07-bit/engilab>; não há pipeline de CI/CD nem deploy automático.
- **Contas antigas**: Amélia, Bruno, Nelson e Sónia foram criados antes do fecho do auto-registo (ou durante o teste do mesmo). No modelo actual seriam criados apenas por convite; as contas existentes continuam válidas.

---

## 🛡️ Segurança e RLS

- Todas as 13 tabelas têm Row Level Security (RLS) activado nas migrações Supabase; `0003` adiciona `invitations` e o bloqueio por licença em `current_institution_id()`; `0004` torna as políticas `SELECT` de `activities`/`projects` compatíveis com `INSERT/UPDATE ... RETURNING`.
- As migrações foram validadas num PostgreSQL real (Neon, base dedicada `engilab_supabase`): 57 políticas, 13 triggers, 25 funções auxiliares e 59 verificações (`npm run db:supabase:verify`).
- Funções auxiliares no esquema `private` controlam isolamento por instituição e verificação de licença.
- Triggers de guarda impedem alterações indevidas de `institution_id`, `owner_id`, `author_id`, `role`, `email` e da licença institucional.
- **A autorização não vive apenas no frontend** — as queries da API incluem `requireInstitution`, verificações de role e verificação de licença activa em cada pedido autenticado; o registo exige convite pendente.
- Testes de isolamento entre instituições, de licenças/convites, de fotos de perfil e de gestão global de utilizadores pelo superadmin fazem parte do suite (`apps/api/test/api.test.ts`, 10 grupos, 28/28).

---

## 📞 Suporte

Para questões sobre este documento, consultar o roadmap completo em `docs/ROADMAP_12_FASES.md` ou contactar a equipa de desenvolvimento.
