create role anon;
create role authenticated;
create role service_role;

create table public.media_assets (
    id uuid primary key default gen_random_uuid(),
    file_name text not null,
    object_key text not null unique,
    public_url text not null,
    content_type text not null,
    file_size bigint not null,
    category text not null,
    related_record_id uuid,
    created_at timestamptz not null default now()
);
create table public.team_members (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    role text not null,
    department text not null default '',
    experience text not null default '',
    bio text not null default '',
    skills text not null default '',
    linkedin text not null default '',
    display_order integer,
    status text not null default 'active',
    director boolean not null default false,
    media_asset_id uuid references public.media_assets(id),
    legacy_image_url text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create unique index one_director on public.team_members (director) where director;
grant select, insert, update, delete on public.team_members, public.media_assets to service_role;
