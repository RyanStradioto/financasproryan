import { useState, useMemo, useRef, useEffect } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useCategories, useAccounts, useAddIncome, useAddExpense, useAddExpenseBatch, useRecentDescriptions } from '@/hooks/useFinanceData';
import { useCreditCards, useAddCreditCardTransaction } from '@/hooks/useCreditCards';
import EntryForm, { EntryHeader, EntryTabs, entryDialogClass, localToday, type EntryType, type Payment } from '@/components/finance/EntryForm';
import { cleanPersonName, withThirdParty } from '@/lib/thirdParty';
import { useCategorizer } from '@/hooks/useCategorizer';
import { useFileUpload } from '@/hooks/useFileUpload';
import { supabase } from '@/integrations/supabase/client';
import { calcBillMonth, getMonthLabel } from '@/lib/format';
import { shiftMonth } from '@/lib/cardAnalysis';
import { useSaveRule } from '@/hooks/useRecurring';
import { toast } from 'sonner';
import { Plus, Loader2, Calculator, ArrowLeft } from 'lucide-react';
import PurchaseSimulator from '@/components/finance/PurchaseSimulator';
import { formatCurrency } from '@/lib/format';

type Props = {
  type: EntryType;
  children?: React.ReactNode;
  defaultAccountId?: string;
  /** Abre direto no simulador de compra (só para despesas). */
  startInSimulation?: boolean;
  /** Lançar direto num cartão, a partir da tela Cartões. */
  defaultCardId?: string;
  /** Na tela Cartões, o topo troca entre Compra e Estorno. */
  onRefund?: () => void;
  /** Controlado por quem usa (sem botão próprio). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

const parseMasked = (v: string) => parseFloat(v.replace(/\./g, '').replace(',', '.')) || 0;
const toMasked = (v: number) => (v > 0 ? v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');

/** Última conta ou cartão usado, para já vir marcado. */
const lastPayKey = (t: EntryType) => `entry-last-pay:${t}`;
const readLastPay = (t: EntryType): Payment | null => {
  try { return JSON.parse(localStorage.getItem(lastPayKey(t)) ?? 'null'); } catch { return null; }
};

export default function TransactionDialog({ type: initialType, children, defaultAccountId, startInSimulation = false, defaultCardId, onRefund, open: openProp, onOpenChange }: Props) {
  // Dá para trocar entre despesa e receita sem fechar a janela.
  const [type, setType] = useState<EntryType>(initialType);
  const [simulating, setSimulating] = useState(false);
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = (v: boolean) => { setOwnOpen(v); onOpenChange?.(v); };
  const [date, setDate] = useState(localToday());
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [status, setStatus] = useState('concluido');
  const [notes, setNotes] = useState('');
  const [owner, setOwner] = useState<string | null>(null);
  const [monthly, setMonthly] = useState(false);
  const saveRule = useSaveRule();
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [installments, setInstallments] = useState('1');
  const [startInstallment, setStartInstallment] = useState('1');
  const [aiSuggesting, setAiSuggesting] = useState(false);
  const [payWithCard, setPayWithCard] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState('');
  const [suggestion, setSuggestion] = useState('');
  const pickedByUser = useRef(false);
  const payTouched = useRef(false);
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
    setDate(localToday());
    setDescription('');
    setAmount('');
    setCategoryId('');
    setSuggestion('');
    pickedByUser.current = false;
    setAccountId('');
    setStatus('concluido');
    setNotes('');
    setOwner(null);
    setMonthly(false);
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
    const usable = cards?.filter(c => !c.archived) ?? [];
    if (payWithCard && !selectedCardId && usable.length === 1) setSelectedCardId(usable[0].id);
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

  const applyPayment = (pay: Payment | null) => {
    setPayWithCard(pay?.kind === 'card');
    setSelectedCardId(pay?.kind === 'card' ? pay.id : '');
    setAccountId(pay?.kind === 'account' ? pay.id : '');
  };
  const pickPayment = (pay: Payment) => { payTouched.current = true; applyPayment(pay); };

  const switchType = (next: EntryType) => {
    if (next === type) return;
    payTouched.current = false;
    setType(next);
  };

  useEffect(() => {
    if (!open) return;
    payTouched.current = false;
    setType(initialType);
    setSimulating(startInSimulation && initialType === 'expense');
  }, [open, startInSimulation, initialType]);

  // Já marca a conta da tela ou a última usada, sem passar por cima da escolha da pessoa.
  useEffect(() => {
    if (!open || payTouched.current) return;
    const last = readLastPay(type);
    const valid = last && (last.kind === 'account' ? accounts?.some(a => a.id === last.id && !a.archived) : type === 'expense' && cards?.some(c => c.id === last.id && !c.archived));
    applyPayment(defaultCardId ? { kind: 'card', id: defaultCardId } : defaultAccountId ? { kind: 'account', id: defaultAccountId } : valid ? last : null);
  }, [open, type, defaultCardId, defaultAccountId, accounts, cards]);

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
      toast.error('Digite o valor');
      document.getElementById('new-amount')?.focus();
      return;
    }

    if (type === 'expense' && owner !== null && !cleanPersonName(owner)) {
      toast.error('Diga quem vai te pagar');
      return;
    }
    const finalNotes = type === 'expense' ? withThirdParty(notes, owner) : notes || null;

    if (!date) { toast.error('Escolha a data'); return; }
    if (!payWithCard && !accountId && accounts?.some(a => !a.archived)) {
      toast.error(type === 'income' ? 'Escolha em qual conta entrou' : 'Escolha como você pagou');
      return;
    }

    const numInstallments = type === 'expense' ? parseInt(installments) || 1 : 1;
    const remember = () => {
      const pay: Payment | null = payWithCard ? { kind: 'card', id: selectedCardId } : accountId ? { kind: 'account', id: accountId } : null;
      try { if (pay) localStorage.setItem(lastPayKey(type), JSON.stringify(pay)); } catch { /* sem armazenamento */ }
    };

    // Este mês já entra agora; a repetição começa no próximo.
    const repeat = async () => {
      if (!monthly || numInstallments > 1 || owner !== null) return;
      try {
        await saveRule.mutateAsync({ form: {
          type, description: (description.trim() || (type === 'income' ? 'Receita' : 'Despesa')).slice(0, 80), amount: numAmount, day: Number(date.slice(8, 10)),
          category_id: type === 'expense' ? categoryId || null : null, account_id: payWithCard ? null : accountId || null, credit_card_id: payWithCard ? selectedCardId : null,
          auto_pay: false, start_month: `${shiftMonth(date.slice(0, 7), 1)}-01`,
        } });
      } catch { toast.error('Foi lançado, mas não consegui repetir todo mês', { description: 'Cadastre em Contas fixas.' }); }
    };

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
        remember();
        await repeat();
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
        remember();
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
      remember();
      await repeat();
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

  const isIncome = type === 'income';
  const saving = addIncome.isPending || addExpense.isPending || addExpenseBatch.isPending || addCCTx.isPending;
  const card = payWithCard ? cards?.find(c => c.id === selectedCardId) : undefined;
  const typed = parseMasked(amount);
  const payment = useMemo<Payment | null>(() => (payWithCard ? (selectedCardId ? { kind: 'card', id: selectedCardId } : null) : accountId ? { kind: 'account', id: accountId } : null), [payWithCard, selectedCardId, accountId]);

  // Resumo do que vai ser criado quando há parcelas.
  const start = parseInt(startInstallment) || 1;
  const installmentInfo = splitCount < 2 || typed <= 0 ? null
    : payWithCard ? `${splitCount}x de ${formatCurrency(typed / splitCount)} nas próximas faturas`
    : `${splitCount - start + 1} lançamentos de ${formatCurrency(typed)}, um por mês`;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {openProp === undefined && <DialogTrigger asChild>
        {children || (
          <Button size="sm"  className="w-full min-[430px]:w-auto sm:min-w-[170px]" data-tutorial-target={initialType === 'income' ? 'new-income' : 'new-expense'}>
            <Plus className="w-4 h-4 mr-1" />
            {initialType === 'income' ? 'Nova Receita' : 'Nova Despesa'}
          </Button>
        )}
      </DialogTrigger>}
      {simulating ? (
        <DialogContent className={entryDialogClass}>
          <EntryHeader>
            <button type="button" onClick={closeSimulation} aria-label="Ir para o lançamento" className="-ml-2.5 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-muted">
              <ArrowLeft className="h-5 w-5" />
            </button>
            <DialogTitle className="ml-1 text-base font-semibold">Simular compra</DialogTitle>
          </EntryHeader>
          <PurchaseSimulator
            amount={amount}
            onAmountChange={handleAmountChange}
            total={typed}
            installments={installments}
            onInstallmentsChange={setInstallments}
            payment={payment}
            onPayment={pickPayment}
            cardsOnly={!!onRefund}
            onBuy={closeSimulation}
            onSkip={skipPurchase}
          />
        </DialogContent>
      ) : (
        <DialogContent className={entryDialogClass}>
          <DialogTitle className="sr-only">{isIncome ? 'Nova receita' : 'Nova despesa'}</DialogTitle>
          <EntryHeader>
            {onRefund
              ? <EntryTabs value="buy" onChange={(v) => { if (v === 'refund') onRefund(); }} options={[{ value: 'buy', label: 'Compra' }, { value: 'refund', label: 'Estorno' }]} />
              : <EntryTabs value={type} onChange={switchType} options={[{ value: 'expense', label: 'Despesa' }, { value: 'income', label: 'Receita' }]} />}
          </EntryHeader>
          <EntryForm
            type={type}
            idPrefix="new"
            onSubmit={handleSubmit}
            autoFocus
            amountLabel={isIncome ? 'Quanto entrou?' : splitCount > 1 ? (payWithCard ? 'Valor total da compra' : 'Valor de cada parcela') : 'Quanto foi?'}
            amount={amount}
            onAmount={handleAmountChange}
            amountAside={!isIncome && (
              <button type="button" onClick={openSimulation} className="-mr-2 flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-primary hover:bg-primary/10">
                <Calculator className="h-3.5 w-3.5" /> Simular
              </button>
            )}
            description={description}
            onDescription={(v) => { setDescription(v); suggestFor(v); }}
            descriptionOptions={recentDescs}
            categoryId={categoryId}
            onCategory={(v) => pickCategory(v || (suggestion ? categoryId : '__none__')) /* tocar na sugerida confirma, não desmarca */}
            categoryHint={suggestion && `Sugerida: ${suggestion}`}
            categoryLoading={aiSuggesting}
            payment={payment}
            onPayment={pickPayment}
            cardsOnly={!!onRefund}
            paymentHint={card && <>Fatura de {getMonthLabel(calcBillMonth(date, Number(card.closing_day))).toLowerCase()}</>}
            date={date}
            onDate={setDate}
            status={status}
            onStatus={setStatus}
            installments={isIncome ? null : installments}
            onInstallments={(v) => { setInstallments(v); if (start > (parseInt(v) || 1)) setStartInstallment('1'); }}
            startInstallment={payWithCard ? null : startInstallment}
            allowMonthly={owner === null}
            monthly={monthly && owner === null}
            onMonthly={setMonthly}
            onStartInstallment={setStartInstallment}
            installmentInfo={monthly && owner === null ? `Vai se repetir todo dia ${Number(date.slice(8, 10)) || 1}, a partir do mês que vem.` : installmentInfo}
            owner={isIncome ? undefined : owner}
            onOwner={setOwner}
            notes={notes}
            onNotes={setNotes}
            attachment={attachmentUrl ? { url: attachmentUrl, name: attachmentName } : null}
            onRemoveAttachment={() => { setAttachmentUrl(null); setAttachmentName(null); }}
            onFile={payWithCard ? undefined : handleFileUpload /* a fatura não guarda comprovante */}
            uploading={uploading}
            footer={
              <Button type="submit" className="h-12 w-full text-[15px] font-semibold sm:h-11 sm:w-auto sm:min-w-[220px]" disabled={saving || uploading}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {isIncome ? 'Lançar receita' : payWithCard ? 'Lançar na fatura' : 'Lançar despesa'}
              </Button>
            }
          />
        </DialogContent>
      )}
    </Dialog>
  );
}
