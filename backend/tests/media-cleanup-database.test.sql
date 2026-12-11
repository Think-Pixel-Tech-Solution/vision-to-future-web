do $$
declare
    asset uuid := '11111111-1111-4111-8111-111111111111';
    job jsonb;
    again jsonb;
    n integer;
begin
    insert into public.media_assets(id, file_name, object_key, public_url, content_type, file_size, category)
    values(asset, 'test.png', 'team/11111111-1111-4111-8111-111111111111.png', 'https://example.test/test', 'image/png', 8, 'team');
    insert into public.team_members(name, role, media_asset_id) values('A', 'Engineer', asset);
    insert into public.project_media(media_asset_id) values(asset);
    update public.team_members set media_asset_id = null where name = 'A';
    if (select count(*) from public.media_cleanup_jobs) <> 1 then raise exception 'Queue missing'; end if;
    if public.media_cleanup_claim()->>'state' <> 'empty' then raise exception 'Shared file claimed'; end if;
    delete from public.project_media;
    update public.team_members set legacy_image_url = 'https://unknown.example/image' where name = 'A';
    if public.media_cleanup_claim()->>'state' <> 'legacy_blocked' then raise exception 'Legacy URL did not block'; end if;
    if (select count(*) from public.media_cleanup_legacy_urls()) <> 1 then raise exception 'Legacy URL report missing'; end if;
    update public.team_members set legacy_image_url = null where name = 'A';
    job := public.media_cleanup_claim();
    if job->>'state' <> 'claimed' then raise exception 'Not claimed: %', job; end if;
    if public.media_cleanup_claim()->>'state' <> 'empty' then raise exception 'Job claimed twice'; end if;
    begin
        update public.team_members set media_asset_id = asset where name = 'A';
        raise exception 'Claimed file reattached';
    exception when foreign_key_violation then null; end;
    begin
        update public.team_members set legacy_image_url = 'https://unknown.example/image' where name = 'A';
        raise exception 'Legacy URL inserted during cleanup';
    exception when object_not_in_prerequisite_state then null; end;
    if not public.media_cleanup_finish((job->>'id')::uuid, (job->>'lease_token')::uuid, 'R2 error') then raise exception 'Failure not recorded'; end if;
    if public.media_cleanup_claim()->>'state' <> 'empty' then raise exception 'Backoff ignored'; end if;
    update public.media_cleanup_jobs set lease_until = now() - interval '1 second';
    again := public.media_cleanup_claim();
    if again->>'state' <> 'claimed' or again->>'lease_token' = job->>'lease_token' then raise exception 'Recovery failed'; end if;
    if public.media_cleanup_finish((job->>'id')::uuid, (job->>'lease_token')::uuid, null) then raise exception 'Stale worker completed job'; end if;
    if not public.media_cleanup_finish((again->>'id')::uuid, (again->>'lease_token')::uuid, null) then raise exception 'Completion failed'; end if;
    if exists (select 1 from public.media_assets where id = asset) then raise exception 'Metadata not removed'; end if;
    if (select status from public.media_cleanup_jobs where id = (job->>'id')::uuid) <> 'done' then raise exception 'Job not completed'; end if;
    insert into public.media_assets(id, file_name, object_key, public_url, content_type, file_size, category)
    values(asset, 'test.png', 'team/11111111-1111-4111-8111-111111111111.png', 'https://example.test/test', 'image/png', 8, 'team');
    update public.team_members set media_asset_id = asset where name = 'A';
    update public.team_members set media_asset_id = null where name = 'A';
    job := public.media_cleanup_claim();
    for n in 1..8 loop
        if not public.media_cleanup_finish((job->>'id')::uuid, (job->>'lease_token')::uuid, 'R2 error') then raise exception 'Failure not recorded'; end if;
        if n < 8 then
            update public.media_cleanup_jobs set lease_until = now() - interval '1 second' where id = (job->>'id')::uuid;
            job := public.media_cleanup_claim();
            if job->>'state' <> 'claimed' then raise exception 'Retry failed'; end if;
        end if;
    end loop;
    if (select status from public.media_cleanup_jobs where id = (job->>'id')::uuid) <> 'manual_review' then raise exception 'Retry limit failed'; end if;
    if (public.media_cleanup_status()->>'manual_review')::int <> 1 then raise exception 'Manual review not reported'; end if;
end;
$$;
