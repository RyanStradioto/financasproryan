import { cn } from '@/lib/utils';
import { formatCurrency } from '@/lib/format';
import { useSensitiveData } from '@/components/finance/SensitiveData';

interface BudgetRingsProps {
  budgets: Array<{ name: string; icon?: string; spent: number; budget: number }>;
}

const R = 30;
const C = 2 * Math.PI * R;

/** Um anel por categoria: quanto do orçamento já foi e quanto ainda resta. */
export default function BudgetRings({ budgets }: BudgetRingsProps) {
  const { maskCurrency } = useSensitiveData();
  const rows = budgets.filter((b) => b.budget > 0).sort((a, b) => b.spent / b.budget - a.spent / a.budget);
  if (rows.length === 0) return null;

  return (
    <ul className="grid grid-cols-[repeat(auto-fit,minmax(96px,1fr))] gap-x-2 gap-y-5">
      {rows.map((b) => {
        const pct = b.spent / b.budget;
        const over = b.spent > b.budget;
        const left = Math.abs(b.budget - b.spent);
        const stroke = over ? 'hsl(var(--chart-expense))' : pct >= 0.85 ? 'hsl(var(--warning))' : 'hsl(var(--chart-income))';
        const fmt = (v: number) => maskCurrency(formatCurrency(v));
        return (
          <li key={b.name} className="flex flex-col items-center text-center" title={`${b.name}: ${fmt(b.spent)} de ${fmt(b.budget)}`}>
            <div className="relative h-[72px] w-[72px]">
              <svg viewBox="0 0 72 72" className="h-full w-full -rotate-90" role="img" aria-label={`${b.name}: ${Math.round(pct * 100)}% do orçamento`}>
                <circle cx="36" cy="36" r={R} fill="none" stroke={stroke} strokeOpacity={0.16} strokeWidth={5} />
                <circle cx="36" cy="36" r={R} fill="none" stroke={stroke} strokeWidth={5} strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - Math.min(1, pct))} />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-2xl" aria-hidden>{b.icon}</span>
            </div>
            <p className="mt-2 w-full truncate text-xs font-medium">{b.name}</p>
            <p className="mt-0.5 text-xs font-semibold tabular-nums">{fmt(left)}</p>
            <p className={cn('text-xs', over ? 'text-expense' : 'text-muted-foreground')}>{over ? 'acima' : 'restam'}</p>
          </li>
        );
      })}
    </ul>
  );
}
