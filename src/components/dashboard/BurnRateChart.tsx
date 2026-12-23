import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCurrency } from '@/lib/format';
import type { BurnRatePoint } from '@/lib/dashboardAnalytics';
import { CHART, ChartLegend, ChartTip, Panel, axisProps, chartAnimates, gridProps, lineCursor, yAxisProps } from '@/components/ui/chart-kit';
import { cn } from '@/lib/utils';

interface Props {
  points: BurnRatePoint[];
  projectedTotal: number;
  willOverrun: boolean;
  monthBudget: number;
  maskCurrency: (s: string) => string;
}

/** Ritmo de gasto: real, projeção e ritmo ideal contra o orçamento do mês. */
export default function BurnRateChart({ points, projectedTotal, willOverrun, monthBudget, maskCurrency }: Props) {
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const data = useMemo(() => {
    const firstProj = points.findIndex((p) => p.isProjection);
    const lastReal = firstProj === -1 ? points.length - 1 : firstProj - 1;
    return points.map((p, i) => ({
      day: p.day,
      real: p.isProjection ? null : p.cumulativeActual,
      projected: firstProj !== -1 && i >= lastReal ? p.cumulativeActual : null,
      ideal: p.cumulativeIdeal,
    }));
  }, [points]);
  const hasProjection = data.some((d) => d.projected !== null);

  if (monthBudget === 0) {
    return (
      <Panel title="Ritmo de gasto" subtitle="Real contra o orçamento do mês" className="h-full">
        <p className="py-14 text-center text-sm text-muted-foreground">
          Defina um orçamento nas <Link to="/categorias" className="font-medium text-primary hover:underline">categorias</Link> para acompanhar o ritmo.
        </p>
      </Panel>
    );
  }

  const diff = projectedTotal - monthBudget;
  return (
    <Panel
      title="Ritmo de gasto"
      className="h-full"
      subtitle={<>{hasProjection ? 'Previsão de fechar em ' : 'Fechou em '}<b className="font-semibold text-foreground">{fmt(projectedTotal)}</b>, <span className={cn('font-medium', willOverrun ? 'text-expense' : 'text-income')}>{fmt(Math.abs(diff))} {diff > 0 ? 'acima' : 'abaixo'} do orçamento</span></>}
    >
      <div className="h-[240px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="burnReal" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={CHART.primary} stopOpacity={0.2} />
                <stop offset="100%" stopColor={CHART.primary} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="day" {...axisProps} interval="preserveStartEnd" minTickGap={24} />
            <YAxis {...yAxisProps} domain={[0, (max: number) => Math.ceil((Math.max(max, monthBudget) * 1.05) / 1000) * 1000]} />
            <Tooltip
              cursor={lineCursor}
              content={({ active, payload, label }) => {
                const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
                if (!active || !p) return null;
                return <ChartTip title={`Dia ${label}`} rows={[
                  p.real !== null ? { label: 'Real', value: fmt(p.real), color: CHART.primary } : { label: 'Projeção', value: fmt(p.projected ?? 0), color: CHART.primary },
                  { label: 'Ritmo ideal', value: fmt(p.ideal), color: CHART.neutral },
                  { label: 'Orçamento', value: fmt(monthBudget), strong: true },
                ]} />;
              }}
            />
            <ReferenceLine y={monthBudget} stroke={CHART.ink} strokeWidth={1.5} strokeDasharray="6 4" label={{ value: `Orçamento ${fmt(monthBudget)}`, position: 'insideBottomLeft', offset: 6, fill: CHART.ink, fontSize: 11 }} />
            <Line type="linear" dataKey="ideal" stroke={CHART.neutral} strokeWidth={1.5} dot={false} isAnimationActive={false} />
            <Area type="monotone" dataKey="real" stroke={CHART.primary} strokeWidth={2} fill="url(#burnReal)" dot={false} isAnimationActive={chartAnimates()} animationDuration={600} />
            <Line type="linear" dataKey="projected" stroke={CHART.primary} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ChartLegend className="mt-3" items={[{ label: 'Real', color: CHART.primary, line: true }, ...(hasProjection ? [{ label: 'Projeção', color: CHART.primary, dashed: true }] : []), { label: 'Ritmo ideal', color: CHART.neutral, line: true }]} />
    </Panel>
  );
}
