alter table public.trades
  add column if not exists entry_notional numeric,
  add column if not exists take_profit numeric;
