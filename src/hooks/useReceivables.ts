import { useMemo } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAddIncome, useExpenses, useIncome } from './useFinanceData';
import { useCreditCardTransactions, type CreditCardTransaction } from './useCreditCards';
import { buildReceivables, withThirdParty, type Receivable } from '@/lib/thirdParty';

/** Compras que outras pessoas vão te pagar, agrupadas por pessoa. */
export function useReceivables() {
  const cards = useCreditCardTransactions();
  const expenses = useExpenses();
  const income = useIncome();
  const people = useMemo(() => buildReceivables(cards.data ?? [], expenses.data ?? [], income.data ?? []), [cards.data, expenses.data, income.data]);
  return {
    people,
    totalOpen: people.reduce((s, p) => s + p.open, 0),
    isLoading: cards.isLoading || expenses.isLoading || income.isLoading,
    error: cards.error || expenses.error || income.error,
  };
}

/** Nomes já usados, para sugerir no formulário. */
export const usePeopleNames = () => useReceivables().people.map((p) => p.name);

/** Diz de quem é a compra (nome vazio = minha). Vale para todas as parcelas e seus espelhos. */
export function useSetThirdParty() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ tx, name }: { tx: Pick<CreditCardTransaction, 'id' | 'installment_group_id'>; name: string }) => {
      const base = supabase.from('credit_card_transactions').select('id, notes').is('deleted_at', null);
      const { data: rows, error } = await (tx.installment_group_id ? base.eq('installment_group_id', tx.installment_group_id) : base.eq('id', tx.id));
      if (error) throw error;
      for (const row of rows ?? []) {
        const { error: e1 } = await supabase.from('credit_card_transactions').update({ notes: withThirdParty(row.notes, name) }).eq('id', row.id);
        if (e1) throw e1;
        const { data: mirrors, error: e2 } = await supabase.from('expenses').select('id, notes').like('notes', `%tx:${row.id}%`);
        if (e2) throw e2;
        for (const m of mirrors ?? []) {
          const { error: e3 } = await supabase.from('expenses').update({ notes: withThirdParty(m.notes, name) }).eq('id', m.id);
          if (e3) throw e3;
        }
      }
    },
    onSettled: () => ['cc-transactions', 'cc-transactions-month', 'cc-all-future', 'cc-all-outstanding', 'cc-outstanding', 'expenses'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })),
  });
}

/** Registra o dinheiro que voltou: entra no saldo da conta, mas não vira receita. */
export function useReceivePayment() {
  const add = useAddIncome();
  return useMutation({
    mutationFn: ({ item, amount, accountId, date }: { item: Receivable; amount: number; accountId: string; date: string }) =>
      add.mutateAsync({ date, amount, account_id: accountId, status: 'concluido', description: `${item.name} pagou: ${item.description}`, notes: withThirdParty(null, item.name, item.id) }),
  });
}
