import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { useAuth } from './useAuth';
import { useExpenses, useIncome } from './useFinanceData';
import { useCreditCardTransactions } from './useCreditCards';
import { dueDate, suggestRecurring } from '@/lib/recurring';

export type RecurringRule = Tables<'recurring_rules'>;
export type RuleForm = Pick<RecurringRule, 'type' | 'description' | 'amount' | 'day' | 'category_id' | 'account_id' | 'credit_card_id' | 'auto_pay' | 'start_month'>;
export type RuleStatus = 'paid' | 'pending' | 'late' | 'scheduled' | 'waiting' | 'future' | 'paused' | 'skipped';
export type RuleView = RecurringRule & { status: RuleStatus; due: string; entry: { id: string; amount: number; type: 'expense' | 'income' } | null };

export const todaySP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

const refresh = (qc: QueryClient) => ['recurring', 'expenses', 'income', 'accumulated-balance', 'cc-transactions', 'cc-transactions-month', 'cc-all-future', 'cc-all-outstanding', 'cc-outstanding', 'trash']
  .forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

/** Lança o que falta do mês. Chamar de novo não duplica. */
async function sync(qc: QueryClient) {
  const { data, error } = await supabase.rpc('recurring_sync');
  if (error) throw error;
  if (data) refresh(qc);
}

/** Uma vez por dia, ao abrir o app. A rotina da madrugada faz o mesmo. */
export function useRecurringSync() {
  const { user } = useAuth();
  const qc = useQueryClient();
  useQuery({ queryKey: ['recurring-sync', user?.id, todaySP()], enabled: !!user, staleTime: Infinity, retry: 1, queryFn: async () => { await sync(qc); return true; } });
}

export function useRecurring() {
  const { user } = useAuth();
  const today = todaySP();
  const month = today.slice(0, 7);
  const rulesQ = useQuery({
    queryKey: ['recurring', user?.id, 'rules'], enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from('recurring_rules').select('*').order('day').order('id');
      if (error) throw error;
      return data;
    },
  });
  const runsQ = useQuery({
    queryKey: ['recurring', user?.id, 'runs', month], enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from('recurring_runs').select('*').eq('month', `${month}-01`);
      if (error) throw error;
      return data;
    },
  });
  const { data: expenses = [], isLoading: l1 } = useExpenses();
  const { data: income = [], isLoading: l2 } = useIncome();
  const { data: cardTxns = [], isLoading: l3 } = useCreditCardTransactions();

  const rules = useMemo<RuleView[]>(() => (rulesQ.data ?? []).map((r) => {
    const run = runsQ.data?.find((x) => x.rule_id === r.id);
    const row = run?.income_id ? income.find((i) => i.id === run.income_id) : run?.expense_id ? expenses.find((e) => e.id === run.expense_id) : undefined;
    const due = row && !r.credit_card_id ? row.date : dueDate(month, r.day);
    const entry = row ? { id: row.id, amount: Number(row.amount), type: r.type as 'expense' | 'income' } : null;
    let status: RuleStatus;
    if (!r.active) status = 'paused';
    else if (r.start_month.slice(0, 7) > month) status = 'future';
    else if (run && !row) status = 'skipped'; // apagado à mão neste mês
    else if (!run) status = 'waiting';
    else if (row?.status === 'concluido' || r.credit_card_id) status = 'paid';
    else if (row?.status === 'agendado') status = 'scheduled';
    else status = due < today ? 'late' : 'pending';
    return { ...r, amount: Number(r.amount), status, due, entry };
  }), [rulesQ.data, runsQ.data, expenses, income, month, today]);

  const loading = rulesQ.isLoading || runsQ.isLoading || l1 || l2 || l3;
  const suggestions = useMemo(() => (loading ? [] : suggestRecurring(expenses, cardTxns, income, rulesQ.data ?? [], today)), [loading, expenses, cardTxns, income, rulesQ.data, today]);
  return { rules, suggestions, isLoading: loading, error: rulesQ.error || runsQ.error, month, today };
}

const entryTable = (type: string) => (type === 'income' ? 'income' as const : 'expenses' as const);

export function useSaveRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ rule, form }: { rule?: RuleView; form: RuleForm }) => {
      if (!rule) {
        const { error } = await supabase.from('recurring_rules').insert(form);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('recurring_rules').update({ ...form, updated_at: new Date().toISOString() }).eq('id', rule.id);
        if (error) throw error;
        // O deste mês só acompanha se ainda não foi pago.
        if (rule.entry && !rule.credit_card_id && !form.credit_card_id && ['pending', 'late', 'scheduled'].includes(rule.status)) {
          const shared = { description: form.description, amount: form.amount, account_id: form.account_id, date: dueDate(rule.due.slice(0, 7), form.day), status: form.auto_pay ? 'agendado' : 'pendente' };
          const { error: e2 } = form.type === 'income'
            ? await supabase.from('income').update(shared).eq('id', rule.entry.id)
            : await supabase.from('expenses').update({ ...shared, category_id: form.category_id }).eq('id', rule.entry.id);
          if (e2) throw e2;
        }
      }
      await sync(qc);
    },
    onSettled: () => refresh(qc),
  });
}

export function usePauseRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ rule, active }: { rule: RuleView; active: boolean }) => {
      const { error } = await supabase.from('recurring_rules').update({ active, updated_at: new Date().toISOString() }).eq('id', rule.id);
      if (error) throw error;
      if (active) await sync(qc);
    },
    onSettled: () => refresh(qc),
  });
}

/** Para de repetir. O que já foi pago fica; o deste mês em aberto vai para a lixeira. */
export function useDeleteRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rule: RuleView) => {
      if (rule.entry && !rule.credit_card_id && ['pending', 'late', 'scheduled'].includes(rule.status)) {
        const { error } = await supabase.from(entryTable(rule.type)).update({ deleted_at: new Date().toISOString() }).eq('id', rule.entry.id);
        if (error) throw error;
      }
      const { error } = await supabase.from('recurring_rules').delete().eq('id', rule.id);
      if (error) throw error;
    },
    onSettled: () => refresh(qc),
  });
}

export function usePayRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rule: RuleView) => {
      if (!rule.entry) return;
      const { error } = await supabase.from(entryTable(rule.type)).update({ status: 'concluido' }).eq('id', rule.entry.id);
      if (error) throw error;
    },
    onSettled: () => refresh(qc),
  });
}
