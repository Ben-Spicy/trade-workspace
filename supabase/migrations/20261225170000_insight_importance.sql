alter table public.insights
  add column if not exists importance integer not null default 0;

alter table public.insights
  drop constraint if exists insights_importance_range;

alter table public.insights
  add constraint insights_importance_range check (importance >= 0 and importance <= 100);
