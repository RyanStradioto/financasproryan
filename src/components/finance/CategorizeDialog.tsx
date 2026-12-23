import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { useExpenses } from '@/hooks/useFinanceData';
import { useCreditCardTransactions, useUpdateCCTransaction } from '@/hooks/useCreditCards';
import { useCategorizer } from '@/hooks/useCategorizer';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { signature } from '@/lib/categorize';
import { isNeutralTransfer } from '@/lib/investmentMarker';
import { formatCurrency } from '@/lib/format';

type Group = { key: string; title: string; total: number; expenseIds: string[]; cardIds: string[]; suggestion: string; reason?: string };

/** Mostra o que está sem categoria e aplica as sugestões depois da revisão. */
export default function CategorizeDialog() {
  const { data: expenses = [] } = useExpenses();
  const { data: cardTxns = [] } = useCreditCardTransactions();
  const { suggest, categories } = useCategorizer();
  const { maskCurrency } = useSensitiveData();
  const updateCard = useUpdateCCTransaction();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<Record<string, string>>({});

  const groups = useMemo(() => {
    const map = new Map<string, Group>();
    const add = (description: string | null, amount: number, id: string, kind: 'expenseIds' | 'cardIds') => {
      const key = signature(description ?? '') || (description ?? '').trim().toLowerCase() || 'sem descrição';
      let g = map.get(key);
      if (!g) {
        const s = suggest(description ?? '');
        g = { key, title: description || 'Sem descrição', total: 0, expenseIds: [], cardIds: [], suggestion: s?.categoryId ?? '', reason: s?.reason };
        map.set(key, g);
      }
      g.total += Number(amount);
      g[kind].push(id);
    };
    expenses.filter((e) => !e.category_id && !isNeutralTransfer(e.notes) && !/\[(Cartao de credito|FATURA_CARTAO)/i.test(e.notes ?? '')).forEach((e) => add(e.description, e.amount, e.id, 'expenseIds'));
    cardTxns.filter((t) => !t.category_id && !isNeutralTransfer(t.notes)).forEach((t) => add(t.description, t.amount, t.id, 'cardIds'));
    return [...map.values()].sort((a, b) => b.expenseIds.length + b.cardIds.length - a.expenseIds.length - a.cardIds.length);
  }, [expenses, cardTxns, suggest]);

  const count = (g: Group) => g.expenseIds.length + g.cardIds.length;
  const total = groups.reduce((s, g) => s + count(g), 0);
  if (total === 0 && !open) return null;
  const chosen = (g: Group) => choice[g.key] ?? g.suggestion;
  const ready = groups.filter((g) => chosen(g));

  const apply = async () => {
    setBusy(true);
    let ok = 0;
    try {
      for (const g of ready) {
        if (g.expenseIds.length) {
          const { error } = await supabase.from('expenses').update({ category_id: chosen(g) }).in('id', g.expenseIds);
          if (error) throw error;
        }
        // Um por vez: esta função também atualiza o espelho da compra em despesas.
        for (const id of g.cardIds) await updateCard.mutateAsync({ id, category_id: chosen(g) });
        ok += count(g);
      }
      toast.success(`${ok} lançamentos categorizados`);
      setOpen(false);
      setChoice({});
    } catch {
      toast.error(ok ? `Parei no meio: ${ok} foram salvos. Tente de novo para concluir.` : 'Não consegui salvar. Tente de novo.');
    } finally {
      setBusy(false);
      qc.invalidateQueries({ queryKey: ['expenses'] });
    }
  };

  return (
    <>
      <button onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left hover:bg-muted/60">
        <Sparkles className="h-[18px] w-[18px] shrink-0 text-primary" />
        <span className="min-w-0 flex-1 text-sm"><b className="font-semibold">{total} {total === 1 ? 'lançamento' : 'lançamentos'} sem categoria.</b> <span className="hidden text-muted-foreground sm:inline">Veja as sugestões e aplique de uma vez.</span></span>
        <span className="shrink-0 text-sm font-medium text-primary">Revisar</span>
      </button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader><DialogTitle>Categorizar lançamentos</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Sugestões com base no seu histórico, de todos os meses. Troque o que quiser antes de aplicar.</p>
          <ul className="mt-3 max-h-[52dvh] divide-y divide-border overflow-y-auto pr-1">
            {groups.map((g) => (
              <li key={g.key} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{g.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{count(g)}× · {maskCurrency(formatCurrency(g.total))}{g.reason && !choice[g.key] && ` · ${g.reason}`}</p>
                </div>
                <select
                  aria-label={`Categoria de ${g.title}`}
                  value={chosen(g)}
                  onChange={(e) => setChoice((c) => ({ ...c, [g.key]: e.target.value }))}
                  className="h-10 shrink-0 rounded-lg border border-input bg-background px-2.5 text-sm sm:w-48"
                >
                  <option value="">Deixar sem categoria</option>
                  {categories.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
                </select>
              </li>
            ))}
          </ul>
          <Button className="mt-4 h-11 w-full" disabled={busy || ready.length === 0} onClick={apply}>
            {busy ? 'Aplicando...' : `Aplicar em ${ready.reduce((s, g) => s + count(g), 0)} lançamentos`}
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
