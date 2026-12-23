import { useMemo } from 'react';
import { useAccounts, useExpenses, useIncome } from './useFinanceData';
import { useCCTransactionsForMonth, useCreditCards } from './useCreditCards';
import { useMonthlyWorkHours, useProfile } from './useProfile';
import { getMonthYear } from '@/lib/format';
import { notNeutralTransfer } from '@/lib/investmentMarker';
import { detectCreditCardExpense } from '@/lib/paymentMethod';
import { pickIncomeBase } from '@/lib/purchaseSimulation';

/** Retrato do mês atual usado pelo simulador de compra. */
export function usePurchaseContext() {
  const now = new Date();
  const month = getMonthYear(now);
  const prevMonth = getMonthYear(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const incomeQ = useIncome(month);
  const prevIncomeQ = useIncome(prevMonth);
  const expensesQ = useExpenses(month);
  const ccQ = useCCTransactionsForMonth(month);
  const { data: accounts = [] } = useAccounts();
  const { data: cards = [] } = useCreditCards();
  const { data: profile } = useProfile();
  const monthlyHours = useMonthlyWorkHours();

  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = daysInMonth - now.getDate() + 1;

  const { income, monthSpent } = useMemo(() => {
    const received = (rows: typeof incomeQ.data) => (rows ?? [])
      .filter((i) => i.status === 'concluido' && notNeutralTransfer(i))
      .reduce((s, i) => s + Number(i.amount), 0);
    const goal = accounts.filter((a) => !a.archived).reduce((s, a) => s + (Number(a.monthly_salary) || 0), 0);
    // Compras do cartão entram pela fatura do mês; o espelho delas em despesas é ignorado.
    const direct = (expensesQ.data ?? [])
      .filter((e) => notNeutralTransfer(e) && !detectCreditCardExpense(e, cards, accounts).isCreditCard)
      .reduce((s, e) => s + Number(e.amount), 0);
    const bill = (ccQ.data ?? []).filter(notNeutralTransfer).reduce((s, t) => s + Number(t.amount), 0);
    return {
      income: pickIncomeBase({ received: received(incomeQ.data), goal, previous: received(prevIncomeQ.data) }),
      monthSpent: direct + bill,
    };
  }, [incomeQ.data, prevIncomeQ.data, expensesQ.data, ccQ.data, accounts, cards]);

  return {
    income,
    monthSpent,
    monthlyHours,
    hoursPerDay: Number(profile?.work_hours_per_day) || 0,
    daysInMonth,
    daysLeft,
    loading: incomeQ.isLoading || prevIncomeQ.isLoading || expensesQ.isLoading || ccQ.isLoading,
  };
}
