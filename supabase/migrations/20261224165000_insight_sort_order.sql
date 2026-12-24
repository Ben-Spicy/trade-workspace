alter table public.insights
  add column if not exists sort_order int not null default 0;
