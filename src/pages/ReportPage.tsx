import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronDown, ChevronRight, Download, FileSpreadsheet, FileText, Info, Loader2, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import CashflowBars from '@/components/dashboard/CashflowBars';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/chart-kit';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAccumulatedBalance } from '@/hooks/useAccumulatedBalance';
import { useCreditCards, useCreditCardTransactions } from '@/hooks/useCreditCards';
import { useAccounts, useCategories, useExpenses, useIncome } from '@/hooks/useFinanceData';
import { useInvestments } from '@/hooks/useInvestments';
import { downloadExcel } from '@/lib/exportExcel';
import { buildPdf } from '@/lib/exportPdf';
import { formatCurrency, formatDate, getMonthLabel, getStatusLabel } from '@/lib/format';
import { addMonths, buildConclusions, buildReport, monthRange, previousLabel, type Conclusion, type ReportCardRow, type ReportRow } from '@/lib/report';
import { cn } from '@/lib/utils';

const pad = (n: number) => String(n).padStart(2, '0');
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const shortMonth = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
const monthYear = (m: string) => `${shortMonth(m)}/${m.slice(2, 4)}`;
const TONE: Record<Conclusion['tone'], { icon: typeof Info; className: string }> = {
  bad: { icon: AlertTriangle, className: 'text-expense' }, warn: { icon: AlertTriangle, className: 'text-warning' },
  good: { icon: TrendingUp, className: 'text-income' }, info: { icon: Info, className: 'text-muted-foreground' },
};
const FIRST_POINTS = 4; const FIRST_CATS = 7; const FIRST_TOP = 5; const FIRST_ENTRIES = 8;

export default function ReportPage() {
  const { maskCurrency } = useSensitiveData();
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const round = (v: number) => maskCurrency(Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));
  const today = localToday(); const current = today.slice(0, 7);
  const [range, setRange] = useState({ start: current, end: current });
  const [preset, setPreset] = useState<string | null>('Este mês');
  const custom = preset === null;
  const [accountId, setAccountId] = useState('__all__');
  const [more, setMore] = useState({ points: false, cats: false, top: false });
  const [open, setOpen] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const incomeQ = useIncome(); const expensesQ = useExpenses(); const cardQ = useCreditCardTransactions();
  const catQ = useCategories(); const accQ = useAccounts(); const cardsQ = useCreditCards();
  const { data: investments = [] } = useInvestments();
  const { data: balance } = useAccumulatedBalance(current);
  const queries = [incomeQ, expensesQ, cardQ, catQ, accQ, cardsQ];
  const loading = queries.some((q) => q.isLoading); const failed = queries.some((q) => q.error && !q.data);
  const accounts = accQ.data ?? [];

  const report = useMemo(() => buildReport({
    income: (incomeQ.data ?? []) as ReportRow[], expenses: (expensesQ.data ?? []) as ReportRow[], cardTxns: (cardQ.data ?? []) as ReportCardRow[],
    categories: catQ.data ?? [], accounts: accQ.data ?? [], cards: cardsQ.data ?? [],
    ...range, accountId: accountId === '__all__' ? null : accountId, today,
  }), [incomeQ.data, expensesQ.data, cardQ.data, catQ.data, accQ.data, cardsQ.data, range, accountId, today]);

  // Saldo e investimentos são de hoje e do todo: só entram quando o período chega até hoje, sem filtro de conta.
  const whole = accountId === '__all__' && report.partial;
  const pointsWith = (money: (v: number) => string) => buildConclusions(report, {
    balance: whole ? balance?.total ?? null : null,
    invested: investments.reduce((s, i) => s + Number(i.total_invested), 0), investedNow: investments.reduce((s, i) => s + Number(i.current_value), 0),
  }, money);
  const points = pointsWith(fmt);

  const presets = [
    { label: 'Este mês', start: current, end: current },
    { label: 'Mês passado', start: addMonths(current, -1), end: addMonths(current, -1) },
    { label: '3 meses', start: addMonths(current, -2), end: current },
    { label: '6 meses', start: addMonths(current, -5), end: current },
    ...(Number(current.slice(5)) > 1 ? [{ label: 'Este ano', start: `${current.slice(0, 4)}-01`, end: current }] : []),
    { label: '12 meses', start: addMonths(current, -11), end: current },
  ];
  const firstMonth = useMemo(() => {
    const dates = [...(incomeQ.data ?? []), ...(expensesQ.data ?? [])].map((r) => r.date?.slice(0, 7)).filter((m): m is string => !!m && m >= '2000-01').sort();
    const floor = addMonths(current, -11);
    return dates[0] && dates[0] < floor ? dates[0] : floor;
  }, [incomeQ.data, expensesQ.data, current]);
  const options = monthRange(firstMonth, current).reverse();
  const pick = (r: { start: string; end: string }) => { setRange(r); setOpen(null); setMore({ points: false, cats: false, top: false }); };

  const period = range.start === range.end ? getMonthLabel(range.start) : `${range.start.slice(0, 4) === range.end.slice(0, 4) ? getMonthLabel(range.start).split(' ')[0] : getMonthLabel(range.start)} a ${getMonthLabel(range.end).toLowerCase()}`;
  const accountName = accounts.find((a) => a.id === accountId)?.name ?? 'Todas as contas';
  const fileName = `relatorio_${range.start}${range.start !== range.end ? `_a_${range.end}` : ''}`;
  const before = previousLabel(report);
  const empty = report.entries.length === 0;
  const catName = (id: string | null) => report.categories.find((c) => c.id === id)?.name ?? 'Sem categoria';
  const many = report.months.length > 1;
  // O mês em andamento ainda vai mudar: não disputa melhor nem pior.
  const closed = report.byMonth.filter((m) => m.month < current);
  const best = closed.length > 1 ? closed.reduce((a, b) => (b.left > a.left ? b : a)).month : null;
  const worst = closed.length > 1 ? closed.reduce((a, b) => (b.left < a.left ? b : a)).month : null;

  const exportAs = async (kind: 'excel' | 'pdf') => {
    setExporting(true);
    try {
      if (kind === 'pdf') (await buildPdf(report, { period, accountName, conclusions: pointsWith(formatCurrency), monthLabel: getMonthLabel })).save(`${fileName}.pdf`);
      else await downloadExcel({
        period, accountName, summary: { income: report.income, expenses: report.expenses, balance: report.left, savingsRate: report.rate ?? 0 },
        rows: report.entries.map((e) => ({
          date: e.date, type: e.kind === 'income' ? 'Receita' as const : 'Despesa' as const, description: e.description, category: e.kind === 'income' ? '' : catQ.data?.find((c) => c.id === e.categoryId)?.name ?? 'Sem categoria',
          account: accounts.find((a) => a.id === e.accountId)?.name ?? '', payment: e.cardId ? `Cartão ${cardsQ.data?.find((c) => c.id === e.cardId)?.name ?? ''}`.trim() : 'Conta',
          status: e.cardId ? (e.status === 'paga' ? 'Paga' : 'Em aberto') : getStatusLabel(e.status), amount: e.amount,
        })),
        categories: report.categories.map((c) => ({ name: c.name, value: c.value, budget: c.monthlyBudget })), accounts: report.accounts,
        months: report.byMonth.map((m) => ({ month: monthYear(m.month), income: m.income, expenses: m.expenses })),
      }, `${fileName}.xlsx`);
      toast.success(kind === 'pdf' ? 'PDF pronto' : 'Planilha pronta');
    } catch (e) {
      console.error('Exportar relatório:', e);
      toast.error('Não consegui gerar o arquivo. Tente de novo.');
    } finally { setExporting(false); }
  };

  const chip = (on: boolean) => cn('h-10 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors', on ? 'border-foreground bg-foreground text-background' : 'border-border text-muted-foreground hover:text-foreground');
  const delta = (c: { pct: number | null }, upIsGood: boolean) => c.pct === null || Math.abs(c.pct) < 0.5 ? null
    : <span className={cn('whitespace-nowrap text-xs font-medium', (c.pct > 0) === upIsGood ? 'text-income' : 'text-expense')}>{Math.abs(c.pct).toFixed(0)}% a {c.pct > 0 ? 'mais' : 'menos'}</span>;

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold sm:text-[28px]">Relatório</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Para onde foi teu dinheiro</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="h-10 shrink-0 rounded-xl" disabled={exporting || loading || empty}>{exporting ? <Loader2 className="animate-spin" /> : <Download />} Exportar</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem className="h-10 gap-2" onSelect={() => exportAs('excel')}><FileSpreadsheet className="h-4 w-4" /> Excel</DropdownMenuItem>
            <DropdownMenuItem className="h-10 gap-2" onSelect={() => exportAs('pdf')}><FileText className="h-4 w-4" /> PDF</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:px-0" role="group" aria-label="Período">
          {presets.map((p) => <button key={p.label} type="button" aria-pressed={preset === p.label} className={chip(preset === p.label)} onClick={() => { setPreset(p.label); pick(p); }}>{p.label}</button>)}
          <button type="button" aria-pressed={custom} className={chip(custom)} onClick={() => setPreset(null)}>Escolher</button>
        </div>
        <Select value={accountId} onValueChange={(v) => { setAccountId(v); setOpen(null); }}>
          <SelectTrigger className="h-10 rounded-xl lg:w-52" aria-label="Conta"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">Todas as contas</SelectItem>
            {accounts.filter((a) => !a.archived).map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {custom && (
        <div className="grid grid-cols-2 gap-2 sm:max-w-md">
          {(['start', 'end'] as const).map((k) => (
            <label key={k} className="text-xs text-muted-foreground">{k === 'start' ? 'De' : 'Até'}
              <Select value={range[k]} onValueChange={(v) => pick(k === 'start' ? { start: v, end: v > range.end ? v : range.end } : { start: v < range.start ? v : range.start, end: v })}>
                <SelectTrigger className="mt-1 h-11 rounded-xl text-sm text-foreground" aria-label={k === 'start' ? 'Mês inicial' : 'Mês final'}><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-72">{options.map((m) => <SelectItem key={m} value={m}>{getMonthLabel(m)}</SelectItem>)}</SelectContent>
              </Select>
            </label>
          ))}
        </div>
      )}

      {failed ? <Panel><p className="py-6 text-center text-sm text-muted-foreground">Não consegui carregar o relatório. Recarregue a página.</p></Panel>
        : loading ? <div className="h-80 animate-pulse rounded-2xl bg-muted/50" />
        : empty ? <Panel><p className="py-10 text-center text-sm text-muted-foreground">Nada lançado em {period.toLowerCase()}{accountId !== '__all__' && `, na conta ${accountName}`}.</p></Panel> : (
        <>
          <section className="grid rounded-2xl border border-border bg-card lg:grid-cols-[4fr_8fr]">
            <div className="flex flex-col justify-between gap-5 p-4 sm:p-5">
              <div>
                <p className="text-sm text-muted-foreground">{report.left < 0 ? 'Faltou' : 'Sobrou'} {range.start === range.end ? 'em' : 'de'} {period.toLowerCase()}</p>
                <p className={cn('display-number mt-1.5 text-[38px] font-medium sm:text-[44px]', report.left < 0 && 'text-expense')}>{fmt(Math.abs(report.left))}</p>
                {report.rate !== null && report.left >= 0 && <p className="mt-2 text-sm text-muted-foreground">{report.rate.toFixed(0)}% do que entrou{report.partial && ', até agora'}</p>}
              </div>
              <dl className="space-y-3">
                {([['Entrou', report.income, report.incomeChange, true, report.pendingIncome, 'a receber'], ['Saiu', report.expenses, report.expenseChange, false, report.pendingExpenses, 'em aberto']] as const).map(([label, value, change, good, pending, word]) => (
                  <div key={label} className="flex items-start justify-between gap-3 border-t border-border/60 pt-3">
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd className="text-right"><span className="block text-base font-semibold tabular-nums">{fmt(value)}</span>{delta(change, good)}{pending > 0 && <span className="block text-xs text-muted-foreground">mais {fmt(pending)} {word}</span>}</dd>
                  </div>
                ))}
                {(report.incomeChange.pct !== null || report.expenseChange.pct !== null) && <p className="text-xs text-muted-foreground">Comparado com {before}</p>}
              </dl>
            </div>
            <div className="border-t border-border/60 p-4 sm:p-5 lg:border-l lg:border-t-0">
              <CashflowBars height={240} maskCurrency={maskCurrency} highlightKey={many ? undefined : range.end}
                data={report.chart.map((m) => ({ key: m.month, label: shortMonth(m.month), title: getMonthLabel(m.month), income: m.income, expenses: m.expenses }))} />
            </div>
          </section>

          {points.length > 0 && (
            <Panel title="O que vale saber">
              <ul className="grid gap-x-8 lg:grid-cols-2">
                {(more.points ? points : points.slice(0, FIRST_POINTS)).map((p) => {
                  const { icon: Icon, className } = TONE[p.tone];
                  const body = <><Icon className={cn('mt-0.5 h-[18px] w-[18px] shrink-0', className)} /><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{p.title}</span><span className="block text-sm text-muted-foreground">{p.text}</span></span></>;
                  return <li key={p.id} className="border-t border-border/60 first:border-t-0 lg:[&:nth-child(2)]:border-t-0">{p.to
                    ? <Link to={p.to} className="flex gap-3 py-3 hover:opacity-80">{body}<ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /></Link>
                    : <div className="flex gap-3 py-3">{body}</div>}</li>;
                })}
              </ul>
              <More on={more.points} total={points.length} first={FIRST_POINTS} onClick={() => setMore({ ...more, points: !more.points })} />
            </Panel>
          )}

          <div className="grid items-start gap-4 lg:grid-cols-[7fr_5fr]">
            <div className="min-w-0 space-y-4">
              <Panel title="Por categoria" subtitle={report.expenseChange.pct !== null ? `Toque para ver os gastos. Diferença contra ${before}` : 'Toque para ver os gastos'}>
                {report.categories.length === 0 ? <p className="py-4 text-sm text-muted-foreground">Nenhum gasto no período.</p> : (
                  <ul className="divide-y divide-border/60">
                    {(more.cats ? report.categories : report.categories.slice(0, FIRST_CATS)).map((c) => {
                      const key = c.id ?? '__none'; const isOpen = open === key;
                      const over = c.budget > 0 && c.value > c.budget;
                      const share = report.expenses > 0 ? (c.value / report.expenses) * 100 : 0;
                      const width = Math.max(0, (c.value / Math.max(report.categories[0].value, 1)) * 100);
                      return (
                        <li key={key}>
                          <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)} className="block w-full py-3 text-left">
                            <span className="flex items-center gap-3">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-base" aria-hidden>{c.icon}</span>
                              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{c.name}</span>
                                <span className="block truncate text-xs text-muted-foreground">{share.toFixed(0)}%{c.budget > 0 ? '' : ' do total'}{c.budget > 0 && <span className={cn(over && 'text-expense')}>, {over ? 'passou de' : 'limite de'} {round(c.budget)}</span>}</span></span>
                              <span className="shrink-0 text-right"><span className="block text-sm font-semibold tabular-nums">{fmt(c.value)}</span>
                                {c.change !== null && Math.abs(c.change) >= 1 && <span className={cn('block text-xs tabular-nums', c.change > 0 ? 'text-expense' : 'text-income')}>{c.change > 0 ? '+' : '−'}{fmt(Math.abs(c.change))}</span>}</span>
                              <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
                            </span>
                            <span className="ml-12 mt-2 block h-1 overflow-hidden rounded-full bg-muted"><span className={cn('block h-full rounded-full', over ? 'bg-chart-expense' : 'bg-primary')} style={{ width: `${width}%` }} /></span>
                          </button>
                          {isOpen && (
                            <ul className="mb-3 ml-12 space-y-2 border-l border-border pl-3">
                              {c.entries.slice(0, FIRST_ENTRIES).map((e) => <li key={e.id} className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate">{e.description} <span className="text-xs text-muted-foreground">{formatDate(e.date).slice(0, 5)}</span></span><span className="shrink-0 tabular-nums">{fmt(e.amount)}</span></li>)}
                              {c.entries.length > FIRST_ENTRIES && <li className="text-xs text-muted-foreground">e mais {c.entries.length - FIRST_ENTRIES}, somando {fmt(c.entries.slice(FIRST_ENTRIES).reduce((s, e) => s + e.amount, 0))}</li>}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                <More on={more.cats} total={report.categories.length} first={FIRST_CATS} onClick={() => setMore({ ...more, cats: !more.cats })} />
              </Panel>

              {many && (
                <Panel title="Mês a mês" subtitle={`Em média, entram ${round(report.income / report.months.length)} e saem ${round(report.expenses / report.months.length)}`}>
                  <table className="w-full text-[13px] tabular-nums sm:text-sm">
                    <thead><tr className="text-xs text-muted-foreground"><th className="pb-2 text-left font-normal">Mês</th><th className="pb-2 text-right font-normal">Entrou</th><th className="pb-2 text-right font-normal">Saiu</th><th className="pb-2 text-right font-normal">Sobrou</th></tr></thead>
                    <tbody>{[...report.byMonth].reverse().map((m) => (
                      <tr key={m.month} className="border-t border-border/60">
                        <td className="py-2.5"><span className="font-medium">{monthYear(m.month)}</span>{m.month === current ? <span className="block text-[11px] text-muted-foreground">até hoje</span> : best !== worst && (m.month === best || m.month === worst) && <span className={cn('block text-[11px]', m.month === best ? 'text-income' : 'text-expense')}>{m.month === best ? 'melhor' : 'pior'}</span>}</td>
                        <td className="whitespace-nowrap text-right">{round(m.income)}</td><td className="whitespace-nowrap text-right">{round(m.expenses)}</td>
                        <td className={cn('whitespace-nowrap text-right font-semibold', m.left < 0 && 'text-expense')}>{round(m.left)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </Panel>
              )}
            </div>

            <div className="min-w-0 space-y-4">
              {report.top.length > 0 && (
                <Panel title="Maiores gastos">
                  <ul className="divide-y divide-border/60">
                    {(more.top ? report.top : report.top.slice(0, FIRST_TOP)).map((e) => (
                      <li key={e.id} className="flex items-center gap-3 py-2.5 first:pt-0">
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{e.description}</span><span className="block truncate text-xs text-muted-foreground">{formatDate(e.date).slice(0, 5)}, {catName(e.categoryId)}{e.cardId && ', cartão'}</span></span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">{fmt(e.amount)}</span>
                      </li>
                    ))}
                  </ul>
                  <More on={more.top} total={report.top.length} first={FIRST_TOP} onClick={() => setMore({ ...more, top: !more.top })} />
                </Panel>
              )}
              {report.accounts.length > 0 && (
                <Panel title="Por conta" subtitle="O que ficou em cada uma, com o cartão da mesma marca">
                  <ul className="divide-y divide-border/60">
                    {report.accounts.map((a) => (
                      <li key={a.id} className="py-3 first:pt-0 last:pb-0">
                        <p className="flex items-baseline justify-between gap-3 text-sm"><span className="truncate font-medium">{a.name}</span><b className={cn('shrink-0 font-semibold tabular-nums', a.balance < 0 && 'text-expense')}>{fmt(a.balance)}</b></p>
                        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">Entrou {fmt(a.income)}, saiu {fmt(a.expense)}{a.transfer !== 0 && <>, {a.transfer > 0 ? 'recebeu' : 'enviou'} {fmt(Math.abs(a.transfer))} em transferência</>}</p>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function More({ on, total, first, onClick }: { on: boolean; total: number; first: number; onClick: () => void }) {
  if (total <= first) return null;
  return <button type="button" onClick={onClick} className="mt-1 h-10 w-full rounded-xl text-sm font-medium text-primary hover:bg-muted/50">{on ? 'Mostrar menos' : `Ver todos (${total})`}</button>;
}
