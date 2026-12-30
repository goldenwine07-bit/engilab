# EngiLab — Arquitetura Detalhada

> Este documento complementa o `README.md` com detalhes técnicos sobre decisões, contratos e implementação.

## 1. Monorepo e workspaces

- `apps/api` — Servidor Fastify + TypeScript + SQLite (`node:sqlite`); base PostgreSQL operacional provisionada na Neon (`neon/schema.sql`, sincronizada por `scripts/neon-db.mjs`) e migrações Supabase entregues como artefacto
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
- **Ordenação**: TypeScript 6.0.3, `node:sqlite` `DatabaseSync` (API local); `pg` é usado apenas pelos scripts de provisionamento/sincronização Neon (`scripts/neon-db.mjs`)
- **Autenticação**: `@fastify/jwt` — JWT com `sub` de 12h, `exposeResetTokens` em dev
- **Fotos de perfil**: `@fastify/multipart` (limite 2 MB, 1 ficheiro), validação por assinatura mágica JPG/PNG/WebP em `avatars.ts`, armazenamento local em `uploadsDir/avatars` (omissão `apps/api/data/uploads`) e rota pública `GET /uploads/avatars/:filename` com cache imutável
- **Validação**: Zod (schemas em `validation.ts`)
- **HTTP**: Respostas padronizadas `{message, details?}`; códigos 400/401/403/404/409/413
- **Static/spa**: `@fastify/static` com `wildcard: false` + fallback SPA em `setNotFoundHandler`
- **Variáveis de ambiente**: `apps/api/src/config.ts` lê `.env` na raiz

### 2.2. Rotas principais (resumo)

| Grupo | Endpoints críticos |
|-------|-------------------|
| Auth | `POST /api/auth/register` (só por convite), `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/me`, `POST /api/auth/me/photo`, `DELETE /api/auth/me/photo`, `POST /api/auth/change-password`, `POST /api/auth/change-email`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`; público: `GET /uploads/avatars/:filename` |
| Instituições | `GET /api/public/institutions` (activas e licenciadas), `GET /api/institution`, `PATCH /api/institution`, `GET /api/institutions`, `POST /api/institutions`, `PATCH /api/institutions/:id` (licença) |
| Utilizadores | `GET /api/users`, `POST /api/users` (cria convite de docente/director, não conta), `PATCH /api/users/:id` (sem alteração de perfil) |
| Plataforma (superadmin) | `GET /api/platform/users` (filtros `institutionId`, `role`, `q`), `POST /api/platform/users` (conta directa em instituição licenciada), `PATCH /api/platform/users/:id` (nome, e-mail, estado, palavra-passe; perfil/instituição imutáveis) |
| Convites | `GET /api/invitations`, `DELETE /api/invitations/:id` |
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
- **Modelo de contas fechado**: não há auto-registo. O director institucional convida docentes/directores (`POST /api/users` → `Invitation`); o professor titular adiciona estudantes à turma (`POST /api/classes/:id/students` → inscrição directa se já existir conta, ou convite ligado à turma). A conta só é criada em `POST /api/auth/register` com o e-mail convidado; papel, instituição e turma vêm do convite. O perfil é imutável após a criação.
- **Licenças institucionais**: o superadministrador concede/revoga a licença em `institutions` (`license_status`, `licensed_until`, `licensed_at`). O `authenticate` e o login verificam a licença em cada pedido; sem licença activa, a instituição não pode ter contas, convites, registos nem acesso (`403`). A criação de instituição (`POST /api/institutions`) concede automaticamente licença activa (com prazo opcional). O superadministrador é uma conta global (`institution_id` nulo), pelo que as verificações de licença não se lhe aplicam; pode alterar o próprio e-mail em `POST /api/auth/change-email` (com confirmação da palavra-passe actual) e a palavra-passe em `POST /api/auth/change-password`.
- **Fotos de perfil**: endpoints autenticados actuam apenas sobre a própria conta (`account.id`); o ficheiro é identificado pela assinatura real (não pelo nome/MIME), guardado com UUID + extensão derivada do formato e máximo 2 MB; ao substituir/remover, o ficheiro anterior é apagado; a rota pública só aceita nomes UUID com extensão permitida e envia `X-Content-Type-Options: nosniff` + cache imutável. `users.avatar_url` é devolvido em `AuthUser`, `/api/users` e nos estudantes da turma.
- **Gestão global do superadministrador**: as rotas `/api/platform/users` usam exclusivamente `superadminOnly` e filtram alvos a contas institucionais (`institution_id IS NOT NULL` e perfil `admin`/`teacher`/`student`), pelo que o superadmin nunca se altera a si próprio por esta via e não toca no perfil nem na instituição de cada conta. A criação directa exige licença activa e revoga convites pendentes do mesmo e-mail; alterações de e-mail/palavra-passe e suspensões ficam auditadas (`platform.user.*`). O isolamento institucional das restantes rotas mantém-se intacto: o superadmin recupera contas, mas cursos, turmas, actividades e submissões continuam a ser geridos dentro de cada instituição.
- **Row Level Security (Supabase)**: Migração `0002_rls.sql` define políticas por instituição/perfil; `0003_licenses_invitations.sql` acrescenta as colunas de licença, a tabela `invitations` com RLS, o trigger `handle_new_user` por convite e o bloqueio total quando a licença não está activa. O esquema Neon (`neon/schema.sql`) replica o modelo operacional da API sem RLS (o isolamento é garantido nas queries da API).
- **Neon (PostgreSQL)**: projecto `EngiLab` (`raspy-sunset-54261633`), branch `production`, base `EngiLabdb`; 14 tabelas e 213 registos sincronizados a partir do SQLite local em 30/12/2026 (`npm run db:neon:verify`). A API ainda não usa Postgres em runtime — ver `docs/NEON.md`.
- **Triggers de guarda**: Impedem alteração de `institution_id`, `owner_id`, `author_id`, `user_id`, `student_id`, `activity_id`, `class_id` após criação.
- **Palavras-passe**: Hash scrypt via `apps/api/src/security.ts`; nunca guardadas em texto plano.
- **JWT**: `exposeResetTokens` só verdadeiro em `nodeEnv !== 'production'`; tokens só devidos em dev.

## 3. Frontend (React + Vite + Tailwind v4)

### 3.1. Pilha

- **React 19.3**, **react-router-dom 7.18**, **lucide-react 1.96.0**
- **R3F 9.8 / Drei 10.7 / three 0.188** (scene 3D no simulador massa-mola)
- **Tailwind v4** via `@tailwindcss/vite` (plugin Vite)
- **ESLint**: override `react-refresh/only-export-components` para `src/contexts/*.tsx`; regras `react-hooks` v7 respeitadas
- **Vite 8.4.6** com proxy `/api` e `/uploads` → API porta 3333 em dev
- **Avatar**: componente `components/Avatar.tsx` mostra a foto (`object-cover`, quadrado arredondado) com fallback para as iniciais; usado no Header, Configurações, Administração e lista de estudantes da turma (upload em Configurações via `FormData`)

### 3.2. Rotas (BrowserRouter)

Públicas: `/login`, `/registo`, `/recuperar-password`, `/redefinir-password`
Protegidas: `/`, `/engenharias`, `/laboratorios`, `/laboratorios/:labId`, `/laboratorios/:labId/simulador`, `/projectos`, `/projectos/:id`, `/turmas`, `/materiais`, `/actividades`, `/actividades/:id`, `/relatorios`, `/administracao`, `/instituicoes`, `/utilizadores` (só superadmin), `/configuracoes`, `/pesquisa`

### 3.3. Hooks principais

- **`useApi`**: estado `{key, data, error}` com `key = tick:path`; `loading` derivado (`state.key !== key`); dados antigos mantidos durante recarga; erro limpo ao mudar de path; `setData` funcional.
- **`AuthProvider`**: contexto de sessão JWT, `login/logout`, proteção de rotas.
- **`ToastProvider`**: mensagens de sucesso/erro across the app.

### 3.4. Componentes notáveis

- **`Header.tsx`**: fetch inicial de notificações inline no efeito; menus fecham por handlers/click-outside (não por `location.pathname`).
- **`LabCanvas`** (canvas.tsx): redraw em efeito após render + `ResizeObserver` com deps `[height]`.
- **`OscillatorScene3D`**: `dataRef` atualizado em `useEffect`; canvas redraw dependente de state.
- **`Login.tsx`**: mostra apenas três contas demo (Estudante, Professor e Director institucional da UEM); a conta de superadministrador existe na BD mas não é apresentada na página inicial.
- **`Register.tsx`**: sem selecção de instituição; formulário com nome, e-mail convidado, palavra-passe e confirmação. Explica que o registo só é possível com convite (professor para estudantes, director institucional para docentes).
- **`ClassDetail.tsx`**: formulário «Adicionar estudante» com nome + e-mail; lista de convites pendentes («Aguarda registo») com revogação.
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

- **SQLite local (dev)**: queries `requireInstitution(request)` filtram por `account.institutionId` adicionado ao JWT.
- **Postgres + RLS (Supabase)**: políticas em todas as tabelas com funções `private.current_institution_id()`, `private.current_user_role()`, etc. O service_role ignora RLS; pedidos com JWT autenticado são sujeitos a todas as políticas.
- **Funções auxiliares** no esquema `private` (migração 0002_rls.sql) são `SECURITY DEFINER` com `search_path = ''` para evitar recursão em políticas da tabela `profiles`.

## 6. Migrações e deployment

- Migrações SQL no `supabase/migrations/`:
  - `0001_schema.sql` — esquema relacional completo (equivalente Postgres do SQLite local)
  - `0002_rls.sql` — helpers, RLS, guards, grants
  - `0003_licenses_invitations.sql` — licenças institucionais, tabela `invitations` (RLS + guardas), criação de contas apenas por convite e bloqueio por licença
- **Limitação**: O schema foi entregue como artefato mas **não foi aplicado** a um projeto Supabase real. Para produção, execute `supabase db push` ou cole o SQL manualmente.
- API local usa `apps/api/data/engilab.db` (SQLite). Build `npm run build:api` compila o TypeScript para `dist/server.js`.

## 7. Variáveis de ambiente relevantes

| Variável | Descrição | Padrão dev |
|---|---|---|
| `PORT` | Porta do servidor API | `3333` |
| `HOST` | Endereço do servidor | `0.0.0.0` |
| `NODE_ENV` | Modo produção/dev | `development` |
| `JWT_SECRET` | Segredo para assinar JWT | `engilab-dev-secret-altere-em-producao` |
| `DB_PATH` | Caminho do ficheiro SQLite | `apps/api/data/engilab.db` |
| `WEB_DIST` | pasta do build frontend | `apps/web/dist` |
| `EXPOSE_RESET_TOKENS` | Mostrar token em dev | `true` |
| `SEED_ON_START` | Seed demo no arranque | `true` |
| `CORS_ORIGIN` | Origem permitida CORS | vazio (dev) |

---

Próximos passos (próximos commits/itens da checklist):

1. ✅ Criar migrações Supabase (`0001_schema.sql`, `0002_rls.sql`, `0003_licenses_invitations.sql`)
2. ✅ Criar `README.md`, `.env.example`, `.gitignore`
3. ✅ Remover dirs vazios `apps/web/src/{data,hooks,services,types}`
4. ✅ Modelo fechado de contas por convite + licenças institucionais (API, UI, migração SQLite, testes)
5. ✅ Criar contas reais via API e executar fluxos académicos completos
6. ✅ Build final + smoke test no browser
7. ✅ Publicação no GitHub (ver README)
8. ⚠️ Supabase: migrações prontas; falta credenciais do utilizador para criar o projecto remoto
