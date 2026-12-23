/**
 * Anomaly Alerts — highlights expenses that are unusually high vs the user's average.
 *
 * Helps catch typos (R$340 instead of R$34) or atypical spending.
 */

import { AlertTriangle, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Anomaly } from '@/lib/dashboardAnalytics';

interface CategoryRef {
  id: string;
  name: string;
  icon: string;
}

interface Props {
  anomalies: Anomaly[];
  categories: CategoryRef[];
  maskCurrency: (s: string) => string;
}

export default function AnomalyAlerts({ anomalies, categories, maskCurrency }: Props) {
  if (anomalies.length === 0) return null;

  const catMap: Record<string, CategoryRef> = {};
  for (const c of categories) catMap[c.id] = c;

  return (
    <div>
      <div className="flex items-center gap-2.5 mb-4">
        <div>
          <h3 className="text-[15px] font-semibold leading-tight">Gastos atípicos</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {anomalies.length} despesa{anomalies.length !== 1 ? 's' : ''} acima do habitual
          </p>
        </div>
      </div>

      <div className="divide-y divide-border">
        {anomalies.map((a, i) => {
          const cat = a.category_id ? catMap[a.category_id] : null;
          return (
            <div key={i} className="rounded-xl bg-card/60 border border-border/40 px-3 py-2.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-warning/10 border border-warning/20 flex items-center justify-center text-base shrink-0">
                {cat?.icon || '⚠️'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate">{a.description}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {formatDate(a.date)} · {cat?.name || 'Sem categoria'} · média {maskCurrency(formatCurrency(a.averageForCategory))}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm font-semibold tabular-nums text-warning">
                  {maskCurrency(formatCurrency(a.amount))}
                </p>
                <p className="text-xs text-warning/80 font-semibold">
                  {a.multiplier.toFixed(1)}x a média
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground mt-3 italic">
        Verifique se esses lançamentos estão corretos ou se houve erro de digitação.
      </p>
    </div>
  );
}
