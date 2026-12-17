-- Apply after blog-categories.sql and media-cleanup.sql.
begin;

create function public.blog_snapshot(p_admin boolean)
returns jsonb language sql security invoker set search_path = '' as $$
    with records as (
        select p.*,
            coalesce((select jsonb_agg(to_jsonb(m) || jsonb_build_object('public_url', a.public_url, 'content_type', a.content_type)
                        order by m.display_order, m.id)
                      from public.blog_post_media m left join public.media_assets a on a.id = m.media_asset_id
                      where m.blog_post_id = p.id), '[]'::jsonb) as media
        from public.blog_posts p where p_admin or p.status = 'published'
    ), snap as (
        select coalesce(jsonb_agg(to_jsonb(records) order by id), '[]'::jsonb) as posts from records
    )
    select jsonb_build_object('posts', posts, 'version', md5(posts::text)) from snap;
$$;

create function public.queue_removed_blog_media() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if old.media_asset_id is not null and
       (tg_op = 'DELETE' or old.media_asset_id is distinct from new.media_asset_id) then
        insert into public.media_cleanup_jobs(media_asset_id, object_key)
        select id, object_key from public.media_assets
        where id = old.media_asset_id and category = 'blogs'
          and object_key ~ '^blogs/[0-9a-f-]{36}\.(jpg|png|webp|mp4|webm|mov)$'
        on conflict (media_asset_id) where status <> 'done' do nothing;
    end if;
    if tg_op = 'DELETE' then return old; end if;
    return new;
end;
$$;
create trigger queue_removed_blog_media after update of media_asset_id or delete on public.blog_post_media
for each row execute function public.queue_removed_blog_media();

create function public.blog_queue_media(p_id uuid) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
    perform pg_advisory_xact_lock(917321, 1);
    if not exists (
        select 1 from public.media_assets where id=p_id and category='blogs'
        and object_key ~ '^blogs/[0-9a-f-]{36}\.(jpg|png|webp|mp4|webm|mov)$'
    ) then return false; end if;
    insert into public.media_cleanup_jobs(media_asset_id,object_key)
    select id,object_key from public.media_assets
    where id=p_id and category='blogs' and object_key ~ '^blogs/[0-9a-f-]{36}\.(jpg|png|webp|mp4|webm|mov)$'
    on conflict (media_asset_id) where status <> 'done' do nothing;
    return true;
end;
$$;

create function public.blog_change(p_action text, p_post jsonb, p_version text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
    post_id uuid; media jsonb; row_id uuid; asset_id uuid;
    keep_ids uuid[] := '{}'; pos integer := 0; existing public.blog_posts%rowtype;
begin
    if p_action not in ('save', 'delete') or jsonb_typeof(p_post) is distinct from 'object' then
        raise exception 'Invalid blog request' using errcode = '22023';
    end if;
    perform pg_advisory_xact_lock(917321, 1);
    lock table public.blog_categories in share row exclusive mode;
    lock table public.blog_posts in share row exclusive mode;
    lock table public.blog_post_media in share row exclusive mode;
    if p_version is null or p_version <> public.blog_snapshot(true)->>'version' then
        raise exception 'Blogs changed' using errcode = '40001';
    end if;
    post_id := nullif(p_post->>'id','')::uuid;
    if post_id is not null then
        select * into existing from public.blog_posts where id = post_id;
        if not found then raise exception 'Post not found' using errcode = '22023'; end if;
    end if;
    if p_action = 'delete' then
        if post_id is null then raise exception 'Post not found' using errcode = '22023'; end if;
        delete from public.blog_post_media where blog_post_id = post_id;
        delete from public.blog_posts where id = post_id;
        return public.blog_snapshot(true);
    end if;
    if length(btrim(coalesce(p_post->>'title',''))) not between 1 and 200
       or length(coalesce(p_post->>'slug','')) not between 1 and 200
       or coalesce(p_post->>'slug','') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
       or length(coalesce(p_post->>'content_html','')) not between 1 and 200000
       or length(btrim(coalesce(p_post->>'author',''))) not between 1 and 160
       or length(coalesce(p_post->>'short_description','')) > 2000
       or length(coalesce(p_post->>'seo_title','')) > 200
       or length(coalesce(p_post->>'seo_description','')) > 2000
       or coalesce(p_post->>'status','') not in ('draft','published')
       or jsonb_typeof(p_post->'media') is distinct from 'array'
       or jsonb_array_length(p_post->'media') > 100 then
        raise exception 'Invalid blog' using errcode = '22023';
    end if;
    if exists(select 1 from public.blog_posts where slug = p_post->>'slug' and id is distinct from post_id) then
        raise exception 'Slug already exists' using errcode = '23505';
    end if;
    if nullif(p_post->>'category_id','') is not null and not exists
       (select 1 from public.blog_categories where id = (p_post->>'category_id')::uuid) then
        raise exception 'Category not found' using errcode = '22023';
    end if;
    for media in select value from jsonb_array_elements(p_post->'media') loop
        if coalesce(media->>'role','') not in ('featured','image','video')
           or coalesce(media->>'type','') not in ('image','video')
           or (media->>'role' = 'image' and media->>'type' <> 'image')
           or (media->>'role' = 'video' and media->>'type' <> 'video') then
            raise exception 'Invalid media' using errcode = '22023';
        end if;
        row_id := nullif(media->>'id','')::uuid;
        asset_id := nullif(media->>'media_asset_id','')::uuid;
        if row_id is not null then
            if row_id = any(keep_ids) or not exists(select 1 from public.blog_post_media m
                where m.id = row_id and m.blog_post_id = post_id
                  and m.media_asset_id is not distinct from asset_id
                  and m.media_role = media->>'role' and m.media_type = media->>'type') then
                raise exception 'Invalid media row' using errcode = '22023';
            end if;
            keep_ids := array_append(keep_ids, row_id);
        elsif asset_id is null or not exists(select 1 from public.media_assets a
            where a.id = asset_id and a.category = 'blogs'
            and ((media->>'type' = 'image' and a.content_type like 'image/%')
              or (media->>'type' = 'video' and a.content_type like 'video/%'))) then
            raise exception 'Invalid media asset' using errcode = '22023';
        end if;
    end loop;
    if (select count(*) from jsonb_array_elements(p_post->'media') v where v->>'role' = 'featured') > 1 then
        raise exception 'Only one featured item allowed' using errcode = '22023';
    end if;
    post_id := coalesce(post_id, gen_random_uuid());
    insert into public.blog_posts(id,title,slug,short_description,content_html,category_id,author,status,published_at,seo_title,seo_description)
    values(post_id,btrim(p_post->>'title'),p_post->>'slug',p_post->>'short_description',p_post->>'content_html',
           nullif(p_post->>'category_id','')::uuid,btrim(p_post->>'author'),p_post->>'status',
           case when p_post->>'status' = 'published' then coalesce(existing.published_at,now()) else null end,
           p_post->>'seo_title',p_post->>'seo_description')
    on conflict(id) do update set title=excluded.title, slug=excluded.slug, short_description=excluded.short_description,
        content_html=excluded.content_html, category_id=excluded.category_id, author=excluded.author,
        status=excluded.status, published_at=excluded.published_at, seo_title=excluded.seo_title,
        seo_description=excluded.seo_description, updated_at=now();
    delete from public.blog_post_media where blog_post_id = post_id and not (id = any(keep_ids));
    keep_ids := '{}';
    for media in select value from jsonb_array_elements(p_post->'media') loop
        row_id := nullif(media->>'id','')::uuid;
        if row_id is null then
            insert into public.blog_post_media(blog_post_id,media_asset_id,media_role,media_type,display_order)
            values(post_id,(media->>'media_asset_id')::uuid,media->>'role',media->>'type',pos) returning id into row_id;
        else
            update public.blog_post_media set display_order=pos where id=row_id;
        end if;
        keep_ids := array_append(keep_ids,row_id); pos := pos + 1;
    end loop;
    delete from public.blog_post_media where blog_post_id = post_id and not (id = any(keep_ids));
    return public.blog_snapshot(true);
end;
$$;

revoke all on function public.blog_snapshot(boolean), public.blog_change(text,jsonb,text), public.queue_removed_blog_media(), public.blog_queue_media(uuid) from public, anon, authenticated;
grant execute on function public.blog_snapshot(boolean), public.blog_change(text,jsonb,text), public.blog_queue_media(uuid) to service_role;
commit;
