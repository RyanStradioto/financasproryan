import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Copy, ArrowRight, CheckCheck, X, Loader2, CalendarSearch, AlertTriangle,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useExpenses, useIncome, useCategories, type Expense, type Income } from '@/hooks/useFinanceData';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import type { TablesInsert } from '@/integrations/supabase/types';
import MonthSelector from './MonthSelector';
import { formatCurrency, getMonthLabel } from '@/lib/format';
import { isNeutralTransfer } from '@/lib/investmentMarker';
import { useSensitiveData } from './SensitiveData';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

type Props = {
  type: 'expense' | 'income';
  /** Mês (YYYY-MM) atualmente aberto na página — destino dos clones. */
  targetMonth: string;
};

/** Mês anterior a um YYYY-MM. */
function prevMonthOf(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Lançamentos gerenciados por outros fluxos não podem ser clonados aqui:
 * espelhos de cartão (o clone certo é na fatura), pagamentos de fatura e
 * transferências neutras ([INVESTIMENTO] e [TRANSFERENCIA entre contas —
 * clonar uma perna criaria meia transferência órfã). Valores <= 0 (estornos)
 * também ficam fora.
 */
function isCloneable(row: { notes: string | null; amount: number }): boolean {
  const n = row.notes ?? '';
  if (n.includes('[Cartao de credito|')) return false;
  if (n.includes('[FATURA_CARTAO')) return false;
  if (isNeutralTransfer(n)) return false;
  return Number(row.amount) > 0;
}

export default function CloneTransactionsDialog({ type, targetMonth }: Props) {
  const isExpense = type === 'expense';
  const { user } = useAuth();
  const { maskCurrency } = useSensitiveData();
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const qc = useQueryClient();

  const [open, setOpen] = useState(false);
  const [sourceMonth, setSourceMonth] = useState(() => prevMonthOf(targetMonth));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<'pendente' | 'concluido'>('pendente');
  const [saving, setSaving] = useState(false);

  // Busca só a tabela da página ('__skip__' evita a query da outra).
  const { data: srcExpenses = [], isLoading: loadingExp } = useExpenses(isExpense && open ? sourceMonth : '__skip__');
  const { data: srcIncome = [], isLoading: loadingInc } = useIncome(!isExpense && open ? sourceMonth : '__skip__');
  const { data: tgtExpenses = [] } = useExpenses(isExpense && open ? targetMonth : '__skip__');
  const { data: tgtIncome = [] } = useIncome(!isExpense && open ? targetMonth : '__skip__');
  const { data: categories = [] } = useCategories();

  const loading = isExpense ? loadingExp : loadingInc;
  const sourceRows = useMemo(
    () => (isExpense ? (srcExpenses as (Expense | Income)[]) : (srcIncome as (Expense | Income)[])).filter(isCloneable),
    [isExpense, srcExpenses, srcIncome],
  );

  // "Já existe no destino": mesma descrição + mesmo valor no mês alvo.
  const targetKeys = useMemo(() => {
    const rows = isExpense ? (tgtExpenses as (Expense | Income)[]) : (tgtIncome as (Expense | Income)[]);
    return new Set(rows.map(r => `${(r.description || '').trim().toLowerCase()}|${Number(r.amount)}`));
  }, [isExpense, tgtExpenses, tgtIncome]);
  const existsInTarget = (r: Expense | Income) =>
    targetKeys.has(`${(r.description || '').trim().toLowerCase()}|${Number(r.amount)}`);

  const catById = useMemo(() => new Map(categories.map(c => [c.id, c])), [categories]);

  const toggle = (id: string) =>
    setSelected(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selectAll = () => setSelected(new Set(sourceRows.map(r => r.id)));
  const clearAll = () => setSelected(new Set());

  const selectedRows = useMemo(() => sourceRows.filter(r => selected.has(r.id)), [sourceRows, selected]);
  const selectedTotal = selectedRows.reduce((s, r) => s + Number(r.amount), 0);

  const resetAndClose = () => {
    setOpen(false);
    setSelected(new Set());
    setStatus('pendente');
  };

  const handleClone = async () => {
    if (selectedRows.length === 0 || !user) return;
    setSaving(true);
    try {
      // Mantém o dia do lançamento, limitado ao último dia do mês de destino
      // (ex.: dia 31 clonado para fevereiro vira 28/29).
      const [ty, tm] = targetMonth.split('-').map(Number);
      const lastDay = new Date(ty, tm, 0).getDate();
      const mapDate = (d: string) =>
        `${targetMonth}-${String(Math.min(Number(d.slice(8, 10)) || 1, lastDay)).padStart(2, '0')}`;

      // Clona os dados do lançamento em si; anexos e recorrência pertencem ao
      // original e não vêm junto.
      if (isExpense) {
        const payload: TablesInsert<'expenses'>[] = (selectedRows as Expense[]).map(r => ({
          user_id: user.id,
          date: mapDate(r.date),
          description: r.description,
          amount: r.amount,
          category_id: r.category_id,
          account_id: r.account_id,
          status,
          notes: r.notes,
          is_recurring: false,
        }));
        const { error } = await supabase.from('expenses').insert(payload);
        if (error) throw error;
      } else {
        const payload: TablesInsert<'income'>[] = (selectedRows as Income[]).map(r => ({
          user_id: user.id,
          date: mapDate(r.date),
          description: r.description,
          amount: r.amount,
          account_id: r.account_id,
          status,
          notes: r.notes,
        }));
        const { error } = await supabase.from('income').insert(payload);
        if (error) throw error;
      }

      qc.invalidateQueries({ queryKey: [isExpense ? 'expenses' : 'income'] });
      qc.invalidateQueries({ queryKey: ['accumulated-balance'] });
      toast.success(
        `${selectedRows.length} ${selectedRows.length === 1 ? 'lançamento clonado' : 'lançamentos clonados'} para ${getMonthLabel(targetMonth)}!`,
      );
      resetAndClose();
    } catch (e) {
      toast.error(`Erro ao clonar: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const accentText = isExpense ? 'text-expense' : 'text-income';
  const accentBg = isExpense ? 'bg-expense' : 'bg-income';
  const label = isExpense ? 'despesas' : 'receitas';

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) resetAndClose(); else { setOpen(true); setSourceMonth(prevMonthOf(targetMonth)); } }}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" aria-label="Clonar de outro mês" className="w-9 gap-1.5 px-0 sm:w-auto sm:px-3">
          <Copy className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Clonar</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg max-h-[92dvh] overflow-y-auto">
        <DialogHeader className="mb-1">
          <DialogTitle className="text-base font-semibold flex items-center gap-2.5">
            <span className={cn('w-8 h-8 rounded-xl flex items-center justify-center text-white shadow-sm', accentBg)}>
              <Copy className="w-4 h-4" />
            </span>
            Clonar {label}
          </DialogTitle>
          <p className="text-xs text-muted-foreground pt-1">
            Escolha o mês de origem, selecione o que quer repetir e clone para <strong className="first-letter:uppercase text-foreground">{getMonthLabel(targetMonth)}</strong>.
          </p>
        </DialogHeader>

        {/* Origem → destino */}
        <div className="rounded-2xl border border-border/60 bg-muted/30 p-3 space-y-2.5">
          <p className="text-[11px] font-semibold text-muted-foreground">De qual mês?</p>
          <MonthSelector month={sourceMonth} onChange={(m) => { setSourceMonth(m); setSelected(new Set()); }} />
          <div className="flex items-center justify-center gap-2 text-xs font-semibold text-muted-foreground">
            <span className="first-letter:uppercase">{getMonthLabel(sourceMonth)}</span>
            <ArrowRight className={cn('w-3.5 h-3.5', accentText)} />
            <span className={cn('first-letter:uppercase', accentText)}>{getMonthLabel(targetMonth)}</span>
          </div>
        </div>

        {/* Lista */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-muted-foreground">
              {loading ? 'Carregando…' : `${sourceRows.length} ${sourceRows.length === 1 ? 'lançamento' : 'lançamentos'} em ${getMonthLabel(sourceMonth)}`}
            </p>
            {sourceRows.length > 0 && (
              <div className="flex items-center gap-1">
                <button onClick={selectAll} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline px-1.5 py-0.5">
                  <CheckCheck className="w-3 h-3" /> Tudo
                </button>
                <button onClick={clearAll} className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:underline px-1.5 py-0.5">
                  <X className="w-3 h-3" /> Limpar
                </button>
              </div>
            )}
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : sourceRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 gap-2 text-center">
              <span className="w-12 h-12 rounded-2xl bg-muted/60 flex items-center justify-center">
                <CalendarSearch className="w-6 h-6 text-muted-foreground/60" />
              </span>
              <p className="text-sm font-semibold text-foreground">Nada para clonar</p>
              <p className="text-xs text-muted-foreground max-w-[260px]">
                Nenhum lançamento clonável em <span className="first-letter:uppercase">{getMonthLabel(sourceMonth)}</span>. Compras de cartão e investimentos não aparecem aqui.
              </p>
            </div>
          ) : (
            <div className="max-h-[280px] overflow-y-auto space-y-1.5 pr-1 scrollbar-thin">
              {sourceRows.map((r) => {
                const isSel = selected.has(r.id);
                const dup = existsInTarget(r);
                const cat = isExpense ? catById.get((r as Expense).category_id || '') : undefined;
                return (
                  <button
                    key={r.id}
                    onClick={() => toggle(r.id)}
                    className={cn(
                      'w-full flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all',
                      isSel
                        ? (isExpense ? 'border-expense/50 bg-expense/[0.07] shadow-sm' : 'border-income/50 bg-income/[0.07] shadow-sm')
                        : 'border-border/60 hover:border-border hover:bg-muted/40',
                    )}
                  >
                    {/* Check circle */}
                    <span className={cn(
                      'w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all',
                      isSel ? cn('border-transparent text-white', accentBg) : 'border-border',
                    )}>
                      {isSel && <CheckCheck className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">{r.description}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap">
                        <span>dia {Number(r.date.slice(8, 10))}</span>
                        {cat && <span className="truncate">· {cat.icon} {cat.name}</span>}
                        {dup && (
                          <span className="inline-flex items-center gap-0.5 text-warning font-semibold">
                            <AlertTriangle className="w-3 h-3" /> já existe no destino
                          </span>
                        )}
                      </p>
                    </div>
                    <span className={cn('text-sm font-semibold currency shrink-0', accentText)}>{fmt(Number(r.amount))}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Status dos clones */}
        {sourceRows.length > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/30 px-3 py-2.5">
            <p className="text-xs font-semibold text-muted-foreground">Criar como</p>
            <div className="flex rounded-lg bg-muted/70 p-0.5">
              {(['pendente', 'concluido'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setStatus(s)}
                  className={cn(
                    'px-3 py-1 rounded-md text-xs font-semibold transition-all',
                    status === s ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {s === 'pendente' ? 'Pendente' : 'Concluído'}
                </button>
              ))}
            </div>
          </div>
        )}

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            {selected.size > 0
              ? <><strong className="text-foreground">{selected.size}</strong> selecionada{selected.size !== 1 ? 's' : ''} · <span className={cn('font-semibold currency', accentText)}>{fmt(selectedTotal)}</span></>
              : 'Nenhuma selecionada'}
          </p>
          <Button
            onClick={handleClone}
            disabled={selected.size === 0 || saving}
            className={cn('text-white', accentBg, isExpense ? 'hover:bg-expense/90' : 'hover:bg-income/90')}
          >
            {saving ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Copy className="w-4 h-4 mr-1.5" />}
            Clonar para {getMonthLabel(targetMonth).split(' ')[0]}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
