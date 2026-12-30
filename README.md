# EngiLab — Laboratório Virtual Multidisciplinar de Engenharia

> **Versão técnica**: 30 de Dezembro de 2026 (modelo de contas por convite + licenças institucionais + publicação no GitHub + base de dados Neon provisionada)

Plataforma de laboratório virtual multidisciplinar para engenharia, em português (pré-AO90). Abaixo encontrará o estado actual, o modelo de contas e licenças, requisitos, roadmap e instruções para executar a plataforma.

- **GitHub**: <https://github.com/goldenwine07-bit/engilab>
- **Aplicação local (build servido pela API)**: <http://localhost:3333>
- **Aplicação em desenvolvimento (Vite + HMR)**: <http://localhost:5174>

---

## 📦 Arquitectura

- **Monorepo** com `apps/*` + `packages/*`
- **Frontend**: React 19.3 + TypeScript + Vite 8.4.6 + Tailwind v4 + React Router 7.18
- **Backend**: Fastify 5 + TypeScript + SQLite (`node:sqlite`) + JWT + scrypt
- **Base de dados**: SQLite local (API em execução) + **PostgreSQL Neon** provisionado e sincronizado (`neon/schema.sql`, projecto `EngiLab`) + esquema PostgreSQL/Supabase entregue (não aplicado a um projecto real)
- **Simuladores**: 13 labs em 3 áreas (Electrónica 4, Informática 4, Mecânica 5)
- **Renderização**: Canvas 2D + Three.js/R3F/Drei

---

## 🔐 Modelo de contas, convites e licenças

O acesso à plataforma é **fechado e hierárquico**: não existe auto-registo livre nem criação directa de contas.

| Quem | Como obtém conta / acesso | Regra aplicada na API |
|------|---------------------------|------------------------|
| **Superadministrador da plataforma** | Conta global criada no seed / `service_role` (não pertence a nenhuma instituição) | Gere instituições e **licenças**; não aparece na página inicial |
| **Director institucional** (`role: admin` na API) | É convidado pelo **director institucional** da instituição (`POST /api/users` → `Invitation`) e conclui o registo em `/registo` | Só existe se a instituição tiver **licença activa** |
| **Professor** | É convidado pelo **director institucional** (`POST /api/users` → `Invitation`) e conclui o registo em `/registo` | Só existe se a instituição tiver **licença activa** |
| **Estudante** | É pré-registado por um **professor titular** (ou director) ao adicioná-lo a uma turma (`POST /api/classes/:id/students` com nome + e-mail) e conclui o registo em `/registo` | A conta só nasce com o **convite pendente**; é inscrito automaticamente na turma |
| **Instituição** | Só tem contas e acesso enquanto o **superadministrador** lhe conceder uma **licença activa** (`license_status = 'active'`, sem prazo ou com `licensed_until` ≥ hoje) | Gate no login, em `authenticate`, no registo, na criação de convites e nas rotas públicas |

Regras transversais:

- **Sem convite não há conta**: `POST /api/auth/register` responde `403` se não existir convite pendente para o e-mail; o perfil (`teacher`/`admin`/`student`), a instituição e a turma vêm exclusivamente do convite.
- **Perfil imutável**: `PATCH /api/users/:id` rejeita alteração de `role` (`400`); o director institucional edita apenas nome, estado e palavra-passe.
- **Convites**: `GET /api/invitations` lista os pendentes da instituição; `DELETE /api/invitations/:id` revoga (director institucional: todos; professor: apenas convites de estudantes das suas turmas). Ao ser aceite, o convite desaparece da lista e o autor recebe notificação «Convite aceite».
- **Licenças**: o superadministrador concede/renova (`PATCH /api/institutions/:id` com `licenseStatus: 'active'`, `licensedUntil` opcional) ou revoga (`inactive`). Revogar bloqueia de imediato login, sessões já emitidas (o `authenticate` verifica a licença em cada pedido), criação de contas/convites e registos por convite. `POST /api/institutions` cria a instituição já com licença activa e a primeira conta de director institucional.
- **Interface**: `admin` é sempre apresentado como **«Director institucional»**. A página inicial mostra **apenas três contas demo** (Estudante UEM, Professor UEM, Director institucional UEM).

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
├─ supabase/       # Migrações PostgreSQL (0001_schema.sql, 0002_rls.sql, 0003_licenses_invitations.sql)
├─ neon/           # Esquema PostgreSQL operacional para Neon (schema.sql — 14 tabelas)
├─ scripts/        # dev.mjs, test.mjs, neon-db.mjs (provisionamento/sincronização Neon)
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

# Base de dados SQLite (API local)
DB_PATH=apps/api/data/engilab.db

# Pasta do build do frontend servido pela API
WEB_DIST=apps/web/dist

# Expor token de reposição em dev (não fazer em produção)
EXPOSE_RESET_TOKENS=true

# Criar demonstração no arranque
SEED_ON_START=true

# Origem CORS (deixar vazio em dev; Vite usa proxy)
CORS_ORIGIN=
```

> **Nota**: Em produção, `EXPOSE_RESET_TOKENS` deve ser `false`. O envio real de e-mail ainda não está ligado; os tokens de reposição são devolvidos na resposta da API apenas em ambiente de desenvolvimento.
>
> O ficheiro `.env.local` (gerado por `neon init`, ignorado pelo Git) contém as credenciais do projecto Neon (`DATABASE_URL`, `DATABASE_URL_UNPOOLED` e outras). A API local ainda **não** lê `.env.local`; para já só os scripts Neon o utilizam.

---

## 🗄️ Migrações Supabase

Existem três migrações em `supabase/migrations/`:

- **0001_schema.sql**: Esquema relacional base (institutions, profiles, courses, classes, class_enrollments, projects, experiments, materials, activities, submissions, notifications, audit_logs; triggers `set_updated_at`, `handle_new_user`).
- **0002_rls.sql**: Funções auxiliares (`current_institution_id`, `current_user_role`, `is_superadmin`, etc.), políticas Row Level Security (RLS) em todas as tabelas e triggers de guarda contra escalada de privilégios.
- **0003_licenses_invitations.sql**: Licenças institucionais (`license_status`, `licensed_until`, `licensed_at`), tabela `invitations` (com índice único parcial em `lower(email)` para convites pendentes e RLS), `handle_new_user` apenas por convite (com verificação de licença), bloqueio por licença em `current_institution_id()` e guardas actualizadas (perfil/email/instituição imutáveis; licença só pelo superadmin).

> **Limitação**: As migrações foram entregues como artefacto de deployment, mas **não foram aplicadas a um projecto Supabase real** — o projecto Supabase existente está inactivo e a organização atingiu o limite de projectos gratuitos; o token disponível não tem permissão `organizations_read`. Para testes, a API usa SQLite (`apps/api/data/engilab.db`). Para usar Postgres/Supabase real, execute `supabase db push` ou cole os três ficheiros, por ordem, no SQL Editor do painel Supabase. Ver `docs/SUPABASE.md`. (A base PostgreSQL operacional do EngiLab foi entretanto criada na Neon — ver secção seguinte.)

---

## 🗄️ Base de dados Neon (PostgreSQL)

A base de dados do EngiLab foi criada no projecto Neon **`EngiLab`** (`raspy-sunset-54261633`, organização `org-odd-rice-39620427` / `Tech_Solutions`, região `aws-us-east-2`, PostgreSQL 18.7):

- **Branch**: `production` (`br-steep-sunset-boos3frj`) · **Base**: `EngiLabdb` (esquema `public`).
- **Consola**: <https://console.neon.tech/app/projects/raspy-sunset-54261633/>
- **Esquema**: `neon/schema.sql` — 14 tabelas equivalentes às da API SQLite (`institutions`, `courses`, `users`, `classes`, `class_enrollments`, `invitations`, `projects`, `experiments`, `materials`, `activities`, `submissions`, `notifications`, `password_resets`, `audit_logs`), com 35 índices, 28 chaves estrangeiras, e-mails em `citext` e índice único parcial dos convites pendentes.
- **Dados**: **206 registos** importados da BD SQLite live (2 instituições, 17 utilizadores, 7 turmas, 5 projectos, 7 experiências, 10 materiais, 6 actividades, 5 submissões, 22 notificações, 4 convites, 1 pedido de reposição, 103 registos de auditoria); contagens coincidem com o SQLite e os hashes scrypt foram preservados.
- **Ligação**: `neon init -y --agent opencode --org-id org-odd-rice-39620427 --project-id raspy-sunset-54261633`; credenciais apenas em `.env.local` / `.neon` (ignorados pelo Git); CLI autenticada na conta `goldenwine07@gmail.com`; skills e MCP Neon instalados no OpenCode.

```bash
npm run db:neon:init    # aplicar esquema + importar SQLite se a base Neon estiver vazia
npm run db:neon:sync    # limpar e reimportar tudo da BD SQLite local (retrato actual)
npm run db:neon:verify  # verificar contagens, integridade e modelo de contas
```

> **Estado**: a base Neon está criada e populada, mas **a API ainda corre sobre SQLite** (`node:sqlite`, chamadas síncronas). A adaptação do runtime da API para Postgres/Neon (data layer assíncrono com `pg`) ainda não foi feita; `neon.ts` declara serviços (auth, realtime, bucket `uploads`) que também ainda não foram provisionados. Detalhes em `docs/NEON.md`.

---

## 🔐 Autenticação e APIs principais

### Endpoints críticos

| Método | Endpoint | Descrição |
|--------|----------|-----------|
| `POST` | `/api/auth/register` | Registo **apenas com convite pendente** para o e-mail (papel/instituição/turma vêm do convite); devolve `{token,user}` |
| `POST` | `/api/auth/login` | Login (retorna JWT; `403` se conta/instituição suspensa ou **sem licença activa** — o superadmin global está isento) |
| `GET` | `/api/auth/me` | Perfil do utilizador autenticado |
| `PATCH` | `/api/auth/me` | Actualizar nome |
| `POST` | `/api/auth/change-password` | Alterar palavra-passe |
| `POST` | `/api/auth/change-email` | Alterar o próprio e-mail de acesso (exige a palavra-passe actual); devolve `{user}` |
| `POST` | `/api/auth/forgot-password` | Solicitar reposição (token devolvido em dev) |
| `POST` | `/api/auth/reset-password` | Repor palavra-passe (dev) |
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
| `GET` | `/api/institution` | Instituição do utilizador (inclui `licenseStatus`, `licensedUntil`, `licenseActive`) |
| `PATCH` | `/api/institution` | Director institucional altera apenas o nome da instituição |
| `POST` | `/api/users` | Director institucional **convida** professor/director (`Invitation`, não cria conta) |
| `GET` | `/api/invitations` | Convites pendentes da instituição (director institucional) |
| `DELETE` | `/api/invitations/:id` | Revogar convite (director institucional; professor só estudantes das suas turmas) |
| `GET` | `/api/search` | Pesquisa global |
| `GET` | `/api/reports/overview` | Visão geral de relatórios |
| `GET` | `/api/labs` | Catálogo de laboratórios |

> **Contratos principais**:
> - `GET /api/auth/me` → `{user}`
> - `PATCH /api/auth/me {name}` → `{user}`
> - `POST /api/auth/change-email {newEmail,currentPassword}` → `{user}`; `400` palavra-passe incorrecta, e-mail inválido ou igual ao actual; `409` e-mail já registado; o login passa a usar o novo e-mail e a sessão actual mantém-se válida
> - `POST /api/auth/register {name,email,password}` → 201 `{token,user}`; `403` sem convite pendente ou sem licença; `409` e-mail já registado
> - `POST /api/users {name,email,role:'teacher'|'admin'}` (director institucional) → 201 `Invitation`; `400` para `student`/`superadmin`; `409` e-mail já existente ou convite pendente
> - `PATCH /api/users/:id {name?,status?,password?}` (director institucional/superadmin) → `UserRow`; mudar `role` → `400`
> - `GET /api/classes/:id` → `ClassDetail` com `students` e `invitations` (pendentes)
> - `POST /api/classes/:id/students {email, name?}` (professor titular/director) → `{students, invitations}`; e-mail existente é inscrito; inexistente com `name` gera convite de estudante
> - `DELETE /api/classes/:id/students/:studentId` → `{students, invitations}`
> - `GET /api/invitations` → `Invitation[]` (pendentes); `DELETE /api/invitations/:id` → `{message}`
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

> O superadministrador (`superadmin@engilab.app`, palavra-passe de seed `EngiLab#2026`) e as restantes contas do seed existem na base de dados mas **não são apresentados na página inicial**; podem ser usados escrevendo o e-mail manualmente. A conta de superadministrador é **global** (não pertence a nenhuma instituição) e por isso **não depende de nenhuma licença institucional**: entra mesmo que todas as instituições estejam sem licença.
>
> **Nota sobre a BD live**: na base SQLite live o hash da palavra-passe do superadmin foi alterado em 29/12/2026 às 09:19 UTC via `POST /api/auth/change-password` (registo `auth.change_password` em `audit_logs`), portanto `EngiLab#2026` já não abre essa conta na BD live — use a palavra-passe actualmente definida. `EngiLab#2026` continua a ser a palavra-passe do seed para bases novas. A cópia em Neon preserva o hash actual da BD live.
>
> **Como entrar como superadministrador e trocar os dados de acesso**: em `/login`, escreva `superadmin@engilab.app` e `EngiLab#2026` → «Entrar na plataforma». Depois abra **Configurações** (`/configuracoes`), onde estão disponíveis para qualquer conta:
> - **«E-mail de acesso»** — indique o novo e-mail e a palavra-passe actual → «Alterar e-mail». O login passa a ser feito com o novo e-mail (a sessão actual mantém-se válida).
> - **«Palavra-passe»** — palavra-passe actual, nova palavra-passe e confirmação → «Alterar palavra-passe».
>
> O superadministrador pode assim passar a usar o seu próprio e-mail e a sua própria palavra-passe sem intervenção técnica.

### Contas do seed (10) — palavra-passe `EngiLab#2026`

| E-mail | Papel | Instituição |
|--------|-------|-------------|
| superadmin@engilab.app | superadmin | — (plataforma) |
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
| Damião José | `goldenwine07@gmail.com` | — (definida no registo público de teste) | estudante | ISPT | Registo público às 07:26 de 29/12/2026, antes do fecho do auto-registo (teste do utilizador) |
| **Hélder Manjate** | `helder.manjate@uem.ac.mz` | `EngiLab#Uem2026` | professor | UEM | **Modelo novo**: convite do director institucional UEM (`POST /api/users` → `Invitation`) + registo em `/registo` (08:11) |
| **Rita Chissano** | `rita.chissano@uem.ac.mz` | `EngiLab#Uem2026` | estudante | UEM | **Modelo novo**: pré-registo pelo professor titular na turma (`POST /api/classes/:id/students` com nome + e-mail) + registo em `/registo`; inscrição automática na turma (08:11) |

### Estado actual da BD live (SQLite, 29/12/2026 — espelhada em Neon a 30/12/2026)

| Tabela | Total | Notas |
|--------|-------|-------|
| institutions | 2 | inst-uem, inst-ispt — ambas com licença activa sem prazo |
| users | 17 | 10 seed + 7 criadas por fluxos (1 superadmin + 10 UEM + 6 ISPT) |
| courses | 5 | 4 UEM + 1 ISPT (inclui `LIE` criado pelo director institucional UEM) |
| classes | 7 | 5 UEM + 2 ISPT (inclui a turma criada no fluxo ponta-a-ponta) |
| class_enrollments | 12 | 8 seed + 4 criadas nos fluxos reais |
| activities | 6 | 4 seed + 1 UEM + 1 ISPT criadas nos fluxos reais |
| submissions | 5 | 3 seed + 2 submetidas por Amélia e Bruno |
| projects | 5 | 3 seed + 2 partilhados (UEM e ISPT) |
| experiments | 7 | 6 criadas via API + 1 guardada pelo simulador na interface web |
| materials | 10 | 8 seed + 1 UEM + 1 ISPT criados nos fluxos reais |
| notifications | 22 | inclui boas-vindas, «Convite aceite» (Hélder, Rita) e «Actividade avaliada» |
| audit_logs | 103 | inclui eventos de licença, convites, registos, logins e alteração de palavra-passe do superadmin |
| invitations | 4 | 2 aceites (Hélder Manjate, Rita Chissano) + 2 revogadas em testes da UI; 0 pendentes |

#### Dados e fluxos validados ao vivo (29/12/2026)

- **Modelo de convites ponta-a-ponta (UEM)**:
  - Director institucional UEM convidou **Hélder Manjate** (professor) → `Invitation` `pending` visível em `/api/invitations` e na Administração; antes do registo o login devolvia `401` e a conta não existia.
  - Hélder concluiu `/registo` com o e-mail convidado → conta `teacher` na UEM, convite aceite (desaparece dos pendentes), notificação «Convite aceite» para o director.
  - Hélder (professor titular) criou a turma **«Turma de Ensaio Ponta-a-Ponta»** no curso `LEI` e adicionou **Rita Chissano** (nome + e-mail, ainda sem conta) → convite de estudante pendente na turma («Aguarda registo»).
  - Rita concluiu `/registo` → conta `student` inscrita automaticamente na turma; convite desaparece; a turma passou a mostrar 1 aluna e 0 convites.
  - Hélder adicionou também `estudante@uem.ac.mz` (conta existente) por e-mail → inscrição directa na turma (2 estudantes).
  - Registo sem convite → `403`; convite duplicado → `409`; `PATCH` de `role` → `400`; estudante a tentar adicionar aluno → `403`.
- **Licenças**:
  - Superadmin revogou a licença da UEM na UI (`/instituicoes`) → cartão «Sem licença», contador «Instituições licenciadas» reduziu para 1 e apareceu «Conceder licença».
  - Com a licença revogada: login UEM → `403`; tokens UEM existentes em `/api/auth/me` e `/api/classes` → `403`; `POST /api/users` → `403`; registo por convite pendente → `403`; `/api/public/institutions` deixou de listar a UEM; ISPT continuou a funcionar normalmente.
  - Superadmin concedeu novamente a licença (`active`, sem prazo) → tudo reactivado e o convite pendente pôde ser aceite.
  - `licensedUntil` no passado ou formato inválido → `400`; data de hoje → activo; director institucional não altera licença (campos ignorados em `/api/institution`, `403` em `/api/institutions/:id`).
- **Interface validada no browser** (`http://127.0.0.1:5174`, 0 erros de consola):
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
  - Professor UEM → listar utilizadores/instituições/convites: `403`; aceder à turma de outro docente da mesma instituição: `403`.
  - Instituição sem licença → login, sessões existentes, convites, registos e criação de contas: `403`.

---

## ▶️ Como executar

### 1. Variáveis de ambiente

Copie `.env.example` → `.env` e ajuste se necessário. Em desenvolvimento, os valores por defeito funcionam.

### 2. Instalar dependências

```bash
npm install
```

### 3. Base de dados SQLite (API local)

A API já inclui seed automático (`SEED_ON_START=true`). Se a BD não existir, será criada na inicialização; se existir, `migrate()` aplica alterações aditivas (colunas de licença, tabela `invitations`, backfill das instituições existentes para licença activa sem prazo). Para inspecionar:

```bash
node -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('apps/api/data/engilab.db');console.log(db.prepare('SELECT id,name,license_status,licensed_until FROM institutions').all())"
```

> A BD live (`apps/api/data/engilab.db`) está excluída do Git (`.gitignore`). Num clone novo, o seed cria as 2 instituições licenciadas, as 10 contas seed e os dados de demonstração.
>
> A mesma base está replicada em PostgreSQL no projecto Neon `EngiLab` (`raspy-sunset-54261633`, base `EngiLabdb`) — ver secção «Base de dados Neon». Para ressincronizar após alterações na API local: `npm run db:neon:sync` (requer `.env.local`).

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

**Ou em dois terminais separados** (recomendado neste ambiente, onde a porta 5173 está reservada por outro projecto `Smart-Fuel`):

**Terminal A — API (Fastify)**:
```bash
npm run dev:api
# API em http://localhost:3333 (tsx watch; recarrega ao editar apps/api/src)
```

**Terminal B — Frontend (Vite dev)** na porta 5174:
```bash
cd apps/web
npx vite --port 5174 --strictPort --host 127.0.0.1
# → http://localhost:5174 (proxy /api → http://localhost:3333 definido em apps/web/vite.config.ts)
```

> **Nota**: O `vite.config.ts` define `server.port: 5173` e o proxy `/api` → `http://localhost:3333`. Se a porta 5173 estiver livre, `npm run dev:web` usa-a; neste ambiente usamos 5174 por conflito com outro projecto.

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

npm test      # 26/26 (API: 8 grupos + 18 testes de simuladores)
npm run lint  # ESLint — 0 erros
npm run build # packages + API + web
```

URLs activas neste ambiente:
- Aplicação (build servido pela API): **http://localhost:3333**
- Aplicação em desenvolvimento (Vite + HMR): **http://localhost:5174**
- API: **http://localhost:3333/api/***

---

## 📄 Documentação adicional

- `docs/ARQUITECTURA.md` — Arquitectura detalhada (decisões técnicas, contratos, RLS)
- `docs/API.md` — Contratos de endpoint completos
- `docs/MODELOS_VALIDACAO.md` — Modelos de validação (Zod schemas)
- `docs/ROADMAP_12_FASES.md` — Roadmap detalhado (tabela completa com critérios de conclusão)
- `docs/SUPABASE.md` — Detalhes das migrações Supabase, limitações e considerações
- `docs/NEON.md` — Projecto Neon `EngiLab`, esquema `neon/schema.sql`, sincronização SQLite → Neon e limitações

---

## ⚠️ Limitações honestas

- **Neon**: A base PostgreSQL foi criada e populada no projecto Neon `EngiLab` (`raspy-sunset-54261633`) com o esquema `neon/schema.sql` e 206 registos importados do SQLite. **A API ainda não usa Postgres em runtime** — continua sobre SQLite síncrono (`node:sqlite`); adaptar o data layer para `pg`/Neon é trabalho pendente. Os serviços declarados em `neon.ts` (auth, realtime, bucket `uploads`) não foram provisionados com `neon deploy`.
- **Supabase**: As 3 migrações SQL estão prontas (`0001`, `0002`, `0003`), mas **não foram aplicadas a um projecto Postgres/Supabase real** — o projecto Supabase existente está inactivo, a organização atingiu o limite de 2 projectos gratuitos e o token disponível não tem `organizations_read`. O RLS não foi validado contra Postgres real.
- **E-mail**: Não há envio real de e-mail. Tokens de reposição são devolvidos na resposta da API apenas em `development`; os convites são geridos dentro da plataforma (o convidado usa o e-mail convidado em `/registo`).
- **3D**: Apenas o simulador `sistema-massa-mola` usa Three.js/R3F. Os outros simuladores são 2D (Canvas).
- **Pagamentos/planos**: Apenas metadados (`plan` em institutions); as licenças são concedidas/revogadas manualmente pelo superadmin — não há gateway de pagamento nem renovação automática.
- **Backups/monitorização**: Não implementados.
- **Armazenamento de ficheiros**: URLs em materials são apenas strings; não há upload real para Storage Supabase.
- **Publicação**: O código está publicado no GitHub em <https://github.com/goldenwine07-bit/engilab>; não há pipeline de CI/CD nem deploy automático.
- **Contas antigas**: Amélia, Bruno, Nelson, Sónia e Damião foram criados antes do fecho do auto-registo (ou durante o teste do mesmo). No modelo actual seriam criados apenas por convite; as contas existentes continuam válidas.

---

## 🛡️ Segurança e RLS

- Todas as tabelas têm Row Level Security (RLS) activado nas migrações Supabase; `0003` adiciona `invitations` e o bloqueio por licença em `current_institution_id()`.
- Funções auxiliares no esquema `private` controlam isolamento por instituição e verificação de licença.
- Triggers de guarda impedem alterações indevidas de `institution_id`, `owner_id`, `author_id`, `role`, `email` e da licença institucional.
- **A autorização não vive apenas no frontend** — as queries da API incluem `requireInstitution`, verificações de role e verificação de licença activa em cada pedido autenticado; o registo exige convite pendente.
- Testes de isolamento entre instituições e de licenças/convites fazem parte do suite (`apps/api/test/api.test.ts`, 8 grupos, 26/26).

---

## 📞 Suporte

Para questões sobre este documento, consultar o roadmap completo em `docs/ROADMAP_12_FASES.md` ou contactar a equipa de desenvolvimento.
