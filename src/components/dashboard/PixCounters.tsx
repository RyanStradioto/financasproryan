/**
 * Pix Counterparties — top 5 people you send to / receive from.
 *
 * Aggregates Pix transactions by counterparty name.
 * Shows net balance (positive = receives more than sends).
 */

import { Users, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCurrency } from '@/lib/format';
import type { PixCounterparty } from '@/lib/dashboardAnalytics';

interface Props {
  counterparties: PixCounterparty[];
  maskCurrency: (s: string) => string;
  maskText: (s: string) => string;
  isVisible: boolean;
  limit?: number;
}

export default function PixCounters({ counterparties, maskCurrency, maskText, isVisible, limit = 5 }: Props) {
  const top = counterparties.slice(0, limit);

  if (top.length === 0) return null;

  return (
    <div>
      <div className="flex items-center gap-2.5 mb-4">
        <div>
          <h3 className="text-[15px] font-semibold leading-tight">Contatos no Pix</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Saldo líquido por pessoa</p>
        </div>
      </div>

      <div className="divide-y divide-border">
        {top.map(p => {
          const isPositive = p.net >= 0;
          const initial = p.name.slice(0, 1).toUpperCase();
          return (
            <div key={p.name} className="py-2.5 flex items-center gap-3 transition-colors">
              <div className={cn(
                'w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold shrink-0',
                isPositive ? 'bg-income/15 text-income' : 'bg-expense/15 text-expense',
              )}>
                {initial}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">
                  {isVisible ? p.name : maskText(p.name)}
                </p>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {p.totalIn > 0 && (
                    <span className="flex items-center gap-0.5 text-income">
                      <ArrowDownRight className="w-2.5 h-2.5" />
                      {maskCurrency(formatCurrency(p.totalIn))}
                    </span>
                  )}
                  {p.totalOut > 0 && (
                    <span className="flex items-center gap-0.5 text-expense">
                      <ArrowUpRight className="w-2.5 h-2.5" />
                      {maskCurrency(formatCurrency(p.totalOut))}
                    </span>
                  )}
                  <span className="text-muted-foreground/60">· {p.transactions}x</span>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className={cn('text-sm font-semibold tabular-nums', isPositive ? 'text-income' : 'text-expense')}>
                  {isPositive ? '+' : ''}{maskCurrency(formatCurrency(p.net))}
                </p>
                <p className="text-xs text-muted-foreground">saldo</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
