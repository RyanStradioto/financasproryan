import { useMemo } from 'react';
import { Area, CartesianGrid, ComposedChart, Line, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCurrency } from '@/lib/format';
import { CHART, ChartLegend, ChartTip, axisProps, chartAnimates, gridProps, lineCursor, yAxisProps } from '@/components/ui/chart-kit';
import { cn } from '@/lib/utils';

type Item = { day: number; amount: number };
interface Props {
  current: Item[];
  previous: Item[];
  daysInMonth: number;
  /** Último dia com dado real (hoje, ou o fim do mês). */
  throughDay: number;
  currentLabel: string;
  previousLabel: string;
  maskCurrency: (s: string) => string;
}

function cumulative(items: Item[], days: number) {
  const perDay = new Array(days + 1).fill(0);
  items.forEach((i) => { perDay[Math.min(days, Math.max(1, i.day))] += i.amount; });
  let run = 0;
  return perDay.map((v) => (run += v));
}

/** Gasto acumulado do mês contra o mês anterior, dia a dia. */
export default function SpendingPace({ current, previous, daysInMonth, throughDay, currentLabel, previousLabel, maskCurrency }: Props) {
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const data = useMemo(() => {
    const cur = cumulative(current, daysInMonth);
    const prev = cumulative(previous, daysInMonth);
    return Array.from({ length: daysInMonth }, (_, i) => ({ day: i + 1, atual: i + 1 <= throughDay ? cur[i + 1] : null, anterior: prev[i + 1] }));
  }, [current, previous, daysInMonth, throughDay]);

  const now = data[throughDay - 1];
  const diff = now ? (now.atual ?? 0) - now.anterior : 0;
  const hasPrev = previous.length > 0;

  return (
    <div className="flex h-full min-w-0 flex-col">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div>
          <p className="text-sm text-muted-foreground">Gasto acumulado</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{fmt(now?.atual ?? 0)}</p>
        </div>
        {hasPrev && (
          <p className="text-xs text-muted-foreground">
            <b className={cn('font-semibold', diff > 0 ? 'text-expense' : 'text-income')}>{fmt(Math.abs(diff))} a {diff > 0 ? 'mais' : 'menos'}</b> que em {previousLabel} até o dia {throughDay}
          </p>
        )}
      </div>
      <div className="mt-3 h-[190px] sm:h-[210px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="pace" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={CHART.primary} stopOpacity={0.22} />
                <stop offset="100%" stopColor={CHART.primary} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="day" {...axisProps} interval="preserveStartEnd" minTickGap={28} />
            <YAxis {...yAxisProps} />
            <Tooltip
              cursor={lineCursor}
              content={({ active, payload, label }) => {
                const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
                if (!active || !p) return null;
                return <ChartTip title={`Até o dia ${label}`} rows={[
                  ...(p.atual !== null ? [{ label: currentLabel, value: fmt(p.atual), color: CHART.primary }] : []),
                  ...(hasPrev ? [{ label: previousLabel, value: fmt(p.anterior), color: CHART.neutral }] : []),
                ]} />;
              }}
            />
            {hasPrev && <Line type="monotone" dataKey="anterior" stroke={CHART.neutral} strokeWidth={1.5} dot={false} isAnimationActive={false} />}
            <Area type="monotone" dataKey="atual" stroke={CHART.primary} strokeWidth={2} fill="url(#pace)" dot={false} isAnimationActive={chartAnimates()} animationDuration={600} />
            {now && now.atual !== null && <ReferenceDot x={now.day} y={now.atual} r={4.5} fill={CHART.primary} stroke={CHART.surface} strokeWidth={2} />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ChartLegend className="mt-2" items={[{ label: currentLabel, color: CHART.primary, line: true }, ...(hasPrev ? [{ label: previousLabel, color: CHART.neutral, line: true }] : [])]} />
    </div>
  );
}
