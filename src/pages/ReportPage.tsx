import { useState, useRef, useMemo } from 'react';
import { useIncome, useExpenses, useCategories, useAccounts } from '@/hooks/useFinanceData';
import { useCreditCardTransactions, useCreditCards } from '@/hooks/useCreditCards';
import { formatCurrency, formatDate, getMonthLabel, getStatusLabel } from '@/lib/format';
import { resolveAccountBrand } from '@/lib/accountBrand';
import { isNeutralTransfer } from '@/lib/investmentMarker';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import {
  TrendingUp, TrendingDown, Wallet, PiggyBank, FileText, Download, Sparkles, BarChart3,
  Flame, Calendar, Target, ArrowUpRight, ArrowDownRight, Award,
} from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { chartAnimates } from '@/components/ui/chart-kit';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { FileSpreadsheet } from 'lucide-react';
import { downloadExcel } from '@/lib/exportExcel';
import { buildTransferFlows, flowKey, netTransfer } from '@/lib/accountFlow';
import CashflowBars from '@/components/dashboard/CashflowBars';
import type jsPDFType from 'jspdf';


function getMonthOptions() {
  const opts: { value: string; label: string }[] = [];
  const now = new Date();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    opts.push({ value: val, label: getMonthLabel(val) });
  }
  return opts;
}

/** Quick period presets — calcula start/end relativo a hoje. */
function getQuickPresets() {
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const monthsAgo = (n: number) => {
    const d = new Date(now.getFullYear(), now.getMonth() - n, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  return [
    { label: 'Este mês', start: currentMonth, end: currentMonth },
    { label: '3 meses', start: monthsAgo(2), end: currentMonth },
    { label: '6 meses', start: monthsAgo(5), end: currentMonth },
    { label: 'Este ano', start: `${now.getFullYear()}-01`, end: currentMonth },
    { label: '12 meses', start: monthsAgo(11), end: currentMonth },
  ];
}

type TooltipPayload = { color?: string; fill?: string; name?: string; dataKey?: string; value?: number };

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: TooltipPayload[]; label?: string }) {
  const { maskCurrency: mask } = useSensitiveData();
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-border bg-popover px-3 py-2.5">
      {label && <p className="mb-1.5 text-xs font-semibold first-letter:uppercase">{label}</p>}
      <div className="space-y-1">
        {payload.map((p, i) => (
          <div key={i} className="flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color || p.fill }} />
              <span className="text-muted-foreground first-letter:uppercase">{p.name || p.dataKey}</span>
            </div>
            <span className="font-semibold currency tabular-nums">{mask(formatCurrency(Number(p.value)))}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ReportPage() {
  const { maskCurrency } = useSensitiveData();
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const monthOptions = getMonthOptions();
  const currentMonth = monthOptions[monthOptions.length - 1].value;
  const [startMonth, setStartMonth] = useState(currentMonth);
  const [endMonth, setEndMonth] = useState(currentMonth);
  const [accountId, setAccountId] = useState('__all__');
  const [generated, setGenerated] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);

  // Build all months in range
  const monthsInRange: string[] = useMemo(() => {
    if (!generated) return [];
    const out: string[] = [];
    const [sy, sm] = startMonth.split('-').map(Number);
    const [ey, em] = endMonth.split('-').map(Number);
    const cur = new Date(sy, sm - 1);
    const end = new Date(ey, em - 1);
    while (cur <= end) {
      out.push(`${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}`);
      cur.setMonth(cur.getMonth() + 1);
    }
    return out;
  }, [generated, startMonth, endMonth]);

  const { data: allIncome = [] } = useIncome(generated ? undefined : '__skip__');
  const { data: allExpenses = [] } = useExpenses(generated ? undefined : '__skip__');
  const { data: allCCRaw = [] } = useCreditCardTransactions();
  const allCCTransactions = useMemo(() => allCCRaw.filter((t) => !isNeutralTransfer(t.notes)), [allCCRaw]);
  const { data: categories = [] } = useCategories();
  const { data: accounts = [] } = useAccounts();
  const { data: creditCards = [] } = useCreditCards();

  const selectedAccount = accounts.find((account) => account.id === accountId);
  const matchingCardIds = useMemo(() => {
    if (accountId === '__all__' || !selectedAccount) return null;
    const accountBrand = resolveAccountBrand(selectedAccount.name).name;
    return creditCards
      .filter((card) => resolveAccountBrand(card.name).name === accountBrand)
      .map((card) => card.id);
  }, [accountId, selectedAccount, creditCards]);
  const cardAccountId = useMemo(() => {
    const map = new Map<string, string>();
    creditCards.forEach((card) => {
      const cardBrand = resolveAccountBrand(card.name).name;
      const account = accounts.find((acc) => resolveAccountBrand(acc.name).name === cardBrand);
      if (account) map.set(card.id, account.id);
    });
    return map;
  }, [accounts, creditCards]);

  const incomeInRange = allIncome.filter(i => {
    const m = i.date?.substring(0, 7);
    if (!m || m < startMonth || m > endMonth) return false;
    if (isNeutralTransfer(i.notes)) return false; // resgates são transferências patrimoniais, não receita real
    return accountId === '__all__' || i.account_id === accountId;
  });

  // Filter out CC mirror rows and bill payment markers — the actual CC charges come in via
  // allCCTransactions grouped by bill_month. Without this, CC purchases get double-counted
  // (mirror in expenses + tx in cc_transactions).
  const isCCMirror = (notes: string | null | undefined) =>
    !!notes && /\[Cartao de credito\b/i.test(notes);
  const isBillPayment = (notes: string | null | undefined) =>
    !!notes && /\[FATURA_CARTAO\]/i.test(notes);

  const expensesInRange = allExpenses.filter(e => {
    const m = e.date?.substring(0, 7);
    if (!m || m < startMonth || m > endMonth) return false;
    if (accountId !== '__all__' && e.account_id !== accountId) return false;
    return !isCCMirror(e.notes) && !isBillPayment(e.notes) && !isNeutralTransfer(e.notes);
  });

  const ccTransactionsInRange = allCCTransactions.filter(t => {
    if (!t.bill_month || t.bill_month < startMonth || t.bill_month > endMonth) return false;
    return !matchingCardIds || matchingCardIds.includes(t.credit_card_id);
  });

  const totalIncome = incomeInRange.filter(i => i.status === 'concluido').reduce((s, i) => s + Number(i.amount), 0);
  const totalExpensesNonCC = expensesInRange.filter(e => e.status === 'concluido').reduce((s, e) => s + Number(e.amount), 0);
  const totalCC = ccTransactionsInRange.reduce((s, t) => s + Number(t.amount), 0);
  const totalExpenses = totalExpensesNonCC + totalCC;
  const balance = totalIncome - totalExpenses;
  const savingsRate = totalIncome > 0 ? (balance / totalIncome) * 100 : 0;

  const pendingIncome = incomeInRange.filter(i => i.status !== 'concluido').reduce((s, i) => s + Number(i.amount), 0);
  const pendingExpenses = expensesInRange.filter(e => e.status !== 'concluido').reduce((s, e) => s + Number(e.amount), 0);

  // ── Período ANTERIOR (mesma duração, deslocado para trás) ────────────────
  const prevPeriod = useMemo(() => {
    if (!generated || monthsInRange.length === 0) return null;
    const len = monthsInRange.length;
    const [sy, sm] = startMonth.split('-').map(Number);
    const prevEnd = new Date(sy, sm - 2); // mês imediatamente antes do startMonth
    const prevStart = new Date(prevEnd.getFullYear(), prevEnd.getMonth() - (len - 1));
    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return { startMonth: fmt(prevStart), endMonth: fmt(prevEnd) };
  }, [generated, monthsInRange.length, startMonth]);

  const prevTotals = useMemo(() => {
    if (!prevPeriod) return { income: 0, expenses: 0, balance: 0 };
    const inRange = (m?: string) => !!m && m >= prevPeriod.startMonth && m <= prevPeriod.endMonth;
    const prevIncome = allIncome
      .filter(i => i.status === 'concluido' && inRange(i.date?.substring(0, 7)) && (accountId === '__all__' || i.account_id === accountId) && !isNeutralTransfer(i.notes))
      .reduce((s, i) => s + Number(i.amount), 0);
    const prevExpNonCC = allExpenses
      .filter(e => e.status === 'concluido' && inRange(e.date?.substring(0, 7)) && (accountId === '__all__' || e.account_id === accountId) && !isCCMirror(e.notes) && !isBillPayment(e.notes) && !isNeutralTransfer(e.notes))
      .reduce((s, e) => s + Number(e.amount), 0);
    const prevCC = allCCTransactions
      .filter(t => inRange(t.bill_month) && (!matchingCardIds || matchingCardIds.includes(t.credit_card_id)))
      .reduce((s, t) => s + Number(t.amount), 0);
    const prevExp = prevExpNonCC + prevCC;
    return { income: prevIncome, expenses: prevExp, balance: prevIncome - prevExp };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prevPeriod, allIncome, allExpenses, allCCTransactions, accountId, matchingCardIds]);

  /** Calcula delta percentual entre atual e anterior. Retorna null se prev=0. */
  const pctDelta = (current: number, prev: number): number | null => {
    if (prev === 0) return current === 0 ? 0 : null;
    return ((current - prev) / Math.abs(prev)) * 100;
  };
  const incomeDelta   = prevPeriod ? pctDelta(totalIncome, prevTotals.income) : null;
  const expenseDelta  = prevPeriod ? pctDelta(totalExpenses, prevTotals.expenses) : null;
  const balanceDelta  = prevPeriod ? pctDelta(balance, prevTotals.balance) : null;

  // Category breakdown: combine non-CC expenses + CC transactions by category
  const catBreakdown = categories
    .map(cat => {
      const fromExp = expensesInRange.filter(e => e.category_id === cat.id && e.status === 'concluido').reduce((s, e) => s + Number(e.amount), 0);
      const fromCC = ccTransactionsInRange.filter(t => t.category_id === cat.id).reduce((s, t) => s + Number(t.amount), 0);
      return {
        name: cat.name,
        icon: cat.icon,
        color: cat.color || '#64748b',
        value: fromExp + fromCC,
      };
    })
    .filter(c => c.value > 0)
    .sort((a, b) => b.value - a.value);

  const monthlyTrend = monthsInRange.map(m => {
    const inc = incomeInRange.filter(i => i.date?.startsWith(m) && i.status === 'concluido').reduce((s, i) => s + Number(i.amount), 0);
    const expReal = expensesInRange.filter(e => e.date?.startsWith(m) && e.status === 'concluido').reduce((s, e) => s + Number(e.amount), 0);
    const expCC = ccTransactionsInRange.filter(t => t.bill_month === m).reduce((s, t) => s + Number(t.amount), 0);
    const exp = expReal + expCC;
    const [y, mo] = m.split('-').map(Number);
    const shortNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    return {
      month: `${shortNames[mo - 1]}/${String(y).slice(2)}`,
      receitas: inc,
      despesas: exp,
      saldo: inc - exp,
    };
  });

  // Top 10 — combine biggest individual movements from both sources
  const topExpenses = [
    ...expensesInRange.filter(e => e.status === 'concluido').map(e => ({
      id: e.id,
      description: e.description,
      amount: Number(e.amount),
      date: e.date,
      category_id: e.category_id,
      isCC: false,
    })),
    ...ccTransactionsInRange.map(t => ({
      id: t.id,
      description: t.description,
      amount: Number(t.amount),
      date: t.date,
      category_id: t.category_id,
      isCC: true,
    })),
  ].sort((a, b) => b.amount - a.amount).slice(0, 10);

  // Transferência não é ganho nem gasto, mas muda o que ficou em cada conta.
  const transferFlows = buildTransferFlows(allIncome, allExpenses);
  const accountBreakdown = accounts
    .map(acc => {
      const accIncome = incomeInRange.filter(i => i.account_id === acc.id && i.status === 'concluido').reduce((s, i) => s + Number(i.amount), 0);
      const accExpense = expensesInRange.filter(e => e.account_id === acc.id && e.status === 'concluido').reduce((s, e) => s + Number(e.amount), 0);
      const accCardExpense = ccTransactionsInRange
        .filter((tx) => cardAccountId.get(tx.credit_card_id) === acc.id)
        .reduce((s, tx) => s + Number(tx.amount), 0);
      const transfer = monthsInRange.reduce((s, m) => s + netTransfer(transferFlows.get(flowKey(acc.id, m))), 0);
      return {
        id: acc.id,
        icon: acc.icon,
        name: acc.name,
        income: accIncome,
        expense: accExpense + accCardExpense,
        transfer,
        balance: accIncome - accExpense - accCardExpense + transfer,
      };
    })
    .filter(a => a.income > 0 || a.expense > 0 || a.transfer !== 0)
    .sort((a, b) => (b.income + b.expense) - (a.income + a.expense));

  // Best & worst month
  const bestMonth = monthlyTrend.reduce((best, m) => m.saldo > (best?.saldo ?? -Infinity) ? m : best, null as typeof monthlyTrend[0] | null);
  const worstMonth = monthlyTrend.reduce((worst, m) => m.saldo < (worst?.saldo ?? Infinity) ? m : worst, null as typeof monthlyTrend[0] | null);
  const avgIncome = monthlyTrend.length > 0 ? monthlyTrend.reduce((s, m) => s + m.receitas, 0) / monthlyTrend.length : 0;
  const avgExpense = monthlyTrend.length > 0 ? monthlyTrend.reduce((s, m) => s + m.despesas, 0) / monthlyTrend.length : 0;

  const periodLabel = startMonth === endMonth
    ? getMonthLabel(startMonth)
    : `${getMonthLabel(startMonth)} — ${getMonthLabel(endMonth)}`;

  const [exporting, setExporting] = useState(false);
  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const nameOf = <T extends { id: string; name: string }>(list: T[], id?: string | null) => list.find((x) => x.id === id)?.name ?? '';
      await downloadExcel({
        period: periodLabel,
        accountName: selectedAccount ? selectedAccount.name : 'Todas as contas',
        summary: { income: totalIncome, expenses: totalExpenses, balance, savingsRate },
        rows: [
          ...incomeInRange.map((i) => ({ date: i.date, type: 'Receita' as const, description: i.description || 'Receita', category: '', account: nameOf(accounts, i.account_id), payment: 'Conta', status: getStatusLabel(i.status), amount: Number(i.amount) })),
          ...expensesInRange.map((e) => ({ date: e.date, type: 'Despesa' as const, description: e.description || 'Despesa', category: nameOf(categories, e.category_id), account: nameOf(accounts, e.account_id), payment: 'Conta', status: getStatusLabel(e.status), amount: Number(e.amount) })),
          ...ccTransactionsInRange.map((t) => ({ date: t.date, type: 'Despesa' as const, description: t.description || 'Compra', category: nameOf(categories, t.category_id), account: '', payment: `Cartão ${nameOf(creditCards, t.credit_card_id)}`.trim(), status: t.paid ? 'Paga' : 'Em aberto', amount: Number(t.amount) })),
        ],
        categories: catBreakdown.map((c) => ({ name: c.name, value: c.value, budget: Number(categories.find((x) => x.name === c.name)?.monthly_budget) || 0 })),
        accounts: accountBreakdown,
        months: monthlyTrend.map((m) => ({ month: m.month, income: m.receitas, expenses: m.despesas })),
      }, `relatorio_${startMonth}${startMonth !== endMonth ? `_a_${endMonth}` : ''}.xlsx`);
      toast.success('Planilha pronta');
    } catch (e) {
      console.error('Exportar Excel:', e);
      toast.error('Não consegui gerar a planilha. Tente de novo.');
    } finally { setExporting(false); }
  };

  const handleExportPDF = async () => {
    // Carrega jsPDF sob demanda — tira ~180KB do bundle de quem nunca exporta.
    const { default: jsPDF } = await import('jspdf');
    await import('jspdf-autotable');
    const doc: jsPDFType = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    let y = 20;

    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text('Relatorio Financeiro', pageWidth / 2, y, { align: 'center' });
    y += 8;
    doc.setFontSize(11);
    doc.setFont('helvetica', 'normal');
    doc.text(periodLabel.normalize('NFD').replace(/[\\u0300-\\u036f]/g, ''), pageWidth / 2, y, { align: 'center' });
    y += 14;

    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.text('Resumo', 14, y);
    y += 8;
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');

    const fmtBRL = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;

    const summaryData = [
      ['Receitas', fmtBRL(totalIncome)],
      ['Despesas', fmtBRL(totalExpenses)],
      ['Saldo', fmtBRL(balance)],
      ['Taxa de Economia', `${savingsRate.toFixed(1)}%`],
    ];

    (doc as unknown as { autoTable: (opts: Record<string, unknown>) => void }).autoTable({
      startY: y,
      head: [['Item', 'Valor']],
      body: summaryData,
      theme: 'grid',
      headStyles: { fillColor: [59, 130, 246] },
      margin: { left: 14, right: 14 },
    });

    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;

    if (catBreakdown.length > 0) {
      doc.setFontSize(13);
      doc.setFont('helvetica', 'bold');
      doc.text('Despesas por Categoria', 14, y);
      y += 8;

      const catData = catBreakdown.map(c => [
        `${c.icon} ${c.name}`.normalize('NFD').replace(/[\\u0300-\\u036f]/g, ''),
        fmtBRL(c.value),
        totalExpenses > 0 ? `${((c.value / totalExpenses) * 100).toFixed(1)}%` : '0%',
      ]);

      (doc as unknown as { autoTable: (opts: Record<string, unknown>) => void }).autoTable({
        startY: y,
        head: [['Categoria', 'Valor', '% Total']],
        body: catData,
        theme: 'grid',
        headStyles: { fillColor: [59, 130, 246] },
        margin: { left: 14, right: 14 },
      });

      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
    }

    if (topExpenses.length > 0) {
      if (y > 240) { doc.addPage(); y = 20; }
      doc.setFontSize(13);
      doc.setFont('helvetica', 'bold');
      doc.text('Top 10 Maiores Despesas', 14, y);
      y += 8;

      const topData = topExpenses.map((e, i) => {
        const cat = categories.find(c => c.id === e.category_id);
        return [
          String(i + 1),
          (e.description || 'Despesa').normalize('NFD').replace(/[\\u0300-\\u036f]/g, ''),
          cat ? cat.name.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '') : '-',
          e.date,
          fmtBRL(Number(e.amount)),
        ];
      });

      (doc as unknown as { autoTable: (opts: Record<string, unknown>) => void }).autoTable({
        startY: y,
        head: [['#', 'Descricao', 'Categoria', 'Data', 'Valor']],
        body: topData,
        theme: 'grid',
        headStyles: { fillColor: [59, 130, 246] },
        margin: { left: 14, right: 14 },
        columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 60 } },
      });

      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
    }

    if (accountBreakdown.length > 0) {
      if (y > 240) { doc.addPage(); y = 20; }
      doc.setFontSize(13);
      doc.setFont('helvetica', 'bold');
      doc.text('Resumo por Conta', 14, y);
      y += 8;

      const accData = accountBreakdown.map(a => [
        `${a.icon} ${a.name}`.normalize('NFD').replace(/[\\u0300-\\u036f]/g, ''),
        fmtBRL(a.income),
        fmtBRL(a.expense),
        fmtBRL(a.balance),
      ]);

      (doc as unknown as { autoTable: (opts: Record<string, unknown>) => void }).autoTable({
        startY: y,
        head: [['Conta', 'Receitas', 'Despesas', 'Saldo']],
        body: accData,
        theme: 'grid',
        headStyles: { fillColor: [59, 130, 246] },
        margin: { left: 14, right: 14 },
      });
    }

    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.text(`FinancasPro - Pagina ${i}/${pageCount}`, pageWidth / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' });
    }

    const fileName = `relatorio_${startMonth}${startMonth !== endMonth ? `_a_${endMonth}` : ''}.pdf`;
    doc.save(fileName);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* â"€â"€â"€ Hero Header â"€â"€â"€ */}
      <div>

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-5">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold sm:text-[28px]">Relatório Financeiro</h1>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1.5 flex items-center gap-2 flex-wrap">
                Resumo detalhado e exportável em Excel e PDF
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* â"€â"€â"€ Period Selector Card â"€â"€â"€ */}
      <div className="rounded-2xl border border-border/60 bg-card/70 p-4 sm:p-6">
        <div className="flex items-center gap-2.5 mb-4">
          <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center border border-primary/15">
            <Calendar className="w-4 h-4 text-primary" />
          </div>
          <div>
            <h3 className="text-sm font-semibold leading-tight">Selecionar Período</h3>
            <p className="text-xs text-muted-foreground mt-0.5">Use um atalho ou escolha os meses manualmente</p>
          </div>
        </div>

        {/* Quick presets */}
        <div className="flex flex-wrap gap-2 mb-4">
          {getQuickPresets().map((preset) => {
            const isActive = startMonth === preset.start && endMonth === preset.end;
            return (
              <button
                key={preset.label}
                onClick={() => {
                  setStartMonth(preset.start);
                  setEndMonth(preset.end);
                  setGenerated(true);
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border',
                  isActive
                    ? 'bg-primary text-primary-foreground border-primary '
                    : 'bg-card hover:bg-muted/60 border-border/60 hover:border-primary/40 text-foreground/80'
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto_auto]">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-muted-foreground">Mês Inicial</Label>
            <Select value={startMonth} onValueChange={setStartMonth}>
              <SelectTrigger className="h-10 rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent>
                {monthOptions.map(o => (
                  <SelectItem key={o.value} value={o.value} className="first-letter:uppercase">{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-muted-foreground">Mês Final</Label>
            <Select value={endMonth} onValueChange={setEndMonth}>
              <SelectTrigger className="h-10 rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent>
                {monthOptions.filter(o => o.value >= startMonth).map(o => (
                  <SelectItem key={o.value} value={o.value} className="first-letter:uppercase">{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-muted-foreground">Conta</Label>
            <Select value={accountId} onValueChange={(value) => { setAccountId(value); setGenerated(false); }}>
              <SelectTrigger className="h-10 rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Todas as contas</SelectItem>
                {accounts.filter((account) => !account.archived).map((account) => (
                  <SelectItem key={account.id} value={account.id}>{account.icon} {account.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => setGenerated(true)} className="h-10 rounded-xl gap-2 bg-primary hover:bg-primary/90">
            <Sparkles className="w-4 h-4" />
            Gerar Relatório
          </Button>
          {generated && (
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={handleExportExcel} disabled={exporting} variant="outline" className="h-10 rounded-xl"><FileSpreadsheet /> Excel</Button>
              <Button onClick={handleExportPDF} variant="outline" className="h-10 rounded-xl"><Download /> PDF</Button>
            </div>
          )}
        </div>
      </div>

      {/* â"€â"€â"€ Empty State â"€â"€â"€ */}
      {!generated && (
        <div className="rounded-2xl border border-dashed border-border/50 bg-muted/10 py-20 px-6 text-center">
          <div className="w-20 h-20 rounded-2xl bg-info/10 flex items-center justify-center mx-auto mb-4 border border-info/15">
            <BarChart3 className="w-10 h-10 text-info/50" />
          </div>
          <p className="font-semibold text-lg mb-1">Pronto para gerar seu relatório</p>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto">Escolha o período acima e clique em <span className="font-semibold text-foreground">Gerar Relatório</span> para visualizar análises completas</p>
        </div>
      )}

      {/* â"€â"€â"€ Report Body â"€â"€â"€ */}
      {generated && (
        <div ref={reportRef} className="space-y-6 animate-fade-in">
          {/* Period Banner */}
          <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="relative z-10 flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-primary/15 flex items-center justify-center border border-primary/25">
                  <FileText className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted-foreground">Período analisado</p>
                  <p className="text-base sm:text-lg font-semibold first-letter:uppercase">{periodLabel}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-card/70 border border-border/60 text-xs font-semibold">
                  <Calendar className="w-3 h-3" /> {monthsInRange.length} {monthsInRange.length === 1 ? 'mês' : 'meses'}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-card/70 border border-border/60 text-xs font-semibold">
                  <Wallet className="w-3 h-3" /> {selectedAccount ? selectedAccount.name : 'Todas as contas'}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-income/10 border border-income/20 text-income text-xs font-semibold">
                  <TrendingUp className="w-3 h-3" /> {incomeInRange.length} receitas
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-expense/10 border border-expense/20 text-expense text-xs font-semibold">
                  <TrendingDown className="w-3 h-3" /> {expensesInRange.length + ccTransactionsInRange.length} despesas
                </span>
              </div>
            </div>
          </div>

          {/* Summary KPIs */}
          <div className="grid grid-cols-1 gap-3 min-[390px]:grid-cols-2 lg:grid-cols-4 sm:gap-4">
            <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-4 sm:p-5">
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-3">
                  <div className="w-9 h-9 rounded-xl bg-income/10 flex items-center justify-center text-income">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {incomeDelta !== null && (
                      <span className={cn(
                        'inline-flex items-center gap-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded-md',
                        incomeDelta >= 0 ? 'bg-income/15 text-income' : 'bg-expense/15 text-expense',
                      )}>
                        {incomeDelta >= 0 ? <ArrowUpRight className="w-2.5 h-2.5" /> : <ArrowDownRight className="w-2.5 h-2.5" />}
                        {Math.abs(incomeDelta).toFixed(0)}%
                      </span>
                    )}
                    <span className="text-[11px] font-semibold text-muted-foreground">Receitas</span>
                  </div>
                </div>
                <p className="text-lg sm:text-xl font-semibold currency tabular-nums whitespace-nowrap truncate">{fmt(totalIncome)}</p>
                <p className="text-[11px] text-muted-foreground mt-1.5 line-clamp-1">
                  {pendingIncome > 0 ? `+ ${fmt(pendingIncome)} pendente` : (prevPeriod ? `Anterior: ${fmt(prevTotals.income)}` : 'No período selecionado')}
                </p>
              </div>
            </div>

            <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-4 sm:p-5">
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-3">
                  <div className="w-9 h-9 rounded-xl bg-expense/10 flex items-center justify-center text-expense">
                    <TrendingDown className="w-4 h-4" />
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {expenseDelta !== null && (
                      <span className={cn(
                        'inline-flex items-center gap-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded-md',
                        expenseDelta <= 0 ? 'bg-income/15 text-income' : 'bg-expense/15 text-expense',
                      )}>
                        {expenseDelta >= 0 ? <ArrowUpRight className="w-2.5 h-2.5" /> : <ArrowDownRight className="w-2.5 h-2.5" />}
                        {Math.abs(expenseDelta).toFixed(0)}%
                      </span>
                    )}
                    <span className="text-[11px] font-semibold text-muted-foreground">Despesas</span>
                  </div>
                </div>
                <p className="text-lg sm:text-xl font-semibold currency tabular-nums whitespace-nowrap truncate">{fmt(totalExpenses)}</p>
                <p className="text-[11px] text-muted-foreground mt-1.5 line-clamp-1">
                  {pendingExpenses > 0 ? `+ ${fmt(pendingExpenses)} pendente` : (prevPeriod ? `Anterior: ${fmt(prevTotals.expenses)}` : 'No período selecionado')}
                </p>
              </div>
            </div>

            <div className={cn(
              'relative overflow-hidden rounded-2xl border bg-card/70 p-4 sm:p-5 ',
              'border-border',
            )}>
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-3">
                  <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center', balance >= 0 ? 'bg-info/10 text-info' : 'bg-expense/10 text-expense')}>
                    <Wallet className="w-4 h-4" />
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {balanceDelta !== null && (
                      <span className={cn(
                        'inline-flex items-center gap-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded-md',
                        balanceDelta >= 0 ? 'bg-income/15 text-income' : 'bg-expense/15 text-expense',
                      )}>
                        {balanceDelta >= 0 ? <ArrowUpRight className="w-2.5 h-2.5" /> : <ArrowDownRight className="w-2.5 h-2.5" />}
                        {Math.abs(balanceDelta).toFixed(0)}%
                      </span>
                    )}
                    <span className="text-[11px] font-semibold text-muted-foreground">Saldo</span>
                  </div>
                </div>
                <p className={cn('text-lg sm:text-xl font-semibold currency tabular-nums whitespace-nowrap truncate', balance < 0 && 'text-expense')}>{fmt(balance)}</p>
                <p className="text-[11px] text-muted-foreground mt-1.5">{balance >= 0 ? 'Período positivo' : 'Período negativo'}</p>
              </div>
            </div>

            <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-4 sm:p-5">
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-3">
                  <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                    <PiggyBank className="w-4 h-4" />
                  </div>
                  <span className="text-[11px] font-semibold text-muted-foreground">Economia</span>
                </div>
                <p className={cn('text-lg sm:text-xl font-semibold tabular-nums', savingsRate >= 0 ? 'text-income' : 'text-expense')}>{savingsRate.toFixed(1)}%</p>
                <p className="text-[11px] text-muted-foreground mt-1.5">{savingsRate >= 20 ? 'Acima dos 20% recomendados' : savingsRate >= 10 ? 'No caminho dos 20%' : 'Abaixo dos 20% recomendados'}</p>
              </div>
            </div>
          </div>

          {/* Period Stats (only when range > 1 month) */}
          {monthsInRange.length > 1 && (
            <div className="grid grid-cols-1 gap-3 min-[390px]:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-border/60 bg-card/50 p-3.5">
                <div className="flex items-center gap-1.5 text-muted-foreground mb-1">
                  <ArrowUpRight className="w-3 h-3 text-income" />
                  <p className="text-[11px] font-semibold">Receita média/mês</p>
                </div>
                <p className="text-base font-semibold currency text-income tabular-nums whitespace-nowrap truncate">{fmt(avgIncome)}</p>
              </div>
              <div className="rounded-2xl border border-border/60 bg-card/50 p-3.5">
                <div className="flex items-center gap-1.5 text-muted-foreground mb-1">
                  <ArrowDownRight className="w-3 h-3 text-expense" />
                  <p className="text-[11px] font-semibold">Despesa média/mês</p>
                </div>
                <p className="text-base font-semibold currency text-expense tabular-nums whitespace-nowrap truncate">{fmt(avgExpense)}</p>
              </div>
              {bestMonth && (
                <div className="rounded-2xl border border-border bg-card p-3.5">
                  <div className="flex items-center gap-1.5 text-income mb-1">
                    <Award className="w-3 h-3" />
                    <p className="text-[11px] font-semibold">Melhor mês</p>
                  </div>
                  <p className="text-sm font-semibold first-letter:uppercase">{bestMonth.month}</p>
                  <p className="text-[11px] currency font-semibold text-income tabular-nums">{fmt(bestMonth.saldo)}</p>
                </div>
              )}
              {worstMonth && bestMonth && worstMonth.month !== bestMonth.month && (
                <div className="rounded-2xl border border-border bg-card p-3.5">
                  <div className="flex items-center gap-1.5 text-expense mb-1">
                    <Flame className="w-3 h-3" />
                    <p className="text-[11px] font-semibold">Pior mês</p>
                  </div>
                  <p className="text-sm font-semibold first-letter:uppercase">{worstMonth.month}</p>
                  <p className="text-[11px] currency font-semibold text-expense tabular-nums">{fmt(worstMonth.saldo)}</p>
                </div>
              )}
            </div>
          )}

          {/* Charts: Categoria Pie + Evolução */}
          <div className="grid lg:grid-cols-2 gap-6">
            {/* Categoria */}
            <div className="rounded-2xl border border-border/60 bg-card/70 p-5 sm:p-6">
              <div className="flex items-center gap-2.5 mb-5">
                <div className="w-8 h-8 rounded-xl bg-expense/10 flex items-center justify-center border border-expense/15">
                  <Target className="w-4 h-4 text-expense" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold leading-tight">Por Categoria</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Onde seu dinheiro foi</p>
                </div>
              </div>
              {catBreakdown.length > 0 ? (
                <div className="flex flex-col sm:flex-row items-center gap-5">
                  <div className="relative w-44 h-44 shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie isAnimationActive={chartAnimates()} data={catBreakdown} dataKey="value" cx="50%" cy="50%" innerRadius={48} outerRadius={75} paddingAngle={2} strokeWidth={0}>
                          {catBreakdown.map((c) => <Cell key={c.name} fill={c.color} />)}
                        </Pie>
                        <Tooltip content={<ChartTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <p className="text-[11px] font-semibold text-muted-foreground">Total</p>
                      <p className="text-sm font-semibold currency tabular-nums whitespace-nowrap">{fmt(totalExpenses)}</p>
                    </div>
                  </div>
                  <div className="flex-1 w-full space-y-2">
                    {catBreakdown.slice(0, 6).map((cat) => {
                      const pct = totalExpenses > 0 ? (cat.value / totalExpenses) * 100 : 0;
                      return (
                        <div key={cat.name}>
                          <div className="flex items-center justify-between mb-1 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                              <span className="truncate text-muted-foreground">{cat.icon} {cat.name}</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[11px] text-muted-foreground font-semibold w-7 text-right tabular-nums">{pct.toFixed(0)}%</span>
                              <span className="font-semibold currency tabular-nums whitespace-nowrap">{fmt(cat.value)}</span>
                            </div>
                          </div>
                          <div className="h-1 bg-muted rounded-full overflow-hidden">
                            <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, backgroundColor: cat.color }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center py-8 text-muted-foreground">
                  <Target className="w-10 h-10 opacity-30 mb-2" />
                  <p className="text-sm">Nenhuma despesa categorizada no período</p>
                </div>
              )}
            </div>

            {/* Evolução / Single Month Visualization */}
            <div className="rounded-2xl border border-border/60 bg-card/70 p-5 sm:p-6">
              <div className="flex items-center gap-2.5 mb-5">
                <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center border border-primary/15">
                  <BarChart3 className="w-4 h-4 text-primary" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold leading-tight">{monthsInRange.length > 1 ? 'Evolução Mensal' : 'Receitas vs Despesas'}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {monthsInRange.length > 1 ? `${monthsInRange.length} meses` : 'Comparativo do mês'}
                  </p>
                </div>
              </div>
              <CashflowBars
                data={monthlyTrend.map((m) => ({ key: m.month, label: m.month, income: m.receitas, expenses: m.despesas }))}
                maskCurrency={maskCurrency}
                height={220}
              />
            </div>
          </div>

          {/* Top 10 Expenses */}
          {topExpenses.length > 0 && (
            <div className="rounded-2xl border border-border/60 bg-card/70 p-5 sm:p-6">
              <div className="flex items-center justify-between mb-5 gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-expense/10 flex items-center justify-center border border-expense/15">
                    <Flame className="w-4 h-4 text-expense" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold leading-tight">Top 10 Maiores Despesas</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">Os maiores gastos do período</p>
                  </div>
                </div>
                <span className="text-xs text-muted-foreground font-semibold">
                  {((topExpenses.reduce((s, e) => s + Number(e.amount), 0) / Math.max(totalExpenses, 1)) * 100).toFixed(0)}% do total
                </span>
              </div>
              <div className="space-y-2.5">
                {topExpenses.map((e, i) => {
                  const cat = categories.find(c => c.id === e.category_id);
                  const pct = totalExpenses > 0 ? (Number(e.amount) / totalExpenses) * 100 : 0;
                  const maxValue = Number(topExpenses[0].amount);
                  const widthPct = maxValue > 0 ? (Number(e.amount) / maxValue) * 100 : 0;
                  return (
                    <div key={e.id} className="group relative">
                      <div className="flex items-center gap-3 mb-1">
                        <div className={cn(
                          'w-7 h-7 rounded-lg flex items-center justify-center text-xs font-semibold shrink-0',
                          i === 0 ? 'bg-foreground text-background' :
                          
                          
                          'bg-muted text-muted-foreground border border-border/60',
                        )}>
                          #{i + 1}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <p className="text-sm font-semibold truncate">{e.description || 'Despesa'}</p>
                              {e.isCC && (
                                <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-info/10 text-info border border-info/20 font-semibold shrink-0">Cartão</span>
                              )}
                            </div>
                            <span className="text-sm font-semibold tabular-nums whitespace-nowrap shrink-0">{fmt(Number(e.amount))}</span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            {cat && <span className="text-[11px] text-muted-foreground font-medium">{cat.icon} {cat.name}</span>}
                            <span className="text-[11px] text-muted-foreground">· {formatDate(e.date)}</span>
                            <span className="text-xs text-muted-foreground ml-auto sm:ml-0">{pct.toFixed(1)}% do total</span>
                          </div>
                        </div>
                      </div>
                      <div className="h-1 bg-muted/60 rounded-full overflow-hidden ml-10">
                        <div className="h-full bg-chart-expense rounded-full transition-all duration-700" style={{ width: `${widthPct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Account Breakdown */}
          {accountBreakdown.length > 0 && (
            <div className="rounded-2xl border border-border/60 bg-card/70 p-5 sm:p-6">
              <div className="flex items-center gap-2.5 mb-5">
                <div className="w-8 h-8 rounded-xl bg-info/10 flex items-center justify-center border border-info/15">
                  <Wallet className="w-4 h-4 text-info" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold leading-tight">Resumo por Conta</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Movimentação em cada conta</p>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {accountBreakdown.map(acc => (
                  <div key={acc.id} className="rounded-2xl border border-border/60 bg-card/50 p-4 hover:bg-card/70 transition-colors">
                    <div className="flex items-center gap-2.5 mb-3 pb-3 border-b border-border/40">
                      <span className="text-2xl">{acc.icon}</span>
                      <p className="text-sm font-semibold truncate">{acc.name}</p>
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <ArrowUpRight className="w-3 h-3 text-income" /> Entradas
                        </span>
                        <span className="text-xs font-semibold text-income currency tabular-nums whitespace-nowrap">{fmt(acc.income)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <ArrowDownRight className="w-3 h-3 text-expense" /> Saídas
                        </span>
                        <span className="text-xs font-semibold text-expense currency tabular-nums whitespace-nowrap">{fmt(acc.expense)}</span>
                      </div>
                      {acc.transfer !== 0 && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">Transferências</span>
                          <span className="text-xs font-semibold tabular-nums whitespace-nowrap">{acc.transfer > 0 ? '+ ' : '− '}{fmt(Math.abs(acc.transfer))}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40">
                        <span className="text-xs font-semibold text-muted-foreground">Saldo</span>
                        <span className={cn('text-sm font-semibold currency tabular-nums whitespace-nowrap', acc.balance >= 0 ? 'text-income' : 'text-expense')}>{fmt(acc.balance)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Insights Final */}
          <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="relative z-10">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center border border-primary/20">
                  <Sparkles className="w-4 h-4 text-primary" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold leading-tight">Insights do Período</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Conclusões automáticas dos seus dados</p>
                </div>
              </div>
              <div className="space-y-2.5">
                {balance >= 0 ? (
                  <div className="flex items-start gap-3 p-3 rounded-xl bg-income/[0.06] border border-income/20">
                    <div className="w-7 h-7 rounded-lg bg-income/15 flex items-center justify-center shrink-0 text-income">
                      <Award className="w-4 h-4" />
                    </div>
                    <p className="text-sm leading-relaxed">
                      Você economizou <span className="font-semibold currency text-income">{fmt(balance)}</span> no período <span className="text-muted-foreground">({savingsRate.toFixed(1)}% da renda)</span>.
                    </p>
                  </div>
                ) : (
                  <div className="flex items-start gap-3 p-3 rounded-xl bg-expense/[0.06] border border-expense/20">
                    <div className="w-7 h-7 rounded-lg bg-expense/15 flex items-center justify-center shrink-0 text-expense">
                      <Flame className="w-4 h-4" />
                    </div>
                    <p className="text-sm leading-relaxed">
                      Gastou <span className="font-semibold currency text-expense">{fmt(Math.abs(balance))}</span> a mais do que ganhou no período.
                    </p>
                  </div>
                )}
                {catBreakdown[0] && (
                  <div className="flex items-start gap-3 p-3 rounded-xl bg-muted/30 border border-border/50">
                    <div className="w-7 h-7 rounded-lg bg-muted flex items-center justify-center shrink-0">
                      <Target className="w-4 h-4 text-muted-foreground" />
                    </div>
                    <p className="text-sm leading-relaxed">
                      Maior categoria: <span className="font-semibold">{catBreakdown[0].icon} {catBreakdown[0].name}</span> com <span className="currency font-semibold">{fmt(catBreakdown[0].value)}</span> <span className="text-muted-foreground">({totalExpenses > 0 ? ((catBreakdown[0].value / totalExpenses) * 100).toFixed(0) : 0}% das despesas)</span>.
                    </p>
                  </div>
                )}
                {topExpenses[0] && (
                  <div className="flex items-start gap-3 p-3 rounded-xl bg-muted/30 border border-border/50">
                    <div className="w-7 h-7 rounded-lg bg-muted flex items-center justify-center shrink-0">
                      <Flame className="w-4 h-4 text-muted-foreground" />
                    </div>
                    <p className="text-sm leading-relaxed">
                      Maior gasto individual: <span className="font-semibold">"{topExpenses[0].description || 'Despesa'}"</span> de <span className="currency font-semibold text-expense">{fmt(Number(topExpenses[0].amount))}</span>.
                    </p>
                  </div>
                )}
                {monthsInRange.length > 1 && bestMonth && (
                  <div className="flex items-start gap-3 p-3 rounded-xl bg-info/[0.06] border border-info/20">
                    <div className="w-7 h-7 rounded-lg bg-info/15 flex items-center justify-center shrink-0 text-info">
                      <BarChart3 className="w-4 h-4" />
                    </div>
                    <p className="text-sm leading-relaxed">
                      Melhor performance em <span className="font-semibold first-letter:uppercase">{bestMonth.month}</span>, com saldo de <span className="currency font-semibold text-income">{fmt(bestMonth.saldo)}</span>.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


