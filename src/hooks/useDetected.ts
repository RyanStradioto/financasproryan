import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { useAuth } from './useAuth';
import { useAccounts, useAddExpense, useExpenses } from './useFinanceData';
import { useAddCreditCardTransaction, useCreditCards, useCreditCardTransactions } from './useCreditCards';
import { resolveAccountBrand } from '@/lib/accountBrand';
import { calcBillMonth } from '@/lib/format';

export type Detected = Tables<'detected_transactions'>;
/** Destino: `card:<id>` ou `account:<id>`. */
export type Destination = `card:${string}` | `account:${string}` | '';
export type Draft = { description: string; amount: number; date: string; destination: Destination; categoryId: string | null };

export const CAPTURE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/capture`;
export const localDate = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso));
const DEST_KEY = 'financaspro:capture-destination';
const readDest = (): Record<string, Destination> => { try { return JSON.parse(localStorage.getItem(DEST_KEY) || '{}'); } catch { return {}; } };

export function useDetected() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['detected', user?.id],
    enabled: !!user,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('detected_transactions').select('*').eq('status', 'new').order('occurred_at', { ascending: false }).limit(200);
      if (error) throw error;
      return data;
    },
  });
}

/** Compras já confirmadas: a importação de extrato usa para não lançar de novo. */
export function useApprovedDetected() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['detected-approved', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from('detected_transactions').select('amount, occurred_at').eq('status', 'approved').order('occurred_at', { ascending: false }).limit(1000);
      if (error) throw error;
      return data;
    },
  });
}

/** Sugere onde lançar e avisa quando a compra parece já estar no app. */
export function useDetectedHelpers() {
  const { data: accounts = [] } = useAccounts();
  const { data: cards = [] } = useCreditCards();
  const { data: expenses = [] } = useExpenses();
  const { data: cardTxns = [] } = useCreditCardTransactions();

  const destinationFor = (d: Detected): Destination => {
    const remembered = readDest()[`${d.bank}:${d.kind}`];
    const exists = remembered && (remembered.startsWith('card:') ? cards : accounts).some((x) => !x.archived && remembered.endsWith(x.id));
    if (exists) return remembered;
    const brand = resolveAccountBrand(d.bank).name;
    const match = <T extends { id: string; name: string; archived: boolean }>(list: T[]) => list.find((x) => !x.archived && brand !== 'custom' && resolveAccountBrand(x.name).name === brand);
    if (d.kind === 'credit') { const c = match(cards); if (c) return `card:${c.id}`; }
    const a = match(accounts);
    return a ? `account:${a.id}` : '';
  };

  const looksDuplicate = (d: Detected) => {
    const day = Date.parse(localDate(d.occurred_at));
    const near = (date: string | null) => !!date && Math.abs(Date.parse(date) - day) <= 2 * 86_400_000;
    const same = (v: number | string) => Math.abs(Number(v) - Number(d.amount) / d.installments) < 0.02;
    return expenses.some((e) => near(e.date) && same(e.amount) && !/\[(Cartao de credito|TRANSFERENCIA|INVESTIMENTO)/i.test(e.notes ?? ''))
      || cardTxns.some((t) => near(t.date) && same(t.amount));
  };
  return { accounts: accounts.filter((a) => !a.archived), cards: cards.filter((c) => !c.archived), destinationFor, looksDuplicate };
}

export function useResolveDetected() {
  const qc = useQueryClient();
  const { data: cards = [] } = useCreditCards();
  const addExpense = useAddExpense();
  const addCard = useAddCreditCardTransaction();

  const setStatus = async (id: string, from: string, to: string) => {
    const { data, error } = await supabase.from('detected_transactions').update({ status: to }).eq('id', id).eq('status', from).select('id');
    if (error) throw error;
    return data.length > 0;
  };

  const approve = useMutation({
    mutationFn: async ({ item, draft }: { item: Detected; draft: Draft }) => {
      const [type, targetId] = draft.destination.split(':');
      const card = type === 'card' ? cards.find((c) => c.id === targetId) : undefined;
      if (type === 'card' && !card) throw new Error('Cartão não encontrado');
      // Reserva o item ANTES de lançar: dois toques ou dois aparelhos não duplicam.
      if (!(await setStatus(item.id, 'new', 'approved'))) return false;
      try {
        const common = { description: draft.description, amount: draft.amount, date: draft.date, category_id: draft.categoryId };
        if (card) await addCard.mutateAsync({ ...common, credit_card_id: card.id, amount_mode: 'total', installments: item.installments, bill_month: calcBillMonth(draft.date, Number(card.closing_day)) });
        else await addExpense.mutateAsync({ ...common, account_id: targetId, status: 'concluido', notes: null });
      } catch (e) {
        await setStatus(item.id, 'approved', 'new').catch(() => {});
        throw e;
      }
      try { localStorage.setItem(DEST_KEY, JSON.stringify({ ...readDest(), [`${item.bank}:${item.kind}`]: draft.destination })); } catch { /* sem armazenamento */ }
      return true;
    },
    onSettled: () => { qc.invalidateQueries({ queryKey: ['detected'] }); qc.invalidateQueries({ queryKey: ['detected-approved'] }); },
  });

  const ignore = useMutation({
    mutationFn: (id: string) => setStatus(id, 'new', 'ignored'),
    onSettled: () => qc.invalidateQueries({ queryKey: ['detected'] }),
  });
  return { approve, ignore };
}

export function useCaptureToken() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['capture-token', user?.id],
    enabled: !!user,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase.from('capture_tokens').select('created_at, last_used_at').maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  /** Cria (ou troca) a chave. O valor só existe aqui, no momento da criação. */
  const create = useMutation({
    mutationFn: async () => {
      const token = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      const token_hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
      const { error } = await supabase.from('capture_tokens').upsert({ user_id: user!.id, token_hash, created_at: new Date().toISOString(), last_used_at: null });
      if (error) throw error;
      return token;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['capture-token'] }),
  });
  const revoke = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('capture_tokens').delete().eq('user_id', user!.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['capture-token'] }),
  });
  return { info: query.data, isLoading: query.isLoading, create, revoke };
}
