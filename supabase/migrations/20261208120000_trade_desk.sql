-- Personal trade desk. No auth: the anon role can read and write these tables.
-- Keep the site private. Anyone with the publishable key can use this ledger.

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  venue text not null default '',
  base_currency text not null default 'USD',
  starting_equity numeric not null default 0,
  created_at timestamptz not null default now()
);

create table public.settings (
  id int primary key default 1 check (id = 1),
  trader_name text not null default '',
  timezone text not null default 'Asia/Shanghai',
  risk_cap_pct numeric not null default 0.5,
  default_account_id uuid references public.accounts (id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.settings (id) values (1);

create table public.strategies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  status text not null check (status in ('active', 'watching', 'archived')),
  summary text not null default '',
  market_note text not null default '',
  current_version text not null default 'v1.0',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.strategy_versions (
  id uuid primary key default gen_random_uuid(),
  strategy_id uuid not null references public.strategies (id) on delete cascade,
  version_label text not null,
  change_note text not null default '',
  rules jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (strategy_id, version_label)
);

create table public.research_notes (
  id uuid primary key default gen_random_uuid(),
  strategy_id uuid not null references public.strategies (id) on delete cascade,
  title text not null default '',
  body text not null default '',
  created_at timestamptz not null default now()
);

create table public.trades (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id),
  strategy_id uuid references public.strategies (id) on delete set null,
  version_label text not null default '',
  symbol text not null,
  venue_label text not null default '',
  direction text not null check (direction in ('long', 'short')),
  status text not null check (status in ('open', 'closed')),
  timeframe text not null default '',
  entry_at timestamptz not null,
  exit_at timestamptz,
  entry_price numeric not null,
  exit_price numeric,
  quantity numeric not null,
  quantity_unit text not null default '',
  quote_currency text not null default 'USDT',
  initial_stop numeric not null,
  fees numeric not null default 0,
  slippage numeric not null default 0,
  execution text not null default 'as_planned' check (
    execution in ('as_planned', 'early_entry', 'moved_stop', 'late_exit', 'size_off', 'other')
  ),
  fact_note text not null default '',
  decision_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index trades_entry_at_idx on public.trades (entry_at desc);
create index trades_strategy_idx on public.trades (strategy_id);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid not null unique references public.trades (id) on delete cascade,
  facts text not null default '',
  decision text not null default '',
  lesson text not null default '',
  next_action text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid references public.trades (id) on delete cascade,
  strategy_id uuid references public.strategies (id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  mime_type text not null default '',
  size_bytes bigint not null default 0,
  created_at timestamptz not null default now()
);

create table public.discipline_rules (
  id uuid primary key default gen_random_uuid(),
  body text not null,
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.accounts enable row level security;
alter table public.settings enable row level security;
alter table public.strategies enable row level security;
alter table public.strategy_versions enable row level security;
alter table public.research_notes enable row level security;
alter table public.trades enable row level security;
alter table public.reviews enable row level security;
alter table public.attachments enable row level security;
alter table public.discipline_rules enable row level security;

grant select, insert, update, delete on public.accounts to anon, authenticated;
grant select, insert, update, delete on public.settings to anon, authenticated;
grant select, insert, update, delete on public.strategies to anon, authenticated;
grant select, insert, update, delete on public.strategy_versions to anon, authenticated;
grant select, insert, update, delete on public.research_notes to anon, authenticated;
grant select, insert, update, delete on public.trades to anon, authenticated;
grant select, insert, update, delete on public.reviews to anon, authenticated;
grant select, insert, update, delete on public.attachments to anon, authenticated;
grant select, insert, update, delete on public.discipline_rules to anon, authenticated;

create policy accounts_personal on public.accounts for all to anon, authenticated using (true) with check (true);
create policy settings_personal on public.settings for all to anon, authenticated using (true) with check (true);
create policy strategies_personal on public.strategies for all to anon, authenticated using (true) with check (true);
create policy strategy_versions_personal on public.strategy_versions for all to anon, authenticated using (true) with check (true);
create policy research_notes_personal on public.research_notes for all to anon, authenticated using (true) with check (true);
create policy trades_personal on public.trades for all to anon, authenticated using (true) with check (true);
create policy reviews_personal on public.reviews for all to anon, authenticated using (true) with check (true);
create policy attachments_personal on public.attachments for all to anon, authenticated using (true) with check (true);
create policy discipline_rules_personal on public.discipline_rules for all to anon, authenticated using (true) with check (true);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'trade-files',
  'trade-files',
  false,
  15728640,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf']
)
on conflict (id) do nothing;

grant select, insert, update, delete on storage.objects to anon, authenticated;

create policy trade_files_personal on storage.objects
  for all to anon, authenticated
  using (bucket_id = 'trade-files')
  with check (bucket_id = 'trade-files');
