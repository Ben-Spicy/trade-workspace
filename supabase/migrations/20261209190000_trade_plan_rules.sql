alter table public.trades
  add column if not exists take_profit_rule text not null default '',
  add column if not exists stop_rule text not null default '';
