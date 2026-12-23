import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, CalendarSync, ChevronRight } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { CHART, ChartTip, Panel, axisProps, chartAnimates, gridProps, lineCursor, yAxisProps } from '@/components/ui/chart-kit';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { useAccounts } from '@/hooks/useFinanceData';
import { useForecast } from '@/hooks/useForecast';
import { useReceivables } from '@/hooks/useReceivables';
import type { ForecastEvent } from '@/lib/forecast';
import { formatCurrency, formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('pt-BR', { month: 'long' });
const shortMonth = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
const weekday = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' }).replace(/\./g, '').replace(' de ', ' ');
const KIND: Record<ForecastEvent['kind'], string> = { income: 'Entrada', fixed: 'Conta fixa', bill: 'Fatura', pending: 'Pendente', daily: '' };
const FIRST = 8;

export default function ForecastPage() {
  const { maskCurrency } = useSensitiveData();
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const [accountId, setAccountId] = useState<string | null>(null);
  const [daily, setDaily] = useState(true);
  const [all, setAll] = useState(false);
  const { data: accounts = [] } = useAccounts();
  const { totalOpen } = useReceivables();
  const { data, isLoading, error, today, hasFixedIncome } = useForecast({ accountId, includeDaily: daily });
  const live = accounts.filter((a) => !a.archived);
  const chip = (on: boolean) => cn('h-10 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors', on ? 'border-foreground bg-foreground text-background' : 'border-border text-muted-foreground hover:text-foreground');

  return (
    <div className="space-y-4 animate-fade-in">
      <div>
        <h1 className="text-2xl font-semibold sm:text-[28px]">Previsão de saldo</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">Quanto você deve ter nos próximos três meses</p>
      </div>
      {live.length > 1 && (
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:px-0">
          <button type="button" aria-pressed={accountId === null} onClick={() => setAccountId(null)} className={chip(accountId === null)}>Todas as contas</button>
          {live.map((a) => <button key={a.id} type="button" aria-pressed={accountId === a.id} onClick={() => setAccountId(a.id)} className={chip(accountId === a.id)}>{a.name}</button>)}
        </div>
      )}

      {error ? <Panel><p className="py-6 text-center text-sm text-muted-foreground">Não consegui montar a previsão. Recarregue a página.</p></Panel>
        : isLoading || !data ? <div className="h-80 animate-pulse rounded-2xl bg-muted/50" /> : (() => {
          const first = data.months[0];
          const last = data.months[data.months.length - 1];
          const risk = data.low.balance < 0;
          const values = data.points.map((p) => p.balance);
          const ticks = niceTicks(Math.min(...values, 0), Math.max(...values, 0));
          const bottom = ticks[0]; const top = ticks[ticks.length - 1];
          // A linha usa os extremos dela; o preenchimento vai até o zero.
          const hi = Math.max(...values); const lo = Math.min(...values);
          const lineZero = lo >= 0 ? 1 : hi <= 0 ? 0 : hi / (hi - lo);
          const fillHi = Math.max(hi, 0); const fillLo = Math.min(lo, 0);
          const fillZero = fillHi === fillLo ? 1 : fillHi / (fillHi - fillLo);
          const shown = all ? data.events : data.events.slice(0, FIRST);
          return (
            <>
              {!hasFixedIncome && (
                <Link to="/contas-fixas" className="flex items-center gap-3 rounded-2xl border border-warning/50 bg-warning/[0.07] px-4 py-3 hover:bg-warning/10">
                  <CalendarSync className="h-[18px] w-[18px] shrink-0 text-warning" />
                  <span className="min-w-0 flex-1 text-sm"><b className="font-semibold">{accountId ? 'Nenhuma entrada fixa nesta conta.' : 'Falta cadastrar teu salário.'}</b> <span className="text-muted-foreground">Sem isso, a previsão só vê o que sai.</span></span>
                  <span className="shrink-0 text-sm font-medium text-primary">Cadastrar</span>
                </Link>
              )}

              <section className="grid rounded-2xl border border-border bg-card lg:grid-cols-[4fr_8fr]">
                <div className="flex flex-col justify-between gap-5 p-4 sm:p-5">
                  <div>
                    <p className="text-sm text-muted-foreground">No fim de {monthName(first.month)}</p>
                    <p className={cn('display-number mt-1.5 text-[38px] font-medium sm:text-[44px]', first.end < 0 && 'text-expense')}>{fmt(first.end)}</p>
                    <p className="mt-2.5 text-sm text-muted-foreground">Hoje você tem {fmt(first.start)}. No fim de {monthName(last.month)}, <b className={cn('whitespace-nowrap font-semibold', last.end < 0 ? 'text-expense' : 'text-foreground')}>{fmt(last.end)}</b>.</p>
                  </div>
                  <div className={cn('rounded-xl px-3.5 py-3 text-sm', risk ? 'bg-expense/10' : 'bg-muted/50')}>
                    <p className={cn('flex items-center gap-1.5 font-medium', risk && 'text-expense')}>{risk && <AlertTriangle className="h-4 w-4" />}{risk ? `Pode faltar dinheiro em ${data.negativeOn === today ? 'hoje' : formatDate(data.negativeOn!).slice(0, 5)}`.replace('em hoje', 'hoje') : 'Menor saldo no caminho'}</p>
                    <p className="mt-0.5 text-muted-foreground">{risk && 'Pior momento: '}<b className="whitespace-nowrap font-semibold text-foreground tabular-nums">{fmt(data.low.balance)}</b>{data.low.date === today ? ', hoje' : ` em ${formatDate(data.low.date).slice(0, 5)}`}</p>
                  </div>
                </div>
                <div className="h-[240px] border-t border-border/60 p-3 sm:h-[300px] sm:p-5 lg:border-l lg:border-t-0">
                  <ResponsiveContainer>
                    <AreaChart data={data.points} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="fc-line" x1="0" y1="0" x2="0" y2="1"><stop offset={lineZero} stopColor={CHART.primary} /><stop offset={lineZero} stopColor={CHART.expense} /></linearGradient>
                        <linearGradient id="fc-fill" x1="0" y1="0" x2="0" y2="1"><stop offset={0} stopColor={CHART.primary} stopOpacity={0.18} /><stop offset={fillZero} stopColor={CHART.primary} stopOpacity={0.02} /><stop offset={fillZero} stopColor={CHART.expense} stopOpacity={0.06} /><stop offset={1} stopColor={CHART.expense} stopOpacity={0.22} /></linearGradient>
                      </defs>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="date" {...axisProps} tick={{ fontSize: 11, fill: CHART.ink }} ticks={data.months.slice(1).map((m) => `${m.month}-01`)} tickFormatter={(d: string) => `1 ${shortMonth(d.slice(0, 7))}`} />
                      <YAxis {...yAxisProps} tick={{ fontSize: 11, fill: CHART.ink }} domain={[bottom, top]} ticks={ticks} />
                      <Tooltip cursor={lineCursor} content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const p = payload[0].payload as (typeof data.points)[number];
                        return <ChartTip title={weekday(p.date)} rows={[...p.events.slice(0, 4).map((e) => ({ label: e.label.slice(0, 26), value: `${e.amount > 0 ? '+' : '−'}${fmt(Math.abs(e.amount))}` })), { label: 'Saldo', value: fmt(p.balance), strong: p.events.length > 0 }]} />;
                      }} />
                      {bottom < 0 && <ReferenceLine y={0} stroke={CHART.ink} strokeOpacity={0.6} />}
                      <Area type="stepAfter" dataKey="balance" baseValue={0} stroke="url(#fc-line)" strokeWidth={2} fill="url(#fc-fill)" activeDot={{ r: 4.5, stroke: CHART.surface, strokeWidth: 2, fill: CHART.primary }} isAnimationActive={chartAnimates()} />
                      <ReferenceDot x={data.low.date} y={data.low.balance} r={5} fill={risk ? CHART.expense : CHART.neutral} stroke={CHART.surface} strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <Panel title="Mês a mês" subtitle="De onde vem e para onde vai">
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {data.months.map((m, i) => (
                    <div key={m.month} className="rounded-xl border border-border p-3.5">
                      <p className="text-sm font-semibold first-letter:uppercase">{monthName(m.month)}{i === 0 && <span className="font-normal text-muted-foreground"> (daqui até o fim)</span>}</p>
                      <dl className="mt-2.5 space-y-1.5 text-sm">
                        <Line label="Começa com" value={fmt(m.start)} />
                        <Line label="Entra" value={m.income ? `+${fmt(m.income)}` : fmt(0)} tone={m.income ? 'text-income' : undefined} />
                        <Line label="Faturas" value={minus(m.bills, fmt)} />
                        <Line label="Contas fixas" value={minus(m.fixed, fmt)} />
                        {(m.pending !== 0 || i === 0) && <Line label="Pendentes" value={minus(m.pending, fmt)} />}
                        {daily && <Line label="Dia a dia" value={minus(m.daily, fmt)} />}
                      </dl>
                      <p className="mt-2.5 flex items-baseline justify-between gap-2 border-t border-border/60 pt-2.5 text-sm"><span>Termina com</span><b className={cn('text-base font-semibold tabular-nums', m.end < 0 && 'text-expense')}>{fmt(m.end)}</b></p>
                    </div>
                  ))}
                </div>
              </Panel>

              <div className="grid items-start gap-4 lg:grid-cols-[7fr_5fr]">
                <Panel title="O que vem pela frente">
                  {data.events.length === 0 ? <p className="py-4 text-sm text-muted-foreground">Nada marcado. Cadastre suas contas fixas para ver aqui.</p> : (
                    <>
                      <ul className="divide-y divide-border/60">
                        {shown.map((e) => (
                          <li key={e.id} className="flex items-center gap-3 py-2.5 first:pt-0">
                            <span className="w-[74px] shrink-0 whitespace-nowrap text-xs text-muted-foreground">{e.date === today ? 'Hoje' : weekday(e.date)}</span>
                            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{e.label}</span><span className="block truncate text-xs text-muted-foreground">{KIND[e.kind]}{(e.estimated ?? 0) > 0 && `, com ${fmt(e.estimated!)} estimados`}</span></span>
                            <span className={cn('shrink-0 text-sm font-semibold tabular-nums', e.amount > 0 && 'text-income')}>{e.amount > 0 ? '+' : '−'}{fmt(Math.abs(e.amount))}</span>
                          </li>
                        ))}
                      </ul>
                      {data.events.length > FIRST && <button type="button" onClick={() => setAll(!all)} className="mt-1 h-10 w-full rounded-xl text-sm font-medium text-primary hover:bg-muted/50">{all ? 'Mostrar menos' : `Ver os ${data.events.length}`}</button>}
                    </>
                  )}
                </Panel>
                <div className="space-y-4">
                {data.stale.length > 0 && (
                  <Panel title="Ficaram de fora" subtitle="Em aberto há mais de 30 dias. Se já resolveu, marque como pago ou exclua">
                    <ul className="divide-y divide-border/60">
                      {data.stale.map((e) => (
                        <li key={e.id} className="flex items-center gap-3 py-2 text-sm first:pt-0 last:pb-0">
                          <span className="min-w-0 flex-1"><span className="block truncate font-medium">{e.label}</span><span className="block text-xs text-muted-foreground">{formatDate(e.date)}</span></span>
                          <span className="shrink-0 font-semibold tabular-nums">{fmt(Math.abs(e.amount))}</span>
                        </li>
                      ))}
                    </ul>
                  </Panel>
                )}
                <Panel title="Como eu calculo">
                  <label className="flex cursor-pointer items-center justify-between gap-4">
                    <span className="min-w-0 text-sm"><span className="block font-medium">Contar o dia a dia</span><span className="block text-xs text-muted-foreground">{data.sampleMonths > 0 ? `${fmt(data.usualMonthly)} por mês, pelo teu ritmo ${data.sampleMonths > 1 ? `dos últimos ${data.sampleMonths} meses` : 'do mês passado'}` : 'Ainda não há histórico para estimar'}</span></span>
                    <Switch checked={daily} onCheckedChange={setDaily} aria-label="Contar o dia a dia" />
                  </label>
                  <ul className="mt-4 space-y-2 border-t border-border/60 pt-4 text-sm text-muted-foreground">
                    <li>Parte do saldo de hoje e conta pendentes, contas fixas, parcelas e faturas no dia do vencimento.</li>
                    <li>O dia a dia é mercado, gasolina e afins, sem contas fixas nem parcelas.</li>
                    <li>Não conta dinheiro incerto{totalOpen > 0.005 && <>, como os <Link to="/a-receber" className="font-medium text-foreground underline underline-offset-2">{fmt(totalOpen)} que te devem</Link></>}, nem transferências futuras entre tuas contas.</li>
                  </ul>
                  <Link to="/contas-fixas" className="mt-4 flex h-11 items-center justify-between rounded-xl bg-muted/50 px-4 text-sm font-medium hover:bg-muted">Ajustar contas fixas <ChevronRight className="h-4 w-4 text-muted-foreground" /></Link>
                </Panel>
                </div>
              </div>
            </>
          );
        })()}
    </div>
  );
}

/** Degraus redondos (1, 2 ou 5 × 10ⁿ), sempre passando pelo zero. */
function niceTicks(min: number, max: number): number[] {
  const raw = Math.max(max - min, 1) / 4;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * base).find((n) => n >= raw)!;
  const from = Math.floor(min / step); const to = Math.max(Math.ceil(max / step), from + 1);
  return Array.from({ length: to - from + 1 }, (_, i) => (from + i) * step);
}

const minus = (v: number, fmt: (n: number) => string) => (v < 0 ? `−${fmt(Math.abs(v))}` : v > 0 ? `+${fmt(v)}` : fmt(0));
function Line({ label, value, tone }: { label: ReactNode; value: string; tone?: string }) {
  return <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd className={cn('tabular-nums', tone)}>{value}</dd></div>;
}
