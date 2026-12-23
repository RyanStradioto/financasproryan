-- Contas fixas: o que se repete todo mês. Só ACRESCENTA; não altera nem apaga dados.

create table if not exists public.recurring_rules (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type           text not null check (type in ('expense', 'income')),
  description    text not null check (char_length(btrim(description)) between 1 and 80),
  amount         numeric(12,2) not null check (amount > 0),
  day            integer not null check (day between 1 and 31),
  category_id    uuid references public.categories(id) on delete set null,
  account_id     uuid references public.accounts(id) on delete cascade,
  credit_card_id uuid references public.credit_cards(id) on delete cascade,
  -- true: no dia já conta como pago. false: fica pendente até a pessoa confirmar.
  auto_pay       boolean not null default false,
  -- Primeiro mês (sempre dia 1).
  start_month    date not null check (extract(day from start_month) = 1),
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  -- Sai de uma conta OU de um cartão. Receita nunca é no cartão.
  check (num_nonnulls(account_id, credit_card_id) = 1),
  check (type = 'expense' or credit_card_id is null)
);
create index if not exists recurring_rules_user_id_idx on public.recurring_rules(user_id);
create index if not exists recurring_rules_category_id_idx on public.recurring_rules(category_id);
create index if not exists recurring_rules_account_id_idx on public.recurring_rules(account_id);
create index if not exists recurring_rules_credit_card_id_idx on public.recurring_rules(credit_card_id);

-- Uma linha por conta fixa por mês: é o que impede lançar duas vezes.
create table if not exists public.recurring_runs (
  rule_id    uuid not null references public.recurring_rules(id) on delete cascade,
  month      date not null,
  user_id    uuid not null references auth.users(id) on delete cascade,
  expense_id uuid references public.expenses(id) on delete set null,
  income_id  uuid references public.income(id) on delete set null,
  card_tx_id uuid references public.credit_card_transactions(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (rule_id, month)
);
create index if not exists recurring_runs_user_id_idx on public.recurring_runs(user_id);
create index if not exists recurring_runs_expense_id_idx on public.recurring_runs(expense_id);
create index if not exists recurring_runs_income_id_idx on public.recurring_runs(income_id);
create index if not exists recurring_runs_card_tx_id_idx on public.recurring_runs(card_tx_id);

alter table public.recurring_rules enable row level security;
alter table public.recurring_runs enable row level security;

drop policy if exists "Users manage own recurring rules" on public.recurring_rules;
create policy "Users manage own recurring rules" on public.recurring_rules
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (account_id is null or exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())))
    and (credit_card_id is null or exists (select 1 from public.credit_cards c where c.id = credit_card_id and c.user_id = (select auth.uid())))
    and (category_id is null or exists (select 1 from public.categories g where g.id = category_id and g.user_id = (select auth.uid())))
  );
-- Quem grava os lançamentos do mês é só a função abaixo.
drop policy if exists "Users read own recurring runs" on public.recurring_runs;
create policy "Users read own recurring runs" on public.recurring_runs
  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.recurring_rules, public.recurring_runs from anon;
revoke all on public.recurring_runs from authenticated;
grant select, insert, update, delete on public.recurring_rules to authenticated;
grant select on public.recurring_runs to authenticated;
grant all on public.recurring_rules, public.recurring_runs to service_role;

-- ── Lança o que falta do mês ─────────────────────────────────────────────────
-- Conta: entra no começo do mês (pendente, ou agendado quando é automático).
-- Cartão: entra só no dia, porque é quando a compra aparece na fatura.
create or replace function public.recurring_run(p_user uuid, p_today date)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  r record;
  m date := date_trunc('month', p_today)::date;
  last_day integer := extract(day from (m + interval '1 month - 1 day'))::integer;
  due date;
  bill date;
  bill_text text;
  tx uuid;
  entry uuid;
  pay_account uuid;
  done integer := 0;
begin
  for r in
    select k.*, c.closing_day, coalesce(c.archived, false) as card_archived, coalesce(a.archived, false) as account_archived
    from public.recurring_rules k
    left join public.credit_cards c on c.id = k.credit_card_id
    left join public.accounts a on a.id = k.account_id
    where k.active and k.start_month <= m and (p_user is null or k.user_id = p_user)
  loop
    continue when r.card_archived or r.account_archived;
    due := m + (least(r.day, last_day) - 1);
    continue when r.credit_card_id is not null and due > p_today;

    -- Reserva o mês primeiro: se outra chamada já reservou, não faz nada.
    insert into public.recurring_runs (rule_id, month, user_id) values (r.id, m, r.user_id) on conflict do nothing;
    continue when not found;

    tx := null; entry := null;
    if r.credit_card_id is not null then
      -- Mesma regra do app: depois do fechamento, cai na fatura seguinte.
      bill := case when extract(day from due) > r.closing_day then (m + interval '1 month')::date else m end;
      bill_text := to_char(bill, 'YYYY-MM');
      tx := gen_random_uuid();
      insert into public.credit_card_transactions (id, user_id, credit_card_id, category_id, description, amount, date, bill_month, is_installment, is_recurring, paid)
      values (tx, r.user_id, r.credit_card_id, r.category_id, r.description, r.amount, due, bill_text, false, true, false);
      -- A conta que costuma pagar este cartão.
      select e.account_id into pay_account from public.expenses e
      where e.user_id = r.user_id and e.account_id is not null and e.deleted_at is null
        and e.notes like '%[Cartao de credito|card:' || r.credit_card_id || '|%'
      order by e.created_at desc limit 1;
      insert into public.expenses (user_id, date, description, amount, category_id, account_id, status, notes, is_recurring)
      values (r.user_id, bill + (least(extract(day from due)::integer, extract(day from (bill + interval '1 month - 1 day'))::integer) - 1),
              r.description, r.amount, r.category_id, pay_account, 'pendente',
              '[Cartao de credito|card:' || r.credit_card_id || '|bill:' || bill_text || '|tx:' || tx || ']', true)
      returning id into entry;
      update public.recurring_runs set card_tx_id = tx, expense_id = entry where rule_id = r.id and month = m;
    elsif r.type = 'expense' then
      insert into public.expenses (user_id, date, description, amount, category_id, account_id, status, is_recurring)
      values (r.user_id, due, r.description, r.amount, r.category_id, r.account_id, case when r.auto_pay then 'agendado' else 'pendente' end, true)
      returning id into entry;
      update public.recurring_runs set expense_id = entry where rule_id = r.id and month = m;
    else
      insert into public.income (user_id, date, description, amount, account_id, status)
      values (r.user_id, due, r.description, r.amount, r.account_id, case when r.auto_pay then 'agendado' else 'pendente' end)
      returning id into entry;
      update public.recurring_runs set income_id = entry where rule_id = r.id and month = m;
    end if;
    done := done + 1;
  end loop;

  -- Automáticas: no dia, passam a valer. Só mexe no que ainda está agendado.
  update public.expenses e set status = 'concluido'
  from public.recurring_runs u join public.recurring_rules k on k.id = u.rule_id
  where u.expense_id = e.id and u.card_tx_id is null and k.auto_pay and k.active
    and e.status = 'agendado' and e.deleted_at is null and e.date <= p_today and (p_user is null or u.user_id = p_user);
  update public.income i set status = 'concluido'
  from public.recurring_runs u join public.recurring_rules k on k.id = u.rule_id
  where u.income_id = i.id and k.auto_pay and k.active
    and i.status = 'agendado' and i.deleted_at is null and i.date <= p_today and (p_user is null or u.user_id = p_user);
  return done;
end $$;

-- O app chama esta, que só enxerga a própria pessoa.
create or replace function public.recurring_sync()
returns integer
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  return public.recurring_run(auth.uid(), (now() at time zone 'America/Sao_Paulo')::date);
end $$;

revoke all on function public.recurring_run(uuid, date) from public, anon, authenticated;
revoke all on function public.recurring_sync() from public, anon;
grant execute on function public.recurring_run(uuid, date) to service_role;
grant execute on function public.recurring_sync() to authenticated;

-- Todo dia, 00:10 de Brasília.
select cron.unschedule('recurring-rules') where exists (select 1 from cron.job where jobname = 'recurring-rules');
select cron.schedule('recurring-rules', '10 3 * * *', $cron$select public.recurring_run(null, (now() at time zone 'America/Sao_Paulo')::date)$cron$);
