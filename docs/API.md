# EngiLab — Contratos de API

> Documentação dos endpoints da API Fastify (`apps/api/src/routes/*.ts`). A validação de entrada usa Zod (`apps/api/src/validation.ts`, ver `MODELOS_VALIDACAO.md`).

## Convenções

- **Base URL (dev)**: `http://localhost:3333` (ou `http://localhost:5174/api` via proxy Vite).
- **JSON**: pedidos e respostas em JSON (`Content-Type: application/json`); a única excepção é o upload de foto de perfil (`multipart/form-data`).
- **Erros**: `{ "message": "…", "details"?: { campo: ["…"] }, "code"?: "…" }`. O `code` é usado em casos tratados pelo cliente, p. ex. `EMAIL_NOT_VERIFIED` (login bloqueado até confirmação do e-mail).
  - `400` pedido inválido / regra de negócio; `401` sem sessão ou token inválido; `403` sem permissão, conta suspensa, instituição suspensa, **instituição sem licença activa** ou e-mail por confirmar; `404` recurso não encontrado (ou de outra instituição); `409` conflito (ex.: e-mail duplicado); `413` ficheiro acima do limite (foto de perfil > 2 MB).
- **Autenticação**: `Authorization: Bearer <token>`; JWT de 12 h assinado com `JWT_SECRET`, payload `{ sub: <userId>, ver: <token_version> }`. O `authenticate` compara `ver` com `users.token_version`; alterar a palavra-passe, alterar o e-mail, terminar sessões ou suspender a conta incrementa a versão e invalida os tokens anteriores.
- **Licença institucional**: para além de verificar o estado da conta, o `authenticate` consulta a instituição em cada pedido. Se a licença não estiver activa (`license_status = 'active'` e `licensed_until` nula ou ≥ hoje), todas as rotas autenticadas com instituição respondem `403`. O login e o registo por convite aplicam a mesma regra. O **superadministrador** é uma conta global (`institution_id` nulo) e está **isento** desta verificação: continua a autenticar-se e a gerir instituições/licenças mesmo que nenhuma instituição tenha licença activa.
- **Formato das respostas**: a maioria dos endpoints **devolve o objecto ou array directamente** (sem envelope). Excepções: `GET /api/auth/me`, `PATCH /api/auth/me`, `POST/DELETE /api/auth/me/photo` devolvem `{ user }`; `GET /api/notifications` devolve `{ items, unreadCount }`. O objecto `user` (`AuthUser`) inclui `avatarUrl: string | null`.
- **Isolamento**: todas as rotas autenticadas com instituição usam `requireInstitution(request)` e filtram por `institution_id`; recursos de outra instituição respondem `404`.
- **Paginação**: não existe paginação; listas são limitadas internamente (ex.: experiências `limit` até 200; valores por omissão documentados abaixo).

---

## 1. Autenticação (`routes/auth.ts`)

### `POST /api/auth/register` — público (apenas por convite)
Não existe auto-registo livre. A conta só é criada se existir um **convite pendente** (`invitations.status = 'pending'`) para o e-mail indicado, criado previamente pelo professor (estudante, ligado a uma turma) ou pelo director institucional (professor/director). O papel, a instituição e a turma vêm do convite; se for estudante é inscrito automaticamente na turma. O convite passa a `accepted`; são criadas notificações de boas-vindas e para o autor do convite e registada auditoria.

A conta nasce **com o e-mail por confirmar** e o registo **não inicia sessão**: é enviado um e-mail de confirmação (validade 24 h) e o login só é permitido depois de `POST /api/auth/verify-email`. Em desenvolvimento/testes (`EXPOSE_RESET_TOKENS=true`), a resposta inclui `devConfirmationUrl` com a ligação de confirmação.

**Body**
```json
{ "name": "string (2–120)", "email": "email", "password": "string (8–72)" }
```
**Respostas**
- `201` → `{ message, email, requiresEmailVerification: true, emailDelivery: { provider: 'resend'|'smtp'|'console', status: 'sent'|'logged'|'failed' }, devConfirmationUrl? }`
- `400` dados inválidos (ex.: palavra-passe fraca; o convite não é consumido) · `403` sem convite pendente para o e-mail, instituição suspensa ou **sem licença activa** · `409` já existe conta com este e-mail

### `POST /api/auth/verify-email` — público
Confirma o endereço de e-mail através do token recebido (uso único, validade 24 h; o token é guardado apenas em hash).
**Body**: `{ "token": "string (>=10)" }`
- `200` → `{ message, email }` — conta activada; já é possível iniciar sessão
- `400` token inválido, expirado, já usado ou pertencente a outro e-mail · `403` conta suspensa

### `POST /api/auth/resend-confirmation` — público
Reenvia a ligação de confirmação para uma conta activa ainda por confirmar (os pedidos anteriores ficam invalidados). A resposta é genérica para não revelar se o e-mail existe.
**Body**: `{ "email": "email" }`
- `200` → `{ message, devConfirmationUrl? }` (a ligação só é incluída fora de produção, quando `EXPOSE_RESET_TOKENS=true`)

### `POST /api/auth/login` — público
**Body**: `{ "email": "email", "password": "string" }`
- `200` → `{ token, user: { id, institutionId, institution: { id, name, slug, plan }, role, name, email, avatarUrl, status, createdAt, lastLoginAt } }`
- `401` credenciais inválidas · `403` conta suspensa, instituição suspensa, **instituição sem licença activa** ou **e-mail por confirmar** (`code: "EMAIL_NOT_VERIFIED"`) — a isenção de licença aplica-se ao superadministrador global, cuja conta não tem instituição

### `GET /api/auth/me` — autenticado
- `200` → `{ user }`

### `PATCH /api/auth/me` — autenticado
**Body**: `{ "name": "string (2–120)" }` → `200 { user }`

### `POST /api/auth/me/photo` — autenticado
Carrega ou substitui a foto de perfil do próprio utilizador. A imagem é guardada **na base de dados** (`user_avatars`, coluna `BYTEA`) e `users.avatar_url` passa a apontar para um URL versionado (`/uploads/avatars/<userId>?v=<timestamp>`); o URL anterior deixa de ser válido.
**Body**: `multipart/form-data` com um único ficheiro no campo `photo` (JPG, PNG ou WebP; máximo 2 MB). O tipo real é validado pela assinatura do ficheiro, não pelo MIME/nome enviado.
- `200` → `{ user }` (com `avatarUrl`, ex.: `/uploads/avatars/usr-abc?v=2026-12-30T...Z`)
- `400` sem ficheiro, ficheiro vazio, mais de um ficheiro ou formato inválido (não JPG/PNG/WebP) · `413` acima de 2 MB

### `DELETE /api/auth/me/photo` — autenticado
Remove a foto de perfil da base de dados e limpa `users.avatar_url` (idempotente).
- `200` → `{ user }` (com `avatarUrl: null`)

### `GET /uploads/avatars/:userId` — público
Serve a imagem de perfil guardada em `user_avatars` (cache `immutable`, `X-Content-Type-Options: nosniff`, `ETag` com o SHA-256). Se a query `v` for indicada e não corresponder à versão actual (`updated_at`) → `404`; utilizador sem foto → `404`.

### `POST /api/auth/change-password` — autenticado
Altera a palavra-passe e **revoga todas as outras sessões** (incrementa `users.token_version`); a sessão actual mantém-se com um token novo. Invalida também pedidos de reposição pendentes.
**Body**: `{ "currentPassword": "string", "newPassword": "string (8–72)" }`
- `200` → `{ message, token }` (o cliente deve substituir o token guardado) · `400` palavra-passe actual incorrecta

### `POST /api/auth/change-email` — autenticado
Altera o e-mail de acesso do próprio utilizador (inclui o superadministrador). Exige a palavra-passe actual; o novo e-mail é normalizado para minúsculas. **Revoga todas as sessões** (o token actual deixa de ser válido), marca o novo e-mail como por confirmar, envia uma nova ligação de confirmação e invalida pedidos de reposição pendentes. O login passa a ser feito com o novo e-mail depois de confirmado.
**Body**: `{ "newEmail": "email", "currentPassword": "string" }`
- `200` → `{ message, email, requiresEmailVerification: true, emailDelivery, devConfirmationUrl? }` · `400` palavra-passe actual incorrecta, e-mail inválido ou igual ao actual · `409` já existe conta com esse e-mail

### `POST /api/auth/logout-all` — autenticado
Termina todas as outras sessões (incrementa `token_version`) e devolve um token novo para manter a sessão actual.
- `200` → `{ message, token }`

### `POST /api/auth/forgot-password` — público
**Body**: `{ "email": "email" }` → `200 { message, resetToken? }`. Envia um e-mail de reposição (validade 1 h, uso único); `resetToken` só é incluído quando `EXPOSE_RESET_TOKENS=true` (desenvolvimento/testes). A resposta é genérica para não revelar se o e-mail existe.

### `POST /api/auth/reset-password` — público
**Body**: `{ "token": "string (>=10)", "newPassword": "string (8–72)" }` → `200 { message }`; revoga todas as sessões existentes · `400` token inválido/expirado (validade 1 h, uso único)

### Envio de e-mail
Todos os envios (`email_verification`, `password_reset`, `invitation`) usam o transporte configurado em `config.ts`: `MAIL_TRANSPORT=resend` (HTTP, `RESEND_API_KEY`), `smtp` (`nodemailer`, `SMTP_HOST`/`SMTP_PORT`/`SMTP_SECURE`/`SMTP_USER`/`SMTP_PASS`) ou `console` (regista em `email_outbox` e na consola). Em `auto`, escolhe Resend se houver chave, SMTP se houver host, senão consola. O resultado (`provider`, `status: sent|logged|failed`) fica em `email_outbox` (sem corpo nem token) e, quando aplicável, em `emailDelivery` na resposta; uma falha do fornecedor não faz falhar a operação.

---

## 2. Instituições (`routes/institutions.ts`)

### `GET /api/public/institutions` — público
- `200` → `PublicInstitution[]` (`{ id, name, slug, plan }`) apenas instituições `active` **e com licença activa** (sem prazo ou `licensedUntil` ≥ hoje), ordenadas por nome.

### `GET /api/institution` — autenticado com instituição
- `200` → `InstitutionInfo` (`{ id, name, slug, plan, status, licenseStatus, licensedUntil, licensedAt, licenseActive, createdAt, stats: { users, classes, projects, experiments } }`)
- `licenseActive` é calculado (`licenseStatus === 'active'` e `licensedUntil` nula ou ≥ hoje).

### `PATCH /api/institution` — admin da instituição
**Body**: `{ "name": "string (2–120)" }` → `200 InstitutionInfo`. O director institucional não pode alterar o plano, estado ou licença (campos ignorados na validação).

### `GET /api/institutions` — superadmin
- `200` → `InstitutionInfo[]` (todas, com contagens `stats` e dados de licença)

### `POST /api/institutions` — superadmin
**Body**: `{ "name", "slug" (regex `^[a-z0-9]+(?:-[a-z0-9]+)*$`, 2–40), "plan" ("free"|"premium"|"institutional", default "free"), "licensedUntil"? (AAAA-MM-DD | null; omitido/null = sem prazo), "adminName", "adminEmail", "adminPassword" }`
- `201` → `InstitutionInfo` — cria a instituição **já com licença activa** (`licenseStatus: 'active'`, `licensedAt = agora`) e a primeira conta de director institucional
- `400` data de validade inválida ou no passado · `409` slug ou e-mail duplicado

### `PATCH /api/institutions/:id` — superadmin
**Body (parcial)**: `{ "name"?, "plan"?, "status"? ("active"|"suspended"), "licenseStatus"? ("active"|"inactive"), "licensedUntil"? (AAAA-MM-DD | null) }`
- `200` → `InstitutionInfo` · `400` data de validade inválida/no passado quando a licença fica activa
- Conceder (`licenseStatus: 'active'`) actualiza `licensedAt`; revogar (`inactive`) bloqueia de imediato login, sessões existentes, criação de contas/convites e registos por convite dessa instituição. Passar `licensedUntil: null` remove o prazo.

---

## 3. Utilizadores (`routes/users.ts`)

### `GET /api/users` — admin (própria instituição)
> O superadministrador não usa estas rotas institucionais (exigem instituição); usa `/api/platform/users`.
**Query**: `role?` (`admin`|`teacher`|`student`), `q?` (nome/e-mail)
- `200` → `UserRow[]` (`{ id, institutionId, role, name, email, avatarUrl, status, createdAt, lastLoginAt }`)

### `POST /api/users` — admin (convidar docente/director)
Deixa de criar contas directamente: cria um **convite de pré-registo** (`Invitation`, estado `pending`) para um professor ou director institucional. A conta só nasce quando o convidado concluir `POST /api/auth/register` com este e-mail. Exige licença activa na instituição.
**Body**: `{ "name", "email", "role": "teacher"|"admin" }`
- `201` → `Invitation` (`{ id, institutionId, classId, className, email, name, role, status, invitedBy, invitedByName, createdAt, acceptedAt, revokedAt }`); é enviado um e-mail de convite com a ligação para `/registo`.
- `400` papel inválido (ex.: `student` — estudantes são adicionados na turma; `superadmin` proibido) · `403` sem licença activa · `409` já existe conta ou convite pendente para o e-mail
- (Superadmin não tem instituição associada: esta rota destina-se ao director institucional.)

### `PATCH /api/users/:id` — admin (da sua instituição)
**Body (parcial)**: `{ "name"?, "status"? ("active"|"suspended"), "password"? }`
- `200` → `UserRow` · `400` tentar alterar `role` (o perfil vem do convite e é imutável), suspender-se a si próprio ou deixar a instituição sem director institucional activo · `404` utilizador de outra instituição. Repor a palavra-passe ou suspender a conta incrementa `token_version` e revoga as sessões activas; repor a palavra-passe invalida pedidos de reposição pendentes.

### `GET /api/platform/users` — superadmin (gestão global)
**Query**: `institutionId?`, `role?` (`admin`|`teacher`|`student`), `q?` (nome/e-mail)
- `200` → `PlatformUser[]` — todas as contas institucionais de todas as instituições (`{ id, institutionId, institutionName, institutionSlug, role, name, email, avatarUrl, status, createdAt, lastLoginAt }`). Nunca inclui o superadmin nem contas sem instituição.
- `401` sem sessão · `403` qualquer perfil que não seja `superadmin`.

### `POST /api/platform/users` — superadmin (criação directa)
Cria uma conta institucional **sem convite**. Destina-se à recuperação de acessos (ex.: instituição sem director activo ou e-mail de director inacessível). Exige que a instituição exista (`404`) e tenha **licença activa e estado `active`** (`403`).
**Body**: `{ "institutionId", "role": "admin"|"teacher"|"student", "name", "email", "password" }`
- `201` → `PlatformUser` — conta já activa, com notificação de boas-vindas; convites pendentes para o mesmo e-mail são revogados; auditoria `platform.user.create`.
- `400` validação/perfil inválido (inclui `superadmin`) · `403` sem licença activa · `404` instituição inexistente · `409` e-mail já registado.

### `PATCH /api/platform/users/:id` — superadmin (gestão global)
**Body (parcial)**: `{ "name"?, "email"?, "status"? ("active"|"suspended"), "password"? }`
- `200` → `PlatformUser`; alterações de e-mail/palavra-passe mudam de imediato as credenciais de login; e-mail em uso → `409`; eventual convite pendente para o novo e-mail é revogado; auditoria `platform.user.update`. Alterar o e-mail marca-o como verificado (conta directa) e cancela confirmações pendentes; alterar e-mail, repor palavra-passe ou suspender a conta incrementa `token_version` e revoga todas as sessões activas.
- `400` validação · `404` conta inexistente, de outra natureza ou o próprio superadmin. `role` e `institutionId` são imutáveis (ignorados na validação). Suspender invalida sessões activas de imediato; reactivar repõe o acesso.

### `GET /api/invitations` — admin (instituição)
- `200` → `Invitation[]` — convites com estado `pending` da instituição (docentes/directores convidados e estudantes ainda sem conta, com `className`).

### `DELETE /api/invitations/:id` — admin ou professor (apenas convites de estudante)
- Revoga um convite pendente (`status = 'revoked'`, `revokedAt`); o convidado deixa de poder criar conta com esse e-mail. Qualquer professor da instituição pode revogar convites de **estudante**; convites de docente/director só pelo admin.
- `200 { message }` · `400` convite já não está pendente · `403` professor a tentar revogar convite de docente/director · `404` convite inexistente ou de outra instituição.

### `POST /api/invitations/:id/resend` — admin ou professor (apenas convites de estudante)
- Reenvia o e-mail do convite pendente para o endereço convidado (regista auditoria `invitation.resend`).
- `200 { message }` · `400`/`403` convite não pendente ou sem permissão · `404` convite inexistente ou de outra instituição.

---

## 4. Cursos e Turmas (`routes/academic.ts`)

### `GET /api/courses` — autenticado
- `200` → `Course[]` (`{ id, name, code, createdAt, classCount }`) da instituição.

### `POST /api/courses` — admin
**Body**: `{ "name": "string (2–160)", "code": "string (2–12, convertido para maiúsculas)" }`
- `201` → `Course` · `409` código duplicado na instituição

### `PATCH /api/courses/:id` — admin
**Body (parcial)**: `{ "name"?, "code"? }` → `200 Course`

### `DELETE /api/courses/:id` — admin
- `200 { message }` · `409` se existirem turmas associadas (curso em uso)

### `GET /api/classes` — autenticado
- `admin`: todas as turmas da instituição; `teacher`: todas as turmas da instituição (as suas e as dos colegas); `student`: turmas onde está inscrito (`enrolled: true`).
- `200` → `ClassRoom[]` (`{ id, institutionId, name, academicYear, semester, description, courseId, courseName, courseCode, teacherId, teacherName, createdAt, studentCount, activityCount, enrolled? }`)

### `POST /api/classes` — teacher / admin
**Body**: `{ "name" (2–140), "courseId", "academicYear" (1–20), "semester"?, "description"?, "teacherId"? }`
- Teacher cria com `teacherId = próprio`; admin pode indicar `teacherId` (docente activo da instituição).
- `201` → `ClassRoom` · `400` curso/docente inválido

### `GET /api/classes/:id` — admin, qualquer docente da instituição ou estudante inscrito
- `200` → `ClassDetail` (inclui `students: ClassStudent[]`, `invitations: Invitation[]` — convites de estudante pendentes da turma, vazio para estudantes —, `activities: Activity[]`, `activityCount`); estudante só vê actividades publicadas/encerradas e `enrolled: true`. Docentes de turmas alheias vêem a turma, estudantes e actividades publicadas dos colegas (sem submissões nem rascunhos).
- `403` estudante não inscrito · `404` outra instituição

### `PATCH /api/classes/:id` — admin ou docente titular
**Body (parcial)**: `{ "name"?, "courseId"?, "academicYear"?, "semester"?, "description"?, "teacherId"? }` (só admin altera `teacherId`)
- `200` → `ClassRoom`

### `DELETE /api/classes/:id` — admin ou docente titular
- `200 { message }`

### `POST /api/classes/:id/students` — admin ou **qualquer docente da instituição**
**Body**: `{ "email": "email", "name"?: "string (2–120)" }`
- Se já existir **estudante activo** com esse e-mail na instituição → inscreve-o imediatamente na turma.
- Se o e-mail não tiver conta → exige `name` e cria um **convite de estudante** (`role: 'student'`, `classId` = esta turma) que fica pendente até o estudante concluir `/registo`; nesse momento é inscrito automaticamente. Exige licença activa e envia um e-mail de convite com a ligação para `/registo`.
- `201` → `{ students: ClassStudent[], invitations: Invitation[] }` (listas actualizadas)
- `400` e-mail sem conta e sem `name`, ou estudante suspenso · `404` e-mail pertencente a outra instituição · `409` estudante já inscrito, conta com outro papel (ex.: docente) ou já existe convite pendente para o e-mail. A edição/eliminação da turma (`PATCH/DELETE /api/classes/:id`) continua restrita ao docente titular e ao admin.

### `DELETE /api/classes/:id/students/:studentId` — admin ou qualquer docente da instituição
- `200` → `{ students: ClassStudent[], invitations: Invitation[] }` · `404` não inscrito

---

## 5. Actividades, Submissões e Avaliação (`routes/activities.ts`)

### `GET /api/activities` — autenticado
**Query**: `status?` (`draft`|`published`|`closed`), `q?`, `classId?`
- `200` → `Activity[]` (`{ id, institutionId, classId, className, title, description, labId, maxGrade, dueDate, status, authorId, authorName, createdAt, updatedAt, submissionCount?, gradedCount?, enrollmentCount?, mySubmission? }`)
- Estudantes só vêem actividades publicadas/encerradas das turmas onde estão inscritos, com `mySubmission` preenchido.
- Docentes vêem actividades das suas turmas e aquelas de que são autores; admin vê todas da instituição.

### `GET /api/activities/:id` — autenticado
- Estudante inscrito: `ActivityDetail` com `mySubmission` e sem lista de submissões (`403` se não inscrito; `404` rascunho).
- Docente responsável/admin: `ActivityDetail` com `submissions: Submission[]`.
- Outro docente da instituição: `ActivityDetail` **sem `submissions`** para actividades publicadas/encerradas (rascunhos de colegas → `403`; outra instituição → `404`).

### `POST /api/activities` — teacher / admin com gestão da turma
**Body**: `{ "classId", "title" (2–180), "description"?, "labId"? (validado contra o catálogo), "maxGrade"? (0.1–100, default 20), "dueDate"? (ISO ou null), "status"?: "draft"|"published"|"closed" (default "published") }`
- `201` → `ActivityDetail` (`submissions: []`); se publicada notifica os estudantes inscritos.

### `PATCH /api/activities/:id` — teacher responsável / admin
**Body (parcial)**: `{ "title"?, "description"?, "labId"?, "maxGrade"?, "dueDate"?, "status"? }`
- `200` → `ActivityDetail`

### `DELETE /api/activities/:id` — teacher responsável / admin
- `200 { message }`

### `POST /api/activities/:id/submissions` — estudante inscrito
**Body**: `{ "content"?: "string (<=10000)", "projectId"?: "id de projecto próprio" | null }` (pelo menos `content` ou `projectId`)
- `201` → `Submission` (ou `200` se estiver a reenviar uma submissão devolvida/em submissão)
- `400` actividade não publicada / sem conteúdo nem projecto / projecto inválido · `403` não inscrito ou projecto de outro autor · `404` actividade de outra instituição · `409` submissão já avaliada (não pode ser alterada)
- Notifica o autor da actividade.

### `GET /api/activities/:id/submissions` — teacher responsável / admin
- `200` → `Submission[]` · `403` estudantes ou docente não responsável (inclui colegas da mesma instituição) · `404` outra instituição

### `PATCH /api/submissions/:id/grade` — teacher responsável / admin
**Body**: `{ "status"?: "graded"|"returned" (default "graded"), "grade"?: number (0..maxGrade; obrigatório se graded), "feedback"?: "string (<=4000)" }`
- `200` → `Submission` · `400` nota em falta/fora do intervalo · `403` estudante ou docente não responsável · `404` outra instituição
- `graded`: guarda nota/feedback, `gradedBy`, `gradedAt` e notifica o estudante («Actividade avaliada»). `returned`: limpa a nota e notifica «Submissão devolvida para revisão».

### Estrutura `Submission`
`{ id, activityId, activityTitle?, className?, maxGrade?, studentId, studentName, studentEmail?, content, projectId, projectTitle?, status: "submitted"|"graded"|"returned", grade, feedback, submittedAt, gradedAt }`

---

## 6. Projectos e Experiências (`routes/projects.ts`)

### `GET /api/projects` — autenticado
- Estudante: apenas os seus projectos. Docente: os seus + projectos partilhados (`is_shared`) da instituição. Admin: todos da instituição.
- `200` → `ProjectSummary[]` (`{ id, institutionId, ownerId, ownerName, title, description, isShared, experimentCount, createdAt, updatedAt }`)

### `GET /api/projects/:id` — dono, admin ou docente (se partilhado)
- `200` → `ProjectDetail` (`ProjectSummary & { experiments: ExperimentRecord[] }`) · `404` outra instituição (mesmo que partilhado) · `403` docente em projecto não partilhado

### `POST /api/projects` — autenticado
**Body**: `{ "title" (2–160), "description"?, "isShared"? (boolean, default false) }` → `201 ProjectSummary`

### `PATCH /api/projects/:id` — apenas o dono
**Body (parcial)**: `{ "title"?, "description"?, "isShared"? }` → `200 ProjectSummary` · `403` se não for o dono

### `DELETE /api/projects/:id` — apenas o dono
- `200 { message }` · `403` se não for o dono

### `GET /api/experiments` — autenticado
**Query**: `projectId?`, `labId?`, `limit?` (1–200, default 100)
- Estudante: só as suas; docente: as suas + de projectos partilhados da instituição; admin: todas da instituição.
- `200` → `ExperimentRecord[]` (`{ id, institutionId, userId, userName, projectId, projectTitle, labId, title, parameters, results, summary, notes, createdAt }`)

### `POST /api/experiments` — autenticado com instituição
**Body**
```json
{
  "projectId": "id de projecto próprio ou null (opcional)",
  "labId": "id de laboratório do catálogo (obrigatório)",
  "title": "string (1–160)",
  "parameters": { "chave": "string | number | boolean" },
  "results": "qualquer JSON",
  "summary": [{ "label": "string", "value": "string", "unit"?: "string", "highlight"?: true }],
  "notes"?: "string (<=4000)"
}
```
- `201` → `ExperimentRecord` · `400` `labId` inválido, parâmetros não primitivos ou projecto inexistente/de outro dono

### `DELETE /api/experiments/:id` — apenas o autor
- `200 { message }` · `403` se não for o autor

---

## 7. Materiais (`routes/materials.ts`)

### `GET /api/materials` — autenticado
**Query**: `area?`, `type?`, `labId?`, `q?` — devolve materiais da instituição.
- `200` → `Material[]` (`{ id, institutionId, authorId, authorName, title, description, type, area, labId, url, content, createdAt, updatedAt }`)

### `GET /api/materials/:id` — autenticado
- `200` → `Material` · `404` outra instituição

### `POST /api/materials` — teacher / admin
**Body**: `{ "title" (2–180), "description"?, "type": "article"|"video"|"pdf"|"sheet"|"reference"|"slides", "area": "electronica"|"informatica"|"mecanica"|"geral", "labId"?, "url"?, "content"? }`
- `201` → `Material`; `reference` exige `labId`, `url` ou `content`.

### `PATCH /api/materials/:id` — admin ou autor (teacher)
**Body (parcial)**: `{ "title"?, "description"?, "type"?, "area"?, "labId"?, "url"?, "content"? }` → `200 Material`

### `DELETE /api/materials/:id` — admin ou autor (teacher)
- `200 { message }`

---

## 8. Dashboard, Relatórios, Pesquisa, Notificações e Laboratórios

### `GET /api/dashboard` — autenticado
- `200` → `{ role, stats: [{ key, label, value, hint }], deadlines: [{ id, title, dueDate, className, activityId, submitted? }], recent: [{ id, title, subtitle, date, link, kind }] }`
- `student`: laboratórios disponíveis, turmas inscritas, projectos, experiências, actividades pendentes, média das avaliações (todas reais).
- `teacher`: turmas, estudantes, actividades publicadas, submissões por avaliar, projectos partilhados.
- `admin`: utilizadores, turmas, projectos, experiências, submissões por avaliar (contagens reais da instituição).
- `superadmin`: instituições, contas activas, turmas, projectos, experiências (globais).

### `GET /api/reports/overview` — teacher / admin
- Docente: apenas turmas onde é titular; admin: toda a instituição.
- `200` → `{ totals: { classes, students, activities, submissions, graded, pending, averageGrade, experiments }, submissionsByStatus, labUsage, classPerformance, recentSubmissions }`

### `GET /api/search?q=` — autenticado
- `200` → `{ labs: LabMetadata[], materials: Material[], activities: Activity[], projects: ProjectSummary[] }` (resultados filtrados pela instituição; `q` vazio devolve listas vazias)

### `GET /api/notifications` — autenticado
- `200` → `{ items: [{ id, title, body, type, link, readAt, createdAt }], unreadCount }`

### `POST /api/notifications/read-all` — autenticado
- `200 { message }`

### `PATCH /api/notifications/:id/read` — autenticado
- `200 NotificationItem` · `404` notificação de outro utilizador

### `GET /api/labs` — público
- `200` → `LabMetadata[]` (13 laboratórios: id, area, mode, difficulty, durationMinutes, title, summary, objectives, theory, procedure, formulas, references, parameters)

### `GET /api/labs/:id` — público
- `200` → `LabMetadata` · `404` laboratório inexistente

### `GET /api/health` — público
- `200 { status: "ok", timestamp }`

---

## 9. SPA e ficheiros estáticos

- `GET /api/*` desconhecido → `404` JSON.
- Fora de `/api/*`: a API serve `apps/web/dist` (`@fastify/static`) e faz fallback para `index.html` em rotas SPA (ex.: `/actividades/:id`).
