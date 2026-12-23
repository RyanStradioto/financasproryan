import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { useCategories, useExpenses } from './useFinanceData';
import { useAllOutstandingCCTransactions, useCCTransactionsForMonth, useCreditCards } from './useCreditCards';
import { computeAlerts, DEFAULT_PREFS, type AlertPrefs } from '@/lib/alerts';

const todaySP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

export function useAlertPrefs() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['alert-prefs', user?.id],
    enabled: !!user,
    queryFn: async (): Promise<AlertPrefs> => {
      const { data, error } = await supabase.from('alert_prefs').select('bills, bill_days, pending, budget, budget_pct').maybeSingle();
      if (error) throw error;
      return { ...DEFAULT_PREFS, ...(data ?? {}) };
    },
  });
}

export function useSaveAlertPrefs() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (prefs: AlertPrefs) => {
      const { error } = await supabase.from('alert_prefs').upsert({ ...prefs, user_id: user!.id, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onMutate: (prefs) => { qc.setQueryData(['alert-prefs', user?.id], prefs); },
    onSettled: () => qc.invalidateQueries({ queryKey: ['alert-prefs'] }),
  });
}

/** Avisos de agora, calculados com os dados já carregados no app. */
export function useAlerts() {
  const today = todaySP();
  const month = today.slice(0, 7);
  const { data: prefs } = useAlertPrefs();
  const { data: cards = [] } = useCreditCards();
  const { data: open = [] } = useAllOutstandingCCTransactions();
  const { data: monthTx = [] } = useCCTransactionsForMonth(month);
  const { data: expenses = [] } = useExpenses();
  const { data: categories = [] } = useCategories();
  return useMemo(() => computeAlerts({
    today, prefs, cards, expenses, categories,
    cardTxns: [...open.filter((t) => t.bill_month <= month), ...monthTx.filter((t) => t.paid)],
  }), [today, month, prefs, cards, open, monthTx, expenses, categories]);
}
