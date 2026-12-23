import { useState, useMemo, useRef, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useCategories, useAccounts, useAddIncome, useAddExpense, useAddExpenseBatch, useRecentDescriptions } from '@/hooks/useFinanceData';
import { useCreditCards, useAddCreditCardTransaction } from '@/hooks/useCreditCards';
import ThirdPartyField from '@/components/finance/ThirdPartyField';
import { cleanPersonName, withThirdParty } from '@/lib/thirdParty';
import { useCategorizer } from '@/hooks/useCategorizer';
import { useFileUpload } from '@/hooks/useFileUpload';
import { supabase } from '@/integrations/supabase/client';
import { calcBillMonth } from '@/lib/format';
import { toast } from 'sonner';
import { Plus, Paperclip, X, FileText, Sparkles, Loader2, CreditCard, Calculator, ArrowLeft } from 'lucide-react';
import PurchaseSimulator, { INSTALLMENT_OPTIONS } from '@/components/finance/PurchaseSimulator';
import { formatCurrency } from '@/lib/format';

type Props = {
  type: 'income' | 'expense';
  children?: React.ReactNode;
  defaultAccountId?: string;
  /** Abre direto no simulador de compra (só para despesas). */
  startInSimulation?: boolean;
};

const parseMasked = (v: string) => parseFloat(v.replace(/\./g, '').replace(',', '.')) || 0;
const toMasked = (v: number) => (v > 0 ? v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');

export default function TransactionDialog({ type, children, defaultAccountId, startInSimulation = false }: Props) {
  const [simulating, setSimulating] = useState(false);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [amountFocused, setAmountFocused] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [status, setStatus] = useState('concluido');
  const [notes, setNotes] = useState('');
  const [owner, setOwner] = useState<string | null>(null);
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [installments, setInstallments] = useState('1');
  const [startInstallment, setStartInstallment] = useState('1');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [aiSuggesting, setAiSuggesting] = useState(false);
  const [payWithCard, setPayWithCard] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState('');
  const [suggestion, setSuggestion] = useState('');
  const pickedByUser = useRef(false);
  const categorizer = useCategorizer();
  const aiDebounce = useRef<ReturnType<typeof setTimeout>>();

  const { data: categories } = useCategories();
  const { data: accounts } = useAccounts();
  const { data: cards } = useCreditCards();
  const { data: recentDescs = [] } = useRecentDescriptions(type === 'income' ? 'income' : 'expenses');
  const addIncome = useAddIncome();
  const addExpense = useAddExpense();
  const addExpenseBatch = useAddExpenseBatch();
  const addCCTx = useAddCreditCardTransaction();
  const { upload, uploading } = useFileUpload();

  const filteredSuggestions = useMemo(() => {
    if (!description || description.length < 2) return [];
    const lower = description.toLowerCase();
    return recentDescs.filter(d => d.toLowerCase().includes(lower)).slice(0, 5);
  }, [description, recentDescs]);

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '');
    if (!digits) { setAmount(''); return; }
    const num = parseInt(digits, 10) / 100;
    setAmount(num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  };

  // Sugere pela sua própria história; a IA do servidor só entra se nada bater.
  const suggestFor = (desc: string) => {
    if (type !== 'expense') return;
    if (aiDebounce.current) clearTimeout(aiDebounce.current);
    if (pickedByUser.current) return;
    const local = desc.trim().length >= 3 ? categorizer.suggest(desc) : null;
    setCategoryId(local?.categoryId ?? '');
    setSuggestion(local?.reason ?? '');
    if (local || desc.trim().length < 3) return;
    aiDebounce.current = setTimeout(async () => {
      const cats = categories?.filter(c => !c.archived);
      if (!cats?.length) return;
      setAiSuggesting(true);
      try {
        const { data } = await supabase.functions.invoke('suggest-category', {
          body: { description: desc, categories: cats.map(c => ({ id: c.id, name: c.name, icon: c.icon })) },
        });
        if (data?.category_id && !pickedByUser.current) {
          setCategoryId(data.category_id);
          setSuggestion('sugerida pela IA');
        }
      } catch { /* sem IA: a pessoa escolhe */ }
      finally { setAiSuggesting(false); }
    }, 800);
  };

  const pickCategory = (v: string) => {
    pickedByUser.current = true;
    setCategoryId(v === '__none__' ? '' : v);
    setSuggestion('');
  };

  const reset = () => {
    setDate(new Date().toISOString().split('T')[0]);
    setDescription('');
    setAmount('');
    setCategoryId('');
    setSuggestion('');
    pickedByUser.current = false;
    setAccountId('');
    setStatus('concluido');
    setNotes('');
    setOwner(null);
    setAttachmentUrl(null);
    setAttachmentName(null);
    setInstallments('1');
    setStartInstallment('1');
    setPayWithCard(false);
    setSelectedCardId('');
  };

  // No formulário, parcela sem cartão é digitada pelo valor de CADA parcela; no
  // simulador (e no cartão) o valor é sempre o total. Converte ao trocar de tela.
  const splitCount = parseInt(installments) || 1;
  const amountIsPerInstallment = !payWithCard && splitCount > 1;

  const openSimulation = () => {
    if (amountIsPerInstallment) setAmount(toMasked(parseMasked(amount) * splitCount));
    setSimulating(true);
  };
  const closeSimulation = () => {
    if (amountIsPerInstallment) setAmount(toMasked(parseMasked(amount) / splitCount));
    if (parseInt(startInstallment) > splitCount) setStartInstallment('1');
    setSimulating(false);
  };
  const skipPurchase = (hours: number | null) => {
    const saved = formatCurrency(parseMasked(amount));
    toast.success(`${saved} continuam com você`, {
      description: hours && hours >= 1 ? `São ${Math.round(hours)}h do seu trabalho guardadas.` : undefined,
    });
    reset();
    setOpen(false);
  };

  useEffect(() => {
    if (open) setSimulating(startInSimulation && type === 'expense');
  }, [open, startInSimulation, type]);

  useEffect(() => {
    if (!open) return;
    if (defaultAccountId) {
      setAccountId(defaultAccountId);
    } else {
      setAccountId('');
    }
  }, [open, defaultAccountId]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await upload(file);
    if (url) {
      setAttachmentUrl(url);
      setAttachmentName(file.name);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(amount.replace(/\./g, '').replace(',', '.'));
    if (isNaN(numAmount) || numAmount <= 0) {
      toast.error('Valor inválido');
      return;
    }

    if (type === 'expense' && owner !== null && !cleanPersonName(owner)) {
      toast.error('Diga quem vai te pagar');
      return;
    }
    const finalNotes = type === 'expense' ? withThirdParty(notes, owner) : notes || null;

    const numInstallments = parseInt(installments) || 1;

    try {
      const learn = () => { if (type === 'expense' && pickedByUser.current) categorizer.learn(description, categoryId); };
      // ── Pagar com cartão de crédito ──────────────────────────────────
      if (payWithCard && type === 'expense') {
        if (!selectedCardId) { toast.error('Selecione um cartão'); return; }
        const card = cards?.find(c => c.id === selectedCardId);
        if (!card) { toast.error('Cartão não encontrado'); return; }
        const billMonth = calcBillMonth(date, Number(card.closing_day));
        await addCCTx.mutateAsync({
          credit_card_id: selectedCardId,
          description,
          amount: numAmount,
          amount_mode: 'total',
          date,
          bill_month: billMonth,
          category_id: categoryId || null,
          installments: numInstallments,
          notes: finalNotes || undefined,
        });
        toast.success(numInstallments > 1
          ? `${numInstallments} parcelas lançadas na fatura! 💳`
          : 'Compra lançada na fatura! 💳');
        learn();
        reset();
        setOpen(false);
        return;
      }

      if (type === 'income') {
        await addIncome.mutateAsync({
          date,
          description,
          amount: numAmount,
          account_id: accountId || null,
          status,
          notes: finalNotes,
          attachment_url: attachmentUrl,
          attachment_name: attachmentName,
        });
      } else if (numInstallments > 1) {
        // Create installment records
        const baseDate = new Date(date + 'T00:00:00');
        const start = parseInt(startInstallment) || 1;
        const remaining = numInstallments - start + 1;
        const items = Array.from({ length: remaining }, (_, i) => {
          const installNum = start + i;
          const d = new Date(baseDate);
          d.setMonth(d.getMonth() + i);
          return {
            date: d.toISOString().split('T')[0],
            description: `${description || 'Despesa'} (${installNum}/${numInstallments})`,
            amount: numAmount,
            category_id: categoryId || null,
            account_id: accountId || null,
            status: i === 0 ? status : 'agendado',
            notes: finalNotes,
            attachment_url: i === 0 ? attachmentUrl : null,
            attachment_name: i === 0 ? attachmentName : null,
          };
        });
        await addExpenseBatch.mutateAsync(items);
        toast.success(`${remaining} parcelas criadas! (${start}/${numInstallments} a ${numInstallments}/${numInstallments})`);
        learn();
        reset();
        setOpen(false);
        return;
      } else {
        await addExpense.mutateAsync({
          date,
          description,
          amount: numAmount,
          category_id: categoryId || null,
          account_id: accountId || null,
          status,
          notes: finalNotes,
          attachment_url: attachmentUrl,
          attachment_name: attachmentName,
        });
      }
      toast.success(type === 'income' ? 'Receita adicionada!' : 'Despesa adicionada!');
      learn();
      reset();
      setOpen(false);
    } catch (err) {
      console.error('Erro ao adicionar transação:', err);
      const msg = err instanceof Error
        ? err.message
        : (typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Erro desconhecido ao salvar');
      toast.error(msg || 'Erro ao salvar. Verifique o console.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {children || (
          <Button size="sm"  className="w-full min-[430px]:w-auto sm:min-w-[170px]" data-tutorial-target={type === 'income' ? 'new-income' : 'new-expense'}>
            <Plus className="w-4 h-4 mr-1" />
            {type === 'income' ? 'Nova Receita' : 'Nova Despesa'}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader className="mb-3">
          <DialogTitle className="text-base font-semibold flex items-center gap-2">
            {simulating ? (
              <>
                <button type="button" onClick={closeSimulation} aria-label="Ir para o lançamento" className="flex h-7 w-7 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors hover:bg-primary/20">
                  <ArrowLeft className="h-4 w-4" />
                </button>
                Simular compra
              </>
            ) : (
              <>
                <span className={`w-7 h-7 rounded-xl flex items-center justify-center text-sm font-semibold ${type === 'income' ? 'bg-income text-income-foreground' : 'bg-expense text-expense-foreground'}`}>
                  {type === 'income' ? '↑' : '↓'}
                </span>
                {type === 'income' ? 'Nova Receita' : 'Nova Despesa'}
              </>
            )}
          </DialogTitle>
        </DialogHeader>

        {simulating ? (
          <PurchaseSimulator
            amount={amount}
            onAmountChange={handleAmountChange}
            total={parseMasked(amount)}
            description={description}
            onDescriptionChange={(v) => { setDescription(v); suggestFor(v); }}
            installments={installments}
            onInstallmentsChange={setInstallments}
            payWithCard={payWithCard}
            onPayWithCardChange={(v) => { setPayWithCard(v); setSelectedCardId(''); }}
            onBuy={closeSimulation}
            onSkip={skipPurchase}
          />
        ) : (
        <form onSubmit={handleSubmit} className="space-y-3 pb-2">

          {/* Amount — currency masked */}
          <div
            onClick={() => document.getElementById('amount-input-' + type)?.focus()}
            className={`rounded-2xl p-4 cursor-text transition-all ${
              type === 'income'
                ? amountFocused ? 'bg-income/10 border-2 border-income/60' : 'bg-income/8 border border-income/20'
                : amountFocused ? 'bg-expense/10 border-2 border-expense/60' : 'bg-expense/8 border border-expense/20'
            }`}
          >
            <p className="text-xs font-semibold text-muted-foreground mb-2">
              {payWithCard && type === 'expense' ? 'Valor total da compra' : 'Valor'}
            </p>
            <div className="flex items-center gap-2 overflow-hidden">
              <span className={`text-xl font-semibold shrink-0 ${ type === 'income' ? 'text-income' : 'text-expense'}`}>R$</span>
              <input
                id={`amount-input-${type}`}
                placeholder="0,00"
                value={amount}
                onChange={handleAmountChange}
                onFocus={() => setAmountFocused(true)}
                onBlur={() => setAmountFocused(false)}
                required
                inputMode="decimal"
                style={{ fontSize: '26px', lineHeight: 1.2, outline: 'none', boxShadow: 'none' }}
                className={`flex-1 font-mono font-semibold bg-transparent border-none min-w-0 w-0 ${
                  type === 'income' ? 'text-income' : 'text-expense'
                } placeholder:text-muted-foreground/30`}
              />
            </div>
          </div>

          {/* Description */}
          <div className="space-y-1 relative">
            <Label className="text-xs font-medium text-muted-foreground">Descrição</Label>
            <Input
              placeholder="Ex.: mercado, aluguel, salário"
              value={description}
              onChange={(e) => { setDescription(e.target.value); setShowSuggestions(true); suggestFor(e.target.value); }}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
              autoComplete="off"
              style={{ fontSize: '16px' }}
              className="h-11"
            />
            {showSuggestions && filteredSuggestions.length > 0 && (
              <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-popover border border-border rounded-xl shadow-lg overflow-hidden">
                {filteredSuggestions.map((s, i) => (
                  <button
                    key={i}
                    type="button"
                    className="w-full text-left px-4 py-3 text-sm hover:bg-muted active:bg-muted transition-colors border-b border-border/40 last:border-0"
                    onMouseDown={() => { setDescription(s); setShowSuggestions(false); suggestFor(s); }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          {type === 'expense' && (
              <div className="space-y-1">
                <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                  Categoria
                  {aiSuggesting && <Loader2 className="w-3 h-3 animate-spin text-primary" />}
                  {!aiSuggesting && categoryId && <Sparkles className="w-3 h-3 text-primary" />}
                </Label>
                <Select value={categoryId} onValueChange={pickCategory}>
                  <SelectTrigger className="h-11" style={{ fontSize: '14px' }}><SelectValue placeholder="Selecionar categoria..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Sem categoria</SelectItem>
                    {categories?.filter(c => !c.archived).map(c => (
                      <SelectItem key={c.id} value={c.id}>{c.icon} {c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {suggestion && <p className="text-xs text-muted-foreground">Sugerida: {suggestion}</p>}
              </div>
          )}

          {type === 'expense' && (
            <button
              type="button"
              onClick={openSimulation}
              className="flex w-full items-center gap-2.5 rounded-2xl border border-primary/25 bg-primary/[0.06] px-4 py-3 text-left transition-colors hover:bg-primary/10"
            >
              <Calculator className="h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Simular antes de comprar</span>
                <span className="hidden text-xs text-muted-foreground sm:block">Veja quantas horas de trabalho isso custa</span>
              </span>
            </button>
          )}

          {/* Pay with credit card toggle (expenses only) */}
          {type === 'expense' && (
            <button
              type="button"
              onClick={() => { setPayWithCard(v => !v); setSelectedCardId(''); }}
              className={`w-full flex items-center justify-between rounded-2xl border px-4 py-3 transition-all ${
                payWithCard
                  ? 'border-primary/40 bg-primary/8 text-foreground'
                  : 'border-border bg-muted/20 text-muted-foreground hover:border-primary/20 hover:bg-muted/30'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <CreditCard className={`w-4 h-4 shrink-0 ${payWithCard ? 'text-primary' : ''}`} />
                <span className="text-sm font-medium">Pagar com cartão de crédito</span>
              </div>
              {/* Toggle pill */}
              <div className={`relative w-9 h-5 rounded-full transition-colors shrink-0 ${payWithCard ? 'bg-primary' : 'bg-muted-foreground/25'}`}>
                <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-all ${payWithCard ? 'left-4' : 'left-0.5'}`} />
              </div>
            </button>
          )}

          {/* Card selector + bill month preview (when paying with CC) */}
          {payWithCard && type === 'expense' && (
            <div className="space-y-2">
              <div className="space-y-1">
                <Label className="text-xs font-medium text-muted-foreground">Cartão</Label>
                <Select value={selectedCardId} onValueChange={setSelectedCardId}>
                  <SelectTrigger className="h-11" style={{ fontSize: '14px' }}>
                    <SelectValue placeholder="Selecionar cartão..." />
                  </SelectTrigger>
                  <SelectContent>
                    {cards?.filter(c => !c.archived).map(c => (
                      <SelectItem key={c.id} value={c.id}>
                        <span className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0 inline-block" style={{ backgroundColor: c.color ?? '#6366f1' }} />
                          {c.name}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {selectedCardId && (() => {
                const card = cards?.find(c => c.id === selectedCardId);
                if (!card) return null;
                const bm = calcBillMonth(date, Number(card.closing_day));
                const [y, m] = bm.split('-').map(Number);
                const label = new Date(y, m - 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
                return (
                  <div className="flex items-center gap-2 rounded-xl bg-primary/5 border border-primary/15 px-3 py-2 text-xs text-primary">
                    <CreditCard className="w-3 h-3 shrink-0" />
                    <span>Entrará na fatura de <strong className="first-letter:uppercase">{label}</strong></span>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Date + Status */}
          <div className={`gap-2 ${payWithCard ? '' : 'grid grid-cols-2'}`}>
            {payWithCard ? (
              <div className="space-y-1">
                <Label className="text-xs font-medium text-muted-foreground">Data da compra</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required style={{ fontSize: '16px' }} className="h-11" />
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">Data</Label>
                  <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required style={{ fontSize: '16px' }} className="h-11" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">Status</Label>
                  <Select value={status} onValueChange={setStatus}>
                    <SelectTrigger className="h-11" style={{ fontSize: '14px' }}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="concluido">{type === 'income' ? '✓ Recebido' : '✓ Pago'}</SelectItem>
                      <SelectItem value="pendente">⏳ Pendente</SelectItem>
                      <SelectItem value="agendado">📅 Agendado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}
          </div>

          {type === 'expense' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">Parcelas</Label>
                  <Select value={installments} onValueChange={setInstallments}>
                    <SelectTrigger className="h-11" style={{ fontSize: '14px' }}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {INSTALLMENT_OPTIONS.map(n => (
                        <SelectItem key={n} value={String(n)}>{n === 1 ? 'À vista' : `${n}x`}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {/* Account — only shown when NOT paying with CC */}
                {!payWithCard && (
                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-muted-foreground">Conta</Label>
                    <Select value={accountId} onValueChange={setAccountId}>
                      <SelectTrigger className="h-11" style={{ fontSize: '14px' }}><SelectValue placeholder="Conta..." /></SelectTrigger>
                      <SelectContent>
                        {accounts?.filter(a => !a.archived).map(a => (
                          <SelectItem key={a.id} value={a.id}>{a.icon} {a.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              {/* Installment info — only when NOT paying with CC (CC handles its own installments) */}
              {!payWithCard && parseInt(installments) > 1 && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-muted-foreground">Parcela inicial</Label>
                    <Select value={startInstallment} onValueChange={setStartInstallment}>
                      <SelectTrigger className="h-11" style={{ fontSize: '14px' }}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: parseInt(installments) }, (_, i) => i + 1).map(n => (
                          <SelectItem key={n} value={String(n)}>
                            {n === 1 ? '1ª (nenhuma paga)' : `${n}ª (${n - 1} já paga${n - 1 > 1 ? 's' : ''})`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="rounded-xl bg-primary/5 border border-primary/15 p-3 text-xs text-muted-foreground">
                    💳 <span className="font-semibold text-foreground">{parseInt(installments) - parseInt(startInstallment) + 1} parcelas</span> de{' '}
                    <span className="font-semibold text-foreground currency">R$ {amount || '0,00'}</span>
                    {' '}({startInstallment}/{installments} até {installments}/{installments})
                  </div>
                </>
              )}

              {/* CC installment preview */}
              {payWithCard && parseInt(installments) > 1 && (
                <div className="rounded-xl bg-primary/5 border border-primary/15 p-3 text-xs text-muted-foreground">
                  💳 <span className="font-semibold text-foreground">{installments}x</span> de{' '}
                  <span className="font-semibold text-foreground currency">
                    R$ {amount ? (parseFloat(amount.replace(/\./g, '').replace(',', '.')) / parseInt(installments)).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0,00'}
                  </span>
                  {' '}nas próximas faturas
                </div>
              )}
            </>
          )}

          {type === 'expense' && <ThirdPartyField value={owner} onChange={setOwner} />}

          {type === 'income' && (
            <div className="space-y-1">
              <Label className="text-xs font-medium text-muted-foreground">Conta</Label>
              <Select value={accountId} onValueChange={setAccountId}>
                <SelectTrigger className="h-11" style={{ fontSize: '14px' }}><SelectValue placeholder="Selecionar conta..." /></SelectTrigger>
                <SelectContent>
                  {accounts?.filter(a => !a.archived).map(a => (
                    <SelectItem key={a.id} value={a.id}>{a.icon} {a.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1">
            <Label className="text-xs font-medium text-muted-foreground">Observações (opcional)</Label>
            <Textarea
              placeholder="Notas adicionais..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              style={{ fontSize: '16px' }}
              className="resize-none"
            />
          </div>

          {/* Attachment */}
          <div className="space-y-1">
            <Label className="text-xs font-medium text-muted-foreground">Comprovante (opcional)</Label>
            {attachmentUrl ? (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-muted/60 border border-border">
                <FileText className="w-4 h-4 text-primary shrink-0" />
                <span className="text-sm truncate flex-1">{attachmentName || 'Arquivo'}</span>
                <button type="button" onClick={() => { setAttachmentUrl(null); setAttachmentName(null); }} className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors">
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label className="flex items-center gap-3 p-3 rounded-xl border border-dashed border-border/60 hover:border-primary/40 hover:bg-muted/30 cursor-pointer transition-all active:bg-muted/50">
                <Paperclip className="w-4 h-4 text-muted-foreground shrink-0" />
                <span className="text-sm text-muted-foreground">{uploading ? 'Enviando...' : 'Foto ou PDF do comprovante'}</span>
                <input type="file" className="hidden" onChange={handleFileUpload} disabled={uploading} accept="image/*,.pdf,.doc,.docx" />
              </label>
            )}
          </div>

          <Button
            type="submit"
            className={`w-full h-12 text-[15px] font-semibold `}
            disabled={addIncome.isPending || addExpense.isPending || addExpenseBatch.isPending || addCCTx.isPending}
          >
            {(addIncome.isPending || addExpense.isPending || addExpenseBatch.isPending || addCCTx.isPending)
              ? <Loader2 className="w-4 h-4 animate-spin mr-2" />
              : payWithCard ? <CreditCard className="w-4 h-4 mr-2" /> : <Plus className="w-4 h-4 mr-2" />}
            {type === 'income' ? 'Adicionar Receita' : payWithCard ? 'Lançar na Fatura' : 'Adicionar Despesa'}
          </Button>
        </form>
        )}
      </DialogContent>
    </Dialog>
  );
}


