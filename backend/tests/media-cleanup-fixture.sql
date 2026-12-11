create table public.project_media (
    id uuid primary key default gen_random_uuid(), media_asset_id uuid references public.media_assets(id),
    legacy_url text
);
create table public.project_updates (
    id uuid primary key default gen_random_uuid(), media_asset_id uuid references public.media_assets(id),
    legacy_image_url text
);
create table public.blog_post_media (
    id uuid primary key default gen_random_uuid(), media_asset_id uuid references public.media_assets(id),
    legacy_url text
);
