-- Obsidian Rim-Light : socle Supabase local. À appliquer avec Supabase CLI.
-- Les mutations de version passent par sync_operations ; les clients ne peuvent
-- pas écrire directement operation_log ou snapshots.
create extension if not exists pgcrypto;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 128),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]*$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'member')),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create table public.operation_log (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null unique,
  project_id uuid not null references public.projects(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  base_revision bigint not null check (base_revision >= 0),
  revision bigint not null check (revision > base_revision),
  kind text not null check (kind in ('snapshot.replace', 'snapshot.rollback')),
  snapshot jsonb not null,
  created_at timestamptz not null,
  unique (project_id, revision)
);

create table public.snapshots (
  id uuid primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  revision bigint not null check (revision >= 0),
  name text not null default 'snapshot',
  snapshot jsonb not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (project_id, revision)
);

create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  workflow_id text not null,
  status text not null check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  input jsonb not null default '{}'::jsonb,
  output jsonb,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Security definer est limité à une réponse booléenne sur auth.uid(). Il évite
-- la récursion RLS members <- members sans exposer les autres membres.
create or replace function public.is_project_member(target_project uuid)
returns boolean
language sql stable security definer
set search_path = public, auth, pg_temp
as $$
  select exists (
    select 1 from public.members
    where project_id = target_project and user_id = auth.uid()
  );
$$;

create or replace function public.can_manage_project(target_project uuid)
returns boolean
language sql stable security definer
set search_path = public, auth, pg_temp
as $$
  select exists (
    select 1 from public.projects p
    where p.id = target_project and p.owner_id = auth.uid()
  ) or exists (
    select 1 from public.members m
    where m.project_id = target_project and m.user_id = auth.uid() and m.role in ('owner', 'manager')
  );
$$;

revoke all on function public.is_project_member(uuid) from public;
revoke all on function public.can_manage_project(uuid) from public;
grant execute on function public.is_project_member(uuid) to authenticated;
grant execute on function public.can_manage_project(uuid) to authenticated;

alter table public.projects enable row level security;
alter table public.members enable row level security;
alter table public.operation_log enable row level security;
alter table public.snapshots enable row level security;
alter table public.agent_runs enable row level security;
alter table public.assets enable row level security;

create policy "projects_read_members" on public.projects for select to authenticated
  using (owner_id = auth.uid() or public.is_project_member(id));
create policy "projects_create_owner" on public.projects for insert to authenticated
  with check (owner_id = auth.uid());
create policy "projects_update_manager" on public.projects for update to authenticated
  using (owner_id = auth.uid() or public.can_manage_project(id))
  with check (owner_id = auth.uid() or public.can_manage_project(id));
create policy "projects_delete_owner" on public.projects for delete to authenticated
  using (owner_id = auth.uid());

create policy "members_read_project" on public.members for select to authenticated
  using (public.is_project_member(project_id));
create policy "members_insert_manager" on public.members for insert to authenticated
  with check (public.can_manage_project(project_id));
create policy "members_update_manager" on public.members for update to authenticated
  using (public.can_manage_project(project_id))
  with check (public.can_manage_project(project_id));
create policy "members_delete_manager" on public.members for delete to authenticated
  using (public.can_manage_project(project_id));

create policy "operations_read_members" on public.operation_log for select to authenticated
  using (public.is_project_member(project_id));
create policy "snapshots_read_members" on public.snapshots for select to authenticated
  using (public.is_project_member(project_id));

create policy "agent_runs_read_members" on public.agent_runs for select to authenticated
  using (public.is_project_member(project_id));
create policy "agent_runs_insert_own" on public.agent_runs for insert to authenticated
  with check (member_id = auth.uid() and public.is_project_member(project_id));
create policy "agent_runs_update_own" on public.agent_runs for update to authenticated
  using (member_id = auth.uid() and public.is_project_member(project_id))
  with check (member_id = auth.uid() and public.is_project_member(project_id));

create policy "assets_read_members" on public.assets for select to authenticated
  using (public.is_project_member(project_id));
create policy "assets_insert_member" on public.assets for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.is_project_member(project_id)
    and storage_path like project_id::text || '/%'
  );
create policy "assets_update_member" on public.assets for update to authenticated
  using (
    public.is_project_member(project_id)
    and (created_by = auth.uid() or public.can_manage_project(project_id))
  )
  with check (
    public.is_project_member(project_id)
    and (created_by = auth.uid() or public.can_manage_project(project_id))
    and storage_path like project_id::text || '/%'
  );
create policy "assets_delete_member" on public.assets for delete to authenticated
  using (
    public.is_project_member(project_id)
    and (created_by = auth.uid() or public.can_manage_project(project_id))
  );

-- RPC transactionnelle : retries avec le même operation_id sont idempotents,
-- toute autre version ou tout autre payload avec cet identifiant est refusé.
create or replace function public.sync_operations(
  p_project_id uuid,
  p_member_id uuid,
  p_operations jsonb
)
returns jsonb
language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare
  op record;
  existing public.operation_log%rowtype;
  current_revision bigint;
  acknowledged jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or auth.uid() <> p_member_id then
    raise exception 'MEMBER_MISMATCH' using errcode = '42501';
  end if;
  if not public.is_project_member(p_project_id) then
    raise exception 'PROJECT_MEMBERSHIP_REQUIRED' using errcode = '42501';
  end if;
  if jsonb_typeof(p_operations) <> 'array' or jsonb_array_length(p_operations) > 50 then
    raise exception 'INVALID_BATCH' using errcode = '22023';
  end if;

  select coalesce(max(revision), 0) into current_revision
  from public.operation_log where project_id = p_project_id;

  for op in
    select * from jsonb_to_recordset(p_operations) as x(
      "operationId" uuid,
      "projectId" uuid,
      "memberId" uuid,
      "baseRevision" bigint,
      "revision" bigint,
      kind text,
      snapshot jsonb,
      "createdAt" timestamptz
    )
  loop
    if op."projectId" <> p_project_id or op."memberId" <> p_member_id then
      raise exception 'OPERATION_OWNER_MISMATCH' using errcode = '42501';
    end if;
    if op.kind not in ('snapshot.replace', 'snapshot.rollback') then
      raise exception 'INVALID_OPERATION_KIND' using errcode = '22023';
    end if;

    select * into existing from public.operation_log where operation_id = op."operationId";
    if found then
      if existing.project_id <> p_project_id
        or existing.member_id <> p_member_id
        or existing.base_revision <> op."baseRevision"
        or existing.revision <> op."revision"
        or existing.snapshot <> op.snapshot then
        raise exception 'IDEMPOTENCY_CONFLICT' using errcode = '22023';
      end if;
      acknowledged := acknowledged || to_jsonb(op."operationId");
      continue;
    end if;

    if op."baseRevision" <> current_revision or op."revision" <> current_revision + 1 then
      raise exception 'VERSION_CONFLICT expected_base=% got_base=% got_revision=%',
        current_revision, op."baseRevision", op."revision" using errcode = 'P0001';
    end if;

    insert into public.operation_log (
      operation_id, project_id, member_id, base_revision, revision, kind, snapshot, created_at
    ) values (
      op."operationId", p_project_id, p_member_id, op."baseRevision", op."revision",
      op.kind, op.snapshot, op."createdAt"
    );
    insert into public.snapshots (id, project_id, revision, name, snapshot, created_by, created_at)
    values (op."operationId", p_project_id, op."revision", op.kind, op.snapshot, p_member_id, op."createdAt");
    current_revision := op."revision";
    acknowledged := acknowledged || to_jsonb(op."operationId");
  end loop;

  return jsonb_build_object(
    'projectId', p_project_id,
    'revision', current_revision,
    'acknowledged', acknowledged
  );
end;
$$;

revoke all on function public.sync_operations(uuid, uuid, jsonb) from public;
grant execute on function public.sync_operations(uuid, uuid, jsonb) to authenticated;

-- Bucket privé : aucune URL publique. Les URLs signées sont créées par le
-- serveur avec expiresIn=3600 et ne sont jamais stockées dans Git.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-assets', 'project-assets', false, 52428800,
  array['image/webp', 'image/png', 'image/svg+xml', 'video/mp4', 'application/json', 'model/gltf-binary']
)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "private_assets_read_members" on storage.objects for select to authenticated
  using (
    bucket_id = 'project-assets'
    and public.is_project_member(split_part(name, '/', 1)::uuid)
  );
create policy "private_assets_insert_member" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'project-assets'
    and owner_id = auth.uid()
    and public.is_project_member(split_part(name, '/', 1)::uuid)
  );
create policy "private_assets_update_member" on storage.objects for update to authenticated
  using (
    bucket_id = 'project-assets'
    and (owner_id = auth.uid() or public.can_manage_project(split_part(name, '/', 1)::uuid))
  );
create policy "private_assets_delete_member" on storage.objects for delete to authenticated
  using (
    bucket_id = 'project-assets'
    and (owner_id = auth.uid() or public.can_manage_project(split_part(name, '/', 1)::uuid))
  );
