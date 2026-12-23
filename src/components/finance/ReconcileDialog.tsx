import { useMemo, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Loader2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { AmountField, EntryFooter, EntryHeader, entryDialogClass } from '@/components/finance/EntryForm';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { useAccumulatedBalance } from '@/hooks/useAccumulatedBalance';
import { useAddExpense, useAddIncome, useDeleteExpense, useDeleteIncome, useExpenses, useIncome, useUpdateExpense, useUpdateIncome, type Account } from '@/hooks/useFinanceData';
import { supabase } from '@/integrations/supabase/client';
import { ADJUST_MARKER, findCulprits, isAdjustment, isOldAdjustment, type Culprit } from '@/lib/reconcile';
import { formatCurrency, formatDate, getMonthYear } from '@/lib/format';
import { cn } from '@/lib/utils';

const parse = (v: string) => parseFloat(v.replace(/\./g, '').replace(',', '.')) || 0;
const HINT: Record<Culprit['kind'], [text: string, action: string]> = {
  'pending-expense': ['está pendente e tem exatamente esse valor', 'Marcar como paga'],
  'pending-income': ['está pendente e tem exatamente esse valor', 'Marcar como recebida'],
  'duplicate-expense': ['parece lançada duas vezes no mesmo dia', 'Tirar a repetida'],
  'duplicate-income': ['parece lançada duas vezes no mesmo dia', 'Tirar a repetida'],
};

export default function ReconcileDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const { maskCurrency } = useSensitiveData();
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const qc = useQueryClient();
  const { data: balances, isLoading, isFetching } = useAccumulatedBalance(getMonthYear());
  const { data: expenses = [] } = useExpenses();
  const { data: income = [] } = useIncome();
  const addExpense = useAddExpense(); const addIncome = useAddIncome();
  const updateExpense = useUpdateExpense(); const updateIncome = useUpdateIncome();
  const deleteExpense = useDeleteExpense(); const deleteIncome = useDeleteIncome();
  const [typed, setTyped] = useState('');
  const [negative, setNegative] = useState(false);
  const [busy, setBusy] = useState(false);

  const app = balances?.byAccount?.[account.id] ?? 0;
  const bank = parse(typed) * (negative ? -1 : 1);
  const diff = Math.round((bank - app) * 100) / 100;
  const filled = typed !== '';
  const culprits = useMemo(() => (filled ? findCulprits(diff, account.id, expenses, income) : []), [filled, diff, account.id, expenses, income]);

  const mine = <T extends { account_id: string | null }>(rows: T[]) => rows.filter((r) => r.account_id === account.id);
  const oldE = mine(expenses).filter(isOldAdjustment);
  const oldI = mine(income).filter(isOldAdjustment);
  const old = oldE.length + oldI.length;
  const past = [...mine(expenses).filter((e) => isAdjustment(e.notes)).map((e) => ({ id: e.id, date: e.date, amount: -Number(e.amount), kind: 'e' as const })), ...mine(income).filter((i) => isAdjustment(i.notes)).map((i) => ({ id: i.id, date: i.date, amount: Number(i.amount), kind: 'i' as const }))]
    .sort((a, b) => b.date.localeCompare(a.date));

  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await work(); toast.success(done); return true; }
    catch { toast.error('Não consegui salvar. Tente de novo.'); return false; }
    finally { setBusy(false); }
  };

  const fix = (c: Culprit) => run(() => {
    if (c.kind === 'pending-expense') return updateExpense.mutateAsync({ id: c.id, status: 'concluido' });
    if (c.kind === 'pending-income') return updateIncome.mutateAsync({ id: c.id, status: 'concluido' });
    return c.kind === 'duplicate-expense' ? deleteExpense.mutateAsync(c.id) : deleteIncome.mutateAsync(c.id);
  }, c.kind.startsWith('dup') ? 'Repetida foi para a lixeira' : 'Pronto');

  const adjust = async (e: FormEvent) => {
    e.preventDefault();
    if (!filled || diff === 0) return onClose();
    const row = { date: new Date().toLocaleDateString('en-CA'), description: 'Acerto de saldo', amount: Math.abs(diff), account_id: account.id, status: 'concluido', notes: ADJUST_MARKER };
    if (await run(() => (diff > 0 ? addIncome.mutateAsync(row) : addExpense.mutateAsync(row)), `${account.name} agora bate com o banco`)) onClose();
  };

  // Um lote por tabela: ou todos mudam, ou nenhum daquela tabela muda.
  const convertOld = () => run(async () => {
    for (const [table, ids] of [['expenses', oldE.map((x) => x.id)], ['income', oldI.map((x) => x.id)]] as const) {
      if (!ids.length) continue;
      const { error } = await supabase.from(table).update({ notes: ADJUST_MARKER, description: 'Acerto de saldo' }).in('id', ids);
      if (error) throw error;
    }
    qc.invalidateQueries({ queryKey: ['expenses'] });
    qc.invalidateQueries({ queryKey: ['income'] });
  }, `${old} acertos saíram dos seus gastos e receitas`);

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className={cn(entryDialogClass, 'sm:max-w-md')}>
        <EntryHeader><DialogTitle className="text-base font-semibold">Conferir saldo: {account.name}</DialogTitle></EntryHeader>
        <form onSubmit={adjust} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-4 pb-4 sm:px-6 sm:py-5">
            <AmountField id="bank-balance" label="Quanto aparece no banco agora?" value={typed} autoFocus
              onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 11); setTyped(d ? (parseInt(d, 10) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''); }}
              aside={<button type="button" aria-pressed={negative} onClick={() => setNegative(!negative)} className={cn('h-8 rounded-full px-3 text-xs font-medium', negative ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted')}>Está negativo</button>} />

            <dl className="divide-y divide-border/60 rounded-2xl border border-border text-sm">
              <div className="flex min-h-11 items-center justify-between px-4"><dt>No FinançasPro</dt><dd className="font-semibold tabular-nums">{isLoading ? '...' : fmt(app)}</dd></div>
              {filled && <div className="flex min-h-11 items-center justify-between px-4"><dt>Diferença</dt><dd className={cn('font-semibold tabular-nums', diff === 0 ? 'text-income' : 'text-warning')}>{diff === 0 ? 'Bate certinho' : `${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff))}`}</dd></div>}
            </dl>

            {filled && diff !== 0 && (
              <div className="space-y-2" aria-live="polite">
                {culprits.map((c) => (
                  <div key={c.id} className="rounded-2xl border border-primary/40 bg-primary/[0.06] p-3.5">
                    <p className="text-sm"><b className="font-semibold">{c.description}</b> ({formatDate(c.date).slice(0, 5)}, {fmt(c.amount)}) {HINT[c.kind][0]}.</p>
                    <Button type="button" size="sm" className="mt-2.5 h-9 rounded-full px-4" disabled={busy} onClick={() => fix(c)}><Check className="h-3.5 w-3.5" /> {HINT[c.kind][1]}</Button>
                  </div>
                ))}
                <p className="px-1 text-xs text-muted-foreground">
                  {culprits.length > 0 ? 'Se não for isso, ' : diff < 0 ? 'O banco tem menos: talvez falte lançar um gasto. Se não achar, ' : 'O banco tem mais: talvez falte lançar uma entrada. Se não achar, '}
                  o acerto muda só o saldo. Não conta como gasto nem receita.
                </p>
              </div>
            )}

            {old > 0 && (
              <div className="rounded-2xl border border-border p-3.5">
                <p className="text-sm">Você tem <b className="font-semibold">{old} “Arrumando a conta”</b> nesta conta, contando como gasto ou receita de verdade.</p>
                <p className="mt-1 text-xs text-muted-foreground">Dá para transformar em acerto: o saldo não muda, só saem dos seus totais.</p>
                <Button type="button" variant="secondary" size="sm" className="mt-2.5 h-9 rounded-full px-4" disabled={busy} onClick={convertOld}>Tirar dos meus gastos</Button>
              </div>
            )}

            {past.length > 0 && (
              <details className="group">
                <summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground">Acertos anteriores ({past.length})</summary>
                <ul className="mt-2 divide-y divide-border/60">
                  {past.slice(0, 20).map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-3 py-1 text-sm"><span className="text-muted-foreground">{formatDate(a.date)}</span><span className="ml-auto tabular-nums">{a.amount > 0 ? '+' : '−'}{fmt(Math.abs(a.amount))}</span>
                      <Button type="button" size="icon" variant="ghost" className="h-10 w-10 text-muted-foreground" aria-label={`Desfazer acerto de ${formatDate(a.date)}`} title="Desfazer" disabled={busy} onClick={() => run(() => (a.kind === 'e' ? deleteExpense.mutateAsync(a.id) : deleteIncome.mutateAsync(a.id)), 'Acerto desfeito')}><Undo2 className="h-4 w-4" /></Button></li>
                  ))}
                </ul>
              </details>
            )}
          </div>
          <EntryFooter>
            <Button type="submit" className="h-12 w-full text-[15px] font-semibold sm:h-11" disabled={!filled || busy || isLoading || isFetching}>
              {(busy || (filled && isFetching)) && <Loader2 className="h-4 w-4 animate-spin" />} {!filled ? 'Digite o saldo do banco' : diff === 0 ? 'Fechar' : `Acertar ${fmt(Math.abs(diff))}`}
            </Button>
          </EntryFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
