# EngiLab — Supabase (PostgreSQL + RLS)

> **Estado (31/12/2026)**: as 4 migrações foram **aplicadas e validadas num PostgreSQL real** — PostgreSQL 18.7 do projecto Neon `EngiLab` (`raspy-sunset-54261633`), numa **base dedicada `engilab_supabase`** (a base operacional da API, `EngiLabdb`, não foi alterada), com uma camada de compatibilidade Supabase (`auth.users`, `auth.uid()`, papéis `anon`/`authenticated`/`service_role`). Resultado: 13 tabelas com RLS, 57 políticas, 13 triggers, 25 funções auxiliares e **59 verificações funcionais** (RLS, isolamento entre instituições, licenças, convites e guardas). Ainda **não foi aplicado a um projecto Supabase Cloud** porque não há `SUPABASE_ACCESS_TOKEN`/sessão `supabase login` nesta máquina (o projecto Supabase existente está inactivo e a organização no limite de projectos gratuitos). Para Supabase Cloud, execute `supabase db push` ou cole os 4 ficheiros, por ordem, no SQL Editor — ver secção 3. A API usa PostgreSQL/Neon em runtime (`neon/schema.sql`).

## Ficheiros entregues

- `supabase/migrations/0001_schema.sql` — esquema relacional + triggers base
- `supabase/migrations/0002_rls.sql` — funções auxiliares, Row Level Security, guard triggers, grants
- `supabase/migrations/0003_licenses_invitations.sql` — licenças institucionais (`license_status`, `licensed_until`, `licensed_at`), tabela `invitations` (pré-registo) com RLS, trigger `handle_new_user` apenas por convite, bloqueio por licença em `current_institution_id()` e guardas actualizadas
- `supabase/migrations/0004_fix_rls_returning.sql` — **correcção descoberta ao aplicar num Postgres real**: as políticas `SELECT` de `activities` e `projects` chamavam funções que voltavam a consultar a própria tabela, pelo que `INSERT/UPDATE ... RETURNING` (usado pelo PostgREST/Supabase) falhava com `42501 new row violates row-level security policy`. A 0004 reescreve essas políticas para avaliar as colunas da própria linha, mantendo as mesmas regras de visibilidade.

## 0. Aplicação e validação num PostgreSQL real (Neon)

O script `scripts/supabase-db.mjs` aplica as migrações a uma **base dedicada** na Neon, criando antes o mínimo necessário para emular o ambiente Supabase num Postgres gerido:

- papéis `anon`, `authenticated` (NOLOGIN) e `service_role` (NOLOGIN, `BYPASSRLS`);
- esquema `auth` com `auth.users` (`id`, `email`, `raw_user_meta_data`, `raw_app_meta_data`, `created_at`) e funções `auth.uid()`, `auth.jwt()`, `auth.role()` e `auth.email()` baseadas em `request.jwt.claims`/`request.jwt.claim.*` (como o PostgREST faz);
- privilégios padrão do `service_role` em `public`, tal como no Supabase;
- registo das migrações em `supabase_migrations.schema_migrations` (equivalente ao CLI Supabase).

```bash
npm run db:supabase:apply    # cria/prepara engilab_supabase (Neon) e aplica as migrações pendentes
npm run db:supabase:verify   # valida catálogo + 59 verificações de RLS/triggers (rollback no fim)
node scripts/supabase-db.mjs apply --verify   # aplicar e verificar numa só execução
```

A ligação base é lida de `DATABASE_URL_UNPOOLED`, `NEON_DATABASE_URL` ou `DATABASE_URL` (ou `SUPABASE_COMPAT_ADMIN_URL`); o nome da base pode ser alterado com `--database=<nome>` (por omissão `engilab_supabase`; a base operacional é recusada por segurança). A base de compatibilidade fica **sem dados de teste** — a verificação corre dentro de uma transacção revertida no fim.

Resultados da última execução (31/12/2026, PostgreSQL 18.7, Neon `engilab_supabase`):

- 4 migrações aplicadas (`0001`–`0004`), também testadas de raiz numa base temporária (removida no fim);
- 13 tabelas com RLS activo, 57 políticas, 13 triggers, 25 funções em `private`;
- 59 verificações passaram: trigger `handle_new_user` (convite obrigatório, licença activa, superadmin global, inscrição automática, notificação), RLS por perfil (superadmin, admin, docente, estudante, anon), isolamento UEM vs ISPT, bloqueio por falta de licença, guardas (papel/e-mail/instituição imutáveis, licença só pelo superadmin, titular da turma só pelo admin, convites imutáveis), submissões/avaliação/notas e `INSERT/UPDATE ... RETURNING` em `activities` e `projects`;
- contagens de dados na base de compatibilidade: todas as tabelas a 0 (apenas esquema).

## 1. Esquema (0001_schema.sql)

| Tabela | Descrição | Campos principais |
|--------|-----------|-------------------|
| `institutions` | Instituições de ensino | `id` (uuid), `name`, `slug` (unique), `plan`, `status`, `license_status` (`active`/`inactive`, default `inactive`), `licensed_until` (date, null = sem prazo), `licensed_at`, `created_at` |
| `profiles` | Perfis de utilizadores (extendem `auth.users`) | `id` (uuid FK auth.users), `institution_id`, `role`, `name`, `email`, `status`, `created_at`, `last_login_at` |
| `courses` | Cursos por instituição | `id`, `institution_id`, `name`, `code`, `created_at` |
| `classes` | Turmas | `id`, `institution_id`, `course_id`, `teacher_id`, `name`, `academic_year`, `semester`, `description`, `created_at` |
| `class_enrollments` | Matrículas de estudantes | `class_id`, `student_id`, `enrolled_at` (PK composta) |
| `invitations` | Pré-registo/convites (única via de criação de contas) | `id`, `institution_id`, `class_id` (obrigatório se `student`, null se `admin`/`teacher`), `email`, `name`, `role` (`admin`/`teacher`/`student`), `status` (`pending`/`accepted`/`revoked`), `invited_by`, `created_at`, `accepted_at`, `accepted_by`, `revoked_at`; índice único parcial em `lower(email)` para `pending` |
| `projects` | Projectos de estudantes | `id`, `institution_id`, `owner_id`, `title`, `description`, `is_shared`, `created_at`, `updated_at` |
| `experiments` | Experiências de simuladores | `id`, `institution_id`, `user_id`, `project_id`, `lab_id`, `title`, `parameters` (jsonb), `results` (jsonb), `summary` (jsonb), `notes`, `created_at` |
| `materials` | Materiais didáticos | `id`, `institution_id`, `author_id`, `title`, `description`, `type`, `area`, `lab_id`, `url`, `content`, `created_at`, `updated_at` |
| `activities` | Actividades de avaliação | `id`, `institution_id`, `class_id`, `author_id`, `title`, `description`, `lab_id`, `max_grade`, `due_date`, `status`, `created_at`, `updated_at` |
| `submissions` | Submissões de estudantes | `id`, `institution_id`, `activity_id`, `student_id`, `content`, `project_id`, `status`, `grade`, `feedback`, `submitted_at`, `graded_at`, `graded_by` |
| `notifications` | Notificações do sistema | `id`, `institution_id`, `user_id`, `title`, `body`, `type`, `link`, `read_at`, `created_at` |
| `audit_logs` | Registo de auditoria | `id`, `institution_id`, `actor_id`, `action`, `entity`, `entity_id`, `details` (jsonb), `created_at` |

### Diferenças face ao esquema operacional (`neon/schema.sql`)

- `users` → `profiles` (ligado a `auth.users`); credenciais geridas pelo Supabase Auth
- Sem `password_hash` nem `password_resets` (Supabase Auth trata)
- UUIDs (`gen_random_uuid()`) em vez de slugs/IDs string
- `parameters/results/summary` como `jsonb`
- Constraints adicionais:
  - `submissions.graded_requires_grade`: `status <> 'graded' or grade is not null`
  - `submissions.returned_has_no_grade`: `status <> 'returned' or grade is null`
  - `max_grade > 0`, `grade >= 0`, etc.

### Triggers (0001_schema.sql + 0003_licenses_invitations.sql)

- **`set_updated_at()`** — actualiza `updated_at` em `projects`, `materials`, `activities`
- **`handle_new_user()`** — ao inserir em `auth.users` (versão actualizada em `0003`):
  - **Sem auto-registo**: exige um convite pendente em `invitations` para `lower(email)`; sem convite → excepção (a conta não é criada).
  - Exige que a instituição do convite tenha licença activa (`status = 'active'`, `license_status = 'active'`, `licensed_until` nula ou ≥ `current_date`).
  - Cria o perfil com o `role`, `institution_id` e `name` do convite; estudantes são inscritos automaticamente em `class_enrollments` (`class_id` do convite); o convite passa a `accepted`; é criada uma notificação de boas-vindas.
  - `superadmin` é a excepção: criado via `service_role`/Admin API com `raw_app_meta_data.engilab_role = 'superadmin'` (fica sem instituição).
- **Backfill** (0001) para utilizadores já existentes em `auth.users` sem perfil

## 2. Row Level Security (0002_rls.sql)

### 2.1. Funções auxiliares (esquema `private`, `SECURITY DEFINER`, `search_path = ''`)

| Função | Retorno | Descrição |
|--------|---------|-----------|
| `private.institution_has_active_license(institution_id)` | bool | True se a instituição está activa, `license_status = 'active'` e `licensed_until` nula ou ≥ hoje |
| `private.current_institution_id()` | uuid | Instituição do utilizador autenticado (se conta activa, instituição activa **e licenciada** — revogar a licença bloqueia todas as políticas RLS) |
| `private.current_user_role()` | text | Role do utilizador autenticado |
| `private.is_superadmin()` | bool | True se role = superadmin |
| `private.is_admin()` | bool | True se role = admin com instituição |
| `private.is_staff()` | bool | True se teacher ou admin com instituição |
| `private.course_in_current_institution(course_id)` | bool | Valida curso da instituição |
| `private.teacher_in_current_institution(user_id)` | bool | Valida docente activo da instituição |
| `private.student_in_current_institution(user_id)` | bool | Valida estudante activo da instituição |
| `private.can_manage_class(class_id)` | bool | Admin ou professor titular |
| `private.is_enrolled(class_id)` | bool | Estudante inscrito na turma |
| `private.can_view_class(class_id)` | bool | Gestor ou inscrito |
| `private.can_manage_activity(activity_id)` | bool | Admin ou docente autor/titular |
| `private.can_view_activity(activity_id)` | bool | Gestor ou estudante inscrito em actividade publicada/encerrada |
| `private.can_submit_activity(activity_id)` | bool | Estudante inscrito em actividade publicada |
| `private.teaches_student(student_id)` | bool | Docente com turma onde estudante está inscrito |
| `private.can_view_project(project_id)` | bool | Dono, admin ou docente se partilhado |
| `private.owns_project(project_id)` | bool | Dono do projecto na instituição |
| `private.project_is_shared(project_id)` | bool | Projecto partilhado na instituição |

### 2.2. Políticas por tabela (resumo)

| Tabela | SELECT | INSERT | UPDATE | DELETE |
|--------|--------|--------|--------|--------|
| `institutions` | anon: activas e licenciadas; authenticated: própria ou superadmin | superadmin | admin própria (não altera plan/status/slug/licença); superadmin | superadmin |
| `profiles` | próprio, admin da instituição, docente de estudantes das suas turmas, superadmin | — (contas só por convite via trigger `handle_new_user` / `service_role`) | próprio (só nome), admin da instituição (só nome/estado; role/email/instituição imutáveis), superadmin | superadmin |
| `invitations` | admin da instituição; docente: convites `student` das suas turmas | admin (docentes/directores e estudantes em turmas geridas); docente (estudantes das suas turmas); exige licença activa | admin (todos da instituição) ou docente (estudantes das suas turmas); colunas de identidade imutáveis | admin da instituição |
| `courses` | mesma instituição | admin | admin | admin |
| `classes` | mesma instituição + (admin, titular, ou inscrito) | admin ou teacher (próprio teacher_id) | admin ou titular | admin ou titular |
| `class_enrollments` | próprio estudante ou gestor da turma | gestor da turma + estudante da instituição | — | gestor da turma |
| `projects` | dono, admin ou docente se partilhado | próprio owner na instituição | dono | dono |
| `experiments` | próprio, admin, ou docente se projecto partilhado | próprio user na instituição; projecto próprio se indicado | — | próprio user |
| `materials` | mesma instituição | staff (autor = próprio) | admin ou autor (teacher) | admin ou autor (teacher) |
| `activities` | gestor ou estudante inscrito em publicada/encerrada (política inline desde 0004, compatível com `RETURNING`) | staff com gestão da turma | gestor | gestor |
| `submissions` | próprio estudante ou gestor da actividade | estudante inscrito (status submitted, grade null, etc.) | estudante (enquanto submitted/returned) ou avaliador (graded/returned) | gestor |
| `notifications` | próprio user | (service_role / funções) | próprio user (marcar como lida) | próprio user |
| `audit_logs` | admin da instituição ou superadmin | (service_role) | — | — |

### 2.3. Guard triggers

| Trigger | Tabela | Objectivo |
|---------|--------|-----------|
| `institutions_guard_update` | `institutions` | Impede alteração de `id`, `plan`, `status`, `slug` **ou licença** (`license_status`, `licensed_until`, `licensed_at`) por quem não é superadmin |
| `profiles_guard_update` | `profiles` | Role, e-mail e instituição imutáveis após a criação (vêm do convite); impede self-update de estado; admin só altera nome/estado sem deixar a instituição sem director activo |
| `invitations_guard_update` | `invitations` | Impede alterar `id`, `institution_id`, `class_id`, `email`, `name`, `role`, `invited_by`, `created_at`; convite aceite/revogado não muda de estado |
| `classes_guard_update` | `classes` | Só admin altera `teacher_id` |
| `*_guard_immutable` | `projects`, `experiments`, `materials`, `activities`, `submissions` | Colunas `institution_id`, `owner_id`, `author_id`, `user_id`, `student_id`, `activity_id`, `class_id` imutáveis |
| `submissions_guard_grade` | `submissions` | Valida nota (0 ≤ grade ≤ max_grade); preenche `graded_by`/`graded_at`; limpa avaliação quando estudante reenvia submissão devolvida |

### 2.4. Grants

- `revoke all` de `anon`/`authenticated` em todas as tabelas
- `grant select` em `institutions` para `anon` (lista pública de instituições activas e licenciadas)
- `grant select, insert, update, delete` para `authenticated` (sujeito a RLS), incluindo `public.invitations`; `service_role` com acesso total a `invitations`
- Esquema `private`: `usage` + `execute` para `authenticated` e `service_role`; revogado de `public`

## 3. Como aplicar

### Opção A — Neon/PostgreSQL real com camada de compatibilidade (aplicado e validado)

```bash
npm run db:supabase:apply    # aplica as migrações pendentes na base dedicada engilab_supabase
npm run db:supabase:verify   # valida RLS/triggers (59 verificações, rollback no fim)
```

Detalhes na secção 0. Para outro Postgres gerido, defina `SUPABASE_COMPAT_ADMIN_URL` (ligação com privilégios de criação de papéis/bases) e use `--database=<nome>`.

### Opção B — Supabase Cloud via CLI (requer `SUPABASE_ACCESS_TOKEN`)

```bash
# Autenticar (interactivo, na máquina do utilizador) ou definir SUPABASE_ACCESS_TOKEN
npx --yes supabase@latest login

# Inicializar projeto local (opcional, requer Docker)
npx --yes supabase@latest init
npx --yes supabase@latest start
npx --yes supabase@latest db reset

# Aplicar ao projeto remoto (todas as 4 migrações, por ordem):
npx --yes supabase@latest link --project-ref <project-ref>
npx --yes supabase@latest db push
```

Também é possível aplicar sem CLI, com `psql`/SQL Editor, depois de o projecto Supabase existir (o Supabase já fornece `auth.users`, `auth.uid()`, papéis e `service_role`).

### Opção C — SQL Editor do painel Supabase

1. Abrir o painel do projeto em https://supabase.com/dashboard
2. Ir em **SQL Editor**
3. Colar o conteúdo de `0001_schema.sql` → Run
4. Colar o conteúdo de `0002_rls.sql` → Run
5. Colar o conteúdo de `0003_licenses_invitations.sql` → Run
6. Colar o conteúdo de `0004_fix_rls_returning.sql` → Run

## 4. Limitações e avisos honestos

- ✅ **Validado contra PostgreSQL real, mas não contra Supabase Cloud**: as 4 migrações foram aplicadas e testadas (59 verificações de RLS/triggers) no PostgreSQL 18.7 do projecto Neon, base dedicada `engilab_supabase`, com camada de compatibilidade (`auth.users`, `auth.uid()`, papéis, `request.jwt.claims`). Isto detectou e corrigiu o problema de `INSERT ... RETURNING` em `activities`/`projects` (0004). **Não** foram executadas contra um projecto Supabase Cloud nem com o Supabase Auth/PostgREST reais, porque não há `SUPABASE_ACCESS_TOKEN`/sessão `supabase login` disponível (o projecto Supabase existente está inactivo e a organização atingiu o limite de projectos gratuitos).
- ⚠️ **Divergência face à API actual**: as migrações Supabase cobrem o modelo base (perfis/auth.users, turmas, actividades, submissões, licenças, convites). Não incluem as funcionalidades mais recentes da API/Neon: `user_avatars`, confirmação de e-mail, `email_outbox`, `token_version`/revogação de sessões, colaboração de professores em turmas alheias nem gestão global de contas pelo superadmin. O esquema operacional da API é `neon/schema.sql`.
- ⚠️ **Modelo de contas por convite no Supabase Auth**: como o trigger `handle_new_user` rejeita inscrições sem convite, o formulário de registo público do Supabase Auth (`/auth/v1/signup`) só funciona para e-mails previamente convidados em `public.invitations`; o registo real da aplicação é feito pela API (`/api/auth/register`).
- ⚠️ **Integração API**: a API (`apps/api`) usa PostgreSQL/Neon em runtime com `pg` e tabelas próprias (`users`, não `profiles`/`auth.users`). Para usar um projecto Supabase como base da API seria necessário adaptar o modelo de dados/autenticação (a API aplica o isolamento nas queries; o RLS Supabase é uma camada separada).
- ⚠️ **Email**: a API envia e-mails via transporte configurável (`MAIL_TRANSPORT=resend|smtp|console`; sem credenciais fica em `email_outbox`/consola e expõe ligações só em dev). O Supabase Auth, se usado, tem o seu próprio SMTP.
- ⚠️ **RLS e service_role**: pedidos com `service_role` ignoram RLS por desenho; é responsabilidade do backend impor a autorização antes de usar a chave de serviço.
- ⚠️ **Storage / Realtime**: não há bucket nem upload configurado no Supabase; `materials.url` é apenas uma string. Realtime não configurado.
- ✅ **Testes que existem**: `scripts/supabase-db.mjs verify` testa RLS/triggers/isolamento com JWT simulado (`SET ROLE` + `request.jwt.claims`) contra PostgreSQL real (Neon, 59 verificações, rollback no fim); os testes de API (`apps/api/test/api.test.ts`) testam o isolamento UEM vs ISPT contra a Neon em esquemas temporários. Não há testes contra Supabase Cloud/PostgREST.

## 5. Próximos passos sugeridos

1. Quando houver acesso à conta Supabase: `npx --yes supabase@latest login` (ou `SUPABASE_ACCESS_TOKEN`) e criar/desbloquear um projecto Supabase
2. Aplicar as 4 migrações (`supabase link --project-ref <ref>` + `supabase db push`)
3. Validar no Supabase Cloud com JWT reais do Supabase Auth/PostgREST (os testes locais usam JWT simulado); opcionalmente `supabase start` + `supabase db reset` com Docker
4. Conceder licença às instituições (`update public.institutions set license_status='active', licensed_at=now()`) e criar o superadmin via Admin API (`raw_app_meta_data.engilab_role = 'superadmin'`); restantes contas por convite (`invitations` + registo)
5. Decidir se as funcionalidades novas da API (avatares, confirmação de e-mail, revogação de sessões, colaboração entre docentes) serão portadas para migrações Supabase
6. Configurar SMTP do Supabase Auth ou usar a API com o transporte de e-mail configurado
