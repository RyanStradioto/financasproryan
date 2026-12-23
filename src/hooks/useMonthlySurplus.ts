import { useMemo } from 'react';
import { useExpenses, useIncome } from './useFinanceData';
import { useCreditCardTransactions } from './useCreditCards';
import { notNeutralTransfer } from '@/lib/investmentMarker';
import { getMonthYear } from '@/lib/format';

/** Sobra média (receitas − gastos) dos últimos 3 meses fechados com movimento. */
export function useMonthlySurplus(): number | null {
  const { data: income } = useIncome();
  const { data: expenses } = useExpenses();
  const { data: cards } = useCreditCardTransactions();
  return useMemo(() => {
    if (!income || !expenses || !cards) return null;
    const now = new Date();
    const sum = (rows: Array<{ amount: number }>) => rows.reduce((s, r) => s + Number(r.amount), 0);
    const totals = [1, 2, 3].map((i) => {
      const m = getMonthYear(new Date(now.getFullYear(), now.getMonth() - i, 1));
      const got = sum(income.filter((x) => x.date?.startsWith(m) && x.status === 'concluido' && notNeutralTransfer(x)));
      const spent = sum(expenses.filter((x) => x.date?.startsWith(m) && x.status === 'concluido' && notNeutralTransfer(x) && !/\[(Cartao de credito|Backfill cartao|FATURA_CARTAO)/i.test(x.notes ?? '')))
        + sum(cards.filter((x) => x.bill_month === m && notNeutralTransfer(x)));
      return { got, spent };
    }).filter((t) => t.got > 0 || t.spent > 0);
    return totals.length ? totals.reduce((s, t) => s + t.got - t.spent, 0) / totals.length : null;
  }, [income, expenses, cards]);
}
