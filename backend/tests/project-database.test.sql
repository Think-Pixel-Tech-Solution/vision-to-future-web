create unique index project_single_cover on public.project_media(project_id) where media_role = 'cover';

do $$
declare
    snapshot jsonb;
    draft jsonb;
    pid uuid;
    mid uuid := '11111111-1111-4111-8111-111111111111';
    rid uuid;
    replacement_id uuid := '22222222-2222-4222-8222-222222222222';
begin
    insert into public.media_assets(id,file_name,object_key,public_url,content_type,file_size,category)
    values(mid,'a.jpg','projects/11111111-1111-4111-8111-111111111111.jpg','https://example.test/a.jpg','image/jpeg',1,'projects');
    snapshot := public.project_snapshot();
    draft := jsonb_build_array(jsonb_build_object('id',null,'name','House','location','Town','category','Residential',
        'description','Description','built_up_area','','progress','','featured',false,'lifecycle_status','in_progress',
        'progress_percent',30,'media',jsonb_build_array(jsonb_build_object('id',null,'media_asset_id',mid,'role','cover'))));
    snapshot := public.project_save(draft,snapshot->>'version');
    pid := (snapshot->'projects'->0->>'id')::uuid;
    rid := (snapshot->'projects'->0->'media'->0->>'id')::uuid;
    update public.projects set client_name='preserve', highlights=array['feature'] where id=pid;
    insert into public.project_updates(project_id,update_text) values(pid,'Keep update');
    insert into public.project_media(project_id,legacy_url,media_role) values(pid,'https://example.test/final.jpg','final');
    snapshot := public.project_snapshot();
    draft := jsonb_set(draft,'{0,id}',to_jsonb(pid));
    draft := jsonb_set(draft,'{0,media,0,id}',to_jsonb(rid));
    snapshot := public.project_save(draft,snapshot->>'version');
    if (select client_name from public.projects where id=pid) <> 'preserve'
       or (select highlights from public.projects where id=pid) <> array['feature']
       or (select count(*) from public.project_updates where project_id=pid) <> 1
       or (select count(*) from public.project_media where project_id=pid and media_role='final') <> 1
    then raise exception 'Unedited data was not preserved'; end if;
    begin
        perform public.project_save('[]'::jsonb,'stale');
        raise exception 'Stale version accepted';
    exception when serialization_failure then null; end;
    begin
        perform public.project_save(jsonb_set(draft,'{0,name}','""'),snapshot->>'version');
        raise exception 'Invalid draft accepted';
    exception when invalid_parameter_value then null; end;
    if not exists(select 1 from public.projects where id=pid) then raise exception 'Rollback failed'; end if;
    insert into public.media_assets(id,file_name,object_key,public_url,content_type,file_size,category)
    values(replacement_id,'b.jpg','projects/22222222-2222-4222-8222-222222222222.jpg',
        'https://example.test/b.jpg','image/jpeg',1,'projects');
    draft := jsonb_set(draft,'{0,media}',jsonb_build_array(
        jsonb_build_object('id',null,'media_asset_id',replacement_id,'role','cover')));
    begin
        perform public.project_save(jsonb_set(draft,'{0,name}','""'),snapshot->>'version');
        raise exception 'Invalid replacement accepted';
    exception when invalid_parameter_value then null; end;
    if not exists(select 1 from public.project_media where id=rid and media_asset_id=mid)
       or exists(select 1 from public.media_cleanup_jobs where media_asset_id=mid)
    then raise exception 'Rejected draft changed existing cover'; end if;
    snapshot := public.project_save(draft,snapshot->>'version');
    if (select count(*) from public.project_media where project_id=pid and media_role='cover') <> 1
       or not exists(select 1 from public.project_media where project_id=pid and media_asset_id=replacement_id)
       or exists(select 1 from public.project_media where id=rid)
       or not exists(select 1 from public.media_cleanup_jobs where media_asset_id=mid and status='pending')
       or (select client_name from public.projects where id=pid) <> 'preserve'
       or (select highlights from public.projects where id=pid) <> array['feature']
       or (select count(*) from public.project_updates where project_id=pid) <> 1
       or (select count(*) from public.project_media where project_id=pid and media_role='final') <> 1
    then raise exception 'Cover replacement failed or changed unedited data'; end if;
    draft := jsonb_set(draft,'{0,media,0,id}',(
        select to_jsonb(id) from public.project_media where project_id=pid and media_role='cover'));
    snapshot := public.project_save(draft,snapshot->>'version');
    draft := jsonb_set(draft,'{0,media}','[]');
    snapshot := public.project_save(draft,snapshot->>'version');
    if not exists(select 1 from public.media_cleanup_jobs where media_asset_id=mid and status='pending')
    then raise exception 'Detached image not queued'; end if;
    if not exists(select 1 from public.media_cleanup_jobs where media_asset_id=replacement_id and status='pending')
    then raise exception 'Detached replacement not queued'; end if;
    if public.media_cleanup_claim()->>'state' <> 'legacy_blocked'
    then raise exception 'Legacy media must pause cleanup'; end if;
    delete from public.project_media where project_id=pid and media_role='final';
    insert into public.blog_post_media(media_asset_id) values(replacement_id);
    insert into public.blog_post_media(media_asset_id) values(mid);
    if public.media_cleanup_claim()->>'state' <> 'empty'
    then raise exception 'Referenced media must not be claimed'; end if;
    delete from public.blog_post_media where media_asset_id in (mid,replacement_id);
    snapshot := public.project_snapshot();
    perform public.project_save('[]',snapshot->>'version');
    if exists(select 1 from public.projects where id=pid) or exists(select 1 from public.project_updates where project_id=pid)
    then raise exception 'Project deletion failed'; end if;
end $$;
