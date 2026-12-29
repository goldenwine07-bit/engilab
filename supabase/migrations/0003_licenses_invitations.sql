-- =============================================================================
-- EngiLab — Migração 0003: licenças institucionais e convites (pré-registo)
-- =============================================================================
-- Alinha o Supabase (PostgreSQL) com o modelo de contas fechado da API local:
--   • As instituições só podem ter contas e aceder à plataforma enquanto o
--     superadministrador lhes mantiver uma licença activa (sem prazo ou dentro
--     da validade `licensed_until`).
--   • Não há auto-registo livre. Estudantes são pré-registados pelo professor
--     titular da turma (convite ligado à turma); professores e directores
--     institucionais são convidados pelo director institucional. A conta só
--     nasce quando o convidado conclui o registo com o e-mail convidado.
--   • O perfil (role), a instituição e a turma vêm exclusivamente do convite e
--     não podem ser alterados depois da criação da conta.
--
-- Depende de 0001_schema.sql e 0002_rls.sql.
-- =============================================================================

-- ───────────────────────────── 1. Licenças institucionais ─────────────────────────────

alter table public.institutions
  add column if not exists license_status text not null default 'inactive'
    check (license_status in ('active', 'inactive')),
  add column if not exists licensed_until date,
  add column if not exists licensed_at timestamptz;

comment on column public.institutions.license_status is 'Licença concedida pelo superadministrador (active/inactive).';
comment on column public.institutions.licensed_until is 'Data-limite da licença (null = sem prazo).';
comment on column public.institutions.licensed_at is 'Momento em que a licença foi concedida ou renovada.';

-- Instituições já existentes recebem licença activa sem prazo para não perderem acesso.
update public.institutions
set license_status = 'active',
    licensed_at = coalesce(licensed_at, created_at, now())
where license_status = 'inactive';

-- ───────────────────────────── 2. Convites / pré-registo ─────────────────────────────

create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  class_id uuid references public.classes (id) on delete cascade,
  email text not null check (position('@' in email) > 1),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  role text not null check (role in ('admin', 'teacher', 'student')),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  revoked_at timestamptz,
  constraint invitations_student_requires_class
    check ((role = 'student' and class_id is not null) or (role <> 'student' and class_id is null))
);

create unique index if not exists invitations_pending_email_key
  on public.invitations (lower(email)) where status = 'pending';
create index if not exists invitations_institution_idx on public.invitations (institution_id);
create index if not exists invitations_class_idx on public.invitations (class_id);

comment on table public.invitations is
  'Pré-registo/convite: única via de criação de contas de estudante (via turma) ou de professor/director (via instituição).';

-- ───────────────────────────── 3. Funções auxiliares ─────────────────────────────

create or replace function private.institution_has_active_license(p_institution_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.institutions i
    where i.id = p_institution_id
      and i.status = 'active'
      and i.license_status = 'active'
      and (i.licensed_until is null or i.licensed_until >= current_date)
  );
$$;

-- A instituição actual só é considerada válida se estiver activa E licenciada.
-- Todas as políticas RLS dependem desta função, pelo que revogar a licença
-- bloqueia de imediato o acesso directo à base de dados aos seus utilizadores.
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
    and i.status = 'active'
    and i.license_status = 'active'
    and (i.licensed_until is null or i.licensed_until >= current_date);
$$;

-- ───────────────────────────── 4. Row Level Security ─────────────────────────────

alter table public.invitations enable row level security;

-- Instituições: visitantes só vêem instituições activas E licenciadas.
drop policy if exists institutions_select_anon on public.institutions;
create policy institutions_select_anon
  on public.institutions for select
  to anon
  using (
    status = 'active'
    and license_status = 'active'
    and (licensed_until is null or licensed_until >= current_date)
  );

-- Perfis: administradores e superadmin deixam de poder inserir perfis directamente
-- (contas só nascem por convite, via trigger handle_new_user / service_role).
drop policy if exists profiles_insert_admin on public.profiles;
drop policy if exists profiles_insert_superadmin on public.profiles;

-- Convites: o director institucional gere todos os da sua instituição; o professor
-- apenas os convites de estudante das suas turmas. Só é possível convidar com licença activa.
drop policy if exists invitations_select_admin on public.invitations;
create policy invitations_select_admin
  on public.invitations for select
  to authenticated
  using (private.is_admin() and institution_id = private.current_institution_id());

drop policy if exists invitations_select_teacher on public.invitations;
create policy invitations_select_teacher
  on public.invitations for select
  to authenticated
  using (
    private.current_user_role() = 'teacher'
    and institution_id = private.current_institution_id()
    and role = 'student'
    and class_id is not null
    and private.can_manage_class(class_id)
  );

drop policy if exists invitations_insert_admin on public.invitations;
create policy invitations_insert_admin
  on public.invitations for insert
  to authenticated
  with check (
    private.is_admin()
    and institution_id = private.current_institution_id()
    and private.institution_has_active_license(institution_id)
    and invited_by = auth.uid()
    and status = 'pending'
    and (
      (role in ('admin', 'teacher') and class_id is null)
      or (role = 'student' and class_id is not null and private.can_manage_class(class_id))
    )
  );

drop policy if exists invitations_insert_teacher on public.invitations;
create policy invitations_insert_teacher
  on public.invitations for insert
  to authenticated
  with check (
    private.current_user_role() = 'teacher'
    and institution_id = private.current_institution_id()
    and private.institution_has_active_license(institution_id)
    and invited_by = auth.uid()
    and role = 'student'
    and class_id is not null
    and status = 'pending'
    and private.can_manage_class(class_id)
  );

drop policy if exists invitations_update_admin on public.invitations;
create policy invitations_update_admin
  on public.invitations for update
  to authenticated
  using (private.is_admin() and institution_id = private.current_institution_id())
  with check (private.is_admin() and institution_id = private.current_institution_id());

drop policy if exists invitations_update_teacher on public.invitations;
create policy invitations_update_teacher
  on public.invitations for update
  to authenticated
  using (
    private.current_user_role() = 'teacher'
    and institution_id = private.current_institution_id()
    and role = 'student'
    and class_id is not null
    and private.can_manage_class(class_id)
  )
  with check (
    private.current_user_role() = 'teacher'
    and institution_id = private.current_institution_id()
    and role = 'student'
    and class_id is not null
    and private.can_manage_class(class_id)
  );

drop policy if exists invitations_delete_admin on public.invitations;
create policy invitations_delete_admin
  on public.invitations for delete
  to authenticated
  using (private.is_admin() and institution_id = private.current_institution_id());

-- ───────────────────────────── 5. Criação de contas por convite ─────────────────────────────
-- Substitui o auto-registo livre de 0001:
--   • Sem convite pendente para o e-mail → a criação em auth.users é rejeitada.
--   • Com convite → perfil, instituição, papel e turma vêm do convite; a conta
--     é inscrita na turma (estudantes) e o convite fica aceite.
--   • O superadministrador da plataforma é criado via service_role/Admin API com
--     raw_app_meta_data.engilab_role = 'superadmin' (não pertence a instituição).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce(new.email, ''));
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_app_meta jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  v_name text;
  v_inv public.invitations%rowtype;
begin
  v_name := nullif(btrim(coalesce(v_meta ->> 'name', '')), '');
  if v_name is null then
    v_name := split_part(v_email, '@', 1);
  end if;

  if (v_app_meta ->> 'engilab_role') = 'superadmin' then
    insert into public.profiles (id, institution_id, role, name, email, status, created_at)
    values (new.id, null, 'superadmin', v_name, v_email, 'active', now())
    on conflict (id) do nothing;
    return new;
  end if;

  if v_email = '' then
    raise exception 'E-mail obrigatório para criar conta.' using errcode = '23502';
  end if;

  select * into v_inv
  from public.invitations
  where lower(email) = v_email
    and status = 'pending'
  for update;

  if not found then
    raise exception 'Não é possível criar uma conta sem convite. Peça ao professor (estudantes) ou ao director institucional (docentes) para o adicionar.'
      using errcode = '42501';
  end if;

  if not private.institution_has_active_license(v_inv.institution_id) then
    raise exception 'A instituição não tem uma licença activa. O superadministrador da plataforma tem de a disponibilizar antes de serem criadas contas.'
      using errcode = '42501';
  end if;

  if exists (select 1 from public.profiles p where lower(p.email) = v_email) then
    raise exception 'Já existe uma conta registada com este e-mail.' using errcode = '23505';
  end if;

  insert into public.profiles (id, institution_id, role, name, email, status, created_at)
  values (new.id, v_inv.institution_id, v_inv.role, btrim(v_inv.name), v_email, 'active', now())
  on conflict (id) do nothing;

  if v_inv.role = 'student' and v_inv.class_id is not null then
    insert into public.class_enrollments (class_id, student_id, enrolled_at)
    values (v_inv.class_id, new.id, now())
    on conflict do nothing;
  end if;

  update public.invitations
  set status = 'accepted', accepted_at = now(), accepted_by = new.id
  where id = v_inv.id;

  insert into public.notifications (institution_id, user_id, title, body, type, link)
  values (
    v_inv.institution_id,
    new.id,
    'Bem-vindo ao EngiLab',
    'A sua conta foi criada por convite. Explore os laboratórios virtuais e crie o seu primeiro projecto.',
    'info',
    case
      when v_inv.role = 'student' and v_inv.class_id is not null then '/turmas/' || v_inv.class_id::text
      else '/laboratorios'
    end
  );

  return new;
end;
$$;

-- ───────────────────────────── 6. Guardas actualizadas ─────────────────────────────

-- 6.1 Só o superadministrador altera plano, estado, slug OU licença.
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
    or new.license_status is distinct from old.license_status
    or new.licensed_until is distinct from old.licensed_until
    or new.licensed_at is distinct from old.licensed_at
  ) and not private.is_superadmin() then
    raise exception 'Apenas o superadministrador pode alterar o plano, o estado, o identificador ou a licença da instituição.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- 6.2 O perfil (role), e-mail e instituição de um perfil são imutáveis após a
--     criação (vêm do convite). Administradores apenas alteram nome/estado.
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

  if new.role is distinct from old.role
    or new.email is distinct from old.email
    or new.institution_id is distinct from old.institution_id then
    raise exception 'O perfil, o e-mail e a instituição de uma conta não podem ser alterados após a criação.'
      using errcode = '42501';
  end if;

  if v_uid = old.id then
    if new.status is distinct from old.status then
      raise exception 'Não pode alterar o estado da sua própria conta.' using errcode = '42501';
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
  ) then
    raise exception 'Sem permissão para alterar este perfil.' using errcode = '42501';
  end if;

  if old.role = 'admin' and new.status <> 'active' then
    select count(*) into v_other_admins
    from public.profiles p
    where p.institution_id = old.institution_id
      and p.role = 'admin'
      and p.status = 'active'
      and p.id <> old.id;
    if v_other_admins = 0 then
      raise exception 'A instituição deve manter pelo menos um director institucional activo.' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

-- 6.3 Convites: colunas de identidade imutáveis; estado só avança para aceite/revogado.
create or replace function private.guard_invitation_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.id is distinct from old.id
    or new.institution_id is distinct from old.institution_id
    or new.class_id is distinct from old.class_id
    or new.email is distinct from old.email
    or new.name is distinct from old.name
    or new.role is distinct from old.role
    or new.invited_by is distinct from old.invited_by
    or new.created_at is distinct from old.created_at then
    raise exception 'Os dados essenciais de um convite não podem ser alterados.' using errcode = '42501';
  end if;
  if old.status <> 'pending' and new.status is distinct from old.status then
    raise exception 'Um convite já aceite ou revogado não pode mudar de estado.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists invitations_guard_update on public.invitations;
create trigger invitations_guard_update
  before update on public.invitations
  for each row execute function private.guard_invitation_update();

-- ───────────────────────────── 7. Permissões (grants) ─────────────────────────────

revoke all on table public.invitations from anon, authenticated;
grant select, insert, update, delete on table public.invitations to authenticated;
grant all on table public.invitations to service_role;

-- A função auxiliar de licença é executada apenas no contexto das políticas.
revoke all on function private.institution_has_active_license(uuid) from public;
grant execute on function private.institution_has_active_license(uuid) to authenticated, service_role;
