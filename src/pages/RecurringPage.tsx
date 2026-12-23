import { useState } from 'react';
import { toast } from 'sonner';
import { CalendarSync, Check, Pause, Play, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/chart-kit';
import Fab from '@/components/finance/Fab';
import RecurringDialog from '@/components/finance/RecurringDialog';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { useAccounts, useCategories } from '@/hooks/useFinanceData';
import { useCreditCards } from '@/hooks/useCreditCards';
import { usePauseRule, usePayRule, useRecurring, type RuleView } from '@/hooks/useRecurring';
import type { RecurringSuggestion } from '@/lib/recurring';
import { formatCurrency, getMonthLabel } from '@/lib/format';
import { cn } from '@/lib/utils';

const FIRST = 6;

export default function RecurringPage() {
  const { maskCurrency } = useSensitiveData();
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const { rules, suggestions, isLoading, error } = useRecurring();
  const { data: accounts = [] } = useAccounts();
  const { data: cards = [] } = useCreditCards();
  const { data: categories = [] } = useCategories();
  const pay = usePayRule();
  const pause = usePauseRule();
  const [editing, setEditing] = useState<{ rule?: RuleView; seed?: RecurringSuggestion } | null>(null);
  const [all, setAll] = useState(false);

  const active = rules.filter((r) => r.active);
  const sum = (type: string) => active.filter((r) => r.type === type).reduce((s, r) => s + r.amount, 0);
  const out = sum('expense');
  const into = sum('income');
  const toPay = active.filter((r) => r.type === 'expense' && ['pending', 'late', 'scheduled', 'waiting'].includes(r.status)).reduce((s, r) => s + (r.entry?.amount ?? r.amount), 0);
  const where = (r: { account_id: string | null; credit_card_id: string | null }) => (r.credit_card_id ? `${cards.find((c) => c.id === r.credit_card_id)?.name ?? 'Cartão'} crédito` : accounts.find((a) => a.id === r.account_id)?.name ?? '');
  const icon = (r: { type: string; category_id: string | null }) => (r.type === 'income' ? '💰' : categories.find((c) => c.id === r.category_id)?.icon ?? '🧾');
  const status = (r: RuleView): [string, string] => {
    const day = Number(r.due.slice(8, 10));
    switch (r.status) {
      case 'paid': return [r.credit_card_id ? 'Na fatura' : r.type === 'income' ? 'Recebida' : 'Paga', 'text-income'];
      case 'late': return [`Venceu dia ${day}`, 'text-expense'];
      case 'pending': return [`Vence dia ${day}`, 'text-warning'];
      case 'scheduled': return [`Automática, dia ${day}`, 'text-muted-foreground'];
      case 'waiting': return [`Entra dia ${day}`, 'text-muted-foreground'];
      case 'future': return [`A partir de ${getMonthLabel(r.start_month.slice(0, 7)).toLowerCase()}`, 'text-muted-foreground'];
      case 'skipped': return ['Apagada neste mês', 'text-muted-foreground'];
      default: return ['Pausada', 'text-muted-foreground'];
    }
  };
  const confirm = (r: RuleView) => pay.mutate(r, { onSuccess: () => toast.success(`${r.description}: ${r.type === 'income' ? 'recebida' : 'paga'}`), onError: () => toast.error('Não consegui salvar. Tente de novo.') });

  const Row = ({ r }: { r: RuleView }) => {
    const [label, tone] = status(r);
    return (
      <li className="relative flex items-center gap-3 px-4 py-3">
        <button type="button" aria-label={`Editar ${r.description}`} onClick={() => setEditing({ rule: r })} className="absolute inset-0 hover:bg-muted/40 active:bg-muted/60" />
        <span className="pointer-events-none relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-lg" aria-hidden>{icon(r)}</span>
        <span className={cn('pointer-events-none relative min-w-0 flex-1', !r.active && 'opacity-60')}>
          <span className="block truncate text-[15px] font-medium">{r.description}</span>
          <span className="block truncate text-xs text-muted-foreground"><span className={cn('font-medium', tone)}>{label}</span> · {where(r)}</span>
        </span>
        <span className={cn('pointer-events-none relative shrink-0 text-[15px] font-semibold tabular-nums', r.type === 'income' && 'text-income', !r.active && 'opacity-60')}>{r.type === 'income' && '+'}{fmt(r.entry?.amount ?? r.amount)}</span>
        {(r.status === 'pending' || r.status === 'late')
          ? <Button size="icon" variant="secondary" className="relative h-10 w-10 shrink-0 rounded-full" disabled={pay.isPending} aria-label={`Marcar ${r.description} como ${r.type === 'income' ? 'recebida' : 'paga'}`} title={r.type === 'income' ? 'Marcar como recebida' : 'Marcar como paga'} onClick={() => confirm(r)}><Check className="h-4 w-4" /></Button>
          : <Button size="icon" variant="ghost" className="relative h-10 w-10 shrink-0 rounded-full text-muted-foreground" disabled={pause.isPending} aria-label={`${r.active ? 'Pausar' : 'Retomar'} ${r.description}`} title={r.active ? 'Pausar' : 'Retomar'} onClick={() => pause.mutate({ rule: r, active: !r.active }, { onError: () => toast.error('Não consegui salvar') })}>{r.active ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</Button>}
      </li>
    );
  };
  const group = (title: string, list: RuleView[]) => list.length > 0 && (
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <h2 className="px-4 pb-2 pt-4 text-[15px] font-semibold">{title}</h2>
      <ul className="divide-y divide-border/60">{[...list].sort((a, b) => Number(b.active) - Number(a.active) || a.day - b.day).map((r) => <Row key={r.id} r={r} />)}</ul>
    </section>
  );

  return (
    <div className="space-y-4 pb-16 animate-fade-in sm:pb-0">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold sm:text-[28px]">Contas fixas</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Cadastre uma vez. O app lança todo mês.</p>
        </div>
        <Button className="hidden h-10 rounded-full px-4 sm:inline-flex" onClick={() => setEditing({})}><Plus /> Nova conta fixa</Button>
      </div>
      <Fab label="Nova conta fixa" onClick={() => setEditing({})} />

      {error ? <Panel><p className="py-6 text-center text-sm text-muted-foreground">Não consegui carregar. Recarregue a página.</p></Panel>
        : isLoading ? <div className="h-48 animate-pulse rounded-2xl bg-muted/50" /> : (
          <>
            {rules.length > 0 && (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-2xl border border-border bg-card p-4 sm:grid-cols-4 sm:p-5">
                <Fact label="Sai todo mês" value={fmt(out)} />
                <Fact label="Entra todo mês" value={fmt(into)} />
                <Fact label="Falta pagar este mês" value={fmt(toPay)} />
                <Fact label="Peso na renda fixa" value={into > 0 ? `${Math.round((out / into) * 100)}%` : '—'} />
              </dl>
            )}

            {rules.length === 0 && suggestions.length === 0 && (
              <Panel><div className="flex flex-col items-center py-8 text-center"><CalendarSync className="h-9 w-9 text-muted-foreground" /><p className="mt-4 font-semibold">Nenhuma conta fixa ainda</p><p className="mt-1 max-w-sm text-sm text-muted-foreground">Faculdade, internet, salário: tudo o que se repete todo mês.</p></div></Panel>
            )}
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {group('Despesas', rules.filter((r) => r.type === 'expense'))}
              {group('Receitas', rules.filter((r) => r.type === 'income'))}
            </div>
            {suggestions.length > 0 && (
              <Panel title="Encontrei no seu histórico" subtitle="Aparecem uma vez por mês, com valor parecido. Toque para cadastrar">
                <ul className="-mx-2 divide-y divide-border/60">
                  {(all ? suggestions : suggestions.slice(0, FIRST)).map((s) => (
                    <li key={s.key}>
                      <button type="button" onClick={() => setEditing({ seed: s })} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-muted/50">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-lg" aria-hidden>{icon(s)}</span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{s.description}</span><span className="block truncate text-xs text-muted-foreground">Dia {s.day} · {where(s)} · {s.months} meses</span></span>
                        <span className="shrink-0 text-[15px] font-semibold tabular-nums">{fmt(s.amount)}</span>
                        <Plus className="h-4 w-4 shrink-0 text-primary" />
                      </button>
                    </li>
                  ))}
                </ul>
                {suggestions.length > FIRST && <button type="button" onClick={() => setAll(!all)} className="mt-1 h-10 w-full rounded-xl text-sm font-medium text-primary hover:bg-muted/50">{all ? 'Mostrar menos' : `Ver as ${suggestions.length}`}</button>}
              </Panel>
            )}
          </>
        )}
      {editing && <RecurringDialog key={editing.rule?.id ?? editing.seed?.key ?? 'new'} rule={editing.rule} seed={editing.seed} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 truncate text-lg font-semibold tabular-nums">{value}</dd></div>;
}
