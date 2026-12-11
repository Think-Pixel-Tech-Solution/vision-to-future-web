-- Apply once in the Supabase SQL editor. No existing team or media data is deleted.
begin;

create table if not exists public.team_upload_operations (
    id uuid primary key,
    object_key text not null unique,
    status text not null check (status in ('pending', 'uploaded', 'complete', 'failed')),
    last_error text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
alter table public.team_upload_operations enable row level security;
revoke all on public.team_upload_operations from public, anon, authenticated;
grant select, insert, update on public.team_upload_operations to service_role;

create or replace function public.team_snapshot()
returns jsonb
language sql
security invoker
set search_path = ''
as $$
    with members as (
        select t.id, t.name, t.role, t.department, t.experience, t.bio, t.skills,
               t.linkedin, t.display_order, t.status, t.director, t.media_asset_id,
               t.legacy_image_url, t.updated_at, m.public_url
        from public.team_members t
        left join public.media_assets m on m.id = t.media_asset_id
    ), snapshot as (
        select coalesce(jsonb_agg(to_jsonb(members) order by id), '[]'::jsonb) as records
        from members
    )
    select jsonb_build_object('members', records, 'version', md5(records::text)) from snapshot;
$$;

create or replace function public.team_save(p_members jsonb, p_version text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
    item jsonb;
    existing jsonb;
    ids uuid[] := '{}';
    member_id uuid;
    asset_id uuid;
    existing_row public.team_members%rowtype;
begin
    if jsonb_typeof(p_members) is distinct from 'array' or jsonb_array_length(p_members) > 100 then
        raise exception 'Invalid team draft' using errcode = '22023';
    end if;
    lock table public.team_members in share row exclusive mode;
    existing := public.team_snapshot();
    if p_version is null or p_version <> existing->>'version' then
        raise exception 'Team has changed' using errcode = '40001';
    end if;

    for item in select value from jsonb_array_elements(p_members) loop
        if jsonb_typeof(item) <> 'object'
           or jsonb_typeof(item->'name') is distinct from 'string'
           or length(btrim(item->>'name')) not between 1 and 160
           or jsonb_typeof(item->'role') is distinct from 'string'
           or length(btrim(item->>'role')) not between 1 and 160
           or jsonb_typeof(item->'experience') is distinct from 'string'
           or length(item->>'experience') > 200
           or jsonb_typeof(item->'bio') is distinct from 'string'
           or length(item->>'bio') > 2000
           or jsonb_typeof(item->'skills') is distinct from 'string'
           or length(item->>'skills') > 500
           or jsonb_typeof(item->'director') is distinct from 'boolean'
           or jsonb_typeof(item->'preserve_legacy') is distinct from 'boolean'
           or jsonb_typeof(item->'status') is distinct from 'string'
           or (item->>'status') not in ('active', 'inactive')
           or coalesce(item->>'display_order', '') !~ '^(0|[1-9][0-9]{0,8})$'
           or exists (select 1 from jsonb_object_keys(item) k
               where k not in ('id', 'name', 'role', 'experience', 'bio', 'skills',
                               'display_order', 'status', 'director', 'media_asset_id', 'preserve_legacy'))
        then
            raise exception 'Invalid team member' using errcode = '22023';
        end if;
        member_id := coalesce(nullif(item->>'id', '')::uuid, gen_random_uuid());
        if member_id = any(ids) then
            raise exception 'Duplicate team member' using errcode = '22023';
        end if;
        ids := array_append(ids, member_id);
        asset_id := nullif(item->>'media_asset_id', '')::uuid;
        if asset_id is not null and not exists (
            select 1 from public.media_assets where id = asset_id and category = 'team'
        ) then
            raise exception 'Invalid team media' using errcode = '22023';
        end if;
    end loop;
    if (select count(*) from jsonb_array_elements(p_members) v where v->>'director' = 'true') > 1 then
        raise exception 'Only one managing director is permitted' using errcode = '22023';
    end if;

    ids := '{}';
    update public.team_members set director = false where director;
    for item in select value from jsonb_array_elements(p_members) loop
        member_id := coalesce(nullif(item->>'id', '')::uuid, gen_random_uuid());
        ids := array_append(ids, member_id);
        asset_id := nullif(item->>'media_asset_id', '')::uuid;
        select * into existing_row from public.team_members where id = member_id;
        if not found and item->>'id' is not null then
            raise exception 'Team member not found' using errcode = '22023';
        end if;
        insert into public.team_members
            (id, name, role, experience, bio, skills, display_order, status, director,
             media_asset_id, legacy_image_url, updated_at)
        values
            (member_id, btrim(item->>'name'), btrim(item->>'role'), btrim(item->>'experience'),
             btrim(item->>'bio'), btrim(item->>'skills'), nullif(item->>'display_order', '0')::integer,
             item->>'status', (item->>'director')::boolean, asset_id,
             case when (item->>'preserve_legacy')::boolean and existing_row.media_asset_id is not distinct from asset_id
                  then existing_row.legacy_image_url else null end, now())
        on conflict (id) do update set
            name = excluded.name, role = excluded.role, experience = excluded.experience,
            bio = excluded.bio, skills = excluded.skills, display_order = excluded.display_order,
            status = excluded.status, director = excluded.director,
            media_asset_id = excluded.media_asset_id, legacy_image_url = excluded.legacy_image_url,
            updated_at = excluded.updated_at;
    end loop;
    delete from public.team_members where not (id = any(ids));
    return public.team_snapshot();
end;
$$;

create or replace function public.team_finish_upload(
    p_id uuid, p_file_name text, p_object_key text, p_public_url text,
    p_content_type text, p_file_size bigint
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare asset public.media_assets%rowtype;
begin
    update public.team_upload_operations set status = 'complete', updated_at = now()
    where id = p_id and object_key = p_object_key and status = 'uploaded';
    if not found then raise exception 'Invalid upload operation' using errcode = '22023'; end if;
    insert into public.media_assets (id, file_name, object_key, public_url, content_type, file_size, category)
    values (p_id, p_file_name, p_object_key, p_public_url, p_content_type, p_file_size, 'team')
    returning * into asset;
    return to_jsonb(asset);
end;
$$;

revoke all on function public.team_snapshot() from public, anon, authenticated;
revoke all on function public.team_save(jsonb, text) from public, anon, authenticated;
revoke all on function public.team_finish_upload(uuid, text, text, text, text, bigint) from public, anon, authenticated;
grant execute on function public.team_snapshot() to service_role;
grant execute on function public.team_save(jsonb, text) to service_role;
grant execute on function public.team_finish_upload(uuid, text, text, text, text, bigint) to service_role;
commit;
