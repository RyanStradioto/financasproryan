import { Link } from 'react-router-dom';
import { Users } from 'lucide-react';
import { useReceivables } from '@/hooks/useReceivables';
import { useSensitiveData } from './SensitiveData';
import { formatCurrency } from '@/lib/format';

/** Sem mês: total a receber. Com mês: quanto daquele mês ficou fora dos seus gastos. */
export default function ReceivableBanner({ month }: { month?: string }) {
  const { people, totalOpen } = useReceivables();
  const { maskCurrency } = useSensitiveData();
  const outside = month ? people.flatMap((p) => p.items).filter((i) => i.month === month).reduce((s, i) => s + i.amount, 0) : 0;
  const value = month ? outside : totalOpen;
  if (value <= 0.005) return null;
  const who = people.filter((p) => p.open > 0.005);
  return (
    <Link to="/a-receber" className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 hover:bg-muted/60">
      <Users className="h-[18px] w-[18px] shrink-0 text-primary" />
      <span className="min-w-0 flex-1 text-sm">
        <b className="font-semibold tabular-nums">{maskCurrency(formatCurrency(value))}</b>{' '}
        <span className="text-muted-foreground">{month ? 'de outras pessoas, fora deste total.' : `a receber de ${who.length === 1 ? who[0].name : `${who.length} pessoas`}.`}</span>
      </span>
      <span className="shrink-0 text-sm font-medium text-primary">Ver</span>
    </Link>
  );
}
