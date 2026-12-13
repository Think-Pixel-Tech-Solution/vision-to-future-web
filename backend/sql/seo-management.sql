-- Apply after the existing baseline schema. Test in a separate database first.
begin;

create table public.seo_pages (
    page_path text primary key check (page_path in ('/', '/about', '/services', '/planning',
        '/approval-works', '/construction-works', '/projects', '/blogs', '/pricing', '/contact')),
    seo_title text not null check (length(btrim(seo_title)) between 1 and 200),
    meta_description text not null check (length(btrim(meta_description)) between 1 and 2000),
    robots_directive text not null check (robots_directive in ('index, follow', 'noindex, follow', 'index, nofollow', 'noindex, nofollow')),
    og_title text not null default '' check (length(og_title) <= 200),
    og_description text not null default '' check (length(og_description) <= 2000),
    og_image text not null default '' check (length(og_image) <= 2048),
    twitter_card text not null default 'summary' check (twitter_card in ('summary', 'summary_large_image')),
    published boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
alter table public.seo_pages enable row level security;
revoke all on public.seo_pages from public, anon, authenticated;
grant select, insert, update, delete on public.seo_pages to service_role;
commit;
