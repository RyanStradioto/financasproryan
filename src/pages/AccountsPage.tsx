import { useState, useMemo } from 'react';
import { useAccounts, useAddAccount, useUpdateAccount, useIncome, useExpenses } from '@/hooks/useFinanceData';
import { useAccumulatedBalance } from '@/hooks/useAccumulatedBalance';
import { formatCurrency, getMonthYear } from '@/lib/format';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Plus, Landmark, Scale, Pencil, Trash2, ChevronDown, ChevronUp, AlertTriangle, Search } from 'lucide-react';
import { toast } from 'sonner';
import ReconcileDialog from '@/components/finance/ReconcileDialog';
import { accountBrandFromRow, getAccountBrandPresets, resolveAccountBrand } from '@/lib/accountBrand';

export default function AccountsPage() {
  const { maskCurrency } = useSensitiveData();
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const { data: accounts = [] } = useAccounts();
  const { data: income = [] } = useIncome();
  const { data: allExpenses = [] } = useExpenses();
  const addAccount = useAddAccount();
  const updateAccount = useUpdateAccount();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🏦');
  const [initialBalance, setInitialBalance] = useState('');

  // Edit state
  const [editOpen, setEditOpen] = useState(false);
  const [editId, setEditId] = useState('');
  const [editName, setEditName] = useState('');
  const [editInitialBalance, setEditInitialBalance] = useState('');

  // Delete confirmation state
  const [confirmDeleteAcc, setConfirmDeleteAcc] = useState<typeof accounts[0] | null>(null);
  const BRAND_PRESETS = getAccountBrandPresets().filter((preset) =>
    ['nubank', 'alelo', 'vr', 'caju', 'itau', 'bradesco', 'santander'].includes(preset.name),
  );
  const PRESET_LABELS: Record<string, string> = {
    nubank: 'Nubank',
    alelo: 'Alelo',
    vr: 'VR',
    caju: 'Caju',
    itau: 'Itaú',
    bradesco: 'Bradesco',
    santander: 'Santander',
  };

  const ICONS = ['🏦', '💳', '💰', '🏧', '📱', '🏛️'];

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await addAccount.mutateAsync({
        name,
        icon: resolveAccountBrand(name, undefined, icon).icon,
        color: resolveAccountBrand(name).color,
        initial_balance: parseFloat(initialBalance.replace(',', '.')) || 0,
      });
      toast.success('Conta criada!');
      setName('');
      setIcon('🏦');
      setInitialBalance('');
      setOpen(false);
    } catch (err) {
      const error = err as Error;
      toast.error(error.message);
    }
  };

  const openEdit = (acc: typeof accounts[0]) => {
    setEditId(acc.id);
    setEditName(acc.name);
    setEditInitialBalance(String(Number(acc.initial_balance) || 0).replace('.', ','));
    setEditOpen(true);
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const newBalance = parseFloat(editInitialBalance.replace(',', '.'));
      await updateAccount.mutateAsync({
        id: editId,
        name: editName,
        initial_balance: isNaN(newBalance) ? 0 : newBalance,
        color: resolveAccountBrand(editName).color,
        icon: resolveAccountBrand(editName).icon,
      });
      toast.success('Conta atualizada!');
      setEditOpen(false);
    } catch (err) {
      const error = err as Error;
      toast.error(error.message);
    }
  };

  const handleDeleteAccount = async () => {
    if (!confirmDeleteAcc) return;
    try {
      await updateAccount.mutateAsync({ id: confirmDeleteAcc.id, archived: true });
      toast.success(`Conta "${confirmDeleteAcc.name}" arquivada.`);
      setConfirmDeleteAcc(null);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const [reconciling, setReconciling] = useState<typeof accounts[0] | null>(null);
  const activeAccounts = accounts.filter(a => !a.archived);

  const totalIncomeAll = income.filter(i => i.status === 'concluido').reduce((s, i) => s + Number(i.amount), 0);
  const totalExpensesAll = allExpenses.filter(e => e.status === 'concluido').reduce((s, e) => s + Number(e.amount), 0);
  const totalInitialBalance = activeAccounts.reduce((s, a) => s + Number(a.initial_balance), 0);

  // ── Diagnóstico de Saldo ──────────────────────────────────────────────────
  // Mesmo cálculo da Dashboard. Aportes já entram como despesa [INVESTIMENTO];
  // somar também as movimentações de investimento descontava duas vezes.
  const { data: diagData } = useAccumulatedBalance(getMonthYear());
  const globalBalance = diagData?.total ?? totalInitialBalance + totalIncomeAll - totalExpensesAll;
  const [showDiag, setShowDiag] = useState(false);
  const [diagSearch, setDiagSearch] = useState('');

  const diagExpenses = diagData?._debug?.realExpenses ?? [];
  const diagIncome   = diagData?._debug?.incomeRows   ?? [];

  // Detecta descrições repetidas (possíveis duplicatas)
  const duplicateDescs = useMemo(() => {
    const counts: Record<string, number> = {};
    diagExpenses.forEach(e => {
      const key = (e.description ?? '').toLowerCase().trim();
      counts[key] = (counts[key] || 0) + 1;
    });
    return new Set(Object.entries(counts).filter(([, n]) => n > 1).map(([k]) => k));
  }, [diagExpenses]);

  const filteredDiagExpenses = useMemo(() => {
    const q = diagSearch.toLowerCase().trim();
    return diagExpenses
      .filter(e => !q || (e.description ?? '').toLowerCase().includes(q))
      .sort((a, b) => b.amount - a.amount);
  }, [diagExpenses, diagSearch]);

  const filteredDiagIncome = useMemo(() => {
    const q = diagSearch.toLowerCase().trim();
    return diagIncome
      .filter(i => !q || (i.description ?? '').toLowerCase().includes(q))
      .sort((a, b) => b.amount - a.amount);
  }, [diagIncome, diagSearch]);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold sm:text-[28px]">Contas</h1>
          <p className="text-sm text-muted-foreground">Quanto tem em cada uma, e se bate com o banco</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" className="w-full sm:w-auto" data-tutorial-target="new-account"><Plus className="w-4 h-4 mr-1" />Nova Conta</Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader><DialogTitle>Nova Conta</DialogTitle></DialogHeader>
            <form onSubmit={handleAdd} className="space-y-4">
              <div className="space-y-1.5">
                <Label>Ícone</Label>
                <div className="flex gap-2">
                  {ICONS.map(i => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setIcon(i)}
                      className={`w-10 h-10 rounded-lg text-lg flex items-center justify-center transition-all ${icon === i ? 'bg-primary/10 ring-2 ring-primary' : 'bg-muted hover:bg-muted/80'}`}
                    >{i}</button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <Label>Banco/Carteira</Label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {BRAND_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => {
                        setName(PRESET_LABELS[preset.name] || preset.name);
                        setIcon(preset.icon);
                      }}
                      className="flex items-center gap-2 rounded-xl border border-border/70 bg-card px-2.5 py-2 text-left transition-all hover:border-primary/40 hover:bg-primary/5"
                    >
                      <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-md border border-border/60 bg-background/70 p-1">
                        {preset.logoUrl ? (
                          <img src={preset.logoUrl} alt={preset.name} className="h-full w-full object-contain" />
                        ) : (
                          <span className="text-sm">{preset.icon}</span>
                        )}
                      </span>
                      <span className="truncate text-xs font-semibold">{PRESET_LABELS[preset.name] || preset.name}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Nome</Label>
                <Input value={name} onChange={e => setName(e.target.value)} placeholder="Ex: Nubank" required />
              </div>
              <div className="space-y-1.5">
                <Label>Saldo Inicial (R$)</Label>
                <Input value={initialBalance} onChange={e => setInitialBalance(e.target.value)} placeholder="0,00" className="font-mono" />
              </div>
              <Button type="submit" className="w-full" disabled={addAccount.isPending}>Criar</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Edit Account Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Editar Conta</DialogTitle></DialogHeader>
          <form onSubmit={handleEdit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Nome</Label>
              <Input value={editName} onChange={e => setEditName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>Saldo Inicial (R$)</Label>
              <Input value={editInitialBalance} onChange={e => setEditInitialBalance(e.target.value)} placeholder="0,00" className="font-mono" />
              <p className="text-xs text-muted-foreground mt-1">
                Quanto havia na conta antes do primeiro lançamento. Para corrigir o saldo de hoje, use “Conferir com o banco”.
              </p>
            </div>
            <Button type="submit" className="w-full" disabled={updateAccount.isPending}>Salvar Alterações</Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Account Dialog */}
      <Dialog open={!!confirmDeleteAcc} onOpenChange={(o) => !o && setConfirmDeleteAcc(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Excluir conta?</DialogTitle></DialogHeader>
          <div className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
            <Trash2 className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">{confirmDeleteAcc?.name}</p>
              <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                A conta será arquivada e sai da lista. As receitas e despesas já lançadas são preservadas no histórico. Você pode recriar a conta depois se precisar.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDeleteAcc(null)}>Cancelar</Button>
            <Button onClick={handleDeleteAccount} disabled={updateAccount.isPending} className="bg-destructive text-destructive-foreground hover:bg-destructive/90 gap-1.5">
              <Trash2 className="w-4 h-4" /> Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {activeAccounts.length > 0 && (
        <>
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <p className="text-sm text-muted-foreground">Saldo em todas as contas</p>
            <p className={`display-number mt-1.5 text-[38px] font-medium sm:text-[44px] ${globalBalance >= 0 ? '' : 'text-expense'}`}>{fmt(globalBalance)}</p>
            <p className="mt-2 text-xs text-muted-foreground">Desde o começo: {fmt(totalIncomeAll)} entraram e {fmt(totalExpensesAll)} saíram{totalInitialBalance !== 0 && `, com saldo inicial de ${fmt(totalInitialBalance)}`}.</p>
          </section>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {activeAccounts.map(acc => {
              const brand = accountBrandFromRow(acc);
              const accIncome = income.filter(i => i.account_id === acc.id && i.status === 'concluido').reduce((s, i) => s + Number(i.amount), 0);
              const accExpenses = allExpenses.filter(e => e.account_id === acc.id && e.status === 'concluido').reduce((s, e) => s + Number(e.amount), 0);
              const currentBalance = diagData?.byAccount?.[acc.id] ?? Number(acc.initial_balance) + accIncome - accExpenses;
              return (
                <section key={acc.id} className="rounded-2xl border border-border bg-card p-4 sm:p-5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full" style={{ background: brand.logoUrl ? '#fff' : undefined }}>{brand.logoUrl ? <img src={brand.logoUrl} alt="" className="h-5 w-6 object-contain" /> : <span className="text-xl" aria-hidden>{brand.icon}</span>}</span>
                    <h2 className="min-w-0 flex-1 truncate font-semibold">{acc.name}</h2>
                    <button type="button" onClick={() => openEdit(acc)} aria-label={`Editar ${acc.name}`} title="Editar conta" className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><Pencil className="h-4 w-4" /></button>
                    <button type="button" onClick={() => setConfirmDeleteAcc(acc)} aria-label={`Excluir ${acc.name}`} title="Excluir conta" className="-mr-2 flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-expense/10 hover:text-expense"><Trash2 className="h-4 w-4" /></button>
                  </div>
                  <p className={`mt-3 text-2xl font-semibold tabular-nums ${currentBalance >= 0 ? '' : 'text-expense'}`}>{fmt(currentBalance)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{fmt(accIncome)} entraram · {fmt(accExpenses)} saíram</p>
                  <Button variant="secondary" className="mt-4 h-10 w-full rounded-full" onClick={() => setReconciling(acc)}><Scale className="h-4 w-4" /> Conferir com o banco</Button>
                </section>
              );
            })}
          </div>
        </>
      )}
      {reconciling && <ReconcileDialog key={reconciling.id} account={reconciling} onClose={() => setReconciling(null)} />}

      {activeAccounts.length === 0 && (
        <div className="text-center py-12 text-muted-foreground">
          <Landmark className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>Adicione sua primeira conta bancária</p>
        </div>
      )}

      {/* ── Diagnóstico de Saldo ─────────────────────────────────────────── */}
      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <button
          className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-muted/50 transition-colors"
          onClick={() => setShowDiag(v => !v)}
        >
          <div className="flex items-center gap-2.5">
            <Search className="w-4 h-4 text-muted-foreground shrink-0" />
            <div>
              <p className="text-sm font-semibold text-foreground">Diagnóstico de Saldo</p>
              <p className="text-xs text-muted-foreground">
                Todos os lançamentos somados no saldo, para procurar repetidos
              </p>
            </div>
          </div>
          {showDiag ? <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" /> : <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />}
        </button>

        {showDiag && (
          <div className="px-4 pb-4 space-y-4 border-t border-border/60">
            {/* Resumo */}
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              {[
                { label: 'Saldo inicial', value: diagData?._debug?.totalInitialBalance ?? 0, color: '' },
                { label: 'Total receitas', value: diagData?._debug?.totalIncome ?? 0, color: 'text-income' },
                { label: 'Total despesas', value: diagData?._debug?.totalRealExpenses ?? 0, color: 'text-expense' },
                { label: 'Saldo calculado', value: diagData?.total ?? 0, color: (diagData?.total ?? 0) >= 0 ? 'text-income' : 'text-expense' },
              ].map(item => (
                <div key={item.label} className="rounded-xl bg-background/60 border border-border/50 p-3">
                  <p className="text-muted-foreground mb-1">{item.label}</p>
                  <p className={`font-semibold font-mono tabular-nums ${item.color}`}>{formatCurrency(item.value)}</p>
                </div>
              ))}
            </div>

            {/* Busca */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
              <input
                value={diagSearch}
                onChange={e => setDiagSearch(e.target.value)}
                placeholder="Buscar lançamento (ex: tenis, adidas...)"
                className="w-full pl-9 pr-3 h-9 rounded-xl border border-border/60 bg-background text-base md:text-sm focus:outline-none focus:ring-1 focus:ring-primary/40"
              />
            </div>

            {duplicateDescs.size > 0 && (
              <div className="flex items-start gap-2 rounded-xl bg-warning/10 border border-warning/20 p-3 text-xs text-warning">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  <strong>Possíveis duplicatas detectadas:</strong>{' '}
                  {Array.from(duplicateDescs).map(d => `"${d}"`).join(', ')}.{' '}
                  Verifique se há lançamentos repetidos abaixo.
                </span>
              </div>
            )}

            {/* Despesas */}
            {filteredDiagExpenses.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">
                  DESPESAS CONTADAS NO SALDO ({filteredDiagExpenses.length}{diagSearch ? ` filtradas` : ` total`})
                </p>
                <div className="space-y-1 max-h-64 overflow-y-auto pr-1">
                  {filteredDiagExpenses.map(e => {
                    const isDup = duplicateDescs.has((e.description ?? '').toLowerCase().trim());
                    return (
                      <div
                        key={e.id}
                        className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs ${
                          isDup ? 'bg-warning/10 border border-warning/20' : 'bg-muted/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="font-medium truncate block">{e.description ?? '(sem descrição)'}</span>
                          <span className="text-muted-foreground">{e.date}</span>
                          {e.isCCMarker && <span className="ml-2 text-info">● Cartão CC</span>}
                          {e.isFaturaItem && <span className="ml-2 text-info">● Fatura CC</span>}
                        </div>
                        <span className="font-mono font-semibold text-expense shrink-0">
                          -{formatCurrency(e.amount)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Receitas */}
            {filteredDiagIncome.length > 0 && diagSearch && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">
                  RECEITAS ENCONTRADAS ({filteredDiagIncome.length})
                </p>
                <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                  {filteredDiagIncome.map(i => (
                    <div key={i.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-medium truncate block">{i.description ?? '(sem descrição)'}</span>
                        <span className="text-muted-foreground">{i.date}</span>
                      </div>
                      <span className="font-mono font-semibold text-income shrink-0">+{formatCurrency(i.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {diagExpenses.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-4">Carregando dados...</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
