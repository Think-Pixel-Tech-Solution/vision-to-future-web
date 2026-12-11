-- Apply once after reviewing. Existing categories and posts are preserved.
begin;

create function public.blog_category_snapshot()
returns jsonb language sql security invoker set search_path = '' as $$
    with snapshot as (
        select coalesce(jsonb_agg(to_jsonb(c) order by c.id), '[]'::jsonb) as categories
        from public.blog_categories c
    )
    select jsonb_build_object('categories', categories, 'version', md5(categories::text))
    from snapshot;
$$;

create function public.blog_category_change(p_action text, p_id uuid, p_name text, p_version text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
    current_snapshot jsonb;
begin
    if p_action not in ('create', 'update', 'delete') or p_action is null
       or (p_action = 'create' and p_id is not null)
       or (p_action in ('update', 'delete') and p_id is null)
       or (p_action <> 'delete' and (p_name is null or length(btrim(p_name)) not between 1 and 120))
       or (p_action = 'delete' and p_name is not null) then
        raise exception 'Invalid category change' using errcode = '22023';
    end if;

    lock table public.blog_categories in share row exclusive mode;
    lock table public.blog_posts in share row exclusive mode;
    current_snapshot := public.blog_category_snapshot();
    if p_version is null or p_version <> current_snapshot->>'version' then
        raise exception 'Categories changed' using errcode = '40001';
    end if;
    if p_action <> 'delete' and exists (
        select 1 from public.blog_categories
        where lower(btrim(name)) = lower(btrim(p_name)) and id is distinct from p_id
    ) then
        raise exception 'Category already exists' using errcode = '23505';
    end if;

    if p_action = 'create' then
        insert into public.blog_categories(name) values (btrim(p_name));
    elsif p_action = 'update' then
        update public.blog_categories set name = btrim(p_name), updated_at = now() where id = p_id;
        if not found then raise exception 'Category not found' using errcode = '22023'; end if;
    else
        if not exists (select 1 from public.blog_categories where id = p_id) then
            raise exception 'Category not found' using errcode = '22023';
        end if;
        update public.blog_posts set category_id = null, updated_at = now() where category_id = p_id;
        delete from public.blog_categories where id = p_id;
    end if;
    return public.blog_category_snapshot();
end;
$$;

revoke all on function public.blog_category_snapshot(), public.blog_category_change(text,uuid,text,text)
    from public, anon, authenticated;
grant execute on function public.blog_category_snapshot(), public.blog_category_change(text,uuid,text,text)
    to service_role;
commit;
