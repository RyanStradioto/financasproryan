import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, ArrowLeftRight } from 'lucide-react';
import { useIncome, useExpenses, useCategories } from '@/hooks/useFinanceData';
import { formatCurrency, getMonthYear, getStatusLabel } from '@/lib/format';
import { isNeutralTransfer } from '@/lib/investmentMarker';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import MonthSelector from '@/components/finance/MonthSelector';
import { Panel } from '@/components/ui/chart-kit';
import { cn } from '@/lib/utils';

type Entry = { id: string; kind: 'in' | 'out' | 'move'; amount: number; desc: string; icon: string; status: string };

const WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
/** Valor curto para caber na célula: 1.350 · 97 */
const short = (v: number) => Math.round(v).toLocaleString('pt-BR');

export default function CalendarPage() {
  const { maskCurrency, isVisible } = useSensitiveData();
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const [month, setMonth] = useState(getMonthYear());
  const { data: income = [] } = useIncome(month);
  const { data: expenses = [] } = useExpenses(month);
  const { data: categories = [] } = useCategories();
  const [year, mon] = month.split('-').map(Number);
  const daysInMonth = new Date(year, mon, 0).getDate();
  const offset = new Date(year, mon - 1, 1).getDay();
  const today = getMonthYear() === month ? new Date().getDate() : null;
  const [picked, setPicked] = useState<{ month: string; day: number } | null>(null);
  const selected = picked?.month === month ? picked.day : today ?? 1;

  const days = useMemo(() => {
    const map: Record<number, Entry[]> = {};
    const push = (date: string, e: Entry) => { const d = Number(date.slice(8, 10)); (map[d] ??= []).push(e); };
    income.forEach((i) => push(i.date, { id: `i${i.id}`, kind: isNeutralTransfer(i.notes) ? 'move' : 'in', amount: Number(i.amount), desc: i.description || 'Receita', icon: '💰', status: i.status }));
    expenses.forEach((e) => push(e.date, { id: `e${e.id}`, kind: isNeutralTransfer(e.notes) ? 'move' : 'out', amount: Number(e.amount), desc: e.description || 'Despesa', icon: categories.find((c) => c.id === e.category_id)?.icon || '💸', status: e.status }));
    return map;
  }, [income, expenses, categories]);

  const total = (d: number, kind: 'in' | 'out') => (days[d] ?? []).filter((e) => e.kind === kind).reduce((s, e) => s + e.amount, 0);
  const entries = days[selected] ?? [];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold sm:text-[28px]">Calendário</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Toque em um dia para ver o que entrou e saiu</p>
        </div>
        <MonthSelector month={month} onChange={setMonth} />
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="rounded-2xl border border-border bg-card p-2 sm:p-4">
          <div className="grid grid-cols-7">
            {WEEK.map((d) => <div key={d} className="py-2 text-center text-xs text-muted-foreground">{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: offset }, (_, i) => <div key={`v${i}`} />)}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const d = i + 1;
              const inc = total(d, 'in');
              const out = total(d, 'out');
              const active = d === selected;
              return (
                <button
                  key={d}
                  onClick={() => setPicked({ month, day: d })}
                  aria-pressed={active}
                  aria-label={`Dia ${d}${inc ? `, entrou ${fmt(inc)}` : ''}${out ? `, saiu ${fmt(out)}` : ''}`}
                  className={cn('flex h-[64px] flex-col items-center gap-1 rounded-xl p-1 sm:h-[92px] sm:items-stretch sm:p-2', active ? 'bg-muted ring-1 ring-foreground/40' : 'hover:bg-muted/60')}
                >
                  <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums', d === today ? 'bg-primary text-primary-foreground' : 'text-foreground')}>{d}</span>
                  <span className="flex w-full flex-col items-center gap-0.5 text-[11px] font-medium leading-tight tabular-nums sm:items-end sm:text-xs">
                    {inc > 0 && <span className="text-income">{isVisible ? `+${short(inc)}` : '•••'}</span>}
                    {out > 0 && <span className="text-foreground">{isVisible ? short(out) : '•••'}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <Panel
          title={new Date(year, mon - 1, selected).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
          subtitle={entries.length ? <>Entrou {fmt(total(selected, 'in'))} · saiu {fmt(total(selected, 'out'))}</> : undefined}
        >
          {entries.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Nada lançado neste dia.</p> : (
            <ul className="-my-2 divide-y divide-border">
              {entries.map((e) => (
                <li key={e.id} className="flex items-center gap-3 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-base">{e.kind === 'move' ? <ArrowLeftRight className="h-4 w-4 text-muted-foreground" /> : e.icon}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{e.desc}</p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      {e.kind === 'in' ? <ArrowUpRight className="h-3 w-3" /> : e.kind === 'out' ? <ArrowDownRight className="h-3 w-3" /> : null}
                      {e.kind === 'move' ? 'Transferência' : getStatusLabel(e.status)}
                    </p>
                  </div>
                  <span className={cn('shrink-0 text-sm font-semibold tabular-nums', e.kind === 'in' && 'text-income')}>{e.kind === 'in' ? '+ ' : ''}{fmt(e.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
