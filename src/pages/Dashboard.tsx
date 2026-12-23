import { useState, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, ArrowDownRight, ArrowLeftRight, Calculator, ChevronRight, CreditCard, Flame, AlertTriangle, Landmark, Plus, ShieldCheck } from 'lucide-react';
import { useIncome, useExpenses, useAccounts, useCategoryAccountBudgets, type Income, type Expense } from '@/hooks/useFinanceData';
import { useNetWorth } from '@/hooks/useInvestments';
import { useGoals } from '@/hooks/useGoals';
import { useCCTransactionsForMonth, useCreditCards, useCreditCardTransactions } from '@/hooks/useCreditCards';
import { getMonthYear, formatCurrency, formatDate, getStatusColor, getStatusLabel } from '@/lib/format';
import MonthSelector from '@/components/finance/MonthSelector';
import TransactionDialog from '@/components/finance/TransactionDialog';
import EditTransactionDialog from '@/components/finance/EditTransactionDialog';
import BudgetRings from '@/components/finance/BudgetRings';
import WeeklyHeatmap from '@/components/finance/WeeklyHeatmap';
import { useCategories } from '@/hooks/useFinanceData';
import { useAccumulatedBalance } from '@/hooks/useAccumulatedBalance';
import { useWorkTimeCalc, useProfile } from '@/hooks/useProfile';
import { formatWorkTime } from '@/lib/workTime';
import { cn } from '@/lib/utils';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import PendingExpensesDialog from '@/components/finance/PendingExpensesDialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import AccountAnalytics from '@/components/finance/AccountAnalytics';
import TransferDialog from '@/components/finance/TransferDialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { buildDescriptionAmountKey, buildExpenseMatchKey, detectCreditCardExpense, parseStructuredCardMarker } from '@/lib/paymentMethod';
import { accountBrandFromRow, resolveAccountBrand } from '@/lib/accountBrand';
import { notNeutralTransfer } from '@/lib/investmentMarker';
import { buildTransferFlows, flowKey, netTransfer, EMPTY_FLOW } from '@/lib/accountFlow';
import {
  computeAllowance, computeBurnRate, detectAnomalies, detectRecurring,
  computeCategoryDeltas, aggregatePixCounterparties, 
} from '@/lib/dashboardAnalytics';
import BurnRateChart from '@/components/dashboard/BurnRateChart';
import TopCategoriesDelta from '@/components/dashboard/TopCategoriesDelta';
import RecurringExpenses from '@/components/dashboard/RecurringExpenses';
import AnomalyAlerts from '@/components/dashboard/AnomalyAlerts';
import PixCounters from '@/components/dashboard/PixCounters';
import DailyFlowChart from '@/components/dashboard/DailyFlowChart';
import SpendingPace from '@/components/dashboard/SpendingPace';
import CashflowBars from '@/components/dashboard/CashflowBars';
import { CHART, Panel } from '@/components/ui/chart-kit';
import DetectedBanner from '@/components/finance/DetectedBanner';
import ForecastBanner from '@/components/finance/ForecastBanner';
import ReceivableBanner from '@/components/finance/ReceivableBanner';
import CommittedDaysCard from '@/components/dashboard/CommittedDaysCard';
import ErrorBoundary from '@/components/ErrorBoundary';
import { colorWithOpacity } from '@/lib/colors';

/** Safe wrapper: runs an analytics fn and returns a fallback if it throws. */
function safeRun<T>(fn: () => T, fallback: T, label?: string): T {
  try {
    return fn();
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[dashboard analytics]', label || 'unknown', e);
    return fallback;
  }
}

/**
 * Data de uma transacao de cartao alinhada ao seu bill_month (dia da compra
 * limitado ao tamanho do mes). As transacoes de cartao guardam a data da COMPRA
 * (que, em parcelas, pode ser de um mes anterior ao da fatura). Para qualquer
 * agregacao por dia DENTRO do mes da fatura (burn rate, sparklines), precisamos
 * datar pelo bill_month — senao parcelas carregadas de meses anteriores ficam
 * de fora e o total nao bate com o KPI de Despesas.
 */
function ccBillDate(t: { date: string | null; bill_month: string }): string {
  const [y, m] = (t.bill_month || '').split('-').map(Number);
  if (!y || !m) return t.date || `${t.bill_month}-01`;
  const daysInMonth = new Date(y, m, 0).getDate();
  const day = Math.min(Number((t.date || '').slice(8, 10)) || 1, daysInMonth);
  return `${t.bill_month}-${String(day).padStart(2, '0')}`;
}

/** Sparkline SVG leve (sem recharts) — normaliza valores (aceita negativos). */
function MiniSpark({ values, positive }: { values: number[]; positive: boolean }) {
  if (!values || values.length < 2) return <div className="h-6" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const w = 100, h = 26;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${(h - 2) - ((v - min) / range) * (h - 4) + 2}`).join(' ');
  const stroke = positive ? CHART.primary : CHART.expense;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-6 w-full" preserveAspectRatio="none" aria-hidden>
      <polyline points={pts} fill="none" stroke={stroke} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function Dashboard() {
  const { maskCurrency, maskText, isVisible } = useSensitiveData();
  const [month, setMonth] = useState(getMonthYear());
  const [accountFocusId, setAccountFocusId] = useState<string>('__all__');
  const [params, setParams] = useSearchParams();
  const tab: 'resumo' | 'graficos' | 'categorias' = params.get('aba') === 'graficos' ? 'graficos' : params.get('aba') === 'categorias' ? 'categorias' : 'resumo';
  const setTab = (t: string) => setParams(t === 'resumo' ? {} : { aba: t }, { replace: true });
  const [analyticsAccountId, setAnalyticsAccountId] = useState<string | null>(null);
  const { data: profile } = useProfile();
  const { goals } = useGoals();
  
  // Previous month string (for MoM comparisons)
  const prevMonth = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, [month]);

  const { data: incomeRaw = [] } = useIncome(month);
  const { data: expensesRaw = [] } = useExpenses(month);
  const { data: allIncomeRaw = [] } = useIncome();
  const { data: allExpensesRaw = [] } = useExpenses();
  const { data: prevIncomeRaw = [] } = useIncome(prevMonth);
  const { data: prevExpensesRaw = [] } = useExpenses(prevMonth);

  // Aportes/resgates são espelhados como linhas de despesa/receita marcadas com
  // [INVESTIMENTO]. Elas movem patrimônio entre conta e investimento — NÃO são
  // gasto/receita, então saem de TODAS as agregações do dashboard. (O saldo via
  // useAccumulatedBalance as mantém, pois o dinheiro realmente saiu/entrou na conta.)
  const income = useMemo(() => incomeRaw.filter(notNeutralTransfer), [incomeRaw]);
  const expenses = useMemo(() => expensesRaw.filter(notNeutralTransfer), [expensesRaw]);
  const allIncome = useMemo(() => allIncomeRaw.filter(notNeutralTransfer), [allIncomeRaw]);
  const allExpenses = useMemo(() => allExpensesRaw.filter(notNeutralTransfer), [allExpensesRaw]);
  const prevIncome = useMemo(() => prevIncomeRaw.filter(notNeutralTransfer), [prevIncomeRaw]);
  const prevExpenses = useMemo(() => prevExpensesRaw.filter(notNeutralTransfer), [prevExpensesRaw]);
  // Transferências entre contas: neutras no total, mas mudam quanto ficou em cada conta.
  const transferFlows = useMemo(() => buildTransferFlows(allIncomeRaw, allExpensesRaw), [allIncomeRaw, allExpensesRaw]);
  const { data: prevCCRaw = [] } = useCCTransactionsForMonth(prevMonth);
  const prevCCTransactions = useMemo(() => prevCCRaw.filter(notNeutralTransfer), [prevCCRaw]);
  const { data: categories = [] } = useCategories();
  const { data: accounts = [] } = useAccounts();
  const { data: categoryAccountBudgets = [] } = useCategoryAccountBudgets();
  const { data: creditCards = [] } = useCreditCards();
  const { data: creditTransactions = [] } = useCreditCardTransactions();
  const {
    investmentTotal,
    totalInvested: investedTotal,
    totalReturn: investReturn,
    returnPct: investReturnPct,
    perDayYield: investPerDay,
    count: investCount,
    investments: investmentList,
  } = useNetWorth();
  const { data: accumulatedData } = useAccumulatedBalance(month);
  const accumulatedBalance = accumulatedData?.total || 0;
  const accumulatedByAccount = accumulatedData?.byAccount || {};
  const orphanExpensesTotal = accumulatedData?.orphanExpensesTotal || 0;
  const orphanIncomeTotal   = accumulatedData?.orphanIncomeTotal || 0;
  const orphanExpensesCount = accumulatedData?.orphanExpensesCount || 0;
  const orphanIncomeCount   = accumulatedData?.orphanIncomeCount || 0;
  const { data: ccRaw = [] } = useCCTransactionsForMonth(month);
  // Compra de outra pessoa fica na fatura, mas não é gasto meu.
  const ccTransactions = useMemo(() => ccRaw.filter(notNeutralTransfer), [ccRaw]);
  const { calcWorkTime, hourlyRate, monthlyHours } = useWorkTimeCalc();

  const [editing, setEditing] = useState<((Income & { type: 'income' }) | (Expense & { type: 'expense' })) | null>(null);
  const [orphanFixOpen, setOrphanFixOpen] = useState(false);
  const [orphanFixAccountId, setOrphanFixAccountId] = useState('');
  const [orphanFixBusy, setOrphanFixBusy] = useState(false);
  const orphanQc = useQueryClient();
  const { user: orphanUser } = useAuth();

  const handleFixOrphans = async () => {
    if (!orphanFixAccountId || !orphanUser) return;
    setOrphanFixBusy(true);
    try {
      // Despesa/receita órfã = sem account_id e que NÃO é espelho de cartão nem
      // transferência de investimento (essas são patrimoniais/já tratadas).
      // Pega TODOS os status (antes só 'concluido' deixava pendentes/agendados de fora).
      const isFixable = (notes: string | null | undefined) =>
        !notes?.includes('[Cartao de credito|card:') && !notes?.includes('[INVESTIMENTO]');

      const [expRes, incRes] = await Promise.all([
        supabase.from('expenses').select('id, notes').is('account_id', null).eq('user_id', orphanUser.id),
        supabase.from('income').select('id, notes').is('account_id', null).eq('user_id', orphanUser.id),
      ]);
      if (expRes.error) throw expRes.error;
      if (incRes.error) throw incRes.error;

      const expIds = (expRes.data || []).filter(o => isFixable(o.notes)).map(o => o.id);
      const incIds = (incRes.data || []).filter(o => isFixable(o.notes)).map(o => o.id);
      if (expIds.length === 0 && incIds.length === 0) {
        toast.info('Nada para corrigir');
        setOrphanFixOpen(false);
        return;
      }
      if (expIds.length > 0) {
        const { error } = await supabase.from('expenses').update({ account_id: orphanFixAccountId }).in('id', expIds);
        if (error) throw error;
      }
      if (incIds.length > 0) {
        const { error } = await supabase.from('income').update({ account_id: orphanFixAccountId }).in('id', incIds);
        if (error) throw error;
      }
      toast.success(`${expIds.length + incIds.length} lançamento(s) vinculado(s) à conta!`);
      setOrphanFixOpen(false);
      orphanQc.invalidateQueries({ queryKey: ['expenses'] });
      orphanQc.invalidateQueries({ queryKey: ['income'] });
      orphanQc.invalidateQueries({ queryKey: ['accumulated-balance'] });
    } catch (e) {
      toast.error('Erro: ' + (e as Error).message);
    } finally {
      setOrphanFixBusy(false);
    }
  };
  const [pendingModalOpen, setPendingModalOpen] = useState(false);
  const isCreditCardExpense = (expense: Pick<Expense, 'notes' | 'account_id'>) =>
    detectCreditCardExpense(expense, creditCards, accounts).isCreditCard;

  // Despesas que NÃO são espelho de cartão de crédito (evitar dupla contagem)
  const nonCCExpenses = useMemo(() =>
    expenses.filter(e => !isCreditCardExpense(e))
  , [expenses, creditCards, accounts]);

  const scopedIncome = useMemo(
    () => (accountFocusId === '__all__' ? income : income.filter(i => i.account_id === accountFocusId)),
    [income, accountFocusId],
  );
  const scopedNonCCExpenses = useMemo(
    () => (accountFocusId === '__all__' ? nonCCExpenses : nonCCExpenses.filter(e => e.account_id === accountFocusId)),
    [nonCCExpenses, accountFocusId],
  );
  const scopedCCTransactions = useMemo(() => {
    if (accountFocusId === '__all__') return ccTransactions;
    const account = accounts.find(a => a.id === accountFocusId);
    if (!account) return [];
    const accBrand = resolveAccountBrand(account.name).name;
    const matchingCardIds = creditCards
      .filter(c => resolveAccountBrand(c.name).name === accBrand)
      .map(c => c.id);
    return ccTransactions.filter(t => matchingCardIds.includes(t.credit_card_id));
  }, [ccTransactions, accountFocusId, accounts, creditCards]);
  const scopedPrevIncome = useMemo(
    () => (accountFocusId === '__all__' ? prevIncome : prevIncome.filter(i => i.account_id === accountFocusId)),
    [prevIncome, accountFocusId],
  );
  const scopedPrevNonCCExpenses = useMemo(() => {
    const base = prevExpenses.filter(e => !isCreditCardExpense(e));
    return accountFocusId === '__all__' ? base : base.filter(e => e.account_id === accountFocusId);
  }, [prevExpenses, accountFocusId, creditCards, accounts]);
  const scopedPrevCCTransactions = useMemo(() => {
    if (accountFocusId === '__all__') return prevCCTransactions;
    const account = accounts.find(a => a.id === accountFocusId);
    if (!account) return [];
    const accBrand = resolveAccountBrand(account.name).name;
    const matchingCardIds = creditCards
      .filter(c => resolveAccountBrand(c.name).name === accBrand)
      .map(c => c.id);
    return prevCCTransactions.filter(t => matchingCardIds.includes(t.credit_card_id));
  }, [prevCCTransactions, accountFocusId, accounts, creditCards]);

  const { categoryByTxId, categoryByMatchKey, categoryByLooseKey } = useMemo(() => {
    const byTxId = new Map<string, string>();
    const byKey = new Map<string, string>();
    const byLooseKey = new Map<string, string>();

    creditTransactions.forEach((tx) => {
      if (!tx.category_id) return;
      byTxId.set(tx.id, tx.category_id);
      byKey.set(buildExpenseMatchKey(tx.description || '', tx.date, Number(tx.amount) || 0), tx.category_id);
      byLooseKey.set(`${tx.bill_month}|${buildDescriptionAmountKey(tx.description || '', Number(tx.amount) || 0)}`, tx.category_id);
    });

    return { categoryByTxId: byTxId, categoryByMatchKey: byKey, categoryByLooseKey: byLooseKey };
  }, [creditTransactions]);

  const resolveCategoryId = (expense: Expense) => {
    if (expense.category_id) return expense.category_id;

    const marker = parseStructuredCardMarker(expense.notes);
    if (marker?.transactionId && categoryByTxId.has(marker.transactionId)) {
      return categoryByTxId.get(marker.transactionId) ?? null;
    }

    const matchKey = buildExpenseMatchKey(expense.description || '', expense.date, Number(expense.amount) || 0);
    const billMonth = marker?.billMonth ?? expense.date?.slice(0, 7);
    const looseKey = `${billMonth}|${buildDescriptionAmountKey(expense.description || '', Number(expense.amount) || 0)}`;
    return categoryByMatchKey.get(matchKey) ?? categoryByLooseKey.get(looseKey) ?? null;
  };

  // -"€-"€ Core numbers -"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€
  const isAllAccounts = accountFocusId === '__all__';
  const totalIncome = useMemo(() =>
    scopedIncome.filter(i => i.status === 'concluido').reduce((s, i) => s + Number(i.amount), 0)
  , [scopedIncome]);

  // Com uma conta em foco, o que ela enviou/recebeu por transferência muda o que há
  // para gastar. Na visão geral as duas pernas se anulam, então não entra nada.
  const scopedTransfer = isAllAccounts ? 0 : netTransfer(transferFlows.get(flowKey(accountFocusId, month)));
  const scopedPrevTransfer = isAllAccounts ? 0 : netTransfer(transferFlows.get(flowKey(accountFocusId, prevMonth)));
  const availableIncome = totalIncome + scopedTransfer;

  const totalExpensesPaid = useMemo(() =>
    scopedNonCCExpenses.filter(e => e.status === 'concluido').reduce((s, e) => s + Number(e.amount), 0)
  , [scopedNonCCExpenses]);

  const totalExpensesAll = useMemo(() =>
    scopedNonCCExpenses.reduce((s, e) => s + Number(e.amount), 0)
  , [scopedNonCCExpenses]);

  const pendingAmount = useMemo(() =>
    scopedNonCCExpenses.filter(e => e.status !== 'concluido').reduce((s, e) => s + Number(e.amount), 0)
  , [scopedNonCCExpenses]);

  // CC totals for the current bill month
  const totalCCThisMonth = useMemo(() =>
    scopedCCTransactions.reduce((s, t) => s + Number(t.amount), 0)
  , [scopedCCTransactions]);

  // Faturas em aberto (passadas + mês atual) — obrigações ainda não refletidas no saldo.
  // Respeita o foco de conta (mesma lógica de marca dos demais agregados de cartão).
  const unpaidCCTotal = useMemo(() => {
    let txs = creditTransactions;
    if (accountFocusId !== '__all__') {
      const account = accounts.find(a => a.id === accountFocusId);
      if (!account) return 0;
      const accBrand = resolveAccountBrand(account.name).name;
      const matchingCardIds = creditCards
        .filter(c => resolveAccountBrand(c.name).name === accBrand)
        .map(c => c.id);
      txs = creditTransactions.filter(t => matchingCardIds.includes(t.credit_card_id));
    }
    return txs
      .filter(t => !t.paid && t.bill_month <= month)
      .reduce((s, t) => s + Number(t.amount), 0);
  }, [creditTransactions, month, accountFocusId, accounts, creditCards]);

  // Conta também a fatura do cartão, igual ao Relatório.
  const savings = availableIncome > 0 ? ((availableIncome - totalExpensesPaid - totalCCThisMonth) / availableIncome) * 100 : 0;

  // -"€-"€ Category breakdown: nonCC expenses + CC transactions (sem dupla contagem) -"€-"€-"€
  const catBreakdown = useMemo(() => {
    const allItems = [
      ...scopedNonCCExpenses.map(e => ({ category_id: resolveCategoryId(e), amount: Number(e.amount) })),
      ...scopedCCTransactions.map(t => ({ category_id: t.category_id, amount: Number(t.amount) })),
    ];
    return categories
      .map(cat => ({
        name: cat.name,
        icon: cat.icon,
        value: allItems.filter(i => i.category_id === cat.id).reduce((s, i) => s + i.amount, 0),
        budget: Number(cat.monthly_budget) || 0,
      }))
      .filter(c => c.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [scopedNonCCExpenses, scopedCCTransactions, categories, categoryByTxId, categoryByMatchKey, categoryByLooseKey]);

  // -"€-"€ Status breakdown: apenas despesas normais (sem espelhos CC) + Fatura CC -"€-"€-"€
  const statusData = useMemo(() => [
    { name: 'Concluído', value: scopedNonCCExpenses.filter(e => e.status === 'concluido').reduce((s, e) => s + Number(e.amount), 0), fill: 'hsl(160, 84%, 39%)' },
    { name: 'Pendente',  value: scopedNonCCExpenses.filter(e => e.status === 'pendente').reduce((s, e) => s + Number(e.amount), 0),  fill: 'hsl(38, 92%, 50%)' },
    { name: 'Agendado',  value: scopedNonCCExpenses.filter(e => e.status === 'agendado').reduce((s, e) => s + Number(e.amount), 0),  fill: 'hsl(217, 91%, 60%)' },
    ...(totalCCThisMonth > 0 ? [{ name: 'Fatura CC', value: totalCCThisMonth, fill: '#6366f1' }] : []),
  ].filter(s => s.value > 0), [scopedNonCCExpenses, totalCCThisMonth]);

  // -"€-"€ Sparkline data (Last 30 days of the selected month) -"€-"€-"€-"€-"€
  const getDailyTrend = (data: Array<Record<string, string | number | null>>, dateField = 'date') => {
    // Basic grouping for the visual sparkline
    const sorted = [...data].sort((a, b) => new Date(String(a[dateField] ?? "")).getTime() - new Date(String(b[dateField] ?? "")).getTime());
    const daily: Record<string, number> = {};
    sorted.forEach(item => { const key = String(item[dateField] ?? ""); daily[key] = (daily[key] || 0) + Number(item.amount); });
    const vals = Object.values(daily);
    // Pad to look like a chart if very few days
    if (vals.length === 1) return [0, vals[0]];
    if (vals.length === 0) return [0, 0, 0];
    return vals;
  };

  const incomeSparkline = useMemo(() => getDailyTrend(scopedIncome.filter(i => i.status === 'concluido')), [scopedIncome]);
  const expenseSparkline = useMemo(() => {
    const items = [
      ...scopedNonCCExpenses.filter(e => e.status === 'concluido').map(e => ({ date: e.date, amount: Number(e.amount) })),
      ...scopedCCTransactions.map(t => ({ date: ccBillDate(t), amount: Number(t.amount) })),
    ];
    return getDailyTrend(items);
  }, [scopedNonCCExpenses, scopedCCTransactions]);
  
  // Balance sparkline (running total)
  const balanceSparkline = useMemo(() => {
    const all = [
      ...scopedIncome
        .filter(i => i.status === 'concluido')
        .map(i => ({ date: i.date, amount: Number(i.amount) })),
      ...scopedNonCCExpenses
        .filter(e => e.status === 'concluido')
        .map(e => ({ date: e.date, amount: -Number(e.amount) })),
      ...scopedCCTransactions.map(t => ({ date: ccBillDate(t), amount: -Number(t.amount) })),
    ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    
    let run = 0;
    const vals = all.map(t => { run += t.amount; return run; });
    if (vals.length === 0) return [0, 0];
    if (vals.length === 1) return [0, vals[0]];
    return vals;
  }, [scopedIncome, scopedNonCCExpenses, scopedCCTransactions]);

  // -"€-"€ Budget progress for Rings: nonCC expenses + CC transactions por categoria -"€-"€
  const budgetsWithData = useMemo(() =>
    categories.filter(c => Number(c.monthly_budget) > 0).map(cat => {
      const spentRegular = scopedNonCCExpenses.filter(e => resolveCategoryId(e) === cat.id).reduce((s, e) => s + Number(e.amount), 0);
      const spentCC = scopedCCTransactions.filter(t => t.category_id === cat.id).reduce((s, t) => s + Number(t.amount), 0);
      const spent = spentRegular + spentCC;
      const budget = Number(cat.monthly_budget);
      return { ...cat, spent, budget };
    }).sort((a, b) => b.budget - a.budget)
  , [categories, scopedNonCCExpenses, scopedCCTransactions, categoryByTxId, categoryByMatchKey, categoryByLooseKey]);

  const scopedExpenseHeatmapData = useMemo(() => [
    ...scopedNonCCExpenses
      .filter(e => e.status === 'concluido')
      .map(e => ({ date: e.date, amount: Number(e.amount) })),
    ...scopedCCTransactions.map(t => ({ date: t.date, amount: Number(t.amount) })),
  ], [scopedNonCCExpenses, scopedCCTransactions]);

  const accountInsights = useMemo(() => {
    return accounts
      .filter(a => !a.archived)
      .map((acc) => {
        const accIncome = income
          .filter((i) => i.account_id === acc.id && i.status === 'concluido')
          .reduce((s, i) => s + Number(i.amount), 0);
        const accExpenses = nonCCExpenses
          .filter((e) => e.account_id === acc.id && e.status === 'concluido')
          .reduce((s, e) => s + Number(e.amount), 0);
        const accPending = nonCCExpenses
          .filter((e) => e.account_id === acc.id && e.status !== 'concluido')
          .reduce((s, e) => s + Number(e.amount), 0);
        const balance = accumulatedByAccount[acc.id] || 0;
        return { acc, accIncome, accExpenses, accPending, balance };
      })
      .sort((a, b) => b.balance - a.balance);
  }, [accounts, income, nonCCExpenses, accumulatedByAccount]);

  // Análise por conta com histórico de 6 meses (renda × gastos × poupança).
  // "gastos" = saídas reais da conta (concluído com account_id) — INCLUI faturas
  // de cartão pagas por esta conta. "renda" = receita recebida no mês.
  // "disponivel" = renda + transferências recebidas − enviadas: é o dinheiro que
  // de fato ficou na conta, e a base da sobra e da % de poupança.
  const accountAnalysis = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const months: string[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(y, m - 1 - i, 1);
      months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    const exp = new Map<string, number>();
    for (const e of allExpenses) {
      if (e.status !== 'concluido' || !e.account_id) continue;
      const k = `${e.account_id}|${(e.date || '').slice(0, 7)}`;
      exp.set(k, (exp.get(k) || 0) + Number(e.amount));
    }
    const inc = new Map<string, number>();
    for (const i of allIncome) {
      if (i.status !== 'concluido' || !i.account_id) continue;
      const k = `${i.account_id}|${(i.date || '').slice(0, 7)}`;
      inc.set(k, (inc.get(k) || 0) + Number(i.amount));
    }
    return accounts.filter((a) => !a.archived).map((acc) => {
      const meta = Number(acc.monthly_salary) || 0; // meta/planejado (referência)
      const series = months.map((mm) => {
        const renda = inc.get(`${acc.id}|${mm}`) || 0; // renda REAL recebida no mês
        const gastos = exp.get(`${acc.id}|${mm}`) || 0;
        const flow = transferFlows.get(flowKey(acc.id, mm)) ?? EMPTY_FLOW;
        const disponivel = renda + netTransfer(flow);
        const net = disponivel - gastos;
        return { m: mm, renda, gastos, flow, disponivel, net, rate: disponivel > 0 ? (net / disponivel) * 100 : null };
      });
      const cur = series[5];
      const prev = series[4];
      return {
        acc, meta,
        renda: cur.renda, gastos: cur.gastos, flow: cur.flow, disponivel: cur.disponivel, net: cur.net, savingsRate: cur.rate,
        prevRate: prev.rate,
        nets: series.map((s) => s.net),
      };
    });
  }, [month, allExpenses, allIncome, accounts, transferFlows]);

  const activeAccounts = useMemo(() => accounts.filter((acc) => !acc.archived), [accounts]);
  const focusedAccountInsight = useMemo(
    () => (accountFocusId === '__all__' ? null : accountInsights.find(({ acc }) => acc.id === accountFocusId) ?? null),
    [accountInsights, accountFocusId],
  );

  const focusedBrand = useMemo(
    () => (focusedAccountInsight ? accountBrandFromRow(focusedAccountInsight.acc) : null),
    [focusedAccountInsight],
  );
  const isGlobalView = accountFocusId === '__all__';
  const currentAccent = focusedBrand?.color || '#2563eb';
  const focusLabel = isGlobalView ? 'Todas as contas' : focusedAccountInsight?.acc.name || 'Conta foco';

  const balance = accountFocusId === '__all__' ? accumulatedBalance : (focusedAccountInsight?.balance ?? 0);
  const focusedInvestmentTotal = accountFocusId === '__all__' ? investmentTotal : 0;
  const netWorth = balance + focusedInvestmentTotal;

  // All sections visible in single-page layout
  
  // Greeting based on time
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return { text: 'Bom dia', icon: '☀️' };
    if (hour < 18) return { text: 'Boa tarde', icon: '🌤️' };
    return { text: 'Boa noite', icon: '🌙' };
  }, []);

  const currentMonthDate = useMemo(() => {
    const [year, m] = month.split('-');
    return new Date(parseInt(year), parseInt(m) - 1, 1);
  }, [month]);

  // -"€-"€ Previous month totals (for MoM deltas) -"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€
  const prevTotalIncome = useMemo(() =>
    scopedPrevIncome.filter(i => i.status === 'concluido').reduce((s, i) => s + Number(i.amount), 0)
  , [scopedPrevIncome]);

  const prevTotalExpensesPaid = useMemo(() =>
    scopedPrevNonCCExpenses.filter(e => e.status === 'concluido').reduce((s, e) => s + Number(e.amount), 0)
  , [scopedPrevNonCCExpenses]);

  const prevTotalCC = useMemo(() =>
    scopedPrevCCTransactions.reduce((s, t) => s + Number(t.amount), 0)
  , [scopedPrevCCTransactions]);

  const prevTotalAll = prevTotalExpensesPaid + prevTotalCC;
  const currentTotalAll = totalExpensesPaid + totalCCThisMonth;
  // "Sobra do mês" — receitas escopadas menos despesas escopadas. Definido
  // cedo para que o cálculo do Allowance use o valor já escopado por conta.
  const monthResult = availableIncome - currentTotalAll;

  // Percent delta helper (current vs previous, returns null when prev = 0)
  const pctDelta = (cur: number, prev: number): number | null => {
    if (prev === 0) return cur > 0 ? 100 : null;
    return ((cur - prev) / prev) * 100;
  };

  const incomeDelta = pctDelta(totalIncome, prevTotalIncome);
  const expenseDelta = pctDelta(currentTotalAll, prevTotalAll);
  const ccDelta = pctDelta(totalCCThisMonth, prevTotalCC);

  // ── Visão do Mês: Pace tracker ─────────────────────────────────
  const focusedBudget = useMemo(() => {
    if (accountFocusId === '__all__') {
      return categories.reduce((s, c) => s + (Number(c.monthly_budget) || 0), 0);
    }

    const splitBudget = categoryAccountBudgets
      .filter((budget) => budget.account_id === accountFocusId)
      .reduce((s, budget) => s + Number(budget.monthly_budget || 0), 0);

    return splitBudget > 0
      ? splitBudget
      : categories.reduce((s, c) => s + (Number(c.monthly_budget) || 0), 0);
  }, [accountFocusId, categories, categoryAccountBudgets]);

  const monthPace = useMemo(() => {
    const today = new Date();
    const [y, m] = month.split('-').map(Number);
    const isCurrentMonth = today.getFullYear() === y && (today.getMonth() + 1) === m;
    const lastDayOfMonth = new Date(y, m, 0).getDate();
    const dayOfMonth = isCurrentMonth ? today.getDate() : lastDayOfMonth;
    const monthProgress = (dayOfMonth / lastDayOfMonth) * 100;

    const totalBudget = focusedBudget;
    const spendProgress = totalBudget > 0 ? (currentTotalAll / totalBudget) * 100 : 0;

    // Compare pace: how does today's spending vs same day last month?
    const prevSameDayTotal = (() => {
      const filterByDay = <T extends { date: string }>(arr: T[]) => arr.filter(e => {
        const d = new Date(e.date + 'T00:00:00');
        return d.getDate() <= dayOfMonth;
      });
      const exp = filterByDay(scopedPrevNonCCExpenses).filter(e => e.status === 'concluido').reduce((s, e) => s + Number(e.amount), 0);
      const cc = filterByDay(scopedPrevCCTransactions).reduce((s, t) => s + Number(t.amount), 0);
      return exp + cc;
    })();
    const paceVsPrev = pctDelta(currentTotalAll, prevSameDayTotal);

    return {
      dayOfMonth,
      lastDayOfMonth,
      isCurrentMonth,
      monthProgress,
      totalBudget,
      spendProgress,
      paceVsPrev,
      onTrack: totalBudget > 0 ? spendProgress <= monthProgress + 5 : null,
    };
  }, [month, focusedBudget, currentTotalAll, scopedPrevNonCCExpenses, scopedPrevCCTransactions]);

  // ── Saúde Financeira: 0–100 score combinando vários sinais ─────
  const healthScore = useMemo(() => {
    let score = 50; // baseline

    // Economy: > 20% = +25, > 10% = +15, > 0 = +5, negative = -20
    if (savings >= 20) score += 25;
    else if (savings >= 10) score += 15;
    else if (savings > 0) score += 5;
    else score -= 20;

    // Budget compliance: spending vs total budget
    if (monthPace.totalBudget > 0) {
      if (monthPace.spendProgress <= monthPace.monthProgress) score += 15;
      else if (monthPace.spendProgress <= monthPace.monthProgress + 10) score += 5;
      else if (monthPace.spendProgress > monthPace.monthProgress + 25) score -= 15;
    }

    // Pendências: poucas = +10, muitas = -10
    const pendingRatio = totalIncome > 0 ? pendingAmount / totalIncome : 0;
    if (pendingRatio < 0.1) score += 10;
    else if (pendingRatio > 0.3) score -= 10;

    // CC usage vs income
    if (totalIncome > 0) {
      const ccRatio = totalCCThisMonth / totalIncome;
      if (ccRatio > 0.6) score -= 10;
      else if (ccRatio < 0.3) score += 5;
    }

    // Net worth positive = +10
    if (netWorth > 0) score += 10;
    else score -= 10;

    return Math.max(0, Math.min(100, Math.round(score)));
  }, [savings, monthPace, pendingAmount, totalIncome, totalCCThisMonth, netWorth]);

  const healthLabel = healthScore >= 80 ? 'Excelente' : healthScore >= 60 ? 'Saudável' : healthScore >= 40 ? 'Atenção' : 'Crítica';
  const healthColor = healthScore >= 80 ? 'hsl(160, 84%, 39%)' : healthScore >= 60 ? 'hsl(195, 70%, 50%)' : healthScore >= 40 ? 'hsl(38, 92%, 50%)' : 'hsl(0, 72%, 51%)';

  // ── Top Movimentos do Mês ──────────────────────────────────────
  const topExpenses = useMemo(() => {
    const allExpenses = [
      ...scopedNonCCExpenses.map(e => ({ id: e.id, description: e.description || 'Despesa', amount: Number(e.amount), date: e.date, category_id: resolveCategoryId(e), kind: 'expense' as const })),
      ...scopedCCTransactions.map(t => ({ id: t.id, description: t.description || 'Compra', amount: Number(t.amount), date: t.date, category_id: t.category_id, kind: 'cc' as const })),
    ];
    return allExpenses.sort((a, b) => b.amount - a.amount).slice(0, 5);
  }, [scopedNonCCExpenses, scopedCCTransactions, categoryByTxId, categoryByMatchKey, categoryByLooseKey]);

  const topIncomes = useMemo(() =>
    [...scopedIncome].sort((a, b) => Number(b.amount) - Number(a.amount)).slice(0, 5)
  , [scopedIncome]);

  // -"€-"€ Comparativo Mensal: bars -"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€-"€
  const monthCompareData = useMemo(() => [
    {
      name: 'Receitas',
      anterior: prevTotalIncome,
      atual: totalIncome,
      colorAtual: 'hsl(160, 84%, 39%)',
      colorPrev: 'hsl(160, 84%, 39%, 0.35)',
    },
    {
      name: 'Despesas',
      anterior: prevTotalAll,
      atual: currentTotalAll,
      colorAtual: 'hsl(0, 72%, 51%)',
      colorPrev: 'hsl(0, 72%, 51%, 0.35)',
    },
    {
      name: 'Sobra',
      anterior: prevTotalIncome + scopedPrevTransfer - prevTotalAll,
      atual: monthResult,
      colorAtual: 'hsl(217, 91%, 60%)',
      colorPrev: 'hsl(217, 91%, 60%, 0.35)',
    },
  ], [prevTotalIncome, totalIncome, prevTotalAll, currentTotalAll, monthResult, scopedPrevTransfer]);

  // ── Allocation: Contas vs Investimentos ─────────────────────────────────
  const allocationData = useMemo(() => {
    const items = [];
    if (balance > 0) items.push({ name: 'Contas', value: balance, fill: 'hsl(var(--primary))' });
    if (focusedInvestmentTotal > 0) items.push({ name: 'Investimentos', value: focusedInvestmentTotal, fill: 'hsl(var(--info))' });
    return items;
  }, [balance, focusedInvestmentTotal]);

  // ── New Analytics: Allowance, Burn Rate, Anomalies, Recurring, Deltas, Pix ──
  const todaySpent = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const exp = scopedNonCCExpenses
      .filter(e => e.status === 'concluido' && e.date === todayStr)
      .reduce((s, e) => s + Number(e.amount), 0);
    const cc = scopedCCTransactions
      .filter(t => t.date === todayStr)
      .reduce((s, t) => s + Number(t.amount), 0);
    return exp + cc;
  }, [scopedNonCCExpenses, scopedCCTransactions]);

  // Allowance "permitido por dia até o fim do mês".
  //
  // Como o orçamento por categoria (monthPace.totalBudget) é GLOBAL e não tem
  // como ser fatiado por conta, usar ele direto causava valores absurdos ao
  // trocar de conta foco (ex.: ALELO com saldo R$ 1,99 mostrando R$ 584/dia).
  //
  // Usamos a "sobra do mês" (receitas escopadas − despesas escopadas) como
  // o teto a distribuir nos dias restantes. Isso funciona tanto no modo
  // consolidado quanto por conta sem precisar de orçamento configurado.
  // Quando o usuário tem orçamento global definido E está na visão geral,
  // mantemos o teto pelo menor entre "sobra restante" e "orçamento restante"
  // — assim o limite continua respeitando metas configuradas.
  const allowance = useMemo(() => safeRun(() => {
    const remainingFromIncome = Math.max(0, monthResult);
    const remainingFromBudget = monthPace.totalBudget > 0
      ? Math.max(0, monthPace.totalBudget - currentTotalAll)
      : Number.POSITIVE_INFINITY;
    // Use o teto que for menor — não permite gastar acima do orçamento.
    const useBudgetCap = isGlobalView && monthPace.totalBudget > 0;
    const budgetForAllowance = useBudgetCap
      ? Math.min(remainingFromIncome, remainingFromBudget) + currentTotalAll
      : monthResult + currentTotalAll; // = renda disponível (escopada)
    return computeAllowance({
      monthBudget: budgetForAllowance,
      monthSpent: currentTotalAll,
      dayOfMonth: monthPace.dayOfMonth,
      lastDayOfMonth: monthPace.lastDayOfMonth,
      todaySpent,
    });
  }, {
    remainingDays: 30, remainingBudget: 0, perDayAllowance: 0,
    todayAllowanceRemaining: 0, todaySpent: 0, monthBudget: 0, monthSpent: 0,
  }, 'allowance'), [monthPace, currentTotalAll, todaySpent, monthResult, isGlobalView]);

  const burnRate = useMemo(() => safeRun(() => {
    const allMonthExpenses = [
      ...scopedNonCCExpenses
        .filter(e => e.status === 'concluido')
        .map(e => ({ amount: Number(e.amount), date: e.date })),
      ...scopedCCTransactions.map(t => ({ amount: Number(t.amount), date: ccBillDate(t) })),
    ];
    return computeBurnRate({
      expenses: allMonthExpenses,
      monthBudget: monthPace.totalBudget,
      dayOfMonth: monthPace.dayOfMonth,
      lastDayOfMonth: monthPace.lastDayOfMonth,
      monthYYYYMM: month,
    });
  }, { points: [], projectedTotal: 0, willOverrun: false }, 'burnRate'),
  [scopedNonCCExpenses, scopedCCTransactions, monthPace, month]);

  const anomalies = useMemo(() => safeRun(() => {
    const currentExp = [
      ...scopedNonCCExpenses.filter(e => e.status === 'concluido').map(e => ({
        amount: Number(e.amount), date: e.date, description: e.description, category_id: resolveCategoryId(e), notes: e.notes,
      })),
      ...scopedCCTransactions.map(t => ({
        amount: Number(t.amount), date: t.date, description: t.description, category_id: t.category_id, notes: t.notes,
      })),
    ];
    const histExp = [
      ...scopedPrevNonCCExpenses.filter(e => e.status === 'concluido').map(e => ({
        amount: Number(e.amount), date: e.date, description: e.description, category_id: resolveCategoryId(e), notes: e.notes,
      })),
      ...scopedPrevCCTransactions.map(t => ({
        amount: Number(t.amount), date: t.date, description: t.description, category_id: t.category_id, notes: t.notes,
      })),
    ];
    return detectAnomalies({ currentExpenses: currentExp, historicalExpenses: histExp });
  }, [], 'anomalies'),
  [scopedNonCCExpenses, scopedCCTransactions, scopedPrevNonCCExpenses, scopedPrevCCTransactions, categoryByTxId, categoryByMatchKey, categoryByLooseKey]);

  const recurring = useMemo(() => safeRun(() => {
    const pool = [
      ...scopedNonCCExpenses.map(e => ({
        amount: Number(e.amount), date: e.date, description: e.description, category_id: resolveCategoryId(e),
      })),
      ...scopedCCTransactions.map(t => ({
        amount: Number(t.amount), date: t.date, description: t.description, category_id: t.category_id,
      })),
      ...scopedPrevNonCCExpenses.map(e => ({
        amount: Number(e.amount), date: e.date, description: e.description, category_id: resolveCategoryId(e),
      })),
      ...scopedPrevCCTransactions.map(t => ({
        amount: Number(t.amount), date: t.date, description: t.description, category_id: t.category_id,
      })),
    ];
    return detectRecurring({ expenses: pool, minOccurrences: 3 });
  }, [], 'recurring'),
  [scopedNonCCExpenses, scopedCCTransactions, scopedPrevNonCCExpenses, scopedPrevCCTransactions, categoryByTxId, categoryByMatchKey, categoryByLooseKey]);

  const categoryDeltas = useMemo(() => safeRun(() => {
    const cur = [
      ...scopedNonCCExpenses.filter(e => e.status === 'concluido').map(e => ({
        amount: Number(e.amount), date: e.date, category_id: resolveCategoryId(e),
      })),
      ...scopedCCTransactions.map(t => ({
        amount: Number(t.amount), date: t.date, category_id: t.category_id,
      })),
    ];
    const prev = [
      ...scopedPrevNonCCExpenses.filter(e => e.status === 'concluido').map(e => ({
        amount: Number(e.amount), date: e.date, category_id: resolveCategoryId(e),
      })),
      ...scopedPrevCCTransactions.map(t => ({
        amount: Number(t.amount), date: t.date, category_id: t.category_id,
      })),
    ];
    return computeCategoryDeltas({ currentExpenses: cur, previousExpenses: prev });
  }, [], 'categoryDeltas'),
  [scopedNonCCExpenses, scopedCCTransactions, scopedPrevNonCCExpenses, scopedPrevCCTransactions, categoryByTxId, categoryByMatchKey, categoryByLooseKey]);

  const pixCounterparties = useMemo(() => safeRun(() => aggregatePixCounterparties({
    income: scopedIncome.map(i => ({ amount: Number(i.amount), date: i.date, description: i.description, category_id: i.category_id })),
    expenses: scopedNonCCExpenses.map(e => ({ amount: Number(e.amount), date: e.date, description: e.description, category_id: e.category_id })),
  }), [], 'pix'), [scopedIncome, scopedNonCCExpenses]);

  // Six-month overview (current month + 5 previous)
  const sixMonthData = useMemo(() => {
    const result: Array<{ month: string; label: string; income: number; expenses: number; sobra: number }> = [];
    const [y, m] = month.split('-').map(Number);
    const monthLabels = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const monthKeys = new Set<string>();

    for (let i = 5; i >= 0; i--) {
      const d = new Date(y, m - 1 - i, 1);
      monthKeys.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }

    const focusedCardIds = (() => {
      if (accountFocusId === '__all__') return null;
      const account = accounts.find(a => a.id === accountFocusId);
      if (!account) return [];
      const accBrand = resolveAccountBrand(account.name).name;
      return creditCards
        .filter(c => resolveAccountBrand(c.name).name === accBrand)
        .map(c => c.id);
    })();

    const byMonth = new Map<string, { income: number; expenses: number; hasData: boolean }>();
    const ensureMonth = (monthKey: string) => {
      const current = byMonth.get(monthKey) || { income: 0, expenses: 0, hasData: false };
      byMonth.set(monthKey, current);
      return current;
    };

    allIncome
      .filter(i => i.status === 'concluido')
      .filter(i => accountFocusId === '__all__' || i.account_id === accountFocusId)
      .forEach(i => {
        const monthKey = i.date?.slice(0, 7);
        if (!monthKeys.has(monthKey)) return;
        const row = ensureMonth(monthKey);
        row.income += Number(i.amount);
        row.hasData = true;
      });

    allExpenses
      .filter(e => !isCreditCardExpense(e))
      .filter(e => e.status === 'concluido')
      .filter(e => accountFocusId === '__all__' || e.account_id === accountFocusId)
      .forEach(e => {
        const monthKey = e.date?.slice(0, 7);
        if (!monthKeys.has(monthKey)) return;
        const row = ensureMonth(monthKey);
        row.expenses += Number(e.amount);
        row.hasData = true;
      });

    creditTransactions
      .filter(notNeutralTransfer)
      .filter(t => monthKeys.has(t.bill_month))
      .filter(t => !focusedCardIds || focusedCardIds.includes(t.credit_card_id))
      .forEach(t => {
        const row = ensureMonth(t.bill_month);
        row.expenses += Number(t.amount);
        row.hasData = true;
      });

    [...monthKeys].forEach(monthKey => {
      const values = byMonth.get(monthKey);
      if (!values?.hasData) return;
      const [yy, mm] = monthKey.split('-').map(Number);
      result.push({
        month: monthKey,
        label: `${monthLabels[mm - 1]}/${String(yy).slice(2)}`,
        income: values.income,
        expenses: values.expenses,
        sobra: values.income - values.expenses,
      });
    });

    return result;
  }, [month, allIncome, allExpenses, creditTransactions, accountFocusId, accounts, creditCards]);

  const evolutionSummary = useMemo(() => {
    const current = sixMonthData[sixMonthData.length - 1] || { income: 0, expenses: 0, sobra: 0 };
    const previous = sixMonthData[sixMonthData.length - 2];
    return {
      currentIncome: current.income,
      currentExpenses: current.expenses,
      currentBalance: current.sobra,
      incomeDelta: previous ? pctDelta(current.income, previous.income) : null,
      expensesDelta: previous ? pctDelta(current.expenses, previous.expenses) : null,
      balanceDelta: previous ? current.sobra - previous.sobra : null,
    };
  }, [sixMonthData]);

  const weeklyFlowData = useMemo(() => {
    const [year, monthNumber] = month.split('-').map(Number);
    const lastDay = new Date(year, monthNumber, 0).getDate();
    const weeks = Array.from({ length: Math.ceil(lastDay / 7) }, (_, index) => {
      const start = index * 7 + 1;
      const end = Math.min(start + 6, lastDay);
      return {
        week: `S${index + 1}`,
        range: `${String(start).padStart(2, '0')}-${String(end).padStart(2, '0')}`,
        income: 0,
        expenses: 0,
        balance: 0,
      };
    });

    const getWeekIndex = (date?: string | null) => {
      if (!date?.startsWith(month)) return -1;
      const day = Number(date.slice(8, 10));
      if (!Number.isFinite(day) || day < 1) return -1;
      return Math.min(weeks.length - 1, Math.floor((day - 1) / 7));
    };

    scopedIncome
      .filter(i => i.status === 'concluido')
      .forEach(i => {
        const index = getWeekIndex(i.date);
        if (index >= 0) weeks[index].income += Number(i.amount);
      });

    scopedNonCCExpenses
      .filter(e => e.status === 'concluido')
      .forEach(e => {
        const index = getWeekIndex(e.date);
        if (index >= 0) weeks[index].expenses += Number(e.amount);
      });

    scopedCCTransactions.forEach(t => {
      const index = getWeekIndex(t.date);
      if (index >= 0) weeks[index].expenses += Number(t.amount);
    });

    return weeks.map(week => ({ ...week, balance: week.income - week.expenses }));
  }, [month, scopedIncome, scopedNonCCExpenses, scopedCCTransactions]);

  const weeklyFlowSummary = useMemo(() => {
    const activeWeeks = weeklyFlowData.filter(week => week.income > 0 || week.expenses > 0);
    const source = activeWeeks.length > 0 ? activeWeeks : weeklyFlowData;
    const bestWeek = source.reduce((best, week) => week.balance > best.balance ? week : best, source[0]);
    const heaviestWeek = source.reduce((max, week) => week.expenses > max.expenses ? week : max, source[0]);
    const averageExpense = source.length > 0
      ? source.reduce((sum, week) => sum + week.expenses, 0) / source.length
      : 0;
    return { bestWeek, heaviestWeek, averageExpense };
  }, [weeklyFlowData]);

  const monthTitle = currentMonthDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const monthTitleCapitalized = monthTitle.charAt(0).toUpperCase() + monthTitle.slice(1);
  // monthResult já foi definido no topo (linha ~422) — sobra do mês escopada
  const daysLeft = Math.max(0, monthPace.lastDayOfMonth - monthPace.dayOfMonth);

  // Base do card "dias comprometidos": renda do mês; se nada caiu ainda, a meta das contas.
  const incomeGoal = activeAccounts
    .filter((a) => isGlobalView || a.id === accountFocusId)
    .reduce((s, a) => s + (Number(a.monthly_salary) || 0), 0);
  const committedIncomeIsGoal = totalIncome <= 0 && scopedTransfer === 0 && incomeGoal > 0;
  const committedIncome = committedIncomeIsGoal ? incomeGoal : availableIncome;
  const healthCopy = healthScore >= 80 ? 'Muito boa' : healthScore >= 65 ? 'Boa' : healthScore >= 45 ? 'Atenção' : 'Crítica';
  const totalBudget = monthPace.totalBudget || currentTotalAll || 1;
  const allocationTotal = allocationData.reduce((sum, item) => sum + item.value, 0);

  const deltaCopy = (delta: number | null, inverted = false) => {
    if (delta === null) return 'sem mês anterior';
    const good = inverted ? delta <= 0 : delta >= 0;
    const prefix = delta > 0 ? '+' : '';
    return `${prefix}${delta.toFixed(0)}% vs mês anterior${good ? '' : ''}`;
  };

  const attentionCards = [
    ...(unpaidCCTotal > 0 ? [{
      title: 'Faturas em aberto',
      value: maskCurrency(formatCurrency(unpaidCCTotal)),
      tone: 'info' as const,
      icon: CreditCard,
      href: '/cartoes',
    }] : []),
    ...(catBreakdown[0] ? [{
      title: `${catBreakdown[0].name} em destaque`,
      value: maskCurrency(formatCurrency(catBreakdown[0].value)),
      tone: catBreakdown[0].budget > 0 && catBreakdown[0].value > catBreakdown[0].budget ? 'danger' as const : 'warning' as const,
      icon: Flame,
      href: '/categorias',
    }] : []),
    ...(monthPace.totalBudget > 0 && !monthPace.onTrack ? [{
      title: 'Ritmo de gastos',
      value: `${monthPace.spendProgress.toFixed(0)}% do orçamento`,
      tone: 'danger' as const,
      icon: AlertTriangle,
      href: '/categorias',
    }] : []),
    {
      title: monthResult >= 0 ? 'Ótima economia' : 'Mês negativo',
      value: monthResult >= 0 ? `poupando ${Math.max(0, savings).toFixed(0)}%` : maskCurrency(formatCurrency(Math.abs(monthResult))),
      tone: monthResult >= 0 ? 'success' as const : 'danger' as const,
      icon: monthResult >= 0 ? ShieldCheck : AlertTriangle,
      href: '/relatorio',
    },
  ].slice(0, 4);

  const recentActivity = useMemo(() => [
    ...scopedIncome.map(i => ({
      id: `income-${i.id}`,
      description: i.description || 'Receita',
      date: i.date,
      label: 'Receita',
      amount: Number(i.amount),
      type: 'income' as const,
      icon: '↗',
    })),
    ...scopedNonCCExpenses.map(e => {
      const cat = categories.find(c => c.id === resolveCategoryId(e));
      return {
        id: `expense-${e.id}`,
        description: e.description || 'Despesa',
        date: e.date,
        label: cat?.name || 'Despesa',
        amount: Number(e.amount),
        type: 'expense' as const,
        icon: cat?.icon || '↘',
      };
    }),
    ...scopedCCTransactions.map(t => {
      const cat = categories.find(c => c.id === t.category_id);
      return {
        id: `cc-${t.id}`,
        description: t.description || 'Compra no cartão',
        date: t.date,
        label: cat?.name || 'Cartão',
        amount: Number(t.amount),
        type: 'expense' as const,
        icon: cat?.icon || '💳',
      };
    }),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 5),
  [scopedIncome, scopedNonCCExpenses, scopedCCTransactions, categories, categoryByTxId, categoryByMatchKey, categoryByLooseKey]);

  // Curvas de gasto acumulado: este mês × mês anterior.
  const dayOf = (d: string) => Number(d.slice(8, 10)) || 1;
  const paceCurrent = [
    ...scopedNonCCExpenses.filter(e => e.status === 'concluido').map(e => ({ day: dayOf(e.date), amount: Number(e.amount) })),
    ...scopedCCTransactions.map(t => ({ day: dayOf(ccBillDate(t)), amount: Number(t.amount) })),
  ];
  const pacePrevious = [
    ...scopedPrevNonCCExpenses.filter(e => e.status === 'concluido').map(e => ({ day: dayOf(e.date), amount: Number(e.amount) })),
    ...scopedPrevCCTransactions.map(t => ({ day: dayOf(ccBillDate(t)), amount: Number(t.amount) })),
  ];
  const monthName = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const todayFree = allowance.todayAllowanceRemaining ?? allowance.perDayAllowance;
  const usedPct = allowance.monthBudget > 0 ? (currentTotalAll / allowance.monthBudget) * 100 : 0;
  const focusAccount = isGlobalView ? undefined : accountFocusId;
  const stats: Array<{ label: string; value: string; delta?: number | null; inverted?: boolean; hint?: string }> = [
    { label: 'Receitas', value: fmt(totalIncome), delta: incomeDelta },
    { label: 'Despesas', value: fmt(currentTotalAll), delta: expenseDelta, inverted: true },
    { label: 'Sobra do mês', value: fmt(monthResult), hint: availableIncome > 0 ? `${savings.toFixed(0)}% da renda` : undefined },
    { label: 'Saúde financeira', value: `${healthScore}/100`, hint: healthCopy },
  ];
  const accountRows = accountAnalysis.filter((x) => x.renda > 0 || x.gastos > 0 || x.flow.in > 0 || x.flow.out > 0);
  const accountNames = (m: Map<string, number>) => Array.from(m.keys()).map((id) => accounts.find((x) => x.id === id)?.name).filter(Boolean).join(', ');
  const more = (label: string, to: string) => (
    <Link to={to} className="inline-flex items-center gap-0.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
      {label} <ChevronRight className="h-3.5 w-3.5" />
    </Link>
  );

  return (
    <div className="w-full max-w-full space-y-4 animate-fade-in">
      {/* ─── Cabeçalho ─── */}
      <header className="space-y-4">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold sm:text-[28px]">{greeting.text}{profile?.first_name ? `, ${profile.first_name}` : ''}</h1>
            <p className={cn('mt-0.5 text-sm text-muted-foreground', isGlobalView && 'hidden sm:block')}>{monthTitleCapitalized}{!isGlobalView && ` · ${focusLabel}`}</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <MonthSelector month={month} onChange={setMonth} />
            <div className="grid grid-cols-4 gap-2 sm:flex">
              <TransactionDialog type="expense" defaultAccountId={focusAccount}>
                <Button className="h-auto flex-col gap-1.5 rounded-2xl px-1 py-2.5 text-xs sm:h-10 sm:flex-row sm:gap-2 sm:rounded-full sm:px-4 sm:py-2 sm:text-sm"><Plus /> Despesa</Button>
              </TransactionDialog>
              <TransactionDialog type="income" defaultAccountId={focusAccount}>
                <Button variant="secondary" className="h-auto flex-col gap-1.5 rounded-2xl px-1 py-2.5 text-xs sm:h-10 sm:flex-row sm:gap-2 sm:rounded-full sm:px-4 sm:py-2 sm:text-sm"><Plus /> Receita</Button>
              </TransactionDialog>
              <TransferDialog defaultFromId={focusAccount}>
                <Button variant="secondary" className="h-auto flex-col gap-1.5 rounded-2xl px-1 py-2.5 text-xs sm:h-10 sm:flex-row sm:gap-2 sm:rounded-full sm:px-4 sm:py-2 sm:text-sm"><ArrowLeftRight /> Transferir</Button>
              </TransferDialog>
              <TransactionDialog type="expense" startInSimulation defaultAccountId={focusAccount}>
                <Button variant="secondary" className="h-auto flex-col gap-1.5 rounded-2xl px-1 py-2.5 text-xs sm:h-10 sm:flex-row sm:gap-2 sm:rounded-full sm:px-4 sm:py-2 sm:text-sm"><Calculator /> Simular</Button>
              </TransactionDialog>
            </div>
          </div>
        </div>

        <div className="-mx-3 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:px-0">
          <div className="flex w-max gap-2 py-0.5">
            <button
              onClick={() => setAccountFocusId('__all__')}
              aria-pressed={isGlobalView}
              className={cn('flex h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium', isGlobalView ? 'border-foreground bg-foreground text-background' : 'border-border text-muted-foreground hover:text-foreground')}
            >
              Todas as contas
            </button>
            {activeAccounts.map((account) => {
              const brand = accountBrandFromRow(account);
              const active = accountFocusId === account.id;
              const accountBalance = accountInsights.find(x => x.acc.id === account.id)?.balance ?? 0;
              return (
                <button
                  key={account.id}
                  onClick={() => setAccountFocusId(account.id)}
                  aria-pressed={active}
                  className={cn('flex h-11 items-center gap-2.5 rounded-full border py-1 pl-1.5 pr-4 text-sm', active ? 'border-foreground bg-foreground text-background' : 'border-border hover:bg-muted')}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full" style={{ background: brand.logoUrl ? '#fff' : colorWithOpacity(brand.color, 0.2) }}>
                    {brand.logoUrl ? <img src={brand.logoUrl} alt="" className="h-4 w-5 object-contain" /> : <span className="text-base">{brand.icon || account.icon}</span>}
                  </span>
                  <span className="font-medium">{account.name}</span>
                  <span className={cn('tabular-nums', active ? 'opacity-70' : accountBalance < 0 ? 'text-expense' : 'text-muted-foreground')}>{fmt(accountBalance)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <DetectedBanner />
      <ReceivableBanner />
      {isGlobalView && <ForecastBanner />}

      {/* ─── Destaque ─── */}
      <section className="grid overflow-hidden rounded-2xl border border-border bg-card lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="flex flex-col justify-between gap-8 p-5 sm:p-6">
          <div>
            <p className="text-sm text-muted-foreground">{isGlobalView ? 'Saldo total' : `Saldo em ${focusLabel}`}</p>
            <p className="display-number mt-2 text-[40px] min-[390px]:text-[44px] sm:text-[52px] lg:text-[44px] xl:text-[54px]">{fmt(balance)}</p>
            {focusedInvestmentTotal > 0 && <p className="mt-3 text-sm text-muted-foreground">{fmt(netWorth)} somando os investimentos</p>}
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-border pt-5">
            {stats.map((st) => {
              const good = st.delta == null ? null : st.inverted ? st.delta <= 0 : st.delta >= 0;
              return (
                <div key={st.label} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{st.label}</dt>
                  <dd className="mt-1 truncate text-lg font-semibold tabular-nums">{st.value}</dd>
                  {st.delta != null && (
                    <dd className={cn('mt-0.5 flex items-center gap-0.5 text-xs font-medium', good ? 'text-income' : 'text-expense')}>
                      {st.delta >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}{Math.abs(st.delta).toFixed(0)}% <span className="font-normal text-muted-foreground">no mês</span>
                    </dd>
                  )}
                  {st.hint && <dd className="mt-0.5 text-xs text-muted-foreground">{st.hint}</dd>}
                </div>
              );
            })}
          </dl>
        </div>
        <div className="min-w-0 border-t border-border p-5 sm:p-6 lg:border-l lg:border-t-0">
          <ErrorBoundary fallback={null} label="SpendingPace">
            <SpendingPace
              current={paceCurrent}
              previous={pacePrevious}
              daysInMonth={monthPace.lastDayOfMonth}
              throughDay={monthPace.dayOfMonth}
              currentLabel={monthName(month)}
              previousLabel={monthName(prevMonth)}
              maskCurrency={maskCurrency}
            />
          </ErrorBoundary>
        </div>
      </section>

      {/* ─── Abas ─── */}
      <div role="tablist" aria-label="Seções do painel" className="grid grid-cols-3 rounded-full border border-border bg-card p-1 sm:inline-grid sm:min-w-[380px]">
        {([['resumo', 'Resumo'], ['graficos', 'Gráficos'], ['categorias', 'Categorias']] as const).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn('h-9 rounded-full text-sm font-medium', tab === k ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground')}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'resumo' && (
        <div role="tabpanel" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            <CommittedDaysCard
              spent={currentTotalAll}
              pending={pendingAmount}
              income={committedIncome}
              incomeIsGoal={committedIncomeIsGoal}
              daysInMonth={monthPace.lastDayOfMonth}
              today={monthPace.isCurrentMonth ? monthPace.dayOfMonth : null}
              monthlyHours={isGlobalView ? monthlyHours : 0}
              fmt={fmt}
            />
            <Panel title="Dá para gastar hoje" subtitle={daysLeft > 0 ? `Mantendo este valor nos próximos ${daysLeft} dia${daysLeft !== 1 ? 's' : ''}` : 'Último dia do mês'} className="flex flex-col" bodyClassName="flex flex-1 flex-col justify-between gap-5">
              <p className={cn('display-number text-[40px]', todayFree < 0 && 'text-expense')}>{fmt(todayFree)}</p>
              <div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div className={cn('h-full rounded-full', usedPct >= 100 ? 'bg-chart-expense' : usedPct >= 85 ? 'bg-warning' : 'bg-primary')} style={{ width: `${Math.min(100, usedPct)}%` }} />
                </div>
                <p className="mt-2 flex justify-between gap-3 text-xs text-muted-foreground">
                  <span>{usedPct.toFixed(0)}% usado no mês</span>
                  <span>restam <b className="font-semibold text-foreground">{fmt(allowance.remainingBudget)}</b></span>
                </p>
                <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
                  Hoje você gastou <b className="font-semibold text-foreground">{fmt(todaySpent)}</b>
                </p>
              </div>
            </Panel>
          </div>

          {accountRows.length > 0 && (
            <Panel title="Renda × gastos por conta" subtitle="O que ficou em cada conta, já com as transferências">
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {accountRows.map(({ acc, renda, gastos, flow, disponivel, net, savingsRate: sr, prevRate, meta, nets }) => {
                  const hasTransfer = flow.in > 0 || flow.out > 0;
                  const negative = net < 0;
                  const delta = sr !== null && prevRate !== null ? sr - prevRate : null;
                  const line = 'flex justify-between gap-3 text-xs text-muted-foreground';
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => setAnalyticsAccountId(acc.id)}
                      className={cn('group flex w-full flex-col rounded-xl bg-muted/50 p-4 text-left hover:bg-muted', accountFocusId === acc.id && 'ring-1 ring-primary')}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: accountBrandFromRow(acc).color }} />
                          <span className="truncate text-sm font-semibold">{acc.name}</span>
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                      </div>
                      <div className="mt-3 flex w-full items-end justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground">{hasTransfer ? 'Ficou na conta' : 'Recebido'}</p>
                          <p className="mt-0.5 text-lg font-semibold tabular-nums">{fmt(disponivel)}</p>
                          {meta > 0 && <p className="text-xs text-muted-foreground">meta {fmt(meta)}</p>}
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-muted-foreground">Gastos</p>
                          <p className="mt-0.5 text-lg font-semibold tabular-nums">{fmt(gastos)}</p>
                          {meta > 0 && <p className="text-xs">&nbsp;</p>}
                        </div>
                      </div>
                      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-background">
                        <div className={cn('h-full rounded-full', negative ? 'bg-chart-expense' : 'bg-primary')} style={{ width: `${negative ? 100 : Math.min(100, Math.max(0, disponivel > 0 ? (gastos / disponivel) * 100 : 0))}%` }} />
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">
                        {negative ? <>Saiu <b className="font-semibold text-expense">{fmt(-net)}</b> a mais do que entrou</> : <>Sobrou <b className="font-semibold text-foreground">{fmt(net)}</b>{sr !== null && ` (${sr.toFixed(0)}%)`}</>}
                        {delta !== null && Math.abs(delta) >= 1 && <span className={delta >= 0 ? 'text-income' : 'text-expense'}> · {delta >= 0 ? '+' : '−'}{Math.abs(delta).toFixed(0)} pts no mês</span>}
                      </p>
                      {hasTransfer && (
                        <div className="mt-3 w-full space-y-1 border-t border-border pt-3">
                          <p className={line}><span>Recebido em receitas</span><span className="tabular-nums">{fmt(renda)}</span></p>
                          {flow.out > 0 && <p className={line}><span className="truncate">Enviado{accountNames(flow.to) && ` para ${accountNames(flow.to)}`}</span><span className="shrink-0 tabular-nums">− {fmt(flow.out)}</span></p>}
                          {flow.in > 0 && <p className={line}><span className="truncate">Veio{accountNames(flow.from) && ` de ${accountNames(flow.from)}`}</span><span className="shrink-0 tabular-nums">+ {fmt(flow.in)}</span></p>}
                        </div>
                      )}
                      <div className="mt-auto w-full pt-3">
                        <p className="mb-1 text-xs text-muted-foreground">Sobra nos últimos 6 meses</p>
                        <MiniSpark values={nets} positive={net >= 0} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </Panel>
          )}

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Últimas transações" action={more('Ver todas', '/despesas')}>
              {recentActivity.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Nada lançado neste mês.</p> : (
                <ul className="-my-2 divide-y divide-border">
                  {recentActivity.map((tx) => (
                    <li key={tx.id} className="flex items-center gap-3 py-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-base">{tx.icon}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{tx.description}</p>
                        <p className="text-xs text-muted-foreground">{tx.label} · {formatDate(tx.date).slice(0, 5)}</p>
                      </div>
                      <p className={cn('shrink-0 text-sm font-semibold tabular-nums', tx.type === 'income' && 'text-income')}>{tx.type === 'income' ? '+ ' : ''}{fmt(tx.amount)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <div className="space-y-4">
              <Panel title="Vale a sua atenção">
                <ul className="-my-2 divide-y divide-border">
                  {attentionCards.map((item) => {
                    const Icon = item.icon;
                    const tone = { success: 'text-income', danger: 'text-expense', info: 'text-info', warning: 'text-warning' }[item.tone];
                    return (
                      <li key={item.title}>
                        <Link to={item.href} className="group flex items-center gap-3 py-3">
                          <Icon className={cn('h-[18px] w-[18px] shrink-0', tone)} />
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title}</span>
                          <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{item.value}</span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </Panel>

              {goals.length > 0 && (
                <Panel title="Metas" action={more('Ver todas', '/metas')}>
                  <ul className="space-y-4">
                    {goals.slice(0, 3).map((g) => (
                      <li key={g.id}>
                        <div className="mb-1.5 flex justify-between gap-3 text-sm">
                          <span className="truncate">{g.icon} {g.name}</span>
                          <span className="shrink-0 font-medium tabular-nums">{g.plan.pct.toFixed(0)}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${g.plan.pct}%` }} /></div>
                        <p className="mt-1.5 text-xs text-muted-foreground">{g.plan.done ? 'Meta alcançada' : g.plan.perMonth !== null ? `Guarde ${fmt(g.plan.perMonth)} por mês` : `Faltam ${fmt(g.plan.remaining)}`}</p>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}

              <Panel title="Investimentos" action={more('Gerenciar', '/investimentos')}>
                {investCount === 0 ? (
                  <p className="text-sm text-muted-foreground">Cadastre suas caixinhas para acompanhar o rendimento aqui.</p>
                ) : (
                  <>
                    <p className="text-2xl font-semibold tabular-nums">{fmt(investmentTotal)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      <span className={cn('font-semibold', investReturn >= 0 ? 'text-income' : 'text-expense')}>{investReturn >= 0 ? '+' : ''}{fmt(investReturn)}{isVisible && investedTotal > 0 && ` (${investReturnPct.toFixed(1)}%)`}</span> sobre {fmt(investedTotal)} aportados
                      {investPerDay > 0 && <> · rende cerca de {fmt(investPerDay)} por dia</>}
                    </p>
                    <ul className="mt-4 space-y-3">
                      {[...investmentList].sort((x, z) => Number(z.value) - Number(x.value)).slice(0, 4).map((inv) => {
                        const pct = investmentTotal > 0 ? (Number(inv.value) / investmentTotal) * 100 : 0;
                        return (
                          <li key={inv.id}>
                            <div className="mb-1.5 flex justify-between gap-3 text-sm">
                              <span className="truncate">{inv.icon} {inv.name}</span>
                              <span className="shrink-0 font-medium tabular-nums">{fmt(Number(inv.value))}</span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: inv.color || 'hsl(var(--primary))' }} /></div>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </Panel>
            </div>
          </div>
        </div>
      )}

      {tab === 'graficos' && (
        <div role="tabpanel" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <Panel title="Receitas e despesas" subtitle="Últimos 6 meses">
              <CashflowBars
                data={sixMonthData.map((r) => ({ key: r.month, label: r.label.split('/')[0], title: r.label, income: r.income, expenses: r.expenses }))}
                maskCurrency={maskCurrency}
                highlightKey={month}
              />
            </Panel>
            <Panel title="Contra o mês anterior" subtitle={`${monthName(month)} × ${monthName(prevMonth)}`}>
              <div className="space-y-5">
                {monthCompareData.map((row) => {
                  const max = Math.max(...monthCompareData.flatMap((r) => [Math.abs(r.atual), Math.abs(r.anterior)]), 1);
                  const color = row.name === 'Despesas' ? CHART.expense : row.name === 'Receitas' ? CHART.income : 'hsl(var(--foreground))';
                  return (
                    <div key={row.name}>
                      <div className="mb-2 flex items-baseline justify-between gap-2">
                        <span className="text-xs text-muted-foreground">{row.name}</span>
                        <span className="text-sm font-semibold tabular-nums">{fmt(row.atual)}</span>
                      </div>
                      <div className="space-y-1">
                        <div className="h-2 rounded-r" style={{ width: `${Math.max(1, (Math.abs(row.atual) / max) * 100)}%`, background: color }} />
                        <div className="h-2 rounded-r" style={{ width: `${Math.max(1, (Math.abs(row.anterior) / max) * 100)}%`, background: CHART.neutral, opacity: 0.55 }} />
                      </div>
                      <p className="mt-1.5 text-xs text-muted-foreground">antes {fmt(row.anterior)}</p>
                    </div>
                  );
                })}
              </div>
            </Panel>
          </div>

          <ErrorBoundary fallback={null} label="BurnRate">
            <BurnRateChart points={burnRate.points} projectedTotal={burnRate.projectedTotal} willOverrun={burnRate.willOverrun} monthBudget={monthPace.totalBudget} maskCurrency={maskCurrency} />
          </ErrorBoundary>

          <ErrorBoundary fallback={null} label="DailyFlow">
            <DailyFlowChart
              income={scopedIncome.filter(i => i.status === 'concluido').map(i => ({ date: i.date, amount: Number(i.amount) }))}
              expenses={[
                ...scopedNonCCExpenses.filter(e => e.status === 'concluido').map(e => ({ date: e.date, amount: Number(e.amount) })),
                ...scopedCCTransactions.map(t => ({ date: t.date, amount: Number(t.amount) })),
              ]}
              month={month}
              maskCurrency={maskCurrency}
            />
          </ErrorBoundary>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Semana a semana" subtitle={<>Semana mais pesada: dias {weeklyFlowSummary.heaviestWeek?.range}, {fmt(weeklyFlowSummary.heaviestWeek?.expenses ?? 0)} · média {fmt(weeklyFlowSummary.averageExpense)}</>}>
              <CashflowBars data={weeklyFlowData.map((w) => ({ key: w.week, label: w.range, title: `Dias ${w.range}`, income: w.income, expenses: w.expenses }))} maskCurrency={maskCurrency} height={230} />
            </Panel>
            <Panel title="Gastos no calendário" subtitle="Quanto mais forte a cor, maior o gasto do dia">
              <WeeklyHeatmap month={currentMonthDate} data={scopedExpenseHeatmapData} />
            </Panel>
          </div>

          {allocationTotal > 0 && (
            <Panel title="Onde está seu dinheiro" subtitle={`${fmt(allocationTotal)} no total`}>
              <div className="flex h-7 gap-0.5" role="img" aria-label={allocationData.map((x) => `${x.name} ${((x.value / allocationTotal) * 100).toFixed(0)}%`).join(', ')}>
                {allocationData.map((x) => <div key={x.name} className="h-full rounded" style={{ width: `${(x.value / allocationTotal) * 100}%`, background: x.fill }} />)}
              </div>
              <div className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
                {allocationData.map((x) => (
                  <p key={x.name} className="flex items-center gap-2 text-sm">
                    <span className="h-2 w-2 rounded-full" style={{ background: x.fill }} />
                    <span className="text-muted-foreground">{x.name}</span>
                    <b className="font-semibold tabular-nums">{fmt(x.value)}</b>
                    <span className="text-muted-foreground">{((x.value / allocationTotal) * 100).toFixed(0)}%</span>
                  </p>
                ))}
              </div>
            </Panel>
          )}
        </div>
      )}

      {tab === 'categorias' && (
        <div role="tabpanel" className="space-y-4">
          <Panel title="Orçamento por categoria" subtitle="Quanto ainda resta em cada uma" action={more('Ajustar', '/categorias')}>
            {budgetsWithData.length > 0 ? <BudgetRings budgets={budgetsWithData} /> : (
              <p className="py-8 text-center text-sm text-muted-foreground">Defina limites nas <Link to="/categorias" className="font-medium text-primary hover:underline">categorias</Link> para acompanhar aqui.</p>
            )}
          </Panel>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Para onde foi o dinheiro" action={more('Ver todas', '/categorias')}>
              <ul className="space-y-4">
                {catBreakdown.slice(0, 7).map((cat) => {
                  const pct = currentTotalAll + pendingAmount > 0 ? (cat.value / (currentTotalAll + pendingAmount)) * 100 : 0;
                  return (
                    <li key={cat.name}>
                      <div className="mb-1.5 flex justify-between gap-3 text-sm">
                        <span className="truncate">{cat.icon} {cat.name}</span>
                        <span className="shrink-0 font-semibold tabular-nums">{fmt(cat.value)} <span className="ml-1 inline-block w-9 text-right font-normal text-muted-foreground">{pct.toFixed(0)}%</span></span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (cat.value / (catBreakdown[0]?.value || 1)) * 100)}%` }} /></div>
                    </li>
                  );
                })}
                {catBreakdown.length === 0 && <li className="py-8 text-center text-sm text-muted-foreground">Nenhuma despesa neste mês.</li>}
              </ul>
            </Panel>
            <ErrorBoundary fallback={null} label="TopCategoriesDelta">
              <Panel><TopCategoriesDelta deltas={categoryDeltas} categories={categories} maskCurrency={maskCurrency} limit={6} /></Panel>
            </ErrorBoundary>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            {[
              { title: 'Maiores despesas', to: '/despesas', empty: 'Nenhuma despesa neste mês.', rows: topExpenses.map((i) => { const c = categories.find((x) => x.id === i.category_id); return { id: `${i.kind}-${i.id}`, icon: c?.icon || '💸', name: i.description, sub: `${c?.name || 'Sem categoria'} · ${formatDate(i.date).slice(0, 5)}`, amount: i.amount }; }) },
              { title: 'Maiores receitas', to: '/receitas', empty: 'Nenhuma receita neste mês.', rows: topIncomes.map((i) => ({ id: i.id, icon: '💰', name: i.description || 'Receita', sub: `${formatDate(i.date).slice(0, 5)} · ${getStatusLabel(i.status || 'concluido')}`, amount: Number(i.amount) })) },
            ].map((list) => (
              <Panel key={list.title} title={list.title} action={more('Ver todas', list.to)}>
                {list.rows.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">{list.empty}</p> : (
                  <ul className="-my-2 divide-y divide-border">
                    {list.rows.map((r) => (
                      <li key={r.id} className="flex items-center gap-3 py-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-base">{r.icon}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{r.name}</p>
                          <p className="text-xs text-muted-foreground">{r.sub}</p>
                        </div>
                        <p className="shrink-0 text-sm font-semibold tabular-nums">{fmt(r.amount)}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            ))}
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <ErrorBoundary fallback={null} label="RecurringExpenses">
              <Panel><RecurringExpenses recurring={recurring} categories={categories.map(c => ({ id: c.id, name: c.name, icon: c.icon || '🔁' }))} maskCurrency={maskCurrency} limit={6} /></Panel>
            </ErrorBoundary>
            <div className="space-y-4">
              <ErrorBoundary fallback={null} label="AnomalyAlerts">
                <Panel>
                  {anomalies.length > 0 ? (
                    <AnomalyAlerts anomalies={anomalies} categories={categories.map(c => ({ id: c.id, name: c.name, icon: c.icon || '📊' }))} maskCurrency={maskCurrency} />
                  ) : (
                    <p className="flex items-center gap-3 text-sm"><ShieldCheck className="h-5 w-5 shrink-0 text-income" /><span><b className="font-semibold">Nenhum gasto fora do padrão</b><span className="block text-xs text-muted-foreground">Avisamos aqui quando algo fugir da sua média.</span></span></p>
                  )}
                </Panel>
              </ErrorBoundary>
              {pixCounterparties.length > 0 && (
                <ErrorBoundary fallback={null} label="PixCounters">
                  <Panel><PixCounters counterparties={pixCounterparties} maskCurrency={maskCurrency} maskText={maskText} isVisible={isVisible} limit={5} /></Panel>
                </ErrorBoundary>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dialog de análises por conta (abre ao clicar num card de conta) */}
      <Dialog open={!!analyticsAccountId} onOpenChange={(o) => { if (!o) setAnalyticsAccountId(null); }}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Landmark className="h-5 w-5 text-primary" /> Análises da conta</DialogTitle>
          </DialogHeader>
          {analyticsAccountId && <AccountAnalytics accountId={analyticsAccountId} />}
        </DialogContent>
      </Dialog>

      {orphanExpensesTotal > 0 && (
        <button onClick={() => setOrphanFixOpen(true)} className="flex w-full items-center gap-3 rounded-xl border border-warning/20 bg-warning/10 px-3 py-3 text-left transition-colors hover:bg-warning/10">
          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
          <span className="min-w-0 flex-1 text-xs font-semibold text-foreground/80 text-muted-foreground">
            {orphanExpensesCount} despesa{orphanExpensesCount !== 1 ? 's' : ''} sem conta · {maskCurrency(formatCurrency(orphanExpensesTotal))}. Clique para corrigir.
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        </button>
      )}
      {editing && (
        <EditTransactionDialog
          open={!!editing}
          onOpenChange={(open) => !open && setEditing(null)}
          transaction={editing}
        />
      )}

      <PendingExpensesDialog
        open={pendingModalOpen}
        onOpenChange={setPendingModalOpen}
        expenses={scopedNonCCExpenses}
      />

      {/* Orphan Expenses Fix Dialog */}
      <Dialog open={orphanFixOpen} onOpenChange={setOrphanFixOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Atribuir conta às despesas órfãs</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-xl border border-warning/30 bg-warning/5 px-4 py-3">
              <p className="text-sm font-semibold text-warning">
                {orphanExpensesCount} despesa{orphanExpensesCount !== 1 ? 's' : ''} • {maskCurrency(formatCurrency(orphanExpensesTotal))}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Todas serão atribuídas à conta selecionada. O saldo desta conta vai diminuir em {maskCurrency(formatCurrency(orphanExpensesTotal))}.
              </p>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Conta de destino</label>
              <Select value={orphanFixAccountId} onValueChange={setOrphanFixAccountId}>
                <SelectTrigger><SelectValue placeholder="Selecionar conta..." /></SelectTrigger>
                <SelectContent>
                  {accounts.filter(a => !a.archived).map(a => (
                    <SelectItem key={a.id} value={a.id}>{a.icon} {a.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Apenas despesas concluídas sem conta atribuída (excluindo espelhos de cartão) serão afetadas.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOrphanFixOpen(false)} disabled={orphanFixBusy}>Cancelar</Button>
            <Button
              onClick={handleFixOrphans}
              disabled={!orphanFixAccountId || orphanFixBusy}
              className="bg-warning text-warning-foreground hover:bg-warning/90"
            >
              {orphanFixBusy ? 'Aplicando...' : `Atribuir a ${orphanExpensesCount} despesa(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
