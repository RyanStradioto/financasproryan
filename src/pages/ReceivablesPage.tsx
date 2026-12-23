import { useState } from 'react';
import { toast } from 'sonner';
import { Check, Undo2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Panel } from '@/components/ui/chart-kit';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { useAccounts, useDeleteIncome } from '@/hooks/useFinanceData';
import { useReceivables, useReceivePayment } from '@/hooks/useReceivables';
import type { Receivable } from '@/lib/thirdParty';
import { formatCurrency, formatDate, getMonthLabel } from '@/lib/format';
import { cn } from '@/lib/utils';

const ACCOUNT_KEY = 'receivable-account';
const savedAccount = () => { try { return localStorage.getItem(ACCOUNT_KEY); } catch { return null; } };
const today = () => new Date().toLocaleDateString('en-CA');

export default function ReceivablesPage() {
  const { maskCurrency } = useSensitiveData();
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const { people, totalOpen, isLoading, error } = useReceivables();
  const undo = useDeleteIncome();
  const [receiving, setReceiving] = useState<Receivable | null>(null);

  const undoLast = (item: Receivable) => {
    const last = item.payments[item.payments.length - 1];
    undo.mutate(last.id, {
      onSuccess: () => toast.success(`Recebimento de ${formatCurrency(last.amount)} desfeito`),
      onError: () => toast.error('Não consegui desfazer. Tente de novo.'),
    });
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div>
        <h1 className="text-2xl font-semibold sm:text-[28px]">A receber</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">Compras que você fez para outras pessoas. Não contam nos seus gastos.</p>
      </div>

      {error ? <Panel><p className="py-6 text-center text-sm text-muted-foreground">Não consegui carregar. Recarregue a página.</p></Panel>
        : isLoading ? <div className="h-40 animate-pulse rounded-2xl bg-muted/50" />
        : people.length === 0 ? (
          <Panel>
            <div className="flex flex-col items-center py-8 text-center">
              <Users className="h-9 w-9 text-muted-foreground" />
              <p className="mt-4 font-semibold">Ninguém te deve nada</p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">Emprestou o cartão? Ao lançar ou editar a compra, ligue “É de outra pessoa”.</p>
            </div>
          </Panel>
        ) : (
          <>
            <Panel>
              <p className="text-sm text-muted-foreground">Falta receber</p>
              <p className="display-number mt-1 text-4xl font-medium">{fmt(totalOpen)}</p>
            </Panel>
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {people.map((p) => (
                <section key={p.name} className="overflow-hidden rounded-2xl border border-border bg-card">
                  <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                    <h2 className="min-w-0 truncate font-semibold">{p.name}</h2>
                    <div className="shrink-0 text-right">
                      <p className="font-semibold tabular-nums">{p.open > 0.005 ? fmt(p.open) : 'Tudo pago'}</p>
                      {p.received > 0 && <p className="text-xs tabular-nums text-muted-foreground">{fmt(p.received)} já recebido</p>}
                    </div>
                  </div>
                  <ul className="divide-y divide-border/60 border-t border-border/60">
                    {p.items.map((i) => {
                      const done = i.amount > 0 && i.open <= 0.005;
                      return (
                        <li key={i.id} className="flex items-center gap-3 px-4 py-3">
                          <div className="min-w-0 flex-1">
                            <p className={cn('line-clamp-2 break-words text-sm font-medium', done && 'text-muted-foreground')}>{i.description}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">{i.onCard ? `Fatura de ${getMonthLabel(i.month).toLowerCase()}` : formatDate(i.date)}{!done && i.received > 0 && ` · faltam ${fmt(i.open)}`}</p>
                          </div>
                          <p className={cn('shrink-0 text-sm font-semibold tabular-nums', done && 'text-muted-foreground')}>{fmt(i.amount)}</p>
                          {i.payments.length > 0 && (
                            <Button size="icon" variant="ghost" className="h-10 w-10 shrink-0 text-muted-foreground" aria-label={`Desfazer recebimento de ${i.description}`} title="Desfazer recebimento" disabled={undo.isPending} onClick={() => undoLast(i)}><Undo2 className="h-4 w-4" /></Button>
                          )}
                          {done ? <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-income"><Check className="h-4 w-4" /> Pago</span>
                            : i.amount > 0 && <Button size="sm" variant="secondary" className="h-10 shrink-0 rounded-full px-4" onClick={() => setReceiving(i)}>Recebi</Button>}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}

      {receiving && <ReceiveDialog key={receiving.id} item={receiving} onClose={() => setReceiving(null)} />}
    </div>
  );
}

function ReceiveDialog({ item, onClose }: { item: Receivable; onClose: () => void }) {
  const { data: allAccounts = [] } = useAccounts();
  const accounts = allAccounts.filter((a) => !a.archived);
  const receive = useReceivePayment();
  const [amount, setAmount] = useState(item.open.toLocaleString('pt-BR', { minimumFractionDigits: 2 }));
  const [date, setDate] = useState(today());
  const [picked, setPicked] = useState(savedAccount());
  const accountId = accounts.find((a) => a.id === picked)?.id ?? accounts.find((a) => /nubank/i.test(a.name))?.id ?? accounts[0]?.id ?? '';
  const value = parseFloat(amount.replace(/\./g, '').replace(',', '.')) || 0;
  const tooMuch = value > item.open + 0.005;

  const save = () => receive.mutate({ item, amount: value, accountId, date }, {
    onSuccess: () => {
      try { localStorage.setItem(ACCOUNT_KEY, accountId); } catch { /* sem armazenamento */ }
      toast.success(`${formatCurrency(value)} recebido de ${item.name}`);
      onClose();
    },
    onError: () => toast.error('Não consegui salvar. Tente de novo.'),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && !receive.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{item.name} te pagou</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">{item.description}. O valor entra no saldo da conta, sem contar como receita.</p>
        <div className="mt-3 space-y-3">
          <div>
            <Label htmlFor="rec-v">Valor (R$)</Label>
            <Input id="rec-v" inputMode="decimal" value={amount} className="h-11 text-base" onChange={(e) => {
              const d = e.target.value.replace(/\D/g, '').slice(0, 11);
              setAmount(d ? (parseInt(d, 10) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
            }} />
            {tooMuch && <p className="mt-1 text-xs text-warning">Faltam só {formatCurrency(item.open)} desta compra.</p>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor="rec-a">Conta</Label>
              <select id="rec-a" value={accountId} onChange={(e) => setPicked(e.target.value)} className="h-11 w-full rounded-lg border border-input bg-background px-2.5 text-base">
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <div><Label htmlFor="rec-d">Data</Label><Input id="rec-d" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11 text-base" /></div>
          </div>
          <Button className="h-11 w-full" disabled={value <= 0 || tooMuch || !accountId || !date || receive.isPending} onClick={save}>{receive.isPending ? 'Salvando...' : 'Confirmar'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
