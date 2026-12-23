import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { ChevronDown, CreditCard, ExternalLink, FileText, Loader2, Paperclip, X } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import ThirdPartyField from '@/components/finance/ThirdPartyField';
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

const chip = 'flex h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const chipOn = 'border-foreground bg-foreground text-background';
const chipOff = 'border-border text-foreground hover:bg-muted';

/** Valor em destaque, com máscara de centavos feita por quem usa. */
export function AmountField({ id, label, value, onChange, income, autoFocus, children }: {
  id: string; label: string; value: string; onChange: (e: ChangeEvent<HTMLInputElement>) => void; income?: boolean; autoFocus?: boolean; children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center pb-1 pt-2 text-center">
      <label htmlFor={id} className="text-sm text-muted-foreground">{label}</label>
      <div className="mt-1 flex max-w-full items-baseline justify-center gap-2" onClick={() => document.getElementById(id)?.focus()}>
        <span className={cn('text-xl font-medium', income ? 'text-income' : 'text-muted-foreground')}>R$</span>
        <input
          id={id}
          autoFocus={autoFocus}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          value={value}
          onChange={onChange}
          style={{ width: `${Math.max(4, value.length) + 0.4}ch`, fontSize: value.length > 9 ? 36 : 48, lineHeight: 1.15, outline: 'none', boxShadow: 'none' }}
          className={cn('display-number min-w-0 border-none bg-transparent p-0 font-medium tabular-nums caret-primary placeholder:text-muted-foreground/40', income && 'text-income')}
        />
      </div>
      {children}
    </div>
  );
}

function Field({ label, aside, children }: { label: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <div className="mb-2 flex min-h-5 items-center justify-between gap-3">
        <span className="shrink-0 text-[13px] font-medium text-muted-foreground">{label}</span>
        {aside && <span className="min-w-0 truncate text-xs text-muted-foreground">{aside}</span>}
      </div>
      {children}
    </div>
  );
}

function PickRow({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: Array<{ value: string; label: string }> }) {
  return (
    <div className="flex h-12 items-center justify-between gap-3 border-b border-border/60 last:border-0">
      <span className="text-sm">{label}</span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label} className="h-10 w-auto gap-1.5 border-0 bg-transparent px-2 text-sm font-medium shadow-none">{options.find((o) => o.value === value)?.label ?? value}</SelectTrigger>
        <SelectContent>{options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}

type Props = {
  type: EntryType;
  idPrefix: string;
  onSubmit: (e: FormEvent) => void;
  amountLabel: string;
  amount: string;
  onAmount: (e: ChangeEvent<HTMLInputElement>) => void;
  amountExtra?: ReactNode;
  autoFocus?: boolean;
  description: string;
  onDescription: (v: string) => void;
  descriptionOptions?: string[];
  categoryId: string;
  onCategory: (id: string) => void;
  categoryHint?: string;
  categoryLoading?: boolean;
  payment: Payment | null;
  onPayment: (p: Payment) => void;
  paymentHint?: ReactNode;
  date: string;
  onDate: (v: string) => void;
  status: string;
  onStatus: (v: string) => void;
  /** null = não mostra parcelas. */
  installments: string | null;
  onInstallments: (v: string) => void;
  startInstallment?: string | null;
  onStartInstallment?: (v: string) => void;
  installmentInfo?: ReactNode;
  /** undefined = não oferece a opção "É de outra pessoa". */
  owner?: string | null;
  onOwner?: (v: string | null) => void;
  notes: string;
  onNotes: (v: string) => void;
  attachment: { url: string; name: string | null } | null;
  onRemoveAttachment: () => void;
  onFile: (e: ChangeEvent<HTMLInputElement>) => void;
  uploading: boolean;
  footer: ReactNode;
};

/** Formulário de lançamento, usado para criar e para editar. Só desenha: as regras ficam em quem chama. */
export default function EntryForm(p: Props) {
  const income = p.type === 'income';
  const { data: allCategories = [] } = useCategories();
  const { data: allAccounts = [] } = useAccounts();
  const { data: allCards = [] } = useCreditCards();
  const { data: expenses = [] } = useExpenses();
  const accounts = allAccounts.filter((a) => !a.archived || (p.payment?.kind === 'account' && p.payment.id === a.id));
  const cards = income ? [] : allCards.filter((c) => !c.archived);
  const [typing, setTyping] = useState(false);
  const [more, setMore] = useState(false);
  const showMore = more || !!p.notes || !!p.attachment;

  // As mais usadas vêm primeiro, para quase nunca precisar procurar.
  const categories = useMemo(() => {
    const uses = new Map<string, number>();
    expenses.forEach((e) => { if (e.category_id) uses.set(e.category_id, (uses.get(e.category_id) ?? 0) + 1); });
    return allCategories.filter((c) => !c.archived || c.id === p.categoryId).sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  }, [allCategories, expenses, p.categoryId]);

  // Categoria sugerida pode estar fora da vista na fileira do celular.
  const catRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = catRow.current;
    const el = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && el) row.scrollTo({ left: el.offsetLeft - row.clientWidth / 2 + el.offsetWidth / 2, behavior: 'smooth' });
  }, [p.categoryId]);

  const text = p.description.trim().toLowerCase();
  const matches = typing && text.length >= 2 ? (p.descriptionOptions ?? []).filter((d) => d.toLowerCase().includes(text) && d.trim().toLowerCase() !== text).slice(0, 4) : [];
  const today = localToday();
  const yesterday = localToday(-1);
  const otherDay = p.date !== today && p.date !== yesterday;
  const onCard = p.payment?.kind === 'card';
  const total = parseInt(p.installments ?? '1') || 1;

  return (
    <form onSubmit={p.onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain sm:grid sm:grid-cols-2">
        <div className="space-y-5 px-4 pb-5 sm:px-6 sm:pb-6 sm:pt-4">
          <AmountField id={`${p.idPrefix}-amount`} label={p.amountLabel} value={p.amount} onChange={p.onAmount} income={income} autoFocus={p.autoFocus}>{p.amountExtra}</AmountField>

          <div>
            <label htmlFor={`${p.idPrefix}-desc`} className="mb-2 block text-[13px] font-medium text-muted-foreground">Descrição</label>
            <input
              id={`${p.idPrefix}-desc`}
              value={p.description}
              onChange={(e) => { setTyping(true); p.onDescription(e.target.value); }}
              onBlur={() => setTyping(false)}
              placeholder={income ? 'Ex.: salário, Pix recebido' : 'Ex.: mercado, gasolina'}
              autoComplete="off"
              className="h-12 w-full rounded-xl border border-border bg-muted/30 px-4 text-base outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-foreground/40"
            />
            {matches.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Usadas antes">
                {matches.map((d) => (
                  <button key={d} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setTyping(false); p.onDescription(d); }} className="h-9 max-w-full truncate rounded-lg bg-muted px-3 text-sm hover:bg-muted/70">{d}</button>
                ))}
              </div>
            )}
          </div>

          {!income && (
            <Field label="Categoria" aside={p.categoryLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-label="Procurando sugestão" /> : p.categoryHint}>
              <div ref={catRow} className="relative -mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:max-h-[188px] sm:flex-wrap sm:overflow-y-auto sm:px-0">
                {categories.map((c) => {
                  const on = p.categoryId === c.id;
                  return <button key={c.id} type="button" aria-pressed={on} onClick={() => p.onCategory(on ? '' : c.id)} className={cn(chip, on ? chipOn : chipOff)}><span aria-hidden>{c.icon}</span>{c.name}</button>;
                })}
                {categories.length === 0 && <p className="text-sm text-muted-foreground">Você ainda não tem categorias.</p>}
              </div>
            </Field>
          )}
        </div>

        <div className="space-y-5 px-4 pb-5 sm:border-l sm:border-border/60 sm:px-6 sm:pb-6 sm:pt-6">
          <Field label={income ? 'Entrou em' : 'Pago com'} aside={p.paymentHint}>
            <div className="flex flex-wrap gap-2">
              {accounts.map((a) => {
                const on = !onCard && p.payment?.id === a.id;
                const b = accountBrandFromRow(a);
                return (
                  <button key={a.id} type="button" aria-pressed={on} onClick={() => p.onPayment({ kind: 'account', id: a.id })} className={cn(chip, 'pl-1.5', on ? chipOn : chipOff)}>
                    <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full" style={{ background: b.logoUrl ? '#fff' : undefined }}>{b.logoUrl ? <img src={b.logoUrl} alt="" className="h-4 w-[18px] object-contain" /> : <span aria-hidden>{b.icon || a.icon}</span>}</span>
                    {a.name}
                  </button>
                );
              })}
              {cards.map((c) => {
                const on = onCard && p.payment?.id === c.id;
                return (
                  <button key={c.id} type="button" aria-pressed={on} onClick={() => p.onPayment({ kind: 'card', id: c.id })} className={cn(chip, 'pl-1.5', on ? chipOn : chipOff)}>
                    <span className="flex h-7 w-7 items-center justify-center rounded-full text-white" style={{ background: resolveAccountBrand(c.name, c.color).color }}><CreditCard className="h-3.5 w-3.5" /></span>
                    {c.name} <span className="font-normal opacity-70">crédito</span>
                  </button>
                );
              })}
              {accounts.length + cards.length === 0 && <p className="text-sm text-muted-foreground">Cadastre uma conta para o saldo acompanhar.</p>}
            </div>
          </Field>

          <Field label={onCard ? 'Data da compra' : 'Data'}>
            <div className="flex gap-2">
              <button type="button" aria-pressed={p.date === today} onClick={() => p.onDate(today)} className={cn(chip, p.date === today ? chipOn : chipOff)}>Hoje</button>
              <button type="button" aria-pressed={p.date === yesterday} onClick={() => p.onDate(yesterday)} className={cn(chip, p.date === yesterday ? chipOn : chipOff)}>Ontem</button>
              <input type="date" aria-label="Escolher data" value={p.date} onChange={(e) => p.onDate(e.target.value)} className={cn('h-10 min-w-0 flex-1 rounded-full border bg-transparent px-3.5 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm', otherDay ? 'border-foreground font-medium' : 'border-border text-muted-foreground')} />
            </div>
          </Field>

          {!onCard && (
            <Field label="Situação">
              <div className="grid grid-cols-3 rounded-xl bg-muted/50 p-1">
                {([['concluido', income ? 'Recebido' : 'Pago'], ['pendente', 'Pendente'], ['agendado', 'Agendado']] as const).map(([v, l]) => (
                  <button key={v} type="button" aria-pressed={p.status === v} onClick={() => p.onStatus(v)} className={cn('h-10 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', p.status === v ? 'bg-card text-foreground shadow-sm dark:bg-foreground/15' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
                ))}
              </div>
            </Field>
          )}

          {p.installments !== null && (
            <div>
              <div className="rounded-xl border border-border px-4">
                <PickRow label="Parcelas" value={p.installments} onChange={p.onInstallments}
                  options={[...new Set([...INSTALLMENT_OPTIONS, total])].sort((a, b) => a - b).map((n) => ({ value: String(n), label: n === 1 ? 'À vista' : `${n}x` }))} />
                {p.startInstallment != null && total > 1 && (
                  <PickRow label="Começa na" value={p.startInstallment} onChange={(v) => p.onStartInstallment?.(v)}
                    options={Array.from({ length: total }, (_, i) => ({ value: String(i + 1), label: `${i + 1}ª parcela` }))} />
                )}
              </div>
              {p.installmentInfo && <p className="mt-2 text-xs text-muted-foreground">{p.installmentInfo}</p>}
            </div>
          )}

          {p.owner !== undefined && p.onOwner && <ThirdPartyField value={p.owner} onChange={p.onOwner} />}

          {!showMore ? (
            <button type="button" onClick={() => setMore(true)} className="flex h-10 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">Observação e comprovante <ChevronDown className="h-4 w-4" /></button>
          ) : (
            <div className="space-y-3">
              <Textarea aria-label="Observação" placeholder="Observação" value={p.notes} onChange={(e) => p.onNotes(e.target.value)} rows={2} className="resize-none rounded-xl bg-muted/30 px-4 py-3 text-base" />
              {p.attachment ? (
                <div className="flex h-12 items-center gap-2 rounded-xl border border-border pl-4 pr-1">
                  <FileText className="h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1 truncate text-sm">{p.attachment.name || 'Comprovante'}</span>
                  <a href={p.attachment.url} target="_blank" rel="noopener noreferrer" aria-label="Abrir comprovante" className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"><ExternalLink className="h-4 w-4" /></a>
                  <button type="button" aria-label="Tirar comprovante" onClick={() => { setMore(true); p.onRemoveAttachment(); }} className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
                </div>
              ) : (
                <label className="flex h-12 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border px-4 text-sm text-muted-foreground focus-within:ring-2 focus-within:ring-ring hover:bg-muted/40">
                  <Paperclip className="h-4 w-4" /> {p.uploading ? 'Enviando...' : 'Foto ou PDF do comprovante'}
                  <input type="file" className="sr-only" onChange={p.onFile} disabled={p.uploading} accept="image/*,.pdf,.doc,.docx" />
                </label>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 border-t border-border/60 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:justify-end sm:px-6 sm:py-4">{p.footer}</div>
    </form>
  );
}

/** Janela do formulário: folha que sobe no celular, duas colunas no computador. */
export const entryDialogClass = 'flex flex-col overflow-hidden p-0 pb-0 pt-3 sm:max-w-[860px] sm:p-0 sm:px-0 sm:pb-0 sm:pt-0';
