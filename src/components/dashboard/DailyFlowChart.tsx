import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCurrency } from '@/lib/format';
import { CHART, ChartLegend, ChartTip, Panel, axisProps, barCursor, chartAnimates, gridProps, yAxisProps } from '@/components/ui/chart-kit';

interface Transaction { date: string; amount: number }
interface Props { income: Transaction[]; expenses: Transaction[]; month: string; maskCurrency: (s: string) => string }

/** Entradas para cima e saídas para baixo, dia a dia. */
export default function DailyFlowChart({ income, expenses, month, maskCurrency }: Props) {
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const [y, m] = month.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const now = new Date();
  const today = now.getFullYear() === y && now.getMonth() + 1 === m ? now.getDate() : null;

  const data = useMemo(() => {
    const sum = (rows: Transaction[]) => {
      const acc: Record<number, number> = {};
      rows.forEach((t) => { if (t.date?.startsWith(month)) { const d = Number(t.date.slice(8, 10)); acc[d] = (acc[d] || 0) + t.amount; } });
      return acc;
    };
    const inc = sum(income), exp = sum(expenses);
    let run = 0;
    return Array.from({ length: lastDay }, (_, i) => {
      const d = i + 1;
      run += (inc[d] || 0) - (exp[d] || 0);
      return { day: d, entrou: inc[d] || 0, saiu: -(exp[d] || 0), balance: run };
    });
  }, [income, expenses, month, lastDay]);

  const peak = data.reduce((a, d) => (d.saiu < a.saiu ? d : a), data[0]);
  const hasData = data.some((d) => d.entrou || d.saiu);

  return (
    <Panel title="Movimento por dia" subtitle={hasData && peak.saiu < 0 ? <>Dia mais pesado: <b className="font-semibold text-foreground">{peak.day}</b>, com {fmt(-peak.saiu)} em gastos</> : 'Entradas para cima, saídas para baixo'}>
      {!hasData ? (
        <p className="py-14 text-center text-sm text-muted-foreground">Nenhuma movimentação neste mês.</p>
      ) : (
        <>
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 16, right: 0, left: 0, bottom: 0 }} stackOffset="sign" barCategoryGap="22%">
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="day" {...axisProps} interval="preserveStartEnd" minTickGap={18} />
                <YAxis {...yAxisProps} />
                <Tooltip
                  cursor={barCursor}
                  content={({ active, payload, label }) => {
                    const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
                    if (!active || !p) return null;
                    return <ChartTip title={`Dia ${label}`} rows={[
                      { label: 'Entrou', value: fmt(p.entrou), color: CHART.income },
                      { label: 'Saiu', value: fmt(-p.saiu), color: CHART.expense },
                      { label: 'Resultado até aqui', value: fmt(p.balance), strong: true },
                    ]} />;
                  }}
                />
                {today && <ReferenceLine x={today} stroke={CHART.ink} strokeDasharray="6 4" label={{ value: 'Hoje', position: 'top', fill: CHART.ink, fontSize: 11 }} />}
                <Bar dataKey="entrou" stackId="a" fill={CHART.income} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={chartAnimates()} animationDuration={500} />
                <Bar dataKey="saiu" stackId="a" fill={CHART.expense} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={chartAnimates()} animationDuration={500} />
                <ReferenceLine y={0} stroke={CHART.ink} strokeOpacity={0.5} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ChartLegend className="mt-3" items={[{ label: 'Entrou', color: CHART.income }, { label: 'Saiu', color: CHART.expense }]} />
        </>
      )}
    </Panel>
  );
}
