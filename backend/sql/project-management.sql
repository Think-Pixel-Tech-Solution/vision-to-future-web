-- Apply after team-management.sql and media-cleanup.sql.
begin;

create function public.project_snapshot()
returns jsonb language sql security invoker set search_path = '' as $$
    with records as (
        select p.*,
            coalesce((select jsonb_agg(to_jsonb(pm) || jsonb_build_object('public_url', ma.public_url)
                      order by pm.display_order, pm.id)
                      from public.project_media pm left join public.media_assets ma on ma.id = pm.media_asset_id
                      where pm.project_id = p.id), '[]'::jsonb) as media,
            coalesce((select jsonb_agg(to_jsonb(pu) || jsonb_build_object('public_url', ma.public_url)
                      order by pu.display_order, pu.id)
                      from public.project_updates pu left join public.media_assets ma on ma.id = pu.media_asset_id
                      where pu.project_id = p.id), '[]'::jsonb) as updates
        from public.projects p
    ), snap as (
        select coalesce(jsonb_agg(to_jsonb(records) order by id), '[]'::jsonb) as projects from records
    )
    select jsonb_build_object('projects', projects, 'version', md5(projects::text)) from snap;
$$;

create function public.project_finish_upload(
    p_id uuid, p_file_name text, p_object_key text, p_public_url text,
    p_content_type text, p_file_size bigint
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare asset public.media_assets%rowtype;
begin
    update public.team_upload_operations set status = 'complete', updated_at = now()
    where id = p_id and object_key = p_object_key and status = 'uploaded';
    if not found then raise exception 'Invalid upload operation' using errcode = '22023'; end if;
    insert into public.media_assets(id, file_name, object_key, public_url, content_type, file_size, category)
    values(p_id, p_file_name, p_object_key, p_public_url, p_content_type, p_file_size, 'projects')
    returning * into asset;
    return to_jsonb(asset);
end;
$$;

create function public.queue_removed_project_media() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if old.media_asset_id is not null and
       (tg_op = 'DELETE' or old.media_asset_id is distinct from new.media_asset_id) then
        insert into public.media_cleanup_jobs(media_asset_id, object_key)
        select id, object_key from public.media_assets
        where id = old.media_asset_id and category = 'projects'
          and object_key ~ '^projects/[0-9a-f-]{36}\.(jpg|png|webp)$'
        on conflict (media_asset_id) where status <> 'done' do nothing;
    end if;
    if tg_op = 'DELETE' then return old; end if;
    return new;
end;
$$;
create trigger queue_removed_project_media after update of media_asset_id or delete on public.project_media
for each row execute function public.queue_removed_project_media();
create trigger queue_removed_project_update_media after update of media_asset_id or delete on public.project_updates
for each row execute function public.queue_removed_project_media();

create function public.project_save(p_projects jsonb, p_version text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
    item jsonb; image jsonb; v_project_id uuid; media_id uuid; row_id uuid;
    ids uuid[] := '{}'; image_ids uuid[]; current_snapshot jsonb; pos integer;
begin
    if jsonb_typeof(p_projects) is distinct from 'array' or jsonb_array_length(p_projects) > 100 then
        raise exception 'Invalid project draft' using errcode = '22023';
    end if;
    perform pg_advisory_xact_lock(917321, 1);
    lock table public.projects in share row exclusive mode;
    lock table public.project_media in share row exclusive mode;
    lock table public.project_updates in share row exclusive mode;
    current_snapshot := public.project_snapshot();
    if p_version is null or p_version <> current_snapshot->>'version' then
        raise exception 'Projects changed' using errcode = '40001';
    end if;
    for item in select value from jsonb_array_elements(p_projects) loop
        if jsonb_typeof(item) <> 'object'
          or jsonb_typeof(item->'name') is distinct from 'string' or length(btrim(item->>'name')) not between 1 and 160
          or jsonb_typeof(item->'location') is distinct from 'string' or length(btrim(item->>'location')) not between 1 and 200
          or jsonb_typeof(item->'category') is distinct from 'string' or length(item->>'category') > 160
          or jsonb_typeof(item->'description') is distinct from 'string' or length(item->>'description') > 4000
          or jsonb_typeof(item->'built_up_area') is distinct from 'string' or length(item->>'built_up_area') > 200
          or jsonb_typeof(item->'progress') is distinct from 'string' or length(item->>'progress') > 200
          or jsonb_typeof(item->'featured') is distinct from 'boolean'
          or coalesce(item->>'lifecycle_status', '') not in ('planning', 'in_progress', 'completed', 'on_hold')
          or coalesce(item->>'progress_percent', '') !~ '^(100|[1-9]?[0-9])$'
          or jsonb_typeof(item->'media') is distinct from 'array' or jsonb_array_length(item->'media') > 50
          or exists(select 1 from jsonb_object_keys(item) k where k not in
             ('id','name','location','category','description','built_up_area','progress','featured','lifecycle_status','progress_percent','media'))
        then raise exception 'Invalid project' using errcode = '22023'; end if;
        v_project_id := nullif(item->>'id', '')::uuid;
        if v_project_id is not null then
            if v_project_id = any(ids) or not exists(select 1 from public.projects where id = v_project_id)
            then raise exception 'Invalid project ID' using errcode = '22023'; end if;
            ids := array_append(ids, v_project_id);
        end if;
        image_ids := '{}';
        for image in select value from jsonb_array_elements(item->'media') loop
            if jsonb_typeof(image) <> 'object' or coalesce(image->>'role','') not in ('cover','gallery')
                or exists(select 1 from jsonb_object_keys(image) k where k not in ('id','media_asset_id','role'))
            then raise exception 'Invalid project media' using errcode = '22023'; end if;
            row_id := nullif(image->>'id','')::uuid;
            media_id := nullif(image->>'media_asset_id','')::uuid;
            if row_id is not null then
                if row_id = any(image_ids) or not exists(select 1 from public.project_media pm
                    where pm.id = row_id and pm.project_id = v_project_id and pm.media_role = image->>'role'
                    and pm.media_asset_id is not distinct from media_id)
                then raise exception 'Invalid existing project media' using errcode = '22023'; end if;
                image_ids := array_append(image_ids, row_id);
            elsif media_id is null or not exists(select 1 from public.media_assets where id = media_id and category = 'projects') then
                raise exception 'Invalid project image' using errcode = '22023';
            end if;
        end loop;
        if (select count(*) from jsonb_array_elements(item->'media') v where v->>'role' = 'cover') > 1 then
            raise exception 'Only one cover allowed' using errcode = '22023';
        end if;
    end loop;
    ids := '{}';
    for item in select value from jsonb_array_elements(p_projects) loop
        v_project_id := coalesce(nullif(item->>'id','')::uuid, gen_random_uuid());
        ids := array_append(ids, v_project_id);
        insert into public.projects(id,name,location,category,description,built_up_area,progress,featured,lifecycle_status,status,progress_percent,highlights,key_materials)
        values(v_project_id,btrim(item->>'name'),btrim(item->>'location'),btrim(item->>'category'),
            btrim(item->>'description'),btrim(item->>'built_up_area'),btrim(item->>'progress'),
            (item->>'featured')::boolean,item->>'lifecycle_status',
            case when item->>'lifecycle_status' = 'completed' then 'delivered' else 'ongoing' end,
            (item->>'progress_percent')::numeric, '{}'::text[], '{}'::text[])
        on conflict(id) do update set name=excluded.name,location=excluded.location,category=excluded.category,
            description=excluded.description,built_up_area=excluded.built_up_area,progress=excluded.progress,
            featured=excluded.featured,lifecycle_status=excluded.lifecycle_status,status=excluded.status,
            progress_percent=excluded.progress_percent,updated_at=now();
        delete from public.project_media pm where pm.project_id = v_project_id
          and pm.media_role in ('cover','gallery') and not exists (
              select 1 from jsonb_array_elements(item->'media') retained
              where nullif(retained->>'id','')::uuid = pm.id
          );
        image_ids := '{}'; pos := 0;
        for image in select value from jsonb_array_elements(item->'media') loop
            row_id := nullif(image->>'id','')::uuid;
            if row_id is null then
                insert into public.project_media(project_id,media_asset_id,media_role,display_order)
                values(v_project_id,(image->>'media_asset_id')::uuid,image->>'role',pos) returning id into row_id;
            else
                update public.project_media set display_order=pos where id=row_id;
            end if;
            image_ids := array_append(image_ids,row_id); pos := pos + 1;
        end loop;
        delete from public.project_media where project_media.project_id = v_project_id
          and media_role in ('cover','gallery') and not (id = any(image_ids));
    end loop;
    delete from public.project_updates where project_updates.project_id in (select id from public.projects where not (id = any(ids)));
    delete from public.project_media where project_media.project_id in (select id from public.projects where not (id = any(ids)));
    delete from public.projects where not (id = any(ids));
    return public.project_snapshot();
end;
$$;

revoke all on function public.project_snapshot(), public.project_save(jsonb,text),
    public.project_finish_upload(uuid,text,text,text,text,bigint), public.queue_removed_project_media() from public, anon, authenticated;
grant execute on function public.project_snapshot(), public.project_save(jsonb,text),
    public.project_finish_upload(uuid,text,text,text,text,bigint) to service_role;
commit;
