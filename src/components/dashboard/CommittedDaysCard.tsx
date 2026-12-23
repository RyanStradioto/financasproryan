import { CalendarCheck2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { committedDays } from '@/lib/purchaseSimulation';

interface Props {
  /** Gastos do mês já lançados como pagos + fatura do cartão. */
  spent: number;
  /** Gastos ainda pendentes/agendados no mês. */
  pending: number;
  income: number;
  /** true quando a renda é a meta configurada, porque nada foi recebido ainda. */
  incomeIsGoal: boolean;
  daysInMonth: number;
  /** Dia de hoje, só quando o mês exibido é o atual. */
  today: number | null;
  /** Jornada mensal em horas (0 = não configurada). */
  monthlyHours: number;
  fmt: (v: number) => string;
}

const dec = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** Quantos dias do mês foram "trabalhados" só para pagar os gastos. */
export default function CommittedDaysCard({ spent, pending, income, incomeIsGoal, daysInMonth, today, monthlyHours, fmt }: Props) {
  const paidDays = committedDays(spent, income, daysInMonth);
  const allDays = committedDays(spent + pending, income, daysInMonth);

  if (paidDays === null || allDays === null) {
    if (spent + pending <= 0) return null;
    return (
      <section className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card p-4 text-sm text-muted-foreground sm:p-5">
        <CalendarCheck2 className="h-5 w-5 shrink-0 text-primary" />
        <span>Cadastre sua <Link to="/receitas" className="font-semibold text-primary underline-offset-2 hover:underline">receita do mês</Link> para ver quantos dias seus gastos comprometem.</span>
      </section>
    );
  }

  const pct = (allDays / daysInMonth) * 100;
  const over = allDays > daysInMonth;
  const tone = over || pct >= 90 ? 'text-expense' : pct >= 70 ? 'text-warning' : 'text-income';
  const freeDays = Math.max(0, daysInMonth - allDays);
  const hours = monthlyHours > 0 ? (allDays / daysInMonth) * monthlyHours : null;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-tight">Dias do mês comprometidos</h2>
          <p className="mt-2.5 flex flex-wrap items-baseline gap-x-2">
            <span className={cn('display-number text-[40px]', tone)}>{dec(allDays)}</span>
            <span className="text-sm font-semibold text-muted-foreground">de {daysInMonth} dias</span>
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {over
              ? <>Seus gastos passaram do que você ganha no mês em <b className="text-expense">{dec(allDays - daysInMonth)} dias</b> de renda.</>
              : <>É o tempo de renda que os gastos do mês consomem. Os outros <b className="text-foreground">{dec(freeDays)} dias</b> ficam para você.</>}
          </p>
        </div>
        <dl className="flex shrink-0 gap-5 text-xs">
          <div>
            <dt className="text-muted-foreground">Gastos</dt>
            <dd className="currency font-semibold tabular-nums">{fmt(spent + pending)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{incomeIsGoal ? 'Renda (meta)' : 'Renda'}</dt>
            <dd className="currency font-semibold tabular-nums">{fmt(income)}</dd>
          </div>
          {hours !== null && (
            <div>
              <dt className="text-muted-foreground">Trabalho</dt>
              <dd className="font-semibold tabular-nums">{Math.round(hours)}h</dd>
            </div>
          )}
        </dl>
      </div>

      <div
        className="mt-4 grid grid-cols-[repeat(16,minmax(0,1fr))] gap-1 md:[grid-template-columns:repeat(var(--days),minmax(0,1fr))]"
        style={{ '--days': daysInMonth } as React.CSSProperties}
        role="img"
        aria-label={`${dec(allDays)} de ${daysInMonth} dias comprometidos`}
      >
        {Array.from({ length: daysInMonth }, (_, i) => {
          const fill = (days: number) => Math.min(1, Math.max(0, days - i)) * 100;
          const paid = fill(paidDays);
          const all = fill(allDays);
          return (
            <div
              key={i}
              className={cn(
                'flex h-7 items-center justify-center rounded-md text-xs font-semibold tabular-nums',
                all >= 50 ? 'text-foreground' : 'text-muted-foreground',
                today === i + 1 && 'ring-2 ring-foreground ring-offset-2 ring-offset-card',
              )}
              style={{
                background: `linear-gradient(90deg, hsl(var(--chart-expense) / 0.6) ${paid}%, hsl(var(--warning) / 0.4) ${paid}% ${all}%, hsl(var(--foreground) / 0.07) ${all}%)`,
              }}
            >
              {i + 1}
            </div>
          );
        })}
      </div>

      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <Legend color="hsl(var(--chart-expense) / 0.6)" label="Pago e fatura" />
        {pending > 0 && <Legend color="hsl(var(--warning) / 0.4)" label="Pendente" />}
        <Legend color="hsl(var(--foreground) / 0.07)" label="Livre" />
        {today !== null && <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm ring-2 ring-foreground" /> Hoje</span>}
      </div>
    </section>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} /> {label}</span>;
}
