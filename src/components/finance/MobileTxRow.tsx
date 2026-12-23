import type { ReactNode } from 'react';
import { MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

type Props = {
  icon: ReactNode;
  title: string;
  badge?: ReactNode;
  meta: ReactNode;
  amount: string;
  income?: boolean;
  status?: ReactNode;
  /** Informação extra mostrada no menu (ex.: horas de trabalho). */
  note?: string;
  onEdit?: () => void;
  onDelete?: () => void;
};

/** Linha compacta de lançamento para telas pequenas. */
export default function MobileTxRow({ icon, title, badge, meta, amount, income, status, note, onEdit, onDelete }: Props) {
  return (
    <div className="flex items-center gap-3 py-3 pl-4 pr-1.5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-lg">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="truncate text-[15px] font-medium">{title}</p>
          {badge}
        </div>
        <div className="-ml-1.5 mt-0.5 flex min-w-0 items-center overflow-hidden text-xs text-muted-foreground">{meta}</div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <p className={cn('text-[15px] font-semibold tabular-nums', income && 'text-income')}>{amount}</p>
        {status}
      </div>
      {onEdit || onDelete ? (
        <Popover>
          <PopoverTrigger asChild>
            <button aria-label={`Ações de ${title}`} className="flex h-10 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted">
              <MoreVertical className="h-4 w-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-44 p-1">
            {note && <p className="border-b border-border px-3 py-2 text-xs text-muted-foreground">{note}</p>}
            {onEdit && <PopoverClose asChild><button onClick={onEdit} className="flex h-10 w-full items-center gap-2.5 rounded-md px-3 text-sm hover:bg-muted"><Pencil className="h-4 w-4" /> Editar</button></PopoverClose>}
            {onDelete && <PopoverClose asChild><button onClick={onDelete} className="flex h-10 w-full items-center gap-2.5 rounded-md px-3 text-sm text-expense hover:bg-expense/10"><Trash2 className="h-4 w-4" /> Excluir</button></PopoverClose>}
          </PopoverContent>
        </Popover>
      ) : <span className="w-2.5 shrink-0" />}
    </div>
  );
}
