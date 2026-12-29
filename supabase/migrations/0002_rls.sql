-- =============================================================================
-- EngiLab — Migração 0002: helpers, Row Level Security, guardas e permissões
-- =============================================================================
-- Objectivos:
--   • Isolar cada instituição na própria base de dados (RLS em todas as tabelas
--     com dados institucionais), sem confiar apenas no frontend ou na API.
--   • Reproduzir as regras de autorização da API local (apps/api):
--       - estudante: vê actividades publicadas/encerradas das turmas em que está
--         inscrito, submete trabalho e gere apenas os seus projectos/experiências;
--       - professor: gere as suas turmas (onde é titular), actividades, materiais
--         e submissões; vê projectos partilhados da instituição;
--       - administrador institucional: gere utilizadores, cursos, turmas e todos
--         os projectos/actividades/submissões da sua instituição;
--       - superadministrador: gere instituições e perfis; não acede, por omissão,
--         ao conteúdo académico das instituições.
--   • Impedir escalada de privilégios (alterar o próprio perfil/estado, planos da
--     instituição, notas dadas por estudantes, autoria/instituição de registos).
--
-- As funções auxiliares vivem no esquema `private`, que NÃO é exposto pelo
-- PostgREST. São SECURITY DEFINER (com search_path vazio) para poderem ler
-- `profiles` em políticas da própria tabela `profiles` sem recursão.
--
-- Nota: os pedidos feitos com a chave `service_role` (backend/API, Admin API)
-- ignoram RLS por desenho; as guardas (triggers) deixam passar pedidos sem JWT
-- de utilizador (auth.uid() IS NULL).
-- =============================================================================

create schema if not exists private;

-- =============================================================================
-- 1. Funções auxiliares (esquema private)
-- =============================================================================

create or replace function private.current_institution_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.institution_id
  from public.profiles p
  join public.institutions i on i.id = p.institution_id
  where p.id = auth.uid()
    and p.status = 'active'
    and i.status = 'active';
$$;

create or replace function private.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
    and p.status = 'active';
$$;

create or replace function private.is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.current_user_role() = 'superadmin', false);
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    private.current_user_role() = 'admin' and private.current_institution_id() is not null,
    false
  );
$$;

create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    private.current_user_role() in ('teacher', 'admin') and private.current_institution_id() is not null,
    false
  );
$$;

create or replace function private.course_in_current_institution(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.courses c
    where c.id = p_course_id
      and c.institution_id = private.current_institution_id()
  );
$$;

create or replace function private.teacher_in_current_institution(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user_id
      and p.institution_id = private.current_institution_id()
      and p.role in ('teacher', 'admin')
      and p.status = 'active'
  );
$$;

create or replace function private.student_in_current_institution(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user_id
      and p.institution_id = private.current_institution_id()
      and p.role = 'student'
      and p.status = 'active'
  );
$$;

-- O professor titular da turma ou a administração da instituição podem geri-la.
create or replace function private.can_manage_class(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.classes c
    where c.id = p_class_id
      and c.institution_id = private.current_institution_id()
      and (
        private.current_user_role() = 'admin'
        or (private.current_user_role() = 'teacher' and c.teacher_id = auth.uid())
      )
  );
$$;

create or replace function private.is_enrolled(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.class_enrollments e
    where e.class_id = p_class_id
      and e.student_id = auth.uid()
  );
$$;

create or replace function private.can_view_class(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_manage_class(p_class_id) or private.is_enrolled(p_class_id);
$$;

-- O docente responsável pela turma/actividade (titular ou autor) ou a administração.
create or replace function private.can_manage_activity(p_activity_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.activities a
    join public.classes c on c.id = a.class_id
    where a.id = p_activity_id
      and a.institution_id = private.current_institution_id()
      and (
        private.current_user_role() = 'admin'
        or (
          private.current_user_role() = 'teacher'
          and (c.teacher_id = auth.uid() or a.author_id = auth.uid())
        )
      )
  );
$$;

create or replace function private.can_view_activity(p_activity_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.activities a
    where a.id = p_activity_id
      and a.institution_id = private.current_institution_id()
      and (
        private.can_manage_activity(a.id)
        or (
          a.status in ('published', 'closed')
          and exists (
            select 1 from public.class_enrollments e
            where e.class_id = a.class_id and e.student_id = auth.uid()
          )
        )
      )
  );
$$;

-- Só estudantes inscritos na turma e com a actividade publicada podem submeter.
create or replace function private.can_submit_activity(p_activity_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.activities a
    join public.class_enrollments e
      on e.class_id = a.class_id and e.student_id = auth.uid()
    where a.id = p_activity_id
      and a.institution_id = private.current_institution_id()
      and a.status = 'published'
      and private.current_user_role() = 'student'
  );
$$;

-- Visibilidade de perfis de estudantes por docentes das suas turmas.
create or replace function private.teaches_student(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.class_enrollments e
    join public.classes c on c.id = e.class_id
    where e.student_id = p_student_id
      and c.teacher_id = auth.uid()
      and c.institution_id = private.current_institution_id()
      and private.current_user_role() = 'teacher'
  );
$$;

-- Projectos: o autor; a administração da instituição; docentes apenas se partilhado.
create or replace function private.can_view_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = p_project_id
      and p.institution_id = private.current_institution_id()
      and (
        p.owner_id = auth.uid()
        or private.current_user_role() = 'admin'
        or (private.current_user_role() = 'teacher' and p.is_shared)
      )
  );
$$;

create or replace function private.owns_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = p_project_id
      and p.owner_id = auth.uid()
      and p.institution_id = private.current_institution_id()
  );
$$;

create or replace function private.project_is_shared(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = p_project_id
      and p.institution_id = private.current_institution_id()
      and p.is_shared
  );
$$;

-- =============================================================================
-- 2. Row Level Security
-- =============================================================================

alter table public.institutions enable row level security;
alter table public.profiles enable row level security;
alter table public.courses enable row level security;
alter table public.classes enable row level security;
alter table public.class_enrollments enable row level security;
alter table public.projects enable row level security;
alter table public.experiments enable row level security;
alter table public.materials enable row level security;
alter table public.activities enable row level security;
alter table public.submissions enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

-- ───────────────────────────── institutions ─────────────────────────────
-- O registo público precisa de listar as instituições activas (nome, slug, plano).
drop policy if exists institutions_select_anon on public.institutions;
create policy institutions_select_anon
  on public.institutions for select
  to anon
  using (status = 'active');

drop policy if exists institutions_select_own on public.institutions;
create policy institutions_select_own
  on public.institutions for select
  to authenticated
  using (id = private.current_institution_id() or private.is_superadmin());

drop policy if exists institutions_insert_superadmin on public.institutions;
create policy institutions_insert_superadmin
  on public.institutions for insert
  to authenticated
  with check (private.is_superadmin());

drop policy if exists institutions_update_admin on public.institutions;
create policy institutions_update_admin
  on public.institutions for update
  to authenticated
  using (id = private.current_institution_id() and private.current_user_role() = 'admin')
  with check (id = private.current_institution_id());

drop policy if exists institutions_update_superadmin on public.institutions;
create policy institutions_update_superadmin
  on public.institutions for update
  to authenticated
  using (private.is_superadmin())
  with check (private.is_superadmin());

drop policy if exists institutions_delete_superadmin on public.institutions;
create policy institutions_delete_superadmin
  on public.institutions for delete
  to authenticated
  using (private.is_superadmin());

-- ───────────────────────────── profiles ─────────────────────────────
drop policy if exists profiles_select_self on public.profiles;
create policy profiles_select_self
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

drop policy if exists profiles_select_admin on public.profiles;
create policy profiles_select_admin
  on public.profiles for select
  to authenticated
  using (private.is_admin() and institution_id = private.current_institution_id());

drop policy if exists profiles_select_teacher on public.profiles;
create policy profiles_select_teacher
  on public.profiles for select
  to authenticated
  using (
    private.current_user_role() = 'teacher'
    and institution_id = private.current_institution_id()
    and private.teaches_student(id)
  );

drop policy if exists profiles_select_superadmin on public.profiles;
create policy profiles_select_superadmin
  on public.profiles for select
  to authenticated
  using (private.is_superadmin());

drop policy if exists profiles_insert_admin on public.profiles;
create policy profiles_insert_admin
  on public.profiles for insert
  to authenticated
  with check (
    private.is_admin()
    and institution_id = private.current_institution_id()
    and role in ('student', 'teacher', 'admin')
  );

drop policy if exists profiles_insert_superadmin on public.profiles;
create policy profiles_insert_superadmin
  on public.profiles for insert
  to authenticated
  with check (private.is_superadmin());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists profiles_update_admin on public.profiles;
create policy profiles_update_admin
  on public.profiles for update
  to authenticated
  using (private.is_admin() and institution_id = private.current_institution_id())
  with check (institution_id = private.current_institution_id() and role in ('student', 'teacher', 'admin'));

drop policy if exists profiles_update_superadmin on public.profiles;
create policy profiles_update_superadmin
  on public.profiles for update
  to authenticated
  using (private.is_superadmin())
  with check (private.is_superadmin());

drop policy if exists profiles_delete_superadmin on public.profiles;
create policy profiles_delete_superadmin
  on public.profiles for delete
  to authenticated
  using (private.is_superadmin());

-- ───────────────────────────── courses ─────────────────────────────
drop policy if exists courses_select_institution on public.courses;
create policy courses_select_institution
  on public.courses for select
  to authenticated
  using (institution_id = private.current_institution_id());

drop policy if exists courses_insert_admin on public.courses;
create policy courses_insert_admin
  on public.courses for insert
  to authenticated
  with check (private.is_admin() and institution_id = private.current_institution_id());

drop policy if exists courses_update_admin on public.courses;
create policy courses_update_admin
  on public.courses for update
  to authenticated
  using (private.is_admin() and institution_id = private.current_institution_id())
  with check (private.is_admin() and institution_id = private.current_institution_id());

drop policy if exists courses_delete_admin on public.courses;
create policy courses_delete_admin
  on public.courses for delete
  to authenticated
  using (private.is_admin() and institution_id = private.current_institution_id());

-- ───────────────────────────── classes ─────────────────────────────
drop policy if exists classes_select on public.classes;
create policy classes_select
  on public.classes for select
  to authenticated
  using (
    institution_id = private.current_institution_id()
    and (private.is_admin() or teacher_id = auth.uid() or private.is_enrolled(id))
  );

drop policy if exists classes_insert on public.classes;
create policy classes_insert
  on public.classes for insert
  to authenticated
  with check (
    institution_id = private.current_institution_id()
    and (
      private.is_admin()
      or (private.current_user_role() = 'teacher' and teacher_id = auth.uid())
    )
    and private.course_in_current_institution(course_id)
    and private.teacher_in_current_institution(teacher_id)
  );

drop policy if exists classes_update on public.classes;
create policy classes_update
  on public.classes for update
  to authenticated
  using (private.can_manage_class(id))
  with check (
    institution_id = private.current_institution_id()
    and private.course_in_current_institution(course_id)
    and private.teacher_in_current_institution(teacher_id)
  );

drop policy if exists classes_delete on public.classes;
create policy classes_delete
  on public.classes for delete
  to authenticated
  using (private.can_manage_class(id));

-- ───────────────────────────── class_enrollments ─────────────────────────────
drop policy if exists class_enrollments_select on public.class_enrollments;
create policy class_enrollments_select
  on public.class_enrollments for select
  to authenticated
  using (student_id = auth.uid() or private.can_manage_class(class_id));

drop policy if exists class_enrollments_insert on public.class_enrollments;
create policy class_enrollments_insert
  on public.class_enrollments for insert
  to authenticated
  with check (
    private.can_manage_class(class_id)
    and private.student_in_current_institution(student_id)
  );

drop policy if exists class_enrollments_delete on public.class_enrollments;
create policy class_enrollments_delete
  on public.class_enrollments for delete
  to authenticated
  using (private.can_manage_class(class_id));

-- ───────────────────────────── projects ─────────────────────────────
drop policy if exists projects_select on public.projects;
create policy projects_select
  on public.projects for select
  to authenticated
  using (private.can_view_project(id));

drop policy if exists projects_insert on public.projects;
create policy projects_insert
  on public.projects for insert
  to authenticated
  with check (
    institution_id = private.current_institution_id()
    and owner_id = auth.uid()
  );

drop policy if exists projects_update_owner on public.projects;
create policy projects_update_owner
  on public.projects for update
  to authenticated
  using (owner_id = auth.uid() and institution_id = private.current_institution_id())
  with check (owner_id = auth.uid() and institution_id = private.current_institution_id());

drop policy if exists projects_delete_owner on public.projects;
create policy projects_delete_owner
  on public.projects for delete
  to authenticated
  using (owner_id = auth.uid() and institution_id = private.current_institution_id());

-- ───────────────────────────── experiments ─────────────────────────────
drop policy if exists experiments_select on public.experiments;
create policy experiments_select
  on public.experiments for select
  to authenticated
  using (
    institution_id = private.current_institution_id()
    and (
      user_id = auth.uid()
      or private.current_user_role() = 'admin'
      or (
        private.current_user_role() = 'teacher'
        and project_id is not null
        and private.project_is_shared(project_id)
      )
    )
  );

drop policy if exists experiments_insert on public.experiments;
create policy experiments_insert
  on public.experiments for insert
  to authenticated
  with check (
    institution_id = private.current_institution_id()
    and user_id = auth.uid()
    and (project_id is null or private.owns_project(project_id))
    and private.current_user_role() in ('student', 'teacher', 'admin')
  );

drop policy if exists experiments_delete_owner on public.experiments;
create policy experiments_delete_owner
  on public.experiments for delete
  to authenticated
  using (user_id = auth.uid() and institution_id = private.current_institution_id());

-- ───────────────────────────── materials ─────────────────────────────
drop policy if exists materials_select on public.materials;
create policy materials_select
  on public.materials for select
  to authenticated
  using (institution_id = private.current_institution_id());

drop policy if exists materials_insert_staff on public.materials;
create policy materials_insert_staff
  on public.materials for insert
  to authenticated
  with check (
    institution_id = private.current_institution_id()
    and author_id = auth.uid()
    and private.is_staff()
  );

drop policy if exists materials_update_staff on public.materials;
create policy materials_update_staff
  on public.materials for update
  to authenticated
  using (
    institution_id = private.current_institution_id()
    and (
      private.current_user_role() = 'admin'
      or (private.current_user_role() = 'teacher' and author_id = auth.uid())
    )
  )
  with check (institution_id = private.current_institution_id());

drop policy if exists materials_delete_staff on public.materials;
create policy materials_delete_staff
  on public.materials for delete
  to authenticated
  using (
    institution_id = private.current_institution_id()
    and (
      private.current_user_role() = 'admin'
      or (private.current_user_role() = 'teacher' and author_id = auth.uid())
    )
  );

-- ───────────────────────────── activities ─────────────────────────────
drop policy if exists activities_select on public.activities;
create policy activities_select
  on public.activities for select
  to authenticated
  using (private.can_view_activity(id));

drop policy if exists activities_insert on public.activities;
create policy activities_insert
  on public.activities for insert
  to authenticated
  with check (
    institution_id = private.current_institution_id()
    and author_id = auth.uid()
    and private.current_user_role() in ('teacher', 'admin')
    and private.can_manage_class(class_id)
  );

drop policy if exists activities_update on public.activities;
create policy activities_update
  on public.activities for update
  to authenticated
  using (private.can_manage_activity(id))
  with check (
    institution_id = private.current_institution_id()
    and private.current_user_role() in ('teacher', 'admin')
    and private.can_manage_class(class_id)
  );

drop policy if exists activities_delete on public.activities;
create policy activities_delete
  on public.activities for delete
  to authenticated
  using (private.can_manage_activity(id));

-- ───────────────────────────── submissions ─────────────────────────────
drop policy if exists submissions_select on public.submissions;
create policy submissions_select
  on public.submissions for select
  to authenticated
  using (student_id = auth.uid() or private.can_manage_activity(activity_id));

drop policy if exists submissions_insert_student on public.submissions;
create policy submissions_insert_student
  on public.submissions for insert
  to authenticated
  with check (
    student_id = auth.uid()
    and institution_id = private.current_institution_id()
    and private.can_submit_activity(activity_id)
    and status = 'submitted'
    and grade is null
    and graded_at is null
    and graded_by is null
    and feedback is null
  );

-- O estudante pode criar/actualizar a sua submissão enquanto não estiver avaliada.
drop policy if exists submissions_update_student on public.submissions;
create policy submissions_update_student
  on public.submissions for update
  to authenticated
  using (
    student_id = auth.uid()
    and status in ('submitted', 'returned')
    and private.can_submit_activity(activity_id)
  )
  with check (
    student_id = auth.uid()
    and institution_id = private.current_institution_id()
    and status = 'submitted'
    and grade is null
    and graded_at is null
    and graded_by is null
    and feedback is null
    and private.can_submit_activity(activity_id)
  );

-- O docente responsável (ou administração) avalia ou devolve a submissão.
drop policy if exists submissions_update_grader on public.submissions;
create policy submissions_update_grader
  on public.submissions for update
  to authenticated
  using (private.can_manage_activity(activity_id))
  with check (
    private.can_manage_activity(activity_id)
    and institution_id = private.current_institution_id()
    and status in ('graded', 'returned')
  );

drop policy if exists submissions_delete_grader on public.submissions;
create policy submissions_delete_grader
  on public.submissions for delete
  to authenticated
  using (private.can_manage_activity(activity_id));

-- ───────────────────────────── notifications ─────────────────────────────
-- As notificações são criadas pelo backend (service_role) ou por funções
-- SECURITY DEFINER; o utilizador apenas lê e marca as suas como lidas.
drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own
  on public.notifications for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own
  on public.notifications for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists notifications_delete_own on public.notifications;
create policy notifications_delete_own
  on public.notifications for delete
  to authenticated
  using (user_id = auth.uid());

-- ───────────────────────────── audit_logs ─────────────────────────────
-- Escrita apenas pelo backend (service_role); leitura pela administração.
drop policy if exists audit_logs_select_admin on public.audit_logs;
create policy audit_logs_select_admin
  on public.audit_logs for select
  to authenticated
  using (private.is_admin() and institution_id = private.current_institution_id());

drop policy if exists audit_logs_select_superadmin on public.audit_logs;
create policy audit_logs_select_superadmin
  on public.audit_logs for select
  to authenticated
  using (private.is_superadmin());

-- =============================================================================
-- 3. Guardas (triggers) contra escalada de privilégios e alterações indevidas
--    Passam sem verificação quando não há utilizador autenticado (auth.uid()
--    nulo): service_role, Admin API e SQL Editor.
-- =============================================================================

-- 3.1 Instituições: só o superadministrador altera plano, estado ou slug.
create or replace function private.guard_institution_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.id is distinct from old.id then
    raise exception 'O identificador da instituição não pode ser alterado.' using errcode = '42501';
  end if;
  if (
    new.plan is distinct from old.plan
    or new.status is distinct from old.status
    or new.slug is distinct from old.slug
  ) and not private.is_superadmin() then
    raise exception 'Apenas o superadministrador pode alterar o plano, o estado ou o identificador da instituição.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists institutions_guard_update on public.institutions;
create trigger institutions_guard_update
  before update on public.institutions
  for each row execute function private.guard_institution_update();

-- 3.2 Perfis: um utilizador só altera o próprio nome; administradores gerem a
--     sua instituição sem se rebaixarem/suspenderem nem deixar a instituição
--     sem administradores activos.
create or replace function private.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_other_admins integer;
begin
  if v_uid is null then
    return new;
  end if;

  if new.id is distinct from old.id then
    raise exception 'O identificador do perfil não pode ser alterado.' using errcode = '42501';
  end if;

  if v_uid = old.id then
    if new.role is distinct from old.role
      or new.status is distinct from old.status
      or new.institution_id is distinct from old.institution_id
      or new.email is distinct from old.email then
      raise exception 'Não pode alterar o seu próprio perfil, estado, instituição ou e-mail.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  v_role := private.current_user_role();

  if v_role = 'superadmin' then
    return new;
  end if;

  if not (
    v_role = 'admin'
    and old.institution_id = private.current_institution_id()
    and new.institution_id is not distinct from old.institution_id
  ) then
    raise exception 'Sem permissão para alterar este perfil.' using errcode = '42501';
  end if;

  if new.role not in ('student', 'teacher', 'admin') then
    raise exception 'Perfil inválido.' using errcode = '42501';
  end if;

  if old.role = 'admin' and (new.role <> 'admin' or new.status <> 'active') then
    select count(*) into v_other_admins
    from public.profiles p
    where p.institution_id = old.institution_id
      and p.role = 'admin'
      and p.status = 'active'
      and p.id <> old.id;
    if v_other_admins = 0 then
      raise exception 'A instituição deve manter pelo menos um administrador activo.' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_guard_update on public.profiles;
create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function private.guard_profile_update();

-- 3.3 Turmas: só a administração altera o docente titular.
create or replace function private.guard_class_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.teacher_id is distinct from old.teacher_id and private.current_user_role() <> 'admin' then
    raise exception 'Apenas a administração pode alterar o docente titular da turma.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists classes_guard_update on public.classes;
create trigger classes_guard_update
  before update on public.classes
  for each row execute function private.guard_class_update();

-- 3.4 Colunas de propriedade/âmbito imutáveis em projectos, experiências,
--     materiais, actividades e submissões.
create or replace function private.guard_immutable_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_column text;
begin
  if auth.uid() is null then
    return new;
  end if;
  foreach v_column in array array[
    'institution_id', 'owner_id', 'author_id', 'user_id', 'student_id', 'activity_id', 'class_id'
  ]
  loop
    if (v_old ? v_column) and (v_new ->> v_column) is distinct from (v_old ->> v_column) then
      raise exception 'A coluna % não pode ser alterada.', v_column using errcode = '42501';
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists projects_guard_immutable on public.projects;
create trigger projects_guard_immutable
  before update on public.projects
  for each row execute function private.guard_immutable_columns();

drop trigger if exists experiments_guard_immutable on public.experiments;
create trigger experiments_guard_immutable
  before update on public.experiments
  for each row execute function private.guard_immutable_columns();

drop trigger if exists materials_guard_immutable on public.materials;
create trigger materials_guard_immutable
  before update on public.materials
  for each row execute function private.guard_immutable_columns();

drop trigger if exists activities_guard_immutable on public.activities;
create trigger activities_guard_immutable
  before update on public.activities
  for each row execute function private.guard_immutable_columns();

drop trigger if exists submissions_guard_immutable on public.submissions;
create trigger submissions_guard_immutable
  before update on public.submissions
  for each row execute function private.guard_immutable_columns();

-- 3.5 Submissões: valida a nota face à nota máxima da actividade, preenche
--     graded_by/graded_at e limpa a avaliação anterior quando o estudante
--     reenvia uma submissão devolvida.
create or replace function private.guard_submission_grade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max numeric;
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.status = 'graded' then
    if not private.can_manage_activity(new.activity_id) then
      raise exception 'Apenas docentes responsáveis podem avaliar submissões.' using errcode = '42501';
    end if;
    select a.max_grade into v_max from public.activities a where a.id = new.activity_id;
    if new.grade is null or new.grade < 0 or (v_max is not null and new.grade > v_max) then
      raise exception 'A nota deve ser um valor entre 0 e a nota máxima da actividade (%).', v_max
        using errcode = '22003';
    end if;
    if new.graded_by is null then
      new.graded_by := auth.uid();
    end if;
    if new.graded_at is null then
      new.graded_at := now();
    end if;
  elsif new.status = 'returned' then
    if not private.can_manage_activity(new.activity_id) then
      raise exception 'Apenas docentes responsáveis podem devolver submissões.' using errcode = '42501';
    end if;
    if new.grade is not null then
      raise exception 'Uma submissão devolvida não pode ter nota atribuída.' using errcode = '22003';
    end if;
    if new.graded_by is null then
      new.graded_by := auth.uid();
    end if;
    if new.graded_at is null then
      new.graded_at := now();
    end if;
  elsif new.status = 'submitted' and old.status in ('graded', 'returned') then
    new.grade := null;
    new.feedback := null;
    new.graded_at := null;
    new.graded_by := null;
  end if;

  return new;
end;
$$;

drop trigger if exists submissions_guard_grade on public.submissions;
create trigger submissions_guard_grade
  before update on public.submissions
  for each row execute function private.guard_submission_grade();

-- =============================================================================
-- 4. Permissões (grants)
-- =============================================================================

revoke all on table
  public.institutions,
  public.profiles,
  public.courses,
  public.classes,
  public.class_enrollments,
  public.projects,
  public.experiments,
  public.materials,
  public.activities,
  public.submissions,
  public.notifications,
  public.audit_logs
from anon, authenticated;

-- Visitantes (registo) só podem listar instituições activas.
grant select on table public.institutions to anon;

-- Utilizadores autenticados: privilégios de tabela sujeitos a RLS.
grant select, insert, update, delete on table
  public.institutions,
  public.profiles,
  public.courses,
  public.classes,
  public.class_enrollments,
  public.projects,
  public.experiments,
  public.materials,
  public.activities,
  public.submissions,
  public.notifications,
  public.audit_logs
to authenticated;

-- Funções auxiliares: apenas utilizadores autenticados (e service_role) as podem invocar.
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;
revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;
