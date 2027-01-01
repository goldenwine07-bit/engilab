# EngiLab — Roadmap de Desenvolvimento (12 Fases)

> Linha de base técnica em 29 de Dezembro de 2026. Este documento descreve o estado conhecido e os critérios de conclusão para cada fase.

## Visão geral

O roadmap divide o desenvolvimento do EngiLab em 12 fases consecutivas, desde a fundação inicial até ao lançamento e escala institucional. Cada fase tem objectivos claros, entregáveis principais e critérios de conclusão mensuráveis.

---

## FASE 1. Fundação e interface

| Campo | Conteúdo |
|-------|----------|
| **Objectivo** | Consolidar a base visual e técnica. |
| **Entregáveis principais** | Layout comum, navegação, páginas-base, responsividade, identidade visual e padrões de componentes. |
| **Critério de conclusão** | Rotas estáveis, interface coerente, build limpo e pesquisa validada. |
| **Status** | ✅ Concluído — Estrutura de pastas, App.tsx, MainLayout, Sidebar, Header criados e compilados. Rotas definidas em BrowserRouter. Build bem-sucedido (chunks index ~562 kB). Pesquisa do Header em validação. |

---

## FASE 2. Backend e autenticação

| Campo | Conteúdo |
|-------|----------|
| **Objectivo** | Criar serviços e identidade dos utilizadores. |
| **Entregáveis principais** | API Fastify, Supabase Auth, perfis, sessão, validação e protecção de rotas. |
| **Critério de conclusão** | Registo/login/logout/testados; permissões testadas por perfil; JWT de 12h; erros padronizados. |
| **Status** | ✅ Concluído — Rotas auth completas (register **só por convite**, login com gate de licença, me/change-email/change-password/forgot/reset); superadmin global isento de licença e com troca do próprio e-mail/palavra-passe em Configurações; `useApi` reescrito; `Header.tsx` com fetch de notificações; fotos de perfil (`POST/DELETE /api/auth/me/photo`, upload multipart JPG/PNG/WebP até 2 MB, `users.avatar_url`, avatar no Header/Configurações/Administração/Turmas); gestão global de utilizadores pelo superadmin (`GET/POST/PATCH /api/platform/users`, página `/utilizadores`); ESLint 0 erros; `npm test` 28/28 pass. API em http://localhost:3333 saudável. |

---

## FASE 3. Modelo institucional

| Campo | Conteúdo |
|-------|----------|
| **Objectivo** | Suportar várias instituições com isolamento. |
| **Entregáveis principais** | Tabelas de instituições, utilizadores, cursos, turmas e matrículas; RLS e políticas. |
| **Critério de conclusão** | Testes demonstram que uma instituição não acede aos dados de outra. |
| **Status** | ✅ Parcial — base Neon live tem 2 instituições (inst-uem, inst-ispt) com licença activa sem prazo. Modelo fechado de contas por convite (estudante via turma, docente/director via instituição) e gate de licença activa implementados na API, UI e testes. O superadministrador é uma conta global sem instituição, não depende de licenças e gere instituições, licenças e todas as contas institucionais (directores, professores e estudantes), incluindo criação directa e reposição de acessos. Isolamento testado via API (contas UEM/ISPT respeitam boundaries). **Migrações Supabase 0001–0004 aplicadas e RLS validado em PostgreSQL real** (Neon, base dedicada `engilab_supabase`, 59 verificações com JWT simulado; inclui `0004_fix_rls_returning`); falta aplicar num projecto Supabase Cloud (sem credenciais `SUPABASE_ACCESS_TOKEN`). |

---

## FASE 4. Gestão académica

| Campo | Conteúdo |
|-------|----------|
| **Objectivo** | Entregar fluxos para docentes e estudantes. |
| **Entregáveis principais** | Gestão de turmas, estudantes, materiais, actividades e avaliações. |
| **Critério de conclusão** | Docente cria e acompanha actividades; estudante consulta e submete. |
| **Status** | ✅ Concluído — Rotas de turmas (CRUD, matrícula, desmatrícula, convite de estudante), actividades (CRUD, submissão, avaliação), convites de docentes/directores (`POST /api/users` → `Invitation`; `GET/DELETE /api/invitations`) e perfil imutável, todos os endpoints a funcionar ao vivo. Seed demo com 4 turmas, 8 matrículas, 4 actividades, 3 submissões. |

---

## FASE 5. Motor de simulação

| Campo | Conteúdo |
|-------|----------|
| **Objectivo** | Criar base reutilizável para experiências. |
| **Entregáveis principais** | simulation-core, unidades, parâmetros, estado, resultados, validação e registo de experiências. |
| **Critério de conclusão** | Motor testado com casos de referência e documentação técnica. |
| **Status** | ✅ Concluído — `packages/simulation-core` com tipos base (`LabMetadata`, `ParamValues`, `SummaryItem`, `assertValid`, `requireInRange`). 13 simuladores implementados em 3 áreas com formulas matemáticas completas, compute functions e summarize functions. Testes unitários nos pacotes (electronics, mechanics, informatics: 25+ testes cada). |

---

## FASE 6. Laboratórios de Electrónica

| Campo | Conteúdo |
|-------|----------|
| **Objectivo** | Entregar primeira área científica completa. |
| **Entregáveis principais** | Circuitos, componentes, instrumentos e cálculos elétricos. |
| **Critério de conclusão** | Resultados comparados com cálculos analíticos e casos de teste. |
| **Status** | ✅ Concluído — 4 simuladores Electrónica implementados: `lei-ohm-associacoes`, `circuito-rc`, `divisor-wheatstone`, `filtro-rc`. Cada um com `LabMetadata`, params válidos, compute functions, summarize functions, teoria, procedimentos, referências. Testes: `npm test` Electronics: todos os testes passam ( Lei de Ohm série/paralelo/mista, RC carga/descarga, Ponte de Wheatstone equilíbrio/desequilíbrio, Filtro RC fc/ganho/fase). Backend guarda `parameters/results/summary` por `labId`. |

---

## FASE 7. Laboratórios de Informática

| Campo | Conteúdo |
|-------|----------|
| **Objectivo** | Entregar experiências de computação. |
| **Entregáveis principais** | Lógica digital, redes, arquitectura e programação. |
| **Critério de conclusão** | Experiências executáveis, resultados verificáveis e materiais de apoio. |
| **Status** | ✅ Concluído — 4 simuladores Informática implementados: `portas-logicas`, `subnetting-ipv4`, `ordenacao`, `representacao-inteiros`. Cada um com `LabMetadata`, params, compute functions, expressions booleanas/lógicas. Testes: subnetting (rede/broadcast/hosts utilizáveis), portas lógicas (meio/somador completo/multiplexador), ordenação (bubble/insertion/selection/quick sort), representação de inteiros (complemento para dois/overflow). |

---

## FASE 8. Laboratórios de Mecânica

| Campo | Conteúdo |
|-------|----------|
| **Objectivo** | Entregar experiências mecânicas. |
| **Entregáveis principais** | Forças, movimento, mecanismos e termodinâmica. |
| **Critério de conclusão** | Modelos e resultados validados por referências técnicas. |
| **Status** | ✅ Concluído — 5 simuladores Mecânica implementados: `plano-inclinado`, `movimento-projectil`, `sistema-massa-mola` (3D default), `viga-biapoiada`, `conducao-calor`. Cada um com `LabMetadata`, params, compute functions, expressions físicas. Testes: plano inclinado (deslizamento com atrito/ repouso), projéctil (analítico + arrasto RK4), oscilador massa-mola (regimes/energia), viga biapoiada (reacções/momento flector), condução calor (paredes compostas). |

---

## FASE 9. Projectos e avaliação

| Campo | Conteúdo |
|-------|----------|
| **Objectivo** | Ligar simulações ao ensino. |
| **Entregáveis principais** | Guardar projectos, relatórios, submissões, feedback e rubricas. |
| **Critério de conclusão** | Fluxo completo entre estudante e professor. |
| **Status** | ✅ Concluído — Rotas de projectos (CRUD), experiências (create/delete), submissões de actividades, avaliação de submissões (grade/return), notificações completas. Estudante pode submeter actividade, professor pode avaliar e devolver. Projects guardam owner_id, is_shared. Experimentos guardam parâmetros, results, summary. Notifications flow: create → select own → read-all → read individual. |

---

## FASE 10. 3D avançado e analytics

| Campo | Conteúdo |
|-------|----------|
| **Objectivo** | Aprofundar visualização e acompanhamento. |
| **Entregáveis principais** | Cenas 3D, gráficos, histórico, dashboards e relatórios. |
| **Critério de conclusão** | Desempenho e exactidão avaliados em dispositivos-alvo. |
| **Status** | ⚠️ Em progresso — O simulador `sistema-massa-mola` usa Three.js/R3F/Drei para visualização 3D. Analytics básicos no dashboard (contagens por área). Diagramas de Bode no filtro-rc (frontend). Gráficos de evolução temporal nos simuladores RC e projéctil. Ainda não há dashboard analítico avançado ou comparação de múltiplas experiências graficas. |

---

## FASE 11. Piloto institucional

| Campo | Conteúdo |
|-------|----------|
| **Objectivo** | Testar em contexto real. |
| **Entregáveis principais** | Configuração de uma instituição-piloto, formação, suporte e recolha de feedback. |
| **Critério de conclusão** | Problemas críticos resolvidos e indicadores do piloto avaliados. |
| **Status** | ❌ Não iniciado — Aguardado após conclusão da Fase 10. Requer ambiente Postgres real + domínio/hosting. |

---

## FASE 12. Lançamento e escala

| Campo | Conteúdo |
|-------|----------|
| **Objectivo** | Preparar operação sustentável. |
| **Entregáveis principais** | Hospedagem, backups, monitorização, documentação, suporte e planos. |
| **Critério de conclusão** | Checklist de segurança, disponibilidade, desempenho e operação aprovada. |
| **Status** | ⚠️ Parcial — Base PostgreSQL na Neon (`EngiLab`, `raspy-sunset-54261633`, base `EngiLabdb`) com esquema `neon/schema.sql` (17 tabelas) e API a correr sobre Postgres em runtime (31/12/2026). Faltam: backups, monitorização (Prometheus/Grafana), domínio/SSL, deploy, credenciais reais de e-mail e política de planos. |

---

## Resumo do estado atual (30/dez/2026)

| Fase | Status |
|------|--------|
| 1. Fundação e interface | ✅ |
| 2. Backend e autenticação | ✅ |
| 3. Modelo institucional | ✅ (PostgreSQL Neon `EngiLab` em runtime) |
| 4. Gestão académica | ✅ |
| 5. Motor de simulação | ✅ |
| 6. Laboratórios de Electrónica | ✅ |
| 7. Laboratórios de Informática | ✅ |
| 8. Laboratórios de Mecânica | ✅ |
| 9. Projectos e avaliação | ✅ |
| 10. 3D avançado e analytics | ⚠️ |
| 11. Piloto institucional | ❌ |
| 12. Lançamento e escala | ⚠️ (base Neon provisionada; faltam backups, monitorização, deploy e runtime Postgres) |

---

> **Nota**: Este documento deve ser mantido em `/docs` e atualizado sempre que forem aprovadas alterações à arquitectura, ao modelo de dados, aos módulos ou ao roadmap. A versão actual reflete o estado técnico conhecido em 30 de Dezembro de 2026.
