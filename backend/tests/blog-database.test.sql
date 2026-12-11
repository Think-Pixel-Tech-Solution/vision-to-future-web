do $$
declare snap jsonb; data jsonb; pid uuid; mid uuid := '11111111-1111-4111-8111-111111111111'; rid uuid;
begin
    insert into public.media_assets(id,file_name,object_key,public_url,content_type,file_size,category)
    values(mid,'a.jpg','blogs/11111111-1111-4111-8111-111111111111.jpg','https://example.test/a.jpg','image/jpeg',1,'blogs');
    snap := public.blog_snapshot(true);
    data := jsonb_build_object('id',null,'title','Article','slug','article','short_description','','content_html','<p>Text</p>',
        'category_id',null,'author','Author','status','draft','seo_title','','seo_description','',
        'media',jsonb_build_array(jsonb_build_object('id',null,'media_asset_id',mid,'role','featured','type','image')));
    snap := public.blog_change('save',data,snap->>'version');
    pid := (snap->'posts'->0->>'id')::uuid;
    rid := (snap->'posts'->0->'media'->0->>'id')::uuid;
    if jsonb_array_length(public.blog_snapshot(false)->'posts') <> 0 then raise exception 'Draft exposed'; end if;
    begin
        perform public.blog_change('delete',jsonb_build_object('id',pid),'stale');
        raise exception 'Stale change accepted';
    exception when serialization_failure then null; end;
    data := jsonb_set(data,'{id}',to_jsonb(pid));
    data := jsonb_set(data,'{media,0,id}',to_jsonb(rid));
    data := jsonb_set(data,'{status}','"published"');
    snap := public.blog_change('save',data,snap->>'version');
    if jsonb_array_length(public.blog_snapshot(false)->'posts') <> 1 then raise exception 'Published blog missing'; end if;
    data := jsonb_set(data,'{media}','[]');
    snap := public.blog_change('save',data,snap->>'version');
    if not exists(select 1 from public.media_cleanup_jobs where media_asset_id=mid) then raise exception 'Media not queued'; end if;
    perform public.blog_change('delete',jsonb_build_object('id',pid),snap->>'version');
    if exists(select 1 from public.blog_posts where id=pid) then raise exception 'Delete failed'; end if;
end $$;
