-- Apply before deploying the production backend. Login fails closed if this is missing.
begin;

create table if not exists public.admin_login_rate_limits (
    client_key text primary key check (client_key ~ '^[0-9a-f]{64}$'),
    attempts integer not null check (attempts > 0),
    reset_at timestamptz not null
);
create index if not exists admin_login_rate_limits_reset_idx
    on public.admin_login_rate_limits (reset_at);
alter table public.admin_login_rate_limits enable row level security;
revoke all on table public.admin_login_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.admin_login_rate_limits to service_role;

create or replace function public.admin_login_retry_after(p_key text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_now timestamptz := clock_timestamp();
    v_attempts integer;
    v_reset timestamptz;
begin
    if p_key is null or p_key !~ '^[0-9a-f]{64}$' then
        raise exception 'Invalid rate limit key' using errcode = '22023';
    end if;

    insert into public.admin_login_rate_limits as limits (client_key, attempts, reset_at)
    values (p_key, 1, v_now + interval '15 minutes')
    on conflict (client_key) do update
        set attempts = case when limits.reset_at <= v_now then 1 else least(limits.attempts + 1, 11) end,
            reset_at = case when limits.reset_at <= v_now then v_now + interval '15 minutes' else limits.reset_at end
    returning attempts, reset_at into v_attempts, v_reset;

    if random() < 0.01 then
        delete from public.admin_login_rate_limits
        where client_key in (
            select client_key from public.admin_login_rate_limits
            where reset_at < v_now - interval '1 day'
            order by reset_at limit 100 for update skip locked
        );
    end if;

    if v_attempts > 10 then
        return greatest(1, ceil(extract(epoch from (v_reset - v_now)))::integer);
    end if;
    return 0;
end;
$$;

revoke all on function public.admin_login_retry_after(text) from public, anon, authenticated;
grant execute on function public.admin_login_retry_after(text) to service_role;
commit;
