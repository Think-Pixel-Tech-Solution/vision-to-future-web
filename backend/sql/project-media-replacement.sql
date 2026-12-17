-- Apply to existing installations after project-management.sql.
-- Replaces only the save function; no existing data or R2 objects are changed.
begin;

create or replace function public.project_save(p_projects jsonb, p_version text)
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

revoke all on function public.project_save(jsonb,text) from public, anon, authenticated;
grant execute on function public.project_save(jsonb,text) to service_role;
commit;
