alter table public.attachments
  add column if not exists sort_order int not null default 0;
