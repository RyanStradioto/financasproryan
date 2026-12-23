import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCurrency } from '@/lib/format';
import { CHART, ChartLegend, ChartTip, axisProps, barCursor, barRadius, chartAnimates, gridProps, yAxisProps } from '@/components/ui/chart-kit';

export type CashflowRow = { key: string; label: string; title?: string; income: number; expenses: number };

/** Entradas × saídas em barras lado a lado; a sobra aparece no detalhe. */
export default function CashflowBars({ data, maskCurrency, height = 260, highlightKey }: {
  data: CashflowRow[]; maskCurrency: (s: string) => string; height?: number; highlightKey?: string;
}) {
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const dim = (k: string) => (highlightKey && k !== highlightKey ? 0.45 : 1);
  return (
    <div>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} barGap={3} barCategoryGap="28%">
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...yAxisProps} />
            <Tooltip
              cursor={barCursor}
              content={({ active, payload }) => {
                const d = payload?.[0]?.payload as CashflowRow | undefined;
                if (!active || !d) return null;
                return <ChartTip title={d.title ?? d.label} rows={[
                  { label: 'Receitas', value: fmt(d.income), color: CHART.income },
                  { label: 'Despesas', value: fmt(d.expenses), color: CHART.expense },
                  { label: 'Sobra', value: fmt(d.income - d.expenses), strong: true },
                ]} />;
              }}
            />
            <Bar dataKey="income" radius={barRadius} maxBarSize={22} isAnimationActive={chartAnimates()} animationDuration={500}>
              {data.map((d) => <Cell key={d.key} fill={CHART.income} fillOpacity={dim(d.key)} />)}
            </Bar>
            <Bar dataKey="expenses" radius={barRadius} maxBarSize={22} isAnimationActive={chartAnimates()} animationDuration={500}>
              {data.map((d) => <Cell key={d.key} fill={CHART.expense} fillOpacity={dim(d.key)} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ChartLegend className="mt-3" items={[{ label: 'Receitas', color: CHART.income }, { label: 'Despesas', color: CHART.expense }]} />
    </div>
  );
}
