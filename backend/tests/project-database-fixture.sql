create table public.projects (
    id uuid primary key default gen_random_uuid(), name text not null, location text not null,
    category text not null default '', description text not null default '', built_up_area text not null default '',
    progress text not null default '', featured boolean not null default false,
    lifecycle_status text not null default 'planning', status text not null default 'ongoing',
    progress_percent numeric not null default 0, highlights text[] not null, key_materials text[] not null,
    client_name text not null default '', updated_at timestamptz not null default now()
);
create table public.project_media (
    id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id),
    media_asset_id uuid references public.media_assets(id), legacy_url text,
    media_role text not null, display_order integer not null default 0
);
create table public.project_updates (
    id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id),
    media_asset_id uuid references public.media_assets(id), legacy_image_url text,
    update_date date, update_text text, display_order integer not null default 0
);
create table public.blog_post_media (
    id uuid primary key default gen_random_uuid(), media_asset_id uuid references public.media_assets(id), legacy_url text
);
grant select, insert, update, delete on public.projects, public.project_media, public.project_updates to service_role;
