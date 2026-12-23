import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { CalendarDays, ChevronRight, CreditCard, ExternalLink, FileText, Loader2, Paperclip, X } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { usePeopleNames } from '@/hooks/useReceivables';
import { INSTALLMENT_OPTIONS } from '@/lib/purchaseSimulation';
import { useAccounts, useCategories, useExpenses } from '@/hooks/useFinanceData';
import { useCreditCards } from '@/hooks/useCreditCards';
import { accountBrandFromRow, resolveAccountBrand } from '@/lib/accountBrand';
import { cn } from '@/lib/utils';

export type EntryType = 'income' | 'expense';
/** Onde o dinheiro entra ou sai: uma conta ou um cartão de crédito. */
export type Payment = { kind: 'account' | 'card'; id: string };

export const localToday = (shift = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + shift);
  return d.toLocaleDateString('en-CA');
};

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const chip = cn('flex h-9 shrink-0 items-center gap-2 rounded-full border px-3 text-sm font-medium transition-colors', focusRing);
const chipOn = 'border-foreground bg-foreground text-background';
const chipOff = 'border-border text-foreground hover:bg-muted';

/** Valor em destaque. A máscara de centavos fica com quem usa. */
export function AmountField({ id, label, value, onChange, income, autoFocus, aside }: {
  id: string; label: string; value: string; onChange: (e: ChangeEvent<HTMLInputElement>) => void; income?: boolean; autoFocus?: boolean; aside?: ReactNode;
}) {
  return (
    <div>
      <div className="flex min-h-7 items-center justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-medium text-muted-foreground">{label}</label>
        {aside}
      </div>
      <div className="flex cursor-text items-baseline gap-2" onClick={() => document.getElementById(id)?.focus()}>
        <span className={cn('text-xl font-medium', income ? 'text-income' : 'text-muted-foreground')}>R$</span>
        <input
          id={id}
          autoFocus={autoFocus}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          value={value}
          onChange={onChange}
          style={{ fontSize: value.length > 10 ? 34 : 42, lineHeight: 1.15, outline: 'none', boxShadow: 'none' }}
          className={cn('display-number w-0 min-w-0 flex-1 border-none bg-transparent p-0 font-medium caret-primary placeholder:text-muted-foreground/40', income && 'text-income')}
        />
      </div>
    </div>
  );
}

/** Troca no topo da janela: Despesa | Receita, Compra | Estorno. */
export function EntryTabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: string }> }) {
  return (
    <div className="grid h-10 w-[calc(100%-3rem)] auto-cols-fr grid-flow-col rounded-full bg-muted/60 p-1 sm:w-64">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={cn('rounded-full text-sm font-medium transition-colors', focusRing, value === o.value ? 'bg-card text-foreground shadow-sm dark:bg-foreground/15' : 'text-muted-foreground hover:text-foreground')}>{o.label}</button>
      ))}
    </div>
  );
}

function Field({ label, aside, children }: { label: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <div className="mb-1.5 flex min-h-5 items-center justify-between gap-3">
        <span className="shrink-0 text-[13px] font-medium text-muted-foreground">{label}</span>
        {aside && <span className="min-w-0 truncate text-xs text-muted-foreground">{aside}</span>}
      </div>
      {children}
    </div>
  );
}

/** Linhas de detalhe: nome à esquerda, escolha à direita. */
export function Rows({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-border/60 rounded-2xl border border-border">{children}</div>;
}
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex min-h-11 items-center justify-between gap-3 pl-4 pr-2"><span className="shrink-0 text-sm">{label}</span>{children}</div>;
}
export function PickRow({ label, value, onChange, options, placeholder }: { label: string; value: string; onChange: (v: string) => void; options: Array<{ value: string; label: string }>; placeholder?: string }) {
  return (
    <Row label={label}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label} className="h-10 w-auto min-w-0 gap-1 border-0 bg-transparent px-2 text-sm font-medium shadow-none focus:ring-offset-0"><span className="truncate">{options.find((o) => o.value === value)?.label ?? placeholder ?? value}</span></SelectTrigger>
        <SelectContent className="max-w-[calc(100vw-2rem)]">{options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
      </Select>
    </Row>
  );
}
export function DateRow({ label = 'Data', value, onChange }: { label?: string; value: string; onChange: (v: string) => void }) {
  const today = localToday();
  const yesterday = localToday(-1);
  const other = value !== today && value !== yesterday;
  const pill = cn('flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors', focusRing);
  const off = 'text-muted-foreground hover:bg-muted hover:text-foreground';
  const shown = value ? new Date(`${value}T00:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', ...(value.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) }).replace('.', '').replace(/ de /g, ' ') : 'Escolher';
  return (
    <Row label={label}>
      <div className="flex items-center">
        <button type="button" aria-pressed={value === today} onClick={() => onChange(today)} className={cn(pill, value === today ? 'bg-foreground text-background' : off)}>Hoje</button>
        <button type="button" aria-pressed={value === yesterday} onClick={() => onChange(yesterday)} className={cn(pill, value === yesterday ? 'bg-foreground text-background' : off)}>Ontem</button>
        <span className={cn(pill, 'relative focus-within:ring-2 focus-within:ring-ring', other ? 'bg-foreground text-background' : off)}>
          <CalendarDays className="h-3.5 w-3.5" />{other && shown}
          {/* O campo nativo cobre o botão: abre o calendário do próprio aparelho. */}
          <input type="date" aria-label="Escolher outra data" value={value} onChange={(e) => onChange(e.target.value)} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* o navegador abre sozinho */ } }} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </span>
      </div>
    </Row>
  );
}
function PersonRow({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const id = useId();
  const names = usePeopleNames();
  const [last, setLast] = useState('');
  const on = value !== null;
  return (
    <div>
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-1 pl-4 pr-3">
        <span className="text-sm">É de outra pessoa{on && <span className="block text-xs text-muted-foreground">Não conta nos seus gastos</span>}</span>
        <Switch id={id} checked={on} onCheckedChange={(v) => { if (!v) setLast(value ?? ''); onChange(v ? last : null); }} />
      </label>
      {on && (
        <div className="px-3 pb-3">
          <input aria-label="Quem vai pagar" placeholder="Quem vai te pagar?" list={`${id}-n`} maxLength={40} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" className="h-11 w-full rounded-xl border border-border bg-muted/30 px-3.5 text-base outline-none focus:border-foreground/40" />
          <datalist id={`${id}-n`}>{names.map((n) => <option key={n} value={n} />)}</datalist>
        </div>
      )}
    </div>
  );
}

/** Escolha única de conta ou cartão. */
export function PaymentPicker({ label, aside, value, onChange, cardsOnly, noCards }: { label: string; aside?: ReactNode; value: Payment | null; onChange: (p: Payment) => void; cardsOnly?: boolean; noCards?: boolean }) {
  const { data: allAccounts = [] } = useAccounts();
  const { data: allCards = [] } = useCreditCards();
  const onCard = value?.kind === 'card';
  const accounts = cardsOnly ? [] : allAccounts.filter((a) => !a.archived || (!onCard && value?.id === a.id));
  const cards = noCards ? [] : allCards.filter((c) => !c.archived);
  return (
    <Field label={label} aside={aside}>
      <div className="flex flex-wrap gap-2">
        {accounts.map((a) => {
          const on = !onCard && value?.id === a.id;
          const b = accountBrandFromRow(a);
          return (
            <button key={a.id} type="button" aria-pressed={on} onClick={() => onChange({ kind: 'account', id: a.id })} className={cn(chip, 'pl-1', on ? chipOn : chipOff)}>
              <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full" style={{ background: b.logoUrl ? '#fff' : undefined }}>{b.logoUrl ? <img src={b.logoUrl} alt="" className="h-4 w-[18px] object-contain" /> : <span aria-hidden>{b.icon || a.icon}</span>}</span>
              {a.name}
            </button>
          );
        })}
        {cards.map((c) => {
          const on = onCard && value?.id === c.id;
          return (
            <button key={c.id} type="button" aria-pressed={on} onClick={() => onChange({ kind: 'card', id: c.id })} className={cn(chip, 'pl-1', on ? chipOn : chipOff)}>
              <span className="flex h-7 w-7 items-center justify-center rounded-full text-white" style={{ background: resolveAccountBrand(c.name, c.color).color }}><CreditCard className="h-3.5 w-3.5" /></span>
              {c.name} {!cardsOnly && <span className="font-normal opacity-70">crédito</span>}
            </button>
          );
        })}
        {accounts.length + cards.length === 0 && <p className="text-sm text-muted-foreground">Cadastre uma conta para o saldo acompanhar.</p>}
      </div>
    </Field>
  );
}

/** Categorias em fileira no celular e em bloco no computador. */
export function CategoryPicker({ value, onChange, aside }: { value: string; onChange: (id: string) => void; aside?: ReactNode }) {
  const { data: allCategories = [] } = useCategories();
  const { data: expenses = [] } = useExpenses();
  // As mais usadas vêm primeiro, para quase nunca precisar procurar.
  const categories = useMemo(() => {
    const uses = new Map<string, number>();
    expenses.forEach((e) => { if (e.category_id) uses.set(e.category_id, (uses.get(e.category_id) ?? 0) + 1); });
    return allCategories.filter((c) => !c.archived || c.id === value).sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  }, [allCategories, expenses, value]);

  // Categoria sugerida pode estar fora da vista na fileira do celular.
  const catRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = catRow.current;
    const el = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && el) row.scrollTo({ left: el.offsetLeft - row.clientWidth / 2 + el.offsetWidth / 2, behavior: 'smooth' });
  }, [value]);

  return (
    <Field label="Categoria" aside={aside}>
      <div ref={catRow} className="relative -mx-4 flex gap-2 overflow-x-auto px-4 [mask-image:linear-gradient(to_right,transparent,#000_16px,#000_calc(100%-40px),transparent)] [scrollbar-width:none] sm:mx-0 sm:max-h-[180px] sm:flex-wrap sm:overflow-y-auto sm:px-0 sm:[mask-image:none]">
        {categories.map((c) => {
          const on = value === c.id;
          return <button key={c.id} type="button" aria-pressed={on} onClick={() => onChange(on ? '' : c.id)} className={cn(chip, on ? chipOn : chipOff)}><span aria-hidden>{c.icon}</span>{c.name}</button>;
        })}
        {categories.length === 0 && <p className="text-sm text-muted-foreground">Você ainda não tem categorias.</p>}
      </div>
    </Field>
  );
}

type Props = {
  type: EntryType;
  idPrefix: string;
  onSubmit: (e: FormEvent) => void;
  amountLabel: string;
  amount: string;
  onAmount: (e: ChangeEvent<HTMLInputElement>) => void;
  /** Ação ou contexto ao lado do rótulo do valor. */
  amountAside?: ReactNode;
  autoFocus?: boolean;
  description: string;
  onDescription: (v: string) => void;
  descriptionOptions?: string[];
  categoryId: string;
  onCategory: (id: string) => void;
  categoryHint?: string;
  categoryLoading?: boolean;
  payment: Payment | null;
  /** Sem isso, não mostra a escolha (a compra já é de um cartão). */
  onPayment?: (p: Payment) => void;
  /** Só cartões, para lançar a partir da tela Cartões. */
  cardsOnly?: boolean;
  /** Fatura escolhida à mão. */
  bill?: { value: string; onChange: (v: string) => void; options: Array<{ value: string; label: string }> };
  paymentHint?: ReactNode;
  date: string;
  onDate: (v: string) => void;
  status: string;
  onStatus: (v: string) => void;
  /** null = não mostra parcelas. */
  installments: string | null;
  onInstallments: (v: string) => void;
  /** Oferece "Todo mês" (vira conta fixa). */
  allowMonthly?: boolean;
  monthly?: boolean;
  onMonthly?: (v: boolean) => void;
  startInstallment?: string | null;
  onStartInstallment?: (v: string) => void;
  installmentInfo?: ReactNode;
  /** undefined = não oferece a opção "É de outra pessoa". */
  owner?: string | null;
  onOwner?: (v: string | null) => void;
  notes: string;
  onNotes?: (v: string) => void;
  attachment: { url: string; name: string | null } | null;
  onRemoveAttachment: () => void;
  /** Sem isso, não oferece comprovante. */
  onFile?: (e: ChangeEvent<HTMLInputElement>) => void;
  uploading: boolean;
  footer: ReactNode;
};

/** Formulário de lançamento, usado para criar e para editar. Só desenha: as regras ficam em quem chama. */
export default function EntryForm(p: Props) {
  const income = p.type === 'income';
  const [typing, setTyping] = useState(false);
  const [more, setMore] = useState(false);
  const showMore = more || !!p.notes || !!p.attachment;

  const text = p.description.trim().toLowerCase();
  const matches = typing && text.length >= 2 ? (p.descriptionOptions ?? []).filter((d) => d.toLowerCase().includes(text) && d.trim().toLowerCase() !== text).slice(0, 3) : [];
  const onCard = p.payment?.kind === 'card';
  const total = parseInt(p.installments ?? '1') || 1;

  return (
    <form onSubmit={p.onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-width:none] sm:grid sm:grid-cols-2 sm:[scrollbar-width:thin]">
        <div className="space-y-2.5 px-4 pb-2.5 sm:space-y-5 sm:px-6 sm:py-5">
          <AmountField id={`${p.idPrefix}-amount`} label={p.amountLabel} value={p.amount} onChange={p.onAmount} income={income} autoFocus={p.autoFocus} aside={p.amountAside} />

          <div>
            <input
              id={`${p.idPrefix}-desc`}
              aria-label="Descrição"
              value={p.description}
              onChange={(e) => { setTyping(true); p.onDescription(e.target.value); }}
              onBlur={() => setTyping(false)}
              placeholder={income ? 'De onde veio? Ex.: salário' : 'O que foi? Ex.: mercado'}
              autoComplete="off"
              className="h-12 w-full rounded-xl border border-border bg-muted/30 px-4 text-base outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-foreground/40"
            />
            {matches.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Usadas antes">
                {matches.map((d) => (
                  <button key={d} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setTyping(false); p.onDescription(d); }} className="h-9 max-w-full truncate rounded-lg bg-muted px-3 text-sm hover:bg-muted/70">{d}</button>
                ))}
              </div>
            )}
          </div>

          {!income && <CategoryPicker value={p.categoryId} onChange={p.onCategory} aside={p.categoryLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-label="Procurando sugestão" /> : p.categoryHint} />}
        </div>

        <div className="space-y-3 px-4 pb-2.5 sm:space-y-5 sm:border-l sm:border-border/60 sm:px-6 sm:py-5">
          {p.onPayment && <PaymentPicker label={income ? 'Entrou em' : p.cardsOnly ? 'Cartão' : 'Pago com'} aside={p.paymentHint} value={p.payment} onChange={p.onPayment} cardsOnly={p.cardsOnly} noCards={income} />}

          <div>
            <Rows>
              <DateRow value={p.date} onChange={p.onDate} />
              {p.bill && <PickRow label="Fatura" value={p.bill.value} onChange={p.bill.onChange} options={p.bill.options} />}
              {!onCard && (
                <PickRow label="Situação" value={p.status} onChange={p.onStatus} options={[{ value: 'concluido', label: income ? 'Recebido' : 'Pago' }, { value: 'pendente', label: 'Pendente' }, { value: 'agendado', label: 'Agendado' }]} />
              )}
              {p.installments !== null && (
                <PickRow label={p.allowMonthly ? 'Parcelas ou repetir' : 'Parcelas'} value={p.monthly ? 'monthly' : p.installments}
                  onChange={(v) => { p.onMonthly?.(v === 'monthly'); p.onInstallments(v === 'monthly' ? '1' : v); }}
                  options={[{ value: '1', label: 'À vista' }, ...(p.allowMonthly ? [{ value: 'monthly', label: 'Todo mês' }] : []), ...[...new Set([...INSTALLMENT_OPTIONS, total])].filter((n) => n > 1).sort((a, b) => a - b).map((n) => ({ value: String(n), label: `${n}x` }))]} />
              )}
              {p.installments !== null && p.startInstallment != null && total > 1 && (
                <PickRow label="Começa na" value={p.startInstallment} onChange={(v) => p.onStartInstallment?.(v)}
                  options={Array.from({ length: total }, (_, i) => ({ value: String(i + 1), label: `${i + 1}ª parcela` }))} />
              )}
              {p.installments === null && p.allowMonthly && <PickRow label="Repetir" value={p.monthly ? 'monthly' : '1'} onChange={(v) => p.onMonthly?.(v === 'monthly')} options={[{ value: '1', label: 'Só desta vez' }, { value: 'monthly', label: 'Todo mês' }]} />}
              {p.owner !== undefined && p.onOwner && <PersonRow value={p.owner} onChange={p.onOwner} />}
              {p.onNotes && !showMore && (
                <button type="button" onClick={() => setMore(true)} className={cn('flex h-11 w-full items-center justify-between rounded-b-2xl pl-4 pr-3 text-sm hover:bg-muted/40', focusRing)}>
                  {p.onFile ? 'Observação e comprovante' : 'Observação'} <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
              )}
              {p.onNotes && showMore && (
                <div className="space-y-2 p-3">
                  <Textarea aria-label="Observação" placeholder="Observação" value={p.notes} onChange={(e) => p.onNotes?.(e.target.value)} rows={2} className="min-h-0 resize-none rounded-xl bg-muted/30 px-3.5 py-2.5 text-base" />
                  {p.attachment ? (
                    <div className="flex h-11 items-center gap-1 rounded-xl border border-border pl-3.5 pr-0.5">
                      <FileText className="h-4 w-4 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1 truncate pl-1 text-sm">{p.attachment.name || 'Comprovante'}</span>
                      <a href={p.attachment.url} target="_blank" rel="noopener noreferrer" aria-label="Abrir comprovante" className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"><ExternalLink className="h-4 w-4" /></a>
                      <button type="button" aria-label="Tirar comprovante" onClick={() => { setMore(true); p.onRemoveAttachment(); }} className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
                    </div>
                  ) : p.onFile && (
                    <label className="flex h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-dashed border-border px-3.5 text-sm text-muted-foreground focus-within:ring-2 focus-within:ring-ring hover:bg-muted/40">
                      <Paperclip className="h-4 w-4" /> {p.uploading ? 'Enviando...' : 'Foto ou PDF do comprovante'}
                      <input type="file" className="sr-only" onChange={p.onFile} disabled={p.uploading} accept="image/*,.pdf,.doc,.docx" />
                    </label>
                  )}
                </div>
              )}
            </Rows>
            {p.installmentInfo && <p className="mt-2 px-1 text-xs text-muted-foreground">{p.installmentInfo}</p>}
          </div>
        </div>
      </div>
      <EntryFooter>{p.footer}</EntryFooter>
    </form>
  );
}

export const EntryFooter = ({ children }: { children: ReactNode }) => (
  <div className="flex shrink-0 items-center gap-2 border-t border-border/60 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:justify-end sm:px-6 sm:py-4">{children}</div>
);
/** Faixa do topo, na mesma linha do botão de fechar. */
export const EntryHeader = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-10 shrink-0 items-center px-4 pb-1 sm:border-b sm:border-border/60 sm:px-6 sm:py-3.5">{children}</div>
);
/** Janela do formulário: folha que sobe no celular, duas colunas no computador. */
export const entryDialogClass = 'flex max-h-[96dvh] flex-col overflow-hidden p-0 pb-0 pt-3 sm:max-h-[92dvh] sm:max-w-[860px] sm:p-0 sm:px-0 sm:pb-0 sm:pt-0 [&>button]:right-2.5 [&>button]:top-7 [&>button]:flex [&>button]:h-10 [&>button]:w-10 [&>button]:items-center [&>button]:justify-center [&>button]:rounded-full sm:[&>button]:top-3.5 sm:[&>button]:right-4';
