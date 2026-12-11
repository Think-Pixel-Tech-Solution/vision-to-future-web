create role anon;
create role authenticated;
create role service_role;
create table public.blog_categories (
    id uuid primary key default gen_random_uuid(), legacy_id text,
    name text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.blog_posts (
    id uuid primary key default gen_random_uuid(), category_id uuid references public.blog_categories(id),
    title text not null, updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.blog_categories, public.blog_posts to service_role;
\i /tmp/blog-categories.sql
do $$
declare snap jsonb; category_id uuid; old_version text;
begin
    snap := public.blog_category_snapshot();
    old_version := snap->>'version';
    snap := public.blog_category_change('create', null, 'News', old_version);
    category_id := (snap->'categories'->0->>'id')::uuid;
    insert into public.blog_posts(title,category_id) values ('Article', category_id);
    begin
        perform public.blog_category_change('create', null, 'news', snap->>'version');
        raise exception 'Duplicate accepted';
    exception when unique_violation then null; end;
    begin
        perform public.blog_category_change('delete', category_id, null, old_version);
        raise exception 'Stale change accepted';
    exception when serialization_failure then null; end;
    snap := public.blog_category_change('update', category_id, 'Updates', snap->>'version');
    if snap->'categories'->0->>'name' <> 'Updates' then raise exception 'Update failed'; end if;
    perform public.blog_category_change('delete', category_id, null, snap->>'version');
    if not exists(select 1 from public.blog_posts p where p.title='Article' and p.category_id is null) then
        raise exception 'Deleting category did not preserve post';
    end if;
end $$;
