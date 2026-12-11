do $$
declare
    before_snapshot jsonb;
    result jsonb;
    member jsonb := '{"id":null,"name":"A","role":"Engineer","experience":"","bio":"","skills":"","display_order":1,"status":"active","director":true,"media_asset_id":null,"preserve_legacy":false}';
    changed jsonb;
    asset_id uuid := gen_random_uuid();
    operation_id uuid := gen_random_uuid();
begin
    before_snapshot := public.team_snapshot();
    result := public.team_save(jsonb_build_array(member), before_snapshot->>'version');
    if jsonb_array_length(result->'members') <> 1 then raise exception 'Create failed'; end if;
    before_snapshot := result;
    begin
        perform public.team_save(jsonb_build_array(member, jsonb_set(member, '{name}', '""')), before_snapshot->>'version');
        raise exception 'Invalid draft was accepted';
    exception when sqlstate '22023' then null;
    end;
    if public.team_snapshot() <> before_snapshot then raise exception 'Invalid draft changed database'; end if;
    begin
        perform public.team_save('[]'::jsonb, 'stale');
        raise exception 'Stale update was accepted';
    exception when serialization_failure then null;
    end;
    if public.team_snapshot() <> before_snapshot then raise exception 'Stale draft changed database'; end if;
    changed := jsonb_set(member, '{id}', before_snapshot->'members'->0->'id');
    changed := jsonb_set(changed, '{name}', '"Updated"');
    result := public.team_save(jsonb_build_array(changed), before_snapshot->>'version');
    if result->'members'->0->>'name' <> 'Updated' then raise exception 'Update failed'; end if;
    before_snapshot := result;
    changed := jsonb_set(changed, '{media_asset_id}', to_jsonb(asset_id));
    begin
        perform public.team_save(jsonb_build_array(changed), before_snapshot->>'version');
        raise exception 'Missing media was accepted';
    exception when sqlstate '22023' then null;
    end;
    if public.team_snapshot() <> before_snapshot then raise exception 'Invalid media changed database'; end if;
    insert into public.team_upload_operations (id, object_key, status)
    values (operation_id, 'team/test.png', 'uploaded');
    perform public.team_finish_upload(operation_id, 'test.png', 'team/test.png',
        'https://example.test/team/test.png', 'image/png', 8);
    if not exists (select 1 from public.media_assets where id = operation_id and category = 'team') then
        raise exception 'Upload registration failed';
    end if;
    if (select status from public.team_upload_operations where id = operation_id) <> 'complete' then
        raise exception 'Upload operation was not completed';
    end if;
    result := public.team_save('[]'::jsonb, result->>'version');
    if jsonb_array_length(result->'members') <> 0 then raise exception 'Delete failed'; end if;
end;
$$;
