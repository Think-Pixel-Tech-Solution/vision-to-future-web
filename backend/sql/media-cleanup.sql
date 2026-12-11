-- Apply after team-management.sql. No existing files are queued or deleted by this migration.
begin;

create table public.media_cleanup_jobs (
    id uuid primary key default gen_random_uuid(),
    media_asset_id uuid not null,
    object_key text not null,
    status text not null default 'pending' check (status in ('pending', 'processing', 'retry', 'done', 'manual_review')),
    attempts integer not null default 0,
    last_attempt_at timestamptz,
    next_retry_at timestamptz not null default now(),
    lease_token uuid,
    lease_until timestamptz,
    last_error text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create unique index media_cleanup_active_asset on public.media_cleanup_jobs(media_asset_id)
    where status <> 'done';
alter table public.media_cleanup_jobs enable row level security;
revoke all on public.media_cleanup_jobs from public, anon, authenticated;
grant select, insert, update on public.media_cleanup_jobs to service_role;

-- Serialize reference changes with claiming jobs; processing jobs remain protected
-- even after their lease expires or a worker crashes.
create function public.media_cleanup_reference_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    perform pg_advisory_xact_lock(917321, 1);
    if tg_op <> 'DELETE' then
        if new.media_asset_id is not null and exists (
            select 1 from public.media_cleanup_jobs j
            where j.media_asset_id = new.media_asset_id and j.status in ('processing', 'manual_review')
        ) then
            raise exception 'Media is being cleaned up' using errcode = '23503';
        end if;
        if coalesce(to_jsonb(new)->>tg_argv[0], '') <> '' and
           (tg_op = 'INSERT' or (to_jsonb(old)->>tg_argv[0]) is distinct from (to_jsonb(new)->>tg_argv[0])) and
           exists (select 1 from public.media_cleanup_jobs where status in ('processing', 'manual_review')) then
            raise exception 'Legacy media changes are blocked while cleanup is in progress' using errcode = '55000';
        end if;
    end if;
    if tg_op = 'DELETE' then return old; end if;
    return new;
end;
$$;

create trigger team_media_cleanup_guard before insert or update or delete on public.team_members
for each row execute function public.media_cleanup_reference_guard('legacy_image_url');
create trigger project_media_cleanup_guard before insert or update or delete on public.project_media
for each row execute function public.media_cleanup_reference_guard('legacy_url');
create trigger update_media_cleanup_guard before insert or update or delete on public.project_updates
for each row execute function public.media_cleanup_reference_guard('legacy_image_url');
create trigger blog_media_cleanup_guard before insert or update or delete on public.blog_post_media
for each row execute function public.media_cleanup_reference_guard('legacy_url');

create function public.media_cleanup_asset_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    perform pg_advisory_xact_lock(917321, 1);
    if tg_op = 'DELETE' then
        if current_setting('vtf.cleanup_finish', true) is distinct from 'yes' and exists (
            select 1 from public.media_cleanup_jobs where media_asset_id = old.id and status in ('processing', 'manual_review')
        ) then raise exception 'Object is being cleaned up' using errcode = '55000'; end if;
        return old;
    end if;
    if tg_op = 'INSERT' and exists (
        select 1 from public.media_cleanup_jobs where object_key = new.object_key and status in ('processing', 'manual_review')
    ) then raise exception 'Object is being cleaned up' using errcode = '55000'; end if;
    if tg_op = 'UPDATE' and (old.object_key is distinct from new.object_key or old.id is distinct from new.id) and exists (
        select 1 from public.media_cleanup_jobs where object_key in (old.object_key, new.object_key) and status in ('processing', 'manual_review')
    ) then raise exception 'Object is being cleaned up' using errcode = '55000'; end if;
    return new;
end;
$$;
create trigger media_cleanup_asset_guard before insert or update or delete on public.media_assets
for each row execute function public.media_cleanup_asset_guard();

create function public.queue_removed_team_media() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if old.media_asset_id is not null and
       (tg_op = 'DELETE' or old.media_asset_id is distinct from new.media_asset_id) then
        insert into public.media_cleanup_jobs(media_asset_id, object_key)
        select id, object_key from public.media_assets
        where id = old.media_asset_id and category = 'team'
          and object_key ~ '^team/[0-9a-f-]{36}\.(jpg|png|webp)$'
        on conflict (media_asset_id) where status <> 'done' do nothing;
    end if;
    if tg_op = 'DELETE' then return old; end if;
    return new;
end;
$$;
create trigger queue_removed_team_media after update of media_asset_id or delete on public.team_members
for each row execute function public.queue_removed_team_media();

create function public.media_cleanup_legacy_urls()
returns table(source text, record_id uuid, url text)
language sql security definer set search_path = '' as $$
    select 'team_members', id, legacy_image_url from public.team_members where nullif(btrim(legacy_image_url), '') is not null
    union all select 'project_media', id, legacy_url from public.project_media where nullif(btrim(legacy_url), '') is not null
    union all select 'project_updates', id, legacy_image_url from public.project_updates where nullif(btrim(legacy_image_url), '') is not null
    union all select 'blog_post_media', id, legacy_url from public.blog_post_media where nullif(btrim(legacy_url), '') is not null;
$$;

create function public.media_cleanup_status()
returns jsonb language sql security definer set search_path = '' as $$
    select jsonb_build_object(
        'waiting', count(*) filter (where status in ('pending', 'retry', 'processing')),
        'manual_review', count(*) filter (where status = 'manual_review')
    ) from public.media_cleanup_jobs;
$$;

create function public.media_cleanup_claim()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare job public.media_cleanup_jobs%rowtype;
begin
    perform pg_advisory_xact_lock(917321, 1);
    if exists (select 1 from public.media_cleanup_legacy_urls()) then
        return jsonb_build_object('state', 'legacy_blocked');
    end if;
    if exists (
        select 1 from pg_catalog.pg_constraint c
        where c.contype = 'f' and c.confrelid = 'public.media_assets'::regclass
          and (c.conrelid not in ('public.team_members'::regclass, 'public.project_media'::regclass,
              'public.project_updates'::regclass, 'public.blog_post_media'::regclass)
              or c.conkey <> array[(select a.attnum from pg_catalog.pg_attribute a
                    where a.attrelid = c.conrelid and a.attname = 'media_asset_id')]::smallint[]
              or c.confkey <> array[(select a.attnum from pg_catalog.pg_attribute a
                    where a.attrelid = c.confrelid and a.attname = 'id')]::smallint[])
    ) then return jsonb_build_object('state', 'schema_blocked'); end if;
    update public.media_cleanup_jobs set status = 'manual_review', lease_token = null,
        last_error = 'Worker lease expired too many times; manual review required.', updated_at = now()
    where status = 'processing' and lease_until < now() and attempts >= 8;
    select j.* into job from public.media_cleanup_jobs j
    where ((j.status in ('pending', 'retry') and j.next_retry_at <= now())
           or (j.status = 'processing' and j.lease_until < now()))
      and not exists (select 1 from public.team_members t where t.media_asset_id = j.media_asset_id)
      and not exists (select 1 from public.project_media p where p.media_asset_id = j.media_asset_id)
      and not exists (select 1 from public.project_updates p where p.media_asset_id = j.media_asset_id)
      and not exists (select 1 from public.blog_post_media b where b.media_asset_id = j.media_asset_id)
      and (select count(*) from public.media_assets m where m.object_key = j.object_key) = 1
      and exists (select 1 from public.media_assets m where m.id = j.media_asset_id and m.object_key = j.object_key)
    order by j.created_at for update skip locked limit 1;
    if not found then return jsonb_build_object('state', 'empty'); end if;
    update public.media_cleanup_jobs
       set status = 'processing', attempts = attempts + 1, last_attempt_at = now(),
           lease_token = gen_random_uuid(), lease_until = now() + interval '2 minutes', updated_at = now()
     where id = job.id returning * into job;
    return jsonb_build_object('state', 'claimed', 'id', job.id, 'object_key', job.object_key, 'lease_token', job.lease_token);
end;
$$;

create function public.media_cleanup_finish(p_id uuid, p_token uuid, p_error text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare job public.media_cleanup_jobs%rowtype;
begin
    perform pg_advisory_xact_lock(917321, 1);
    select * into job from public.media_cleanup_jobs where id = p_id and status = 'processing'
        and lease_token = p_token for update;
    if not found then return false; end if;
    if p_error is null then
        -- FK constraints provide a final safety check against unanticipated references.
        perform set_config('vtf.cleanup_finish', 'yes', true);
        delete from public.media_assets where id = job.media_asset_id and object_key = job.object_key;
        update public.media_cleanup_jobs set status = 'done', lease_token = null, lease_until = null,
            last_error = null, updated_at = now() where id = p_id;
    else
        update public.media_cleanup_jobs set status = case when attempts >= 8 then 'manual_review' else 'processing' end,
            last_error = left(p_error, 500), lease_token = null,
            lease_until = now() + least(interval '24 hours', interval '15 minutes' * power(2, least(attempts - 1, 7))),
            next_retry_at = now() + least(interval '24 hours', interval '15 minutes' * power(2, least(attempts - 1, 7))),
            updated_at = now() where id = p_id;
    end if;
    return true;
end;
$$;

revoke all on function public.media_cleanup_reference_guard() from public, anon, authenticated;
revoke all on function public.media_cleanup_asset_guard() from public, anon, authenticated;
revoke all on function public.queue_removed_team_media() from public, anon, authenticated;
revoke all on function public.media_cleanup_legacy_urls() from public, anon, authenticated;
revoke all on function public.media_cleanup_claim() from public, anon, authenticated;
revoke all on function public.media_cleanup_status() from public, anon, authenticated;
revoke all on function public.media_cleanup_finish(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.media_cleanup_legacy_urls(), public.media_cleanup_status(), public.media_cleanup_claim(), public.media_cleanup_finish(uuid, uuid, text) to service_role;
commit;
