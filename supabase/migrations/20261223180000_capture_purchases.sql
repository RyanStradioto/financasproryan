-- Compras detectadas pelas notificações do banco. Só ACRESCENTA tabelas.
create table if not exists public.capture_tokens (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  -- Só o resumo (SHA-256) da chave: nem quem lê o banco consegue usá-la.
  token_hash   text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.capture_tokens enable row level security;
drop policy if exists "Users manage own capture token" on public.capture_tokens;
create policy "Users manage own capture token" on public.capture_tokens
  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table if not exists public.detected_transactions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  bank         text not null,
  kind         text not null check (kind in ('credit','debit','pix','unknown')),
  merchant     text,
  amount       numeric(14,2) check (amount > 0),
  installments integer not null default 1 check (installments between 1 and 48),
  card_final   text,
  -- Texto original só quando o app NÃO entendeu; é apagado depois de 14 dias.
  raw_text     text,
  occurred_at  timestamptz not null default now(),
  status       text not null default 'new' check (status in ('new','approved','ignored')),
  dedupe_key   text not null,
  created_at   timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index if not exists detected_transactions_inbox_idx on public.detected_transactions(user_id, status, occurred_at desc);
alter table public.detected_transactions enable row level security;
-- Sem política de INSERT: só a função capture grava.
drop policy if exists "Users read own detected" on public.detected_transactions;
create policy "Users read own detected" on public.detected_transactions for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users update own detected" on public.detected_transactions;
create policy "Users update own detected" on public.detected_transactions for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users delete own detected" on public.detected_transactions;
create policy "Users delete own detected" on public.detected_transactions for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.capture_tokens to authenticated;
grant select, update, delete on public.detected_transactions to authenticated;
grant all on public.capture_tokens, public.detected_transactions to service_role;
