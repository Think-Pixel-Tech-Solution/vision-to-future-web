-- Apply after project-management.sql in an isolated database first.
begin;

create table public.project_publications (
    project_id uuid primary key references public.projects(id) on delete cascade,
    slug text not null unique check (length(slug) <= 200 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    published boolean not null default false,
    seo_title text not null default '' check (length(seo_title) <= 200),
    seo_description text not null default '' check (length(seo_description) <= 2000),
    updated_at timestamptz not null default now()
);

alter table public.project_publications enable row level security;
revoke all on public.project_publications from public, anon, authenticated;
grant select, insert, update, delete on public.project_publications to service_role;

commit;
