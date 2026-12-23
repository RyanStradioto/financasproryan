-- Metas e avisos no celular. Só ACRESCENTA tabelas; não altera nem apaga dados.

-- ── Metas ────────────────────────────────────────────────────────────────────
create table if not exists public.goals (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 80),
  icon          text not null default '🎯',
  target_amount numeric(14,2) not null check (target_amount > 0),
  saved_amount  numeric(14,2) not null default 0 check (saved_amount >= 0),
  target_date   date,
  -- Se ligada a uma caixinha, o valor guardado é o valor atual dela.
  investment_id uuid references public.investments(id) on delete set null,
  archived      boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists goals_user_id_idx on public.goals(user_id);
create index if not exists goals_investment_id_idx on public.goals(investment_id);
alter table public.goals enable row level security;
drop policy if exists "Users manage own goals" on public.goals;
create policy "Users manage own goals" on public.goals
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ── Preferências de avisos ───────────────────────────────────────────────────
create table if not exists public.alert_prefs (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  bills      boolean not null default true,
  bill_days  integer not null default 3 check (bill_days between 0 and 15),
  pending    boolean not null default true,
  budget     boolean not null default true,
  budget_pct integer not null default 80 check (budget_pct between 50 and 100),
  updated_at timestamptz not null default now()
);
alter table public.alert_prefs enable row level security;
drop policy if exists "Users manage own alert prefs" on public.alert_prefs;
create policy "Users manage own alert prefs" on public.alert_prefs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ── Aparelhos e histórico de envio: só a função push-alerts acessa ───────────
-- RLS ligada e SEM política = nenhum usuário lê ou grava direto.
create table if not exists public.push_subscriptions (
  endpoint   text primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

create table if not exists public.notification_log (
  user_id    uuid not null references auth.users(id) on delete cascade,
  alert_key  text not null,
  sent_at    timestamptz not null default now(),
  primary key (user_id, alert_key)
);
alter table public.notification_log enable row level security;
revoke all on public.notification_log from anon, authenticated;

grant select, insert, update, delete on public.goals, public.alert_prefs to authenticated;
grant all on public.goals, public.alert_prefs, public.push_subscriptions, public.notification_log to service_role;

-- ── Agendamento: 9h e 18h de Brasília ────────────────────────────────────────
-- Reaproveita o comando do resumo semanal (que já tem a URL e o segredo certos),
-- trocando só o nome da função. Assim o segredo não aparece neste arquivo.
select cron.unschedule('push-alerts') where exists (select 1 from cron.job where jobname = 'push-alerts');
select cron.schedule('push-alerts', '0 12,21 * * *', replace(command, '/weekly-summary', '/push-alerts'))
from cron.job where jobname = 'weekly-email-summary';
