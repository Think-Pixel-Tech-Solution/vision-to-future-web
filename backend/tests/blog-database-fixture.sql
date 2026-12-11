create table public.blog_categories (
    id uuid primary key default gen_random_uuid(), legacy_id text, name text not null,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.blog_posts (
    id uuid primary key default gen_random_uuid(), legacy_id text, title text not null, slug text not null,
    short_description text not null default '', content_html text not null, category_id uuid references public.blog_categories(id),
    author text not null, status text not null default 'draft', published_at timestamptz,
    seo_title text not null default '', seo_description text not null default '',
    created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.project_media (id uuid primary key default gen_random_uuid(), media_asset_id uuid references public.media_assets(id), legacy_url text);
create table public.project_updates (id uuid primary key default gen_random_uuid(), media_asset_id uuid references public.media_assets(id), legacy_image_url text);
create table public.blog_post_media (
    id uuid primary key default gen_random_uuid(), blog_post_id uuid not null references public.blog_posts(id),
    media_asset_id uuid references public.media_assets(id), legacy_url text,
    media_role text not null, media_type text not null, display_order integer not null default 0
);
grant select,insert,update,delete on public.blog_posts, public.blog_categories, public.blog_post_media to service_role;
