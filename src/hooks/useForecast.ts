import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { useAccounts, useExpenses, useIncome } from './useFinanceData';
import { getCardDefaultAccount, useCreditCards, useCreditCardTransactions } from './useCreditCards';
import { useAccumulatedBalance } from './useAccumulatedBalance';
import { todaySP, useRecurring } from './useRecurring';
import { resolveAccountBrand } from '@/lib/accountBrand';
import { forecast } from '@/lib/forecast';

const brandOf = (name: string) => resolveAccountBrand(name).name;

/** Saldo dia a dia até o fim dos próximos `months` meses. */
export function useForecast({ accountId = null, includeDaily = true, months = 3 }: { accountId?: string | null; includeDaily?: boolean; months?: number } = {}) {
  const { user } = useAuth();
  const today = todaySP();
  const month = today.slice(0, 7);
  const { rules, isLoading: loadingRules, error: rulesError } = useRecurring();
  // Mesma chave de useRecurring: não busca de novo.
  const runs = useQuery({
    queryKey: ['recurring', user?.id, 'runs', month], enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from('recurring_runs').select('*').eq('month', `${month}-01`);
      if (error) throw error;
      return data;
    },
  });
  const expenses = useExpenses();
  const income = useIncome();
  const cardTxns = useCreditCardTransactions();
  const { data: cards } = useCreditCards();
  const { data: accounts } = useAccounts();
  const balance = useAccumulatedBalance(month);

  const isLoading = loadingRules || runs.isLoading || expenses.isLoading || income.isLoading || cardTxns.isLoading || balance.isLoading || !cards || !accounts;
  const error = rulesError || runs.error || expenses.error || income.error || cardTxns.error || balance.error;
  const data = useMemo(() => {
    if (isLoading || error || !cards || !accounts || !balance.data) return null;
    const live = accounts.filter((a) => !a.archived);
    return forecast({
      today, months, accountId, includeDaily,
      balance: accountId ? balance.data.byAccount[accountId] ?? 0 : balance.data.total,
      expenses: expenses.data ?? [], income: income.data ?? [], cardTxns: cardTxns.data ?? [], cards, rules,
      ranRules: new Set((runs.data ?? []).map((r) => r.rule_id)),
      payerOf: (id) => {
        const saved = getCardDefaultAccount(id);
        const card = cards.find((c) => c.id === id);
        return live.find((a) => a.id === saved)?.id ?? live.find((a) => card && brandOf(a.name) === brandOf(card.name))?.id ?? null;
      },
    });
  }, [isLoading, error, today, months, accountId, includeDaily, balance.data, expenses.data, income.data, cardTxns.data, cards, accounts, rules, runs.data]);

  const hasFixedIncome = rules.some((r) => r.active && r.type === 'income' && (accountId === null || r.account_id === accountId));
  return { data, isLoading, error, today, hasFixedIncome, hasRules: rules.some((r) => r.active) };
}
