alter table public.attachments
  add column if not exists phase text not null default 'entry';

alter table public.attachments
  drop constraint if exists attachments_phase_check;

alter table public.attachments
  add constraint attachments_phase_check check (phase in ('entry', 'exit'));
