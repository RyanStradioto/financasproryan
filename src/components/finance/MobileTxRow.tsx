import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Props = {
  icon: ReactNode;
  title: string;
  badge?: ReactNode;
  meta: ReactNode;
  amount: string;
  income?: boolean;
  /** Só o que pede atenção (pendente, agendado). */
  status?: ReactNode;
  onOpen: () => void;
  openLabel: string;
};

/** Linha de lançamento para telas pequenas. Tocar em qualquer parte abre o lançamento. */
export default function MobileTxRow({ icon, title, badge, meta, amount, income, status, onOpen, openLabel }: Props) {
  return (
    <div className="relative flex items-center gap-3 px-4 py-3">
      <button type="button" onClick={onOpen} aria-label={`${openLabel} ${title}`} className="absolute inset-0 active:bg-muted/60" />
      <span className="pointer-events-none relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-lg">{icon}</span>
      <div className="pointer-events-none relative min-w-0 flex-1">
        <p className="line-clamp-2 break-words text-[15px] font-medium leading-snug">{title}</p>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span className="truncate">{meta}</span>
          {badge}
        </div>
      </div>
      <div className="pointer-events-none relative flex shrink-0 flex-col items-end gap-1">
        <p className={cn('text-[15px] font-semibold tabular-nums', income && 'text-income')}>{amount}</p>
        {status && <div className="pointer-events-auto">{status}</div>}
      </div>
    </div>
  );
}

/** Cabeçalho de dia na lista. */
export function MobileDayHeader({ date, total }: { date: string; total?: string }) {
  return (
    <div className="flex items-center justify-between bg-muted/25 px-4 pb-1.5 pt-2.5 text-xs font-medium text-muted-foreground">
      <span className="first-letter:uppercase">{dayLabel(date)}</span>
      {total && <span className="tabular-nums">{total}</span>}
    </div>
  );
}

function dayLabel(date: string) {
  const d = new Date(`${date}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - d.getTime()) / 86_400_000);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'short' }).replace('.', '');
}
