import { useMemo } from 'react';
import { useAccounts, useExpenses, useIncome } from './useFinanceData';
import { useAccumulatedBalance } from './useAccumulatedBalance';
import { getCardDefaultAccount, useCCTransactionsForMonth, useCreditCards } from './useCreditCards';
import { useMonthlyWorkHours, useProfile } from './useProfile';
import { resolveAccountBrand } from '@/lib/accountBrand';
import { buildTransferFlows, flowKey, netTransfer } from '@/lib/accountFlow';
import { getMonthYear } from '@/lib/format';
import { notNeutralTransfer } from '@/lib/investmentMarker';
import { detectCreditCardExpense } from '@/lib/paymentMethod';
import { pickIncomeBase } from '@/lib/purchaseSimulation';

const brandOf = (name: string) => resolveAccountBrand(name).name;

/**
 * Retrato do mês da conta de onde o dinheiro vai sair, usado pelo simulador.
 * No cartão, vale a conta que paga a fatura. Sem conta definida, usa todas juntas.
 */
export function usePurchaseContext(payment: { kind: 'account' | 'card'; id: string } | null) {
  const now = new Date();
  const month = getMonthYear(now);
  const prevMonth = getMonthYear(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const incomeQ = useIncome(month);
  const prevIncomeQ = useIncome(prevMonth);
  const expensesQ = useExpenses(month);
  const prevExpensesQ = useExpenses(prevMonth);
  const ccQ = useCCTransactionsForMonth(month);
  const balanceQ = useAccumulatedBalance(month);
  const { data: accounts = [] } = useAccounts();
  const { data: cards = [] } = useCreditCards();
  const { data: profile } = useProfile();
  const monthlyHours = useMonthlyWorkHours();

  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = daysInMonth - now.getDate() + 1;

  const account = useMemo(() => {
    if (!payment) return null;
    if (payment.kind === 'account') return accounts.find((a) => a.id === payment.id) ?? null;
    const card = cards.find((c) => c.id === payment.id);
    if (!card) return null;
    const saved = getCardDefaultAccount(card.id);
    return accounts.find((a) => a.id === saved && !a.archived) ?? accounts.find((a) => !a.archived && brandOf(a.name) === brandOf(card.name)) ?? null;
  }, [payment, accounts, cards]);
  const accountId = account?.id;

  const { income, monthSpent } = useMemo(() => {
    // Com uma conta escolhida, o que ela recebeu ou mandou para outras também conta.
    const received = (m: string, inc: typeof incomeQ.data, exp: typeof expensesQ.data) => {
      const own = (inc ?? []).filter((i) => i.status === 'concluido' && notNeutralTransfer(i) && (!accountId || i.account_id === accountId)).reduce((s, i) => s + Number(i.amount), 0);
      return accountId ? Math.max(0, own + netTransfer(buildTransferFlows(inc ?? [], exp ?? []).get(flowKey(accountId, m)))) : own;
    };
    const goal = accounts.filter((a) => !a.archived && (!accountId || a.id === accountId)).reduce((s, a) => s + (Number(a.monthly_salary) || 0), 0);
    // Compras do cartão entram pela fatura do mês; o espelho delas em despesas é ignorado.
    const direct = (expensesQ.data ?? [])
      .filter((e) => notNeutralTransfer(e) && (!accountId || e.account_id === accountId) && !detectCreditCardExpense(e, cards, accounts).isCreditCard)
      .reduce((s, e) => s + Number(e.amount), 0);
    const bankCards = accountId ? cards.filter((c) => getCardDefaultAccount(c.id) === accountId || (!getCardDefaultAccount(c.id) && brandOf(c.name) === brandOf(account!.name))).map((c) => c.id) : null;
    const bill = (ccQ.data ?? []).filter((t) => notNeutralTransfer(t) && (!bankCards || bankCards.includes(t.credit_card_id))).reduce((s, t) => s + Number(t.amount), 0);
    return {
      income: pickIncomeBase({ received: received(month, incomeQ.data, expensesQ.data), goal, previous: received(prevMonth, prevIncomeQ.data, prevExpensesQ.data) }),
      monthSpent: direct + bill,
    };
  }, [incomeQ.data, prevIncomeQ.data, expensesQ.data, prevExpensesQ.data, ccQ.data, accounts, cards, account, accountId, month, prevMonth]);

  return {
    account,
    /** Saldo de hoje da conta; null quando não há conta definida. */
    balance: accountId ? balanceQ.data?.byAccount?.[accountId] ?? null : null,
    income,
    monthSpent,
    monthlyHours,
    hoursPerDay: Number(profile?.work_hours_per_day) || 0,
    daysInMonth,
    daysLeft,
    loading: incomeQ.isLoading || prevIncomeQ.isLoading || expensesQ.isLoading || prevExpensesQ.isLoading || ccQ.isLoading || balanceQ.isLoading,
  };
}
