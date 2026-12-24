-- Signed-in owners only. Existing rows belong to the earliest account.
-- Card order lives on strategies and insights.

alter table public.strategies
  add column if not exists sort_order int not null default 0;

alter table public.insights
  add column if not exists sort_order int not null default 0;

with ranked as (
  select id, (row_number() over (order by updated_at desc, id) - 1)::int as n
  from public.strategies
)
update public.strategies as strategies
set sort_order = ranked.n
from ranked
where strategies.id = ranked.id;

with ranked as (
  select id, (row_number() over (order by updated_at desc, id) - 1)::int as n
  from public.insights
)
update public.insights as insights
set sort_order = ranked.n
from ranked
where insights.id = ranked.id;

do $$
declare
  owner uuid;
  tables text[] := array[
    'accounts',
    'settings',
    'strategies',
    'strategy_versions',
    'research_notes',
    'trades',
    'reviews',
    'attachments',
    'discipline_rules',
    'insights'
  ];
  table_name text;
begin
  select id into owner from auth.users order by created_at asc limit 1;
  if owner is null then
    raise exception 'no signed-in account to own the existing ledger';
  end if;

  foreach table_name in array tables loop
    execute format('alter table public.%I add column if not exists user_id uuid references auth.users (id) on delete cascade', table_name);
    execute format('update public.%I set user_id = $1 where user_id is null', table_name) using owner;
    execute format('alter table public.%I alter column user_id set default auth.uid()', table_name);
    execute format('alter table public.%I alter column user_id set not null', table_name);
    execute format('create index if not exists %I on public.%I (user_id)', table_name || '_user_id_idx', table_name);
  end loop;
end $$;

alter table public.settings drop constraint if exists settings_id_check;
alter table public.settings drop constraint if exists settings_pkey;
alter table public.settings drop column if exists id;
alter table public.settings add primary key (user_id);

revoke all on public.accounts from anon;
revoke all on public.settings from anon;
revoke all on public.strategies from anon;
revoke all on public.strategy_versions from anon;
revoke all on public.research_notes from anon;
revoke all on public.trades from anon;
revoke all on public.reviews from anon;
revoke all on public.attachments from anon;
revoke all on public.discipline_rules from anon;
revoke all on public.insights from anon;

grant select, insert, update, delete on public.accounts to authenticated;
grant select, insert, update, delete on public.settings to authenticated;
grant select, insert, update, delete on public.strategies to authenticated;
grant select, insert, update, delete on public.strategy_versions to authenticated;
grant select, insert, update, delete on public.research_notes to authenticated;
grant select, insert, update, delete on public.trades to authenticated;
grant select, insert, update, delete on public.reviews to authenticated;
grant select, insert, update, delete on public.attachments to authenticated;
grant select, insert, update, delete on public.discipline_rules to authenticated;
grant select, insert, update, delete on public.insights to authenticated;

drop policy if exists accounts_personal on public.accounts;
drop policy if exists settings_personal on public.settings;
drop policy if exists strategies_personal on public.strategies;
drop policy if exists strategy_versions_personal on public.strategy_versions;
drop policy if exists research_notes_personal on public.research_notes;
drop policy if exists trades_personal on public.trades;
drop policy if exists reviews_personal on public.reviews;
drop policy if exists attachments_personal on public.attachments;
drop policy if exists discipline_rules_personal on public.discipline_rules;
drop policy if exists insights_personal on public.insights;

create policy accounts_owner on public.accounts for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy settings_owner on public.settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy strategies_owner on public.strategies for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy strategy_versions_owner on public.strategy_versions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy research_notes_owner on public.research_notes for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy trades_owner on public.trades for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reviews_owner on public.reviews for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy attachments_owner on public.attachments for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy discipline_rules_owner on public.discipline_rules for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy insights_owner on public.insights for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on storage.objects from anon;
grant select, insert, update, delete on storage.objects to authenticated;

drop policy if exists trade_files_personal on storage.objects;
create policy trade_files_owner on storage.objects
  for all to authenticated
  using (bucket_id = 'trade-files')
  with check (bucket_id = 'trade-files');
