-- =============================================================================
-- EngiLab — Migração 0001: esquema relacional (PostgreSQL / Supabase)
-- =============================================================================
-- Equivalente Postgres do esquema SQLite usado pela API local (apps/api/src/db.ts).
-- Diferenças deliberadas:
--   • A tabela `users` da API local chama-se `profiles` e liga-se a `auth.users`
--     (o Supabase Auth é a fonte de verdade das credenciais).
--   • As palavras-passe e os tokens de reposição são geridos pelo Supabase Auth,
--     pelo que não existem as tabelas `password_resets` nem `password_hash`.
--   • Identificadores são UUID (gen_random_uuid()) e datas são timestamptz.
--   • `experiments.parameters/results/summary` são jsonb.
--   • Restrições adicionais de integridade (nota obrigatória quando avaliada,
--     nota não negativa, etc.).
--
-- Aplicar com:  supabase db push   (ou colar no SQL Editor do projecto)
-- =============================================================================

create extension if not exists pgcrypto;

-- ───────────────────────────── Instituições ─────────────────────────────
create table if not exists public.institutions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  plan text not null default 'free' check (plan in ('free', 'premium', 'institutional')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now()
);

-- ───────────── Perfis (espelham `users` da API local; 1:1 com auth.users) ─────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  institution_id uuid references public.institutions (id) on delete cascade,
  role text not null default 'student' check (role in ('superadmin', 'admin', 'teacher', 'student')),
  name text not null check (char_length(btrim(name)) >= 2),
  email text not null,
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create unique index if not exists profiles_email_lower_key on public.profiles (lower(email));
create index if not exists profiles_institution_idx on public.profiles (institution_id);

-- ───────────────────────────── Cursos ─────────────────────────────
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  name text not null check (char_length(btrim(name)) >= 2),
  code text not null check (char_length(btrim(code)) between 2 and 12),
  created_at timestamptz not null default now(),
  unique (institution_id, code)
);

create index if not exists courses_institution_idx on public.courses (institution_id);

-- ───────────────────────────── Turmas ─────────────────────────────
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete restrict,
  teacher_id uuid not null references public.profiles (id) on delete restrict,
  name text not null check (char_length(btrim(name)) >= 2),
  academic_year text not null,
  semester text,
  description text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists classes_institution_idx on public.classes (institution_id);
create index if not exists classes_teacher_idx on public.classes (teacher_id);
create index if not exists classes_course_idx on public.classes (course_id);

-- ───────────────────────────── Matrículas ─────────────────────────────
create table if not exists public.class_enrollments (
  class_id uuid not null references public.classes (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  enrolled_at timestamptz not null default now(),
  primary key (class_id, student_id)
);

create index if not exists class_enrollments_student_idx on public.class_enrollments (student_id);

-- ───────────────────────────── Projectos ─────────────────────────────
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 160),
  description text not null default '',
  is_shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_institution_idx on public.projects (institution_id);
create index if not exists projects_owner_idx on public.projects (owner_id);

-- ───────────────────────────── Experiências dos simuladores ─────────────────────────────
create table if not exists public.experiments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  project_id uuid references public.projects (id) on delete cascade,
  lab_id text not null,
  title text not null,
  parameters jsonb not null default '{}'::jsonb,
  results jsonb,
  summary jsonb not null default '[]'::jsonb,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists experiments_institution_idx on public.experiments (institution_id);
create index if not exists experiments_user_idx on public.experiments (user_id);
create index if not exists experiments_project_idx on public.experiments (project_id);
create index if not exists experiments_lab_idx on public.experiments (lab_id);

-- ───────────────────────────── Materiais de estudo ─────────────────────────────
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  description text not null default '',
  type text not null check (type in ('article', 'video', 'pdf', 'sheet', 'reference', 'slides')),
  area text not null check (area in ('electronica', 'informatica', 'mecanica', 'geral')),
  lab_id text,
  url text,
  content text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists materials_institution_idx on public.materials (institution_id);
create index if not exists materials_author_idx on public.materials (author_id);

-- ───────────────────────────── Actividades ─────────────────────────────
create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 160),
  description text not null default '',
  lab_id text,
  max_grade numeric(5, 2) not null default 20 check (max_grade > 0),
  due_date timestamptz,
  status text not null default 'published' check (status in ('draft', 'published', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists activities_institution_idx on public.activities (institution_id);
create index if not exists activities_class_idx on public.activities (class_id);
create index if not exists activities_author_idx on public.activities (author_id);

-- ───────────────────────────── Submissões ─────────────────────────────
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  activity_id uuid not null references public.activities (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  content text not null default '',
  project_id uuid references public.projects (id) on delete set null,
  status text not null default 'submitted' check (status in ('submitted', 'graded', 'returned')),
  grade numeric(5, 2) check (grade is null or grade >= 0),
  feedback text,
  submitted_at timestamptz not null default now(),
  graded_at timestamptz,
  graded_by uuid references public.profiles (id) on delete set null,
  unique (activity_id, student_id),
  constraint submissions_graded_requires_grade check (status <> 'graded' or grade is not null),
  constraint submissions_returned_has_no_grade check (status <> 'returned' or grade is null)
);

create index if not exists submissions_institution_idx on public.submissions (institution_id);
create index if not exists submissions_activity_idx on public.submissions (activity_id);
create index if not exists submissions_student_idx on public.submissions (student_id);

-- ───────────────────────────── Notificações ─────────────────────────────
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid references public.institutions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text not null default '',
  type text not null default 'info',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_idx on public.notifications (user_id);
create index if not exists notifications_institution_idx on public.notifications (institution_id);

-- ───────────────────────────── Registo de auditoria ─────────────────────────────
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_institution_idx on public.audit_logs (institution_id);
create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc);

-- =============================================================================
-- Funções e gatilhos
-- =============================================================================

-- Mantém `updated_at` actualizado em projectos, materiais e actividades.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

drop trigger if exists materials_set_updated_at on public.materials;
create trigger materials_set_updated_at
  before update on public.materials
  for each row execute function public.set_updated_at();

drop trigger if exists activities_set_updated_at on public.activities;
create trigger activities_set_updated_at
  before update on public.activities
  for each row execute function public.set_updated_at();

-- Cria automaticamente o perfil público quando nasce um utilizador em auth.users.
-- Regras:
--   • Self-registo público (raw_user_meta_data): só pode indicar `name` e
--     `institution_id`; fica SEMPRE com o perfil "student".
--   • Criação por Admin API / service_role (raw_app_meta_data): pode indicar
--     `engilab_role` e `engilab_institution_id` (metadados de aplicação só são
--     graváveis com a chave de serviço).
--   • O superadministrador não pertence a nenhuma instituição.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_app_meta jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  v_institution uuid;
  v_role text := 'student';
  v_name text;
  v_email text := lower(coalesce(new.email, ''));
begin
  v_name := nullif(btrim(coalesce(v_meta ->> 'name', '')), '');
  if v_name is null then
    v_name := split_part(v_email, '@', 1);
  end if;

  if (v_app_meta ->> 'engilab_role') in ('admin', 'teacher', 'student', 'superadmin') then
    v_role := v_app_meta ->> 'engilab_role';
  end if;

  if coalesce(v_app_meta ->> 'engilab_institution_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select i.id into v_institution
    from public.institutions i
    where i.id = (v_app_meta ->> 'engilab_institution_id')::uuid;
  elsif coalesce(v_meta ->> 'institution_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select i.id into v_institution
    from public.institutions i
    where i.id = (v_meta ->> 'institution_id')::uuid
      and i.status = 'active';
  end if;

  if v_role = 'superadmin' then
    v_institution := null;
  end if;

  insert into public.profiles (id, institution_id, role, name, email, status, created_at)
  values (new.id, v_institution, v_role, v_name, v_email, 'active', now())
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill: se o projecto já tiver utilizadores em auth.users sem perfil, cria-os
-- como estudantes (a instituição e o perfil podem depois ser ajustados).
insert into public.profiles (id, name, email, role, status, created_at)
select
  u.id,
  coalesce(
    nullif(btrim(coalesce(u.raw_user_meta_data ->> 'name', '')), ''),
    split_part(coalesce(u.email, ''), '@', 1),
    'Utilizador'
  ),
  lower(coalesce(u.email, '')),
  'student',
  'active',
  coalesce(u.created_at, now())
from auth.users u
on conflict do nothing;
