-- =============================================================================
-- EngiLab — Migração 0004: corrige RLS de SELECT para INSERT/UPDATE ... RETURNING
-- =============================================================================
-- Detectado ao aplicar as migrações num PostgreSQL real (Neon): as políticas
-- `activities_select` e `projects_select` chamavam funções auxiliares que
-- voltavam a consultar a própria tabela (`private.can_view_activity(id)` e
-- `private.can_view_project(id)`). Em `INSERT ... RETURNING` (e `UPDATE ...
-- RETURNING`), o PostgreSQL aplica também a política de SELECT à linha
-- devolvida, mas a subconsulta à mesma tabela não vê a linha acabada de
-- escrever na mesma instrução — resultando em
-- `42501 new row violates row-level security policy`.
--
-- As políticas abaixo avaliam as colunas da própria linha (sem auto-consulta),
-- mantendo exactamente as mesmas regras de visibilidade:
--   • instituição activa/licenciada (private.current_institution_id())
--   • admin vê tudo da instituição
--   • docente vê actividades onde é autor ou titular da turma, e projectos partilhados
--   • estudante vê actividades publicadas/encerradas das turmas onde está inscrito
--     e apenas os seus projectos
--
-- Depende de 0001_schema.sql, 0002_rls.sql e 0003_licenses_invitations.sql.
-- =============================================================================

-- ───────────────────────────── Actividades ─────────────────────────────
drop policy if exists activities_select on public.activities;
create policy activities_select
  on public.activities for select
  to authenticated
  using (
    institution_id = private.current_institution_id()
    and (
      private.current_user_role() = 'admin'
      or (
        private.current_user_role() = 'teacher'
        and (
          author_id = auth.uid()
          or exists (
            select 1
            from public.classes c
            where c.id = class_id
              and c.institution_id = private.current_institution_id()
              and c.teacher_id = auth.uid()
          )
        )
      )
      or (
        status in ('published', 'closed')
        and exists (
          select 1
          from public.class_enrollments e
          where e.class_id = class_id
            and e.student_id = auth.uid()
        )
      )
    )
  );

comment on policy activities_select on public.activities is
  'Visibilidade por instituição/perfil avaliada sobre a própria linha (compatível com INSERT/UPDATE ... RETURNING).';

-- ───────────────────────────── Projectos ─────────────────────────────
drop policy if exists projects_select on public.projects;
create policy projects_select
  on public.projects for select
  to authenticated
  using (
    institution_id = private.current_institution_id()
    and (
      owner_id = auth.uid()
      or private.current_user_role() = 'admin'
      or (private.current_user_role() = 'teacher' and is_shared)
    )
  );

comment on policy projects_select on public.projects is
  'Visibilidade por instituição/perfil avaliada sobre a própria linha (compatível com INSERT/UPDATE ... RETURNING).';
