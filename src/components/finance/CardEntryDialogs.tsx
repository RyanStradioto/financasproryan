import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Check, Loader2, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import EntryForm, { AmountField, DateRow, EntryFooter, EntryHeader, EntryTabs, Rows, entryDialogClass, localToday } from '@/components/finance/EntryForm';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { useAddCreditCardTransaction, useDeleteCCTransaction, useUpdateCCTransaction, type CreditCard, type CreditCardTransaction } from '@/hooks/useCreditCards';
import { useSetThirdParty } from '@/hooks/useReceivables';
import { calcBillMonth, formatCurrency, formatDate, getMonthLabel } from '@/lib/format';
import { cleanPersonName, parseThirdParty, withThirdParty } from '@/lib/thirdParty';
import { cn } from '@/lib/utils';

const parse = (v: string) => parseFloat(v.replace(/\./g, '').replace(',', '.')) || 0;
const toMask = (v: number) => Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const maskInput = (e: ChangeEvent<HTMLInputElement>) => {
  const d = e.target.value.replace(/\D/g, '').slice(0, 11);
  return d ? toMask(parseInt(d, 10) / 100) : '';
};
const addMonths = (m: string, n: number) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** Edita uma compra (ou estorno) já lançada na fatura. */
export function CardPurchaseEditDialog({ tx, card, onClose }: { tx: CreditCardTransaction; card?: CreditCard; onClose: () => void }) {
  const update = useUpdateCCTransaction();
  const remove = useDeleteCCTransaction();
  const setThirdParty = useSetThirdParty();
  const isRefund = Number(tx.amount) < 0;
  const [description, setDescription] = useState(tx.description || '');
  const [amount, setAmount] = useState(toMask(Number(tx.amount)));
  const [date, setDate] = useState(tx.date);
  const [bill, setBill] = useState(tx.bill_month);
  const [categoryId, setCategoryId] = useState(tx.category_id || '');
  const originalOwner = parseThirdParty(tx.notes)?.name ?? '';
  const [owner, setOwner] = useState<string | null>(originalOwner || null);
  const [confirming, setConfirming] = useState(false);
  const saving = update.isPending || setThirdParty.isPending;

  const suggested = card && date ? calcBillMonth(date, Number(card.closing_day)) : bill;
  const bills = [...new Set([...Array.from({ length: 7 }, (_, i) => addMonths(suggested, i - 3)), bill, tx.bill_month])].sort();

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return toast.error('Informe a descrição');
    if (parse(amount) <= 0) return toast.error('Digite o valor');
    if (!date) return toast.error('Escolha a data');
    if (owner !== null && !cleanPersonName(owner)) return toast.error('Diga quem vai te pagar');
    try {
      await update.mutateAsync({ id: tx.id, description: description.trim(), amount: isRefund ? -parse(amount) : parse(amount), date, bill_month: bill, category_id: categoryId || null });
      const name = owner === null ? '' : cleanPersonName(owner);
      if (name !== originalOwner) await setThirdParty.mutateAsync({ tx, name });
      toast.success(isRefund ? 'Estorno atualizado' : 'Compra atualizada');
      onClose();
    } catch (err) { toast.error((err as Error).message); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className={entryDialogClass} onOpenAutoFocus={(e) => { if (window.matchMedia('(pointer: coarse)').matches) e.preventDefault(); }}>
        <EntryHeader><DialogTitle className="text-base font-semibold">{isRefund ? 'Editar estorno' : 'Editar compra'}</DialogTitle></EntryHeader>
        <EntryForm
          type="expense" idPrefix="card-edit" onSubmit={save}
          amountLabel={tx.is_installment ? `Valor da parcela ${tx.installment_number} de ${tx.total_installments}` : isRefund ? 'Valor estornado' : 'Valor'}
          amountAside={card && <span className="truncate text-xs text-muted-foreground">Cartão {card.name}</span>}
          amount={amount} onAmount={(e) => setAmount(maskInput(e))}
          description={description} onDescription={setDescription}
          categoryId={categoryId} onCategory={setCategoryId}
          payment={{ kind: 'card', id: tx.credit_card_id }}
          date={date}
          // Ao mudar a data, a fatura segue a sugestão; ainda dá para trocar à mão.
          onDate={(v) => { setDate(v); if (card && v) setBill(calcBillMonth(v, Number(card.closing_day))); }}
          bill={{ value: bill, onChange: setBill, options: bills.map((m) => ({ value: m, label: getMonthLabel(m) })) }}
          installmentInfo={bill !== suggested ? `Pela data, o normal seria a fatura de ${getMonthLabel(suggested).toLowerCase()}.` : tx.installment_group_id ? '“É de outra pessoa” vale para todas as parcelas.' : null}
          status="" onStatus={() => undefined} installments={null} onInstallments={() => undefined}
          owner={owner} onOwner={setOwner}
          notes="" attachment={null} onRemoveAttachment={() => undefined} uploading={false}
          footer={<>
            <Button type="button" variant="ghost" disabled={saving || remove.isPending} className={cn('h-12 px-4 text-expense hover:bg-expense/10 hover:text-expense sm:mr-auto sm:h-11', confirming && 'bg-expense/10')}
              onClick={() => { if (!confirming) return setConfirming(true); remove.mutate(tx.id); onClose(); }}>
              <Trash2 className="h-4 w-4" /> {confirming ? 'Confirmar exclusão' : 'Excluir'}
            </Button>
            <Button type="submit" className="h-12 flex-1 text-[15px] font-semibold sm:h-11 sm:flex-none sm:px-8" disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />} Salvar</Button>
          </>}
        />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Estorno: lança um valor NEGATIVO na fatura. Quando ela for paga, o saldo sai
 * menor (o espelho negativo devolve o valor à conta). Não vira receita.
 */
export function CardRefundDialog({ card, purchases, onBuy, onClose }: { card: CreditCard; purchases: CreditCardTransaction[]; onBuy: () => void; onClose: () => void }) {
  const add = useAddCreditCardTransaction();
  const { maskCurrency } = useSensitiveData();
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const [picked, setPicked] = useState<CreditCardTransaction | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(localToday());
  const [search, setSearch] = useState('');
  const bill = date ? calcBillMonth(date, Number(card.closing_day)) : '';

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((t) => !q || (t.description ?? '').toLowerCase().includes(q)).slice(0, 40);
  }, [purchases, search]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!picked) return toast.error('Escolha a compra que foi estornada');
    if (parse(amount) <= 0) return toast.error('Digite o valor');
    if (!date) return toast.error('Escolha a data');
    try {
      const name = picked.description || 'Compra';
      await add.mutateAsync({
        credit_card_id: card.id,
        description: /estorno|reembolso/i.test(name) ? name : `Estorno: ${name}`,
        amount: -parse(amount), amount_mode: 'total', date, bill_month: bill, category_id: picked.category_id || null, installments: 1,
        // O estorno de uma compra de outra pessoa também é dela.
        notes: withThirdParty('[ESTORNO]', parseThirdParty(picked.notes)?.name ?? null) ?? undefined,
      });
      toast.success(`Estorno de ${formatCurrency(parse(amount))} na fatura de ${getMonthLabel(bill).toLowerCase()}`);
      onClose();
    } catch (err) { toast.error((err as Error).message); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !add.isPending && onClose()}>
      <DialogContent className={entryDialogClass} onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogTitle className="sr-only">Estorno</DialogTitle>
        <EntryHeader><EntryTabs value="refund" onChange={(v) => { if (v === 'buy') onBuy(); }} options={[{ value: 'buy', label: 'Compra' }, { value: 'refund', label: 'Estorno' }]} /></EntryHeader>
        <form onSubmit={save} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:none] sm:grid sm:grid-cols-2">
            <div className="space-y-2 px-4 pb-3 sm:order-1 sm:px-6 sm:py-5">
              <p className="flex min-h-8 items-center text-[13px] font-medium text-muted-foreground">Qual compra foi estornada?</p>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input aria-label="Buscar compra" placeholder="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} className="h-11 w-full rounded-xl border border-border bg-muted/30 pl-10 pr-4 text-base outline-none focus:border-foreground/40" />
              </div>
              <ul className="h-[220px] divide-y divide-border/60 overflow-y-auto rounded-2xl border border-border sm:h-[300px]">
                {list.map((t) => {
                  const on = picked?.id === t.id;
                  return (
                    <li key={t.id}>
                      <button type="button" aria-pressed={on} onClick={() => { setPicked(t); setAmount(toMask(Number(t.amount))); }} className={cn('flex w-full items-center gap-3 px-3.5 py-2.5 text-left', on ? 'bg-foreground/10' : 'hover:bg-muted/50')}>
                        <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border', on ? 'border-foreground bg-foreground text-background' : 'border-muted-foreground/50')}>{on && <Check className="h-3 w-3" strokeWidth={3} />}</span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{t.description || 'Compra'}</span><span className="block text-xs text-muted-foreground">{formatDate(t.date).slice(0, 5)} · fatura de {getMonthLabel(t.bill_month).toLowerCase()}</span></span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">{fmt(Number(t.amount))}</span>
                      </button>
                    </li>
                  );
                })}
                {list.length === 0 && <li className="p-6 text-center text-sm text-muted-foreground">Nenhuma compra encontrada.</li>}
              </ul>
            </div>
            <div className="space-y-3 px-4 pb-4 sm:order-2 sm:border-l sm:border-border/60 sm:px-6 sm:py-5">
              <AmountField id="refund-amount" label="Quanto voltou?" value={amount} onChange={(e) => setAmount(maskInput(e))} income />
              <Rows><DateRow value={date} onChange={setDate} /></Rows>
              <p className="px-1 text-xs text-muted-foreground">{bill && `Desconta da fatura de ${getMonthLabel(bill).toLowerCase()} do ${card.name}. `}Não conta como receita.</p>
            </div>
          </div>
          <EntryFooter>
            <Button type="submit" className="h-12 w-full text-[15px] font-semibold sm:h-11 sm:w-auto sm:min-w-[220px]" disabled={add.isPending}>{add.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Lançar estorno</Button>
          </EntryFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
