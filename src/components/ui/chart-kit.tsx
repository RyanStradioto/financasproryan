import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Cores dos gráficos (vêm do tema; ver --chart-* em index.css). */
export const CHART = {
  income: 'hsl(var(--chart-income))',
  expense: 'hsl(var(--chart-expense))',
  neutral: 'hsl(var(--chart-neutral))',
  primary: 'hsl(var(--primary))',
  grid: 'hsl(var(--border))',
  ink: 'hsl(var(--muted-foreground))',
  surface: 'hsl(var(--card))',
};

/** Eixo compacto em pt-BR: 850 · 1,5 mil · 12 mil. */
export function axisMoney(v: number): string {
  const n = Number(v);
  if (Math.abs(n) < 1000) return String(Math.round(n));
  return `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
}

export const axisProps = { axisLine: false, tickLine: false } as const;
export const yAxisProps = { ...axisProps, width: 52, tickFormatter: axisMoney, tickCount: 5 } as const;
export const gridProps = { stroke: CHART.grid, vertical: false } as const;
export const barCursor = { fill: 'hsl(var(--muted) / 0.6)' };
export const lineCursor = { stroke: CHART.ink, strokeWidth: 1, strokeOpacity: 0.5 };
/** Ponta arredondada, base reta. */
export const barRadius: [number, number, number, number] = [4, 4, 0, 0];

export type TipRow = { label: string; value: string; color?: string; strong?: boolean };

export function ChartTip({ title, rows }: { title: string; rows: TipRow[] }) {
  return (
    <div className="min-w-[168px] rounded-xl border border-border bg-popover px-3 py-2.5 text-xs shadow-lg">
      <p className="mb-1.5 font-medium text-muted-foreground">{title}</p>
      <div className="space-y-1">
        {rows.map((r) => (
          <div key={r.label} className={cn('flex items-center justify-between gap-5', r.strong && 'border-t border-border pt-1')}>
            <span className="flex items-center gap-2 text-muted-foreground">
              {r.color && <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />}
              {r.label}
            </span>
            <span className="font-semibold tabular-nums text-foreground">{r.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChartLegend({ items, className }: { items: Array<{ label: string; color: string; dashed?: boolean; line?: boolean }>; className?: string }) {
  return (
    <div className={cn('flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground', className)}>
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          {i.line || i.dashed
            ? <span className="w-3.5" style={{ borderTop: `2px ${i.dashed ? 'dashed' : 'solid'} ${i.color}` }} />
            : <span className="h-2 w-2 rounded-full" style={{ background: i.color }} />}
          {i.label}
        </span>
      ))}
    </div>
  );
}

export function useIsMobile(breakpoint = 640) {
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < breakpoint);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
    const on = () => setMobile(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [breakpoint]);
  return mobile;
}

/** Desliga a animação dos gráficos para quem pede menos movimento. */
export const chartAnimates = () =>
  typeof window === 'undefined' || !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Painel padrão: título, apoio, ação e conteúdo. */
export function Panel({ title, subtitle, action, children, className, bodyClassName }: {
  title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string;
}) {
  return (
    <section className={cn('min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5', className)}>
      {(title || action) && (
        <header className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold leading-tight">{title}</h2>}
            {subtitle && <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}
