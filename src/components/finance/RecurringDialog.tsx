import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { AmountField, CategoryPicker, EntryFooter, EntryHeader, EntryTabs, PaymentPicker, PickRow, Rows, entryDialogClass, type EntryType, type Payment } from '@/components/finance/EntryForm';
import { todaySP, useDeleteRule, useSaveRule, type RuleView } from '@/hooks/useRecurring';
import type { RecurringSuggestion } from '@/lib/recurring';
import { shiftMonth } from '@/lib/cardAnalysis';
import { formatCurrency, getMonthLabel } from '@/lib/format';
import { cn } from '@/lib/utils';

const mask = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const parse = (v: string) => parseFloat(v.replace(/\./g, '').replace(',', '.')) || 0;

export default function RecurringDialog({ rule, seed, onClose }: { rule?: RuleView; seed?: RecurringSuggestion; onClose: () => void }) {
  const from = rule ?? seed;
  const month = todaySP().slice(0, 7);
  const [type, setType] = useState<EntryType>((from?.type as EntryType) ?? 'expense');
  const [amount, setAmount] = useState(from ? mask(Number(from.amount)) : '');
  const [description, setDescription] = useState(from?.description ?? '');
  const [category, setCategory] = useState(from?.category_id ?? '');
  const [payment, setPayment] = useState<Payment | null>(from?.credit_card_id ? { kind: 'card', id: from.credit_card_id } : from?.account_id ? { kind: 'account', id: from.account_id } : null);
  const [day, setDay] = useState(String(from?.day ?? Number(todaySP().slice(8, 10))));
  const [auto, setAuto] = useState(rule?.auto_pay ?? false);
  // Já lançada à mão neste mês, ou com o dia passado: começa no próximo, para não duplicar nem nascer vencida.
  const [pickedStart, setStart] = useState<string | null>(rule?.start_month.slice(0, 7) ?? null);
  const passed = Number(day) < Number(todaySP().slice(8, 10));
  const start = pickedStart ?? (seed?.lastDate.startsWith(month) || passed ? shiftMonth(month, 1) : month);
  const [confirming, setConfirming] = useState(false);
  const save = useSaveRule();
  const remove = useDeleteRule();
  const busy = save.isPending || remove.isPending;
  const onCard = payment?.kind === 'card';
  const income = type === 'income';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (parse(amount) <= 0) return toast.error('Digite o valor');
    if (!description.trim()) return toast.error('Diga o que é');
    if (!payment) return toast.error(income ? 'Escolha em qual conta entra' : 'Escolha como você paga');
    save.mutate({ rule, form: {
      type, description: description.trim(), amount: parse(amount), day: Number(day), category_id: income ? null : category || null,
      account_id: onCard ? null : payment.id, credit_card_id: onCard ? payment.id : null, auto_pay: !onCard && auto, start_month: `${start}-01`,
    } }, {
      onSuccess: () => { toast.success(rule ? 'Conta fixa atualizada' : 'Conta fixa criada'); onClose(); },
      onError: () => toast.error('Não consegui salvar. Tente de novo.'),
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className={entryDialogClass} onOpenAutoFocus={(e) => { if (from) e.preventDefault(); }}>
        <EntryHeader>
          {from ? <DialogTitle className="text-base font-semibold">{rule ? 'Editar conta fixa' : 'Nova conta fixa'}</DialogTitle>
            : <><DialogTitle className="sr-only">Nova conta fixa</DialogTitle><EntryTabs<EntryType> value={type} onChange={(v) => { setType(v); if (v === 'income' && onCard) setPayment(null); }} options={[{ value: 'expense', label: 'Despesa' }, { value: 'income', label: 'Receita' }]} /></>}
        </EntryHeader>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-width:none] sm:grid sm:grid-cols-2">
            <div className="space-y-2.5 px-4 pb-2.5 sm:space-y-5 sm:px-6 sm:py-5">
              <AmountField id="rule-amount" label="Quanto por mês?" value={amount} income={income} autoFocus={!from} onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 11); setAmount(d ? mask(parseInt(d, 10) / 100) : ''); }} />
              <input aria-label="Descrição" value={description} maxLength={80} onChange={(e) => setDescription(e.target.value)} placeholder={income ? 'Ex.: salário' : 'Ex.: faculdade, internet'} autoComplete="off" className="h-12 w-full rounded-xl border border-border bg-muted/30 px-4 text-base outline-none placeholder:text-muted-foreground/70 focus:border-foreground/40" />
              {!income && <CategoryPicker value={category} onChange={setCategory} />}
            </div>
            <div className="space-y-3 px-4 pb-3 sm:space-y-5 sm:border-l sm:border-border/60 sm:px-6 sm:py-5">
              <PaymentPicker label={income ? 'Entra em' : 'Pago com'} value={payment} onChange={setPayment} noCards={income} />
              <div>
                <Rows>
                  <PickRow label="Todo dia" value={day} onChange={setDay} options={Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} />
                  {!onCard && <PickRow label="No dia" value={auto ? 'auto' : 'ask'} onChange={(v) => setAuto(v === 'auto')} options={[{ value: 'ask', label: 'Eu confirmo' }, { value: 'auto', label: income ? 'Já conta como recebida' : 'Já conta como paga' }]} />}
                  <PickRow label="Começa em" value={start} onChange={setStart} options={[...new Set([start, month, shiftMonth(month, 1), shiftMonth(month, 2)])].sort().map((m) => ({ value: m, label: getMonthLabel(m) }))} />
                </Rows>
                <p className="mt-2 px-1 text-xs text-muted-foreground">
                  {onCard ? 'Entra na fatura sozinha, no dia.' : auto ? 'Fica agendada e muda o saldo sozinha no dia. Bom para débito automático.' : 'Fica pendente até você confirmar. Se o valor vier diferente, é só ajustar na hora.'}
                  {Number(day) > 28 && ' Em mês mais curto, vale o último dia.'}
                </p>
                {!rule && seed?.lastDate.startsWith(month) && start > month && <p className="mt-1 px-1 text-xs text-muted-foreground">A deste mês você já lançou, por isso começa em {getMonthLabel(start).toLowerCase()}.</p>}
              </div>
            </div>
          </div>
          <EntryFooter>
            {rule && (
              <Button type="button" variant="ghost" disabled={busy} className={cn('h-12 px-4 text-expense hover:bg-expense/10 hover:text-expense sm:mr-auto sm:h-11', confirming && 'bg-expense/10')}
                onClick={() => { if (!confirming) return setConfirming(true); remove.mutate(rule, { onSuccess: () => { toast.success('Não vai mais se repetir', { description: 'O que você já pagou continua lançado.' }); onClose(); }, onError: () => toast.error('Não consegui excluir') }); }}>
                <Trash2 className="h-4 w-4" /> {confirming ? 'Confirmar' : 'Excluir'}
              </Button>
            )}
            <Button type="submit" disabled={busy} className="h-12 flex-1 text-[15px] font-semibold sm:h-11 sm:flex-none sm:px-8">{save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} {rule ? 'Salvar' : parse(amount) > 0 ? `Criar, ${formatCurrency(parse(amount))} por mês` : 'Criar conta fixa'}</Button>
          </EntryFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
