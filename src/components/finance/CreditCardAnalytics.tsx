import { useMemo, useState, type ReactNode } from 'react';
import { Area, Bar, CartesianGrid, Cell, ComposedChart, BarChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { EntryTabs, entryDialogClass } from '@/components/finance/EntryForm';
import { CHART, ChartLegend, ChartTip, Panel, axisProps, barCursor, barRadius, chartAnimates, gridProps, lineCursor, yAxisProps } from '@/components/ui/chart-kit';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { useCreditCards, useCreditCardTransactions } from '@/hooks/useCreditCards';
import { useCategories, useIncome } from '@/hooks/useFinanceData';
import { useRecurring, type RuleView } from '@/hooks/useRecurring';
import { analyzeBill, analyzeTrend, shiftMonth } from '@/lib/cardAnalysis';
import { notNeutralTransfer } from '@/lib/investmentMarker';
import { formatCurrency, formatDate, getMonthLabel, getMonthYear } from '@/lib/format';
import { cn } from '@/lib/utils';

const shortMonth = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('pt-BR', { month: 'long' });
const tick = { fontSize: 11, fill: CHART.ink };
const VISIBLE = 7;

type View = 'bill' | 'trend';

export default function CreditCardAnalytics({ open, onClose, cardId }: { open: boolean; onClose: () => void; cardId?: string | null }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={cn(entryDialogClass, 'h-[96dvh] sm:h-[min(860px,92dvh)] sm:max-w-[1120px]')} onOpenAutoFocus={(e) => e.preventDefault()}>
        <Content cardId={cardId} />
      </DialogContent>
    </Dialog>
  );
}

function Content({ cardId }: { cardId?: string | null }) {
  const { maskCurrency } = useSensitiveData();
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const { data: cards = [] } = useCreditCards();
  const { data: allRows = [], isLoading } = useCreditCardTransactions();
  const { data: categories = [] } = useCategories();
  const { data: income = [] } = useIncome();
  const { rules } = useRecurring();
  const nowMonth = getMonthYear();

  const [view, setView] = useState<View>('bill');
  const [card, setCard] = useState(cardId ?? 'all');
  const [picked, setPicked] = useState<string | null>(null);
  const [range, setRange] = useState<6 | 12>(6);

  const inCard = useMemo(() => (card === 'all' ? allRows : allRows.filter((t) => t.credit_card_id === card)), [allRows, card]);
  // Gastos: só os meus. A fatura e o limite usam tudo, porque o banco cobra de mim.
  const mine = useMemo(() => inCard.filter(notNeutralTransfer), [inCard]);

  const months = inCard.map((t) => t.bill_month).sort();
  const first = months[0] ?? nowMonth;
  const last = months.length && months[months.length - 1] > nowMonth ? months[months.length - 1] : nowMonth;
  const month = picked ?? (inCard.some((t) => t.bill_month === nowMonth) ? nowMonth : months[months.length - 1] ?? nowMonth);
  const cat = (id: string) => categories.find((c) => c.id === id) ?? { name: 'Sem categoria', icon: '○' };

  const nav = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent';

  return (
    <>
      <div className="shrink-0 px-4 pb-3 sm:flex sm:items-center sm:gap-4 sm:border-b sm:border-border/60 sm:py-3.5 sm:pl-6 sm:pr-16">
        <DialogTitle className="flex min-h-10 items-center pr-12 text-base font-semibold sm:mr-auto sm:min-h-0 sm:pr-0">Análises do cartão</DialogTitle>
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1 [&>div]:w-full sm:flex-none sm:[&>div]:w-52">
            <EntryTabs<View> value={view} onChange={setView} options={[{ value: 'bill', label: 'Fatura' }, { value: 'trend', label: 'Evolução' }]} />
          </div>
          {cards.length > 1 && (
            <select aria-label="Cartão" value={card} onChange={(e) => setCard(e.target.value)} className="h-10 min-w-0 max-w-[45%] rounded-full border border-border bg-background px-3 text-sm font-medium sm:max-w-none">
              <option value="all">Todos os cartões</option>
              {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          {view === 'bill' ? (
            <div className="flex w-full items-center justify-between rounded-full border border-border p-0.5 sm:w-auto">
              <button type="button" aria-label="Fatura anterior" disabled={month <= first} onClick={() => setPicked(shiftMonth(month, -1))} className={nav}><ChevronLeft className="h-4 w-4" /></button>
              <span className="min-w-[132px] text-center text-sm font-medium">{getMonthLabel(month)}</span>
              <button type="button" aria-label="Próxima fatura" disabled={month >= last} onClick={() => setPicked(shiftMonth(month, 1))} className={nav}><ChevronRight className="h-4 w-4" /></button>
            </div>
          ) : (
            <div className="flex w-full rounded-full border border-border p-0.5 sm:w-auto">
              {([6, 12] as const).map((r) => <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)} className={cn('h-9 flex-1 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors', range === r ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>{r} meses</button>)}
            </div>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] [scrollbar-width:none] sm:p-5 sm:[scrollbar-width:thin]">
        {isLoading ? <div className="h-80 animate-pulse rounded-2xl bg-muted/40" />
          : inCard.length === 0 ? <p className="py-20 text-center text-sm text-muted-foreground">Lance compras neste cartão para ver as análises.</p>
          : view === 'bill'
            ? <BillView key={`${card}-${month}`} rows={mine} everything={inCard} month={month} cards={card === 'all' ? cards : cards.filter((c) => c.id === card)} income={income} cat={cat} fmt={fmt} nowMonth={nowMonth} onMonth={setPicked} />
            : <TrendView rules={rules.filter((r) => r.active && r.credit_card_id && (card === 'all' || r.credit_card_id === card))} rows={mine} range={range} nowMonth={nowMonth} cat={cat} fmt={fmt} onMonth={(m) => { setPicked(m); setView('bill'); }} />}
      </div>
    </>
  );
}

type Cat = (id: string) => { name: string; icon: string | null };
type Fmt = (v: number) => string;
type Tx = NonNullable<ReturnType<typeof useCreditCardTransactions>['data']>[number];
type Card = NonNullable<ReturnType<typeof useCreditCards>['data']>[number];
type Inc = NonNullable<ReturnType<typeof useIncome>['data']>[number];

// ───────────────────────── Fatura ─────────────────────────
function BillView({ rows, everything, month, cards, income, cat, fmt, nowMonth, onMonth }: { rows: Tx[]; everything: Tx[]; month: string; cards: Card[]; income: Inc[]; cat: Cat; fmt: Fmt; nowMonth: string; onMonth: (m: string) => void }) {
  const [category, setCategory] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const r = useMemo(() => analyzeBill(rows, month, (id) => Number(cards.find((c) => c.id === id)?.closing_day) || 30, new Date().toLocaleDateString('en-CA')), [rows, month, cards]);

  const fullBill = everything.filter((t) => t.bill_month === month).reduce((s, t) => s + Number(t.amount), 0);
  const others = fullBill - r.total;
  const earned = income.filter((i) => i.date?.startsWith(month) && i.status === 'concluido' && notNeutralTransfer(i)).reduce((s, i) => s + Number(i.amount), 0);
  const prevName = monthName(r.prevMonth);
  const up = r.difference > 0;

  const limit = cards.reduce((s, c) => s + (Number(c.credit_limit) || 0), 0);
  const used = everything.filter((t) => !t.paid).reduce((s, t) => s + Number(t.amount), 0);
  const usedPct = limit > 0 ? Math.min(100, Math.max(0, (used / limit) * 100)) : 0;
  const next = Array.from({ length: 6 }, (_, i) => shiftMonth(nowMonth, i + 1)).map((m) => ({ month: m, total: everything.filter((t) => t.bill_month === m).reduce((s, t) => s + Number(t.amount), 0) }));
  const nextMax = Math.max(...next.map((n) => n.total), 1);

  const listed = category === null ? r.purchases : r.purchases.filter((t) => (t.category_id ?? '') === category);
  const shown = all ? listed : listed.slice(0, VISIBLE);
  const top = r.categories[0]?.value ?? 1;
  const pick = (id: string | null) => { setCategory(id); setAll(false); };

  if (r.purchases.length === 0 && r.total === 0) {
    return <p className="py-20 text-center text-sm text-muted-foreground">Nenhum gasto seu na fatura de {monthName(month)}.{others > 0.005 && ` Há ${fmt(others)} de outras pessoas.`}</p>;
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Resposta principal: quanto, e se está mais ou menos que antes. */}
      <section className="grid rounded-2xl border border-border bg-card lg:grid-cols-[5fr_7fr]">
        <div className="flex flex-col justify-between gap-5 p-4 sm:p-5">
          <div>
            <p className="text-sm text-muted-foreground">Seus gastos na fatura</p>
            <p className="display-number mt-1.5 text-[38px] font-medium sm:text-[44px]">{fmt(r.total)}</p>
            {r.hasPrevious && !r.future && Math.abs(r.difference) >= 0.01 && (
              <p className="mt-2.5 text-sm text-muted-foreground">
                <b className={cn('inline-flex items-center gap-0.5 font-semibold', up ? 'text-expense' : 'text-income')}>{up ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}{fmt(Math.abs(r.difference))} {up ? 'a mais' : 'a menos'}</b> que {prevName}{r.open && ` até o dia ${r.until} da fatura`}
              </p>
            )}
            {others > 0.005 && <p className="mt-1.5 text-xs text-muted-foreground">Fatura completa: {fmt(fullBill)}, com {fmt(others)} de outras pessoas.</p>}
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5 border-t border-border/60 pt-4">
            <Fact label="Compras" value={String(r.purchases.length)} hint={`média de ${fmt(r.average)}`} />
            <Fact label="Parcelas" value={fmt(r.installments)} hint={r.total > 0 ? `${Math.round((r.installments / r.total) * 100)}% da fatura` : undefined} />
            <Fact label="Da sua renda" value={earned > 0 ? `${Math.round((r.total / earned) * 100)}%` : '—'} hint={earned > 0 ? `de ${fmt(earned)}` : 'sem renda no mês'} />
            <Fact label="Situação" value={r.paid ? 'Paga' : r.open ? 'Aberta' : r.future ? 'Futura' : 'A pagar'} hint={r.open ? `dia ${r.until} de ${r.days}` : undefined} />
          </dl>
        </div>
        <div className="border-t border-border/60 p-4 sm:p-5 lg:border-l lg:border-t-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[15px] font-semibold">Ritmo da fatura</h3>
            <ChartLegend items={[{ label: monthName(month), color: CHART.primary, line: true }, ...(r.hasPrevious ? [{ label: prevName, color: CHART.neutral, dashed: true }] : [])]} />
          </div>
          <div className="h-[190px] sm:h-[230px]">
            <ResponsiveContainer>
              <ComposedChart data={r.pace} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                <defs><linearGradient id="cc-pace" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={CHART.primary} stopOpacity={0.16} /><stop offset="100%" stopColor={CHART.primary} stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="day" {...axisProps} tick={tick} ticks={[1, 5, 10, 15, 20, 25, r.pace.length]} />
                <YAxis {...yAxisProps} tick={tick} />
                <Tooltip cursor={lineCursor} content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as { atual: number | null; anterior: number | null };
                  return <ChartTip title={`Dia ${label} da fatura`} rows={[...(p.atual !== null ? [{ label: monthName(month), value: fmt(p.atual), color: CHART.primary }] : []), ...(r.hasPrevious && p.anterior !== null ? [{ label: prevName, value: fmt(p.anterior), color: CHART.neutral }] : [])]} />;
                }} />
                {r.hasPrevious && <Line type="stepAfter" dataKey="anterior" stroke={CHART.neutral} strokeWidth={1.5} strokeDasharray="4 4" dot={false} activeDot={{ r: 4 }} isAnimationActive={chartAnimates()} />}
                <Area type="stepAfter" dataKey="atual" stroke={CHART.primary} strokeWidth={2} fill="url(#cc-pace)" activeDot={{ r: 4.5, stroke: CHART.surface, strokeWidth: 2 }} isAnimationActive={chartAnimates()} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Parcelas de compras antigas entram no dia 1, quando a fatura abre.</p>
        </div>
      </section>

      {/* Categoria à esquerda filtra as compras à direita. */}
      <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
        <Panel title="Onde foi o dinheiro" subtitle="Toque em uma categoria para ver as compras">
          <ul className="-mx-2 space-y-0.5">
            {r.categories.map((c) => {
              const info = cat(c.id);
              const on = category === c.id;
              const diff = c.value - c.previous;
              return (
                <li key={c.id}>
                  <button type="button" aria-pressed={on} onClick={() => pick(on ? null : c.id)} className={cn('w-full rounded-xl px-2 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', on ? 'bg-muted' : 'hover:bg-muted/50', category !== null && !on && 'opacity-50')}>
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate text-sm font-medium"><span className="mr-2" aria-hidden>{info.icon}</span>{info.name}</span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums">{fmt(c.value)}</span>
                    </span>
                    <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(1.5, (c.value / top) * 100)}%` }} /></span>
                    <span className="mt-1 flex justify-between gap-3 text-xs text-muted-foreground">
                      <span>{Math.round((c.value / Math.max(r.total, 0.01)) * 100)}% · {c.count} {c.count === 1 ? 'compra' : 'compras'}</span>
                      {/* Com a fatura aberta, comparar com o mês inteiro enganaria. */}
                      {!r.open && r.hasPrevious && Math.abs(diff) >= 1 && <span>{fmt(Math.abs(diff))} {diff > 0 ? 'a mais' : 'a menos'}</span>}
                      {r.open && c.previous > 0 && <span>{prevName}: {fmt(c.previous)}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel
          title={category === null ? 'Maiores compras' : cat(category).name}
          subtitle={category === null ? `${r.purchases.length} compras na fatura` : `${listed.length} ${listed.length === 1 ? 'compra' : 'compras'} na categoria`}
          action={category !== null && <button type="button" onClick={() => pick(null)} className="flex h-8 items-center gap-1 rounded-full bg-muted px-3 text-xs font-medium hover:bg-muted/70">Ver todas <X className="h-3 w-3" /></button>}
        >
          <ul className="divide-y divide-border/60">
            {shown.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2.5 first:pt-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-base" aria-hidden>{cat(t.category_id ?? '').icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{(t.description || 'Compra').replace(/\s*-\s*PARCELA \d+\/\d+$/i, '')}</span>
                  <span className="block text-xs text-muted-foreground">{formatDate(t.date).slice(0, 5)}{t.is_installment && ` · parcela ${t.installment_number} de ${t.total_installments}`}{cards.length > 1 && ` · ${cards.find((c) => c.id === t.credit_card_id)?.name ?? ''}`}</span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{fmt(Number(t.amount))}</span>
              </li>
            ))}
          </ul>
          {listed.length > VISIBLE && <button type="button" onClick={() => setAll(!all)} className="mt-1 h-10 w-full rounded-xl text-sm font-medium text-primary hover:bg-muted/50">{all ? 'Mostrar menos' : `Ver as ${listed.length} compras`}</button>}
        </Panel>
      </div>

      <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
        <Panel title="Limite" subtitle="Tudo o que ainda não foi pago, com as parcelas futuras">
          {limit > 0 ? (
            <>
              <div className="flex items-end justify-between gap-3">
                <div><p className="text-xs text-muted-foreground">Disponível</p><p className="mt-0.5 text-2xl font-semibold tabular-nums">{fmt(Math.max(0, limit - used))}</p></div>
                <p className={cn('text-sm font-medium', usedPct > 80 ? 'text-expense' : 'text-muted-foreground')}>{Math.round(usedPct)}% usado</p>
              </div>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${Math.round(usedPct)}% do limite usado`}><div className={cn('h-full rounded-full', usedPct > 80 ? 'bg-expense' : usedPct > 50 ? 'bg-warning' : 'bg-primary')} style={{ width: `${usedPct}%` }} /></div>
              <p className="mt-2 flex justify-between text-xs tabular-nums text-muted-foreground"><span>{fmt(used)} em uso</span><span>de {fmt(limit)}</span></p>
            </>
          ) : <p className="py-4 text-sm text-muted-foreground">Defina o limite do cartão para acompanhar o uso.</p>}
        </Panel>
        <Panel title="Próximas faturas" subtitle="O que já está lançado, contando outras pessoas">
          {next.every((n) => n.total <= 0) ? <p className="py-4 text-sm text-muted-foreground">Nada lançado para os próximos meses.</p> : (
            <ul className="space-y-1">
              {next.filter((n) => n.total > 0).map((n) => (
                <li key={n.month}>
                  <button type="button" onClick={() => onMonth(n.month)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-muted/50">
                    <span className="w-8 shrink-0 text-left text-muted-foreground">{shortMonth(n.month)}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-muted-foreground/60" style={{ width: `${(n.total / nextMax) * 100}%` }} /></span>
                    <span className="w-24 shrink-0 text-right font-medium tabular-nums">{fmt(n.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

// ───────────────────────── Evolução ─────────────────────────
function TrendView({ rules, rows, range, nowMonth, cat, fmt, onMonth }: { rules: RuleView[]; rows: Tx[]; range: number; nowMonth: string; cat: Cat; fmt: Fmt; onMonth: (m: string) => void }) {
  const t = useMemo(() => analyzeTrend(rows, nowMonth, range), [rows, nowMonth, range]);
  const closed = t.months.filter((m) => m.month < nowMonth);
  const max = closed.reduce((a, b) => (b.total > a.total ? b : a), closed[0]);
  const min = closed.reduce((a, b) => (b.total < a.total ? b : a), closed[0]);
  const chart = [...t.months.map((m) => ({ ...m, kind: m.month === nowMonth ? 'now' : 'past' })), ...t.committed.map((m) => ({ ...m, kind: 'next' }))];
  const color = (kind: string) => (kind === 'past' ? CHART.neutral : CHART.primary);
  const subs = rules.map((r) => ({ name: r.description, category: r.category_id, amount: r.amount })).sort((a, b) => b.amount - a.amount);
  const subsTotal = subs.reduce((s, x) => s + x.amount, 0);

  return (
    <div className="space-y-3 sm:space-y-4">
      <Panel title="Seus gastos por fatura" subtitle="Toque em um mês para abrir a fatura" action={<ChartLegend className="hidden sm:flex" items={[{ label: 'Fechadas', color: CHART.neutral }, { label: 'Atual', color: CHART.primary }, { label: 'Já comprometido', color: 'hsl(var(--primary) / 0.35)' }]} />}>
        <div className="h-[220px] sm:h-[260px]">
          <ResponsiveContainer>
            <BarChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} onClick={(e) => { const m = e?.activePayload?.[0]?.payload?.month as string | undefined; if (m) onMonth(m); }} className="cursor-pointer">
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="month" {...axisProps} tick={tick} tickFormatter={shortMonth} />
              <YAxis {...yAxisProps} tick={tick} />
              <Tooltip cursor={barCursor} content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as { month: string; total: number; kind: string };
                return <ChartTip title={getMonthLabel(p.month)} rows={[{ label: p.kind === 'next' ? 'Já comprometido' : p.kind === 'now' ? 'Até agora' : 'Total', value: fmt(p.total), color: color(p.kind) }]} />;
              }} />
              {t.average > 0 && <ReferenceLine y={t.average} stroke={CHART.ink} strokeDasharray="4 4" strokeOpacity={0.7} />}
              <Bar dataKey="total" radius={barRadius} maxBarSize={40} isAnimationActive={chartAnimates()}>
                {chart.map((c) => <Cell key={c.month} fill={color(c.kind)} fillOpacity={c.kind === 'next' ? 0.35 : 1} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ChartLegend className="mt-3 sm:hidden" items={[{ label: 'Fechadas', color: CHART.neutral }, { label: 'Atual', color: CHART.primary }, { label: 'Comprometido', color: 'hsl(var(--primary) / 0.35)' }]} />
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3.5 border-t border-border/60 pt-4 sm:grid-cols-4">
          <Fact label="Média das fechadas" value={closed.length ? fmt(t.average) : '—'} hint="linha tracejada" />
          <Fact label="Mais cara" value={max ? fmt(max.total) : '—'} hint={max && monthName(max.month)} />
          <Fact label="Mais barata" value={min ? fmt(min.total) : '—'} hint={min && monthName(min.month)} />
          <Fact label="Já comprometido" value={fmt(t.committedTotal)} hint="em faturas futuras" />
        </dl>
      </Panel>

      <div className={cn('grid items-start gap-3 sm:gap-4', subs.length > 0 && 'lg:grid-cols-[7fr_5fr]')}>
        <Panel title="Categorias mês a mês" subtitle={`De ${monthName(t.months[0]?.month ?? nowMonth)} a ${monthName(nowMonth)}. Cada barra é uma fatura; a colorida é a atual`}>
          <ul className="divide-y divide-border/60">
            {t.categories.slice(0, 8).map((c) => {
              const info = cat(c.id);
              const top = Math.max(...c.values, 0.01);
              return (
                <li key={c.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium"><span className="mr-2" aria-hidden>{info.icon}</span>{info.name}</span><span className="block text-xs text-muted-foreground">média {fmt(c.total / t.months.length)}</span></span>
                  <span className="flex h-9 w-[76px] shrink-0 items-end gap-[3px] sm:w-[150px]" role="img" aria-label={c.values.map((v, i) => `${shortMonth(t.months[i].month)} ${fmt(v)}`).join(', ')}>
                    {c.values.map((v, i) => <span key={t.months[i].month} title={`${getMonthLabel(t.months[i].month)}: ${fmt(v)}`} className={cn('min-h-[2px] flex-1 rounded-t-[3px]', i === c.values.length - 1 ? 'bg-primary' : 'bg-muted-foreground/40')} style={{ height: `${Math.max(0, v / top) * 100}%` }} />)}
                  </span>
                  <span className="w-[80px] shrink-0 text-right text-sm font-semibold tabular-nums">{fmt(c.values[c.values.length - 1])}</span>
                </li>
              );
            })}
          </ul>
        </Panel>
        {subs.length > 0 && (
          <Panel title="Contas fixas no cartão" subtitle={`${fmt(subsTotal)} por mês`}>
            <ul className="divide-y divide-border/60">
              {subs.map((s) => (
                <li key={s.name} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-base" aria-hidden>{cat(s.category ?? '').icon}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{s.name}</span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{fmt(s.amount)}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );
}

function Fact({ label, value, hint }: { label: string; value: string; hint?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-[17px] font-semibold tabular-nums">{value}</dd>
      {hint && <dd className="truncate text-xs text-muted-foreground">{hint}</dd>}
    </div>
  );
}
