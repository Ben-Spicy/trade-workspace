create table public.insights (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('list', 'text')),
  items jsonb not null default '[]'::jsonb,
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.insights enable row level security;

grant select, insert, update, delete on public.insights to anon, authenticated;

create policy insights_personal on public.insights for all to anon, authenticated using (true) with check (true);
