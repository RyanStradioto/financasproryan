import { Link } from 'react-router-dom';
import { TrendingUpDown } from 'lucide-react';
import { useForecast } from '@/hooks/useForecast';
import { useSensitiveData } from './SensitiveData';
import { formatCurrency, formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Só aparece com renda fixa cadastrada: sem ela, a previsão assustaria à toa. */
export default function ForecastBanner() {
  const { data, hasFixedIncome } = useForecast();
  const { maskCurrency } = useSensitiveData();
  if (!data || !hasFixedIncome) return null;
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const risk = data.low.balance < 0;
  return (
    <Link to="/previsao" className={cn('flex w-full items-center gap-3 rounded-2xl border bg-card px-4 py-3 hover:bg-muted/60', risk ? 'border-expense/50' : 'border-border')}>
      <TrendingUpDown className={cn('h-[18px] w-[18px] shrink-0', risk ? 'text-expense' : 'text-primary')} />
      <span className="min-w-0 flex-1 text-sm">
        {risk
          ? <><b className="font-semibold">Pode faltar dinheiro em {formatDate(data.negativeOn ?? data.low.date).slice(0, 5)}.</b> <span className="text-muted-foreground">O pior seria {fmt(data.low.balance)}.</span></>
          : <><b className="font-semibold tabular-nums">{fmt(data.months[0].end)}</b> <span className="text-muted-foreground">previstos para o fim do mês.</span></>}
      </span>
      <span className="shrink-0 text-sm font-medium text-primary">Ver</span>
    </Link>
  );
}
