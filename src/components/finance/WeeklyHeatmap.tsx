import { useMemo } from 'react';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameMonth, isToday } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { formatCurrency } from '@/lib/format';
import { useSensitiveData } from '@/components/finance/SensitiveData';

interface WeeklyHeatmapProps {
  month: Date;
  data: Array<{ date: string; amount: number }>;
}

export default function WeeklyHeatmap({ month, data }: WeeklyHeatmapProps) {
  const { maskCurrency } = useSensitiveData();

  const days = useMemo(() => {
    const start = startOfMonth(month);
    const end = endOfMonth(month);
    const interval = eachDayOfInterval({ start, end });

    // Pad beginning of month to start on Sunday
    const startDay = start.getDay();
    const prefix = Array.from({ length: startDay }).map(() => null);

    const valuesByDate = data.reduce((acc, curr) => {
      acc[curr.date] = (acc[curr.date] || 0) + curr.amount;
      return acc;
    }, {} as Record<string, number>);

    const maxAmount = Math.max(...Object.values(valuesByDate), 1);

    const daysWithData = interval.map(date => {
      const dateStr = format(date, 'yyyy-MM-dd');
      const amount = valuesByDate[dateStr] || 0;
      const intensity = amount / maxAmount;
      return { date, dateStr, amount, intensity };
    });

    return [...prefix, ...daysWithData];
  }, [month, data]);

  const getIntensityColor = (intensity: number) => {
    if (intensity === 0) return 'bg-muted';
    if (intensity < 0.25) return 'bg-chart-expense/25';
    if (intensity < 0.5) return 'bg-chart-expense/50';
    if (intensity < 0.75) return 'bg-chart-expense/75';
    return 'bg-chart-expense';
  };

  const weekDays = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-7 gap-1">
        {weekDays.map((day, i) => (
          <div key={i} className="text-xs text-center font-medium text-muted-foreground mb-1">
            {day}
          </div>
        ))}
        {days.map((day, i) => {
          if (!day) {
            return <div key={`empty-${i}`} className="h-9 sm:h-10 rounded-[4px] sm:rounded-md opacity-20" />;
          }

          const { dateStr, amount, intensity, date } = day;
          return (
            <div
              key={dateStr}
              className="group relative h-9 sm:h-10"
            >
              <div
                className={cn(
                  'w-full h-full rounded-[4px] sm:rounded-md transition-all duration-300',
                  getIntensityColor(intensity),
                  isToday(date) && 'ring-2 ring-foreground ring-offset-2 ring-offset-card'
                )}
              />
              {/* Tooltip */}
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-popover text-popover-foreground text-xs rounded shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-10 border border-border">
                <p className="font-semibold">{format(date, "dd 'de' MMM", { locale: ptBR })}</p>
                {amount > 0 ? (
                  <p className="text-expense currency">{maskCurrency(formatCurrency(amount))}</p>
                ) : (
                  <p className="text-muted-foreground">Sem gastos</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-end gap-1.5 text-xs text-muted-foreground mt-2 font-medium">
        <span>Menos</span>
        <div className="flex gap-1">
          <div className="w-3 h-3 rounded-[3px] bg-muted" />
          <div className="w-3 h-3 rounded-[3px] bg-chart-expense/25" />
          <div className="w-3 h-3 rounded-[3px] bg-chart-expense/50" />
          <div className="w-3 h-3 rounded-[3px] bg-chart-expense/75" />
          <div className="w-3 h-3 rounded-[3px] bg-chart-expense" />
        </div>
        <span>Mais</span>
      </div>
    </div>
  );
}
