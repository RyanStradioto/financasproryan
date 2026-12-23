import type { ChangeEvent, ReactNode } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { AmountField, EntryFooter, PaymentPicker, PickRow, Rows, type Payment } from '@/components/finance/EntryForm';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { usePurchaseContext } from '@/hooks/usePurchaseContext';
import { INSTALLMENT_OPTIONS, REFERENCE_YEARLY_RATE, REFERENCE_YEARS, simulatePurchase } from '@/lib/purchaseSimulation';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';

type Props = {
  amount: string;
  onAmountChange: (e: ChangeEvent<HTMLInputElement>) => void;
  /** Valor total já convertido em número (0 quando vazio). */
  total: number;
  installments: string;
  onInstallmentsChange: (v: string) => void;
  payment: Payment | null;
  onPayment: (p: Payment) => void;
  cardsOnly?: boolean;
  onBuy: () => void;
  onSkip: (hours: number | null) => void;
};

const dec = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
function formatHours(h: number) {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  return `${dec(h)} ${h < 1.05 ? 'hora' : 'horas'}`;
}

const TONE = {
  ok: { text: 'text-income', bar: 'bg-income' },
  warn: { text: 'text-warning', bar: 'bg-warning' },
  danger: { text: 'text-expense', bar: 'bg-expense' },
  unknown: { text: 'text-muted-foreground', bar: 'bg-foreground' },
} as const;

export default function PurchaseSimulator(props: Props) {
  const { total, installments, payment } = props;
  const { maskCurrency } = useSensitiveData();
  const mask = (v: number) => maskCurrency(formatCurrency(v));
  const ctx = usePurchaseContext(payment);
  const onCard = payment?.kind === 'card';
  const name = ctx.account?.name;

  const r = simulatePurchase({
    total,
    installments: parseInt(installments) || 1,
    income: ctx.income.value,
    monthSpent: ctx.monthSpent,
    monthlyHours: ctx.monthlyHours,
    hoursPerDay: ctx.hoursPerDay,
    daysInMonth: ctx.daysInMonth,
    daysLeft: ctx.daysLeft,
    // No cartão o dinheiro só sai quando a fatura for paga.
    balance: onCard ? null : ctx.balance,
  });
  const tone = TONE[r.verdict];
  const isSplit = r.installments > 1;
  const hasIncome = ctx.income.value > 0;
  const where = name ? ` na ${name}` : '';
  const title = r.noBalance ? `Falta saldo${where}`
    : { ok: 'Cabe no mês', warn: 'Cabe, mas aperta', danger: 'Não cabe no mês', unknown: `Sem renda registrada${where}` }[r.verdict];

  // Faixa do mês: o que já foi, esta compra e o que sobra.
  const scale = Math.max(ctx.income.value, ctx.monthSpent + r.perMonth, 0.01);
  const pct = (v: number) => `${(Math.max(0, v) / scale) * 100}%`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-width:none] sm:grid sm:min-h-[400px] sm:grid-cols-[5fr_6fr] sm:[scrollbar-width:thin]">
        <div className="space-y-3 px-4 pb-3 sm:space-y-5 sm:px-6 sm:py-5">
          <AmountField id="sim-amount" label="Quanto custa?" value={props.amount} onChange={props.onAmountChange} autoFocus />
          <PaymentPicker label={props.cardsOnly ? 'Cartão' : 'De onde sai o dinheiro?'} aside={onCard && name && `Fatura paga pela ${name}`} value={payment} onChange={props.onPayment} cardsOnly={props.cardsOnly} />
          <Rows>
            <PickRow label="Parcelas" value={installments} onChange={props.onInstallmentsChange} options={INSTALLMENT_OPTIONS.map((n) => ({ value: String(n), label: n === 1 ? 'À vista' : total > 0 ? `${n}x de ${formatCurrency(total / n)}` : `${n}x` }))} />
          </Rows>
        </div>

        <div className="px-4 pb-3 sm:border-l sm:border-border/60 sm:px-6 sm:py-5">
          {total <= 0 || !payment ? (
            <div className="flex min-h-[180px] items-center justify-center rounded-2xl bg-muted/30 px-8 text-center text-sm text-muted-foreground sm:h-full">
              {total <= 0 ? 'Digite o valor para ver quanto essa compra pesa no seu tempo e no seu mês.' : 'Escolha de onde sai o dinheiro. A conta usa a renda, os gastos e o saldo dela.'}
            </div>
          ) : ctx.loading ? (
            <div className="h-72 animate-pulse rounded-2xl bg-muted/40" />
          ) : (
            <div className="space-y-4">
              <div aria-live="polite">
                <p className={cn('flex items-center gap-2 text-sm font-semibold', tone.text)}><span className={cn('h-2 w-2 rounded-full', tone.bar)} />{title}</p>
                {r.totalHours !== null ? (
                  <>
                    <p className="display-number mt-2 text-[32px] font-medium">{formatHours(r.totalHours)}<span className="ml-2 text-base text-muted-foreground">de trabalho</span></p>
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {r.workDays !== null && r.workDays >= 1 && `${dec(r.workDays)} dias da sua jornada. `}
                      Sua hora vale {mask(r.hourlyRate ?? 0)}{name && ` pelo que entra na ${name}`}.
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">
                    {hasIncome ? 'Informe sua jornada em ' : `Lance uma receita${where} ou defina a meta dela em `}
                    <Link to="/configuracoes" className="font-medium text-primary underline underline-offset-2">Configurações</Link>{hasIncome ? ' para ver o custo em horas.' : ' para comparar.'}
                  </p>
                )}
              </div>

              {hasIncome && (
                <div>
                  <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`Já comprometido ${mask(ctx.monthSpent)}, esta compra ${mask(r.perMonth)}, sobra ${mask(r.leftAfter)}`}>
                    <span className="bg-muted-foreground/60" style={{ width: pct(ctx.monthSpent) }} />
                    <span className={cn('min-w-1', tone.bar)} style={{ width: pct(r.perMonth) }} />
                  </div>
                  <dl className="mt-2.5 grid grid-cols-3 gap-2">
                    <Stat dot="bg-muted-foreground/60" label="Já no mês" value={mask(ctx.monthSpent)} />
                    <Stat dot={tone.bar} label={isSplit ? 'A parcela' : 'Esta compra'} value={mask(r.perMonth)} />
                    <Stat dot="bg-muted ring-1 ring-inset ring-border" label={r.leftAfter < 0 ? 'Vai faltar' : 'Vai sobrar'} value={mask(Math.abs(r.leftAfter))} bad={r.leftAfter < 0} />
                  </dl>
                </div>
              )}

              {(hasIncome || r.balanceAfter !== null) && <Rows>
                {r.balanceAfter !== null && <Change label={name ? `Saldo ${name}` : 'Saldo'} from={mask(ctx.balance ?? 0)} to={mask(r.balanceAfter)} bad={r.noBalance} />}
                {hasIncome && <Change label="Pode gastar por dia" from={mask(r.perDayBefore)} to={mask(r.perDayAfter)} bad={r.perDayAfter <= 0} />}
                {hasIncome && <Change label="Dias comprometidos" from={dec(r.daysBefore ?? 0)} to={`${dec(r.daysAfter ?? 0)} de ${ctx.daysInMonth}`} bad={(r.daysAfter ?? 0) > ctx.daysInMonth} />}
              </Rows>}

              <details className="group">
                <summary className="flex h-10 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">Pensar melhor antes de comprar <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" /></summary>
                <ul className="list-disc space-y-1.5 pb-1 pl-4 text-sm text-muted-foreground">
                  <li>Ainda vou querer isso daqui a uma semana?</li>
                  <li>Já tenho algo que resolve?</li>
                  <li>{isSplit ? 'Eu compraria se tivesse que pagar tudo à vista?' : 'Esse dinheiro já tinha outro destino?'}</li>
                  <li>Investido a {REFERENCE_YEARLY_RATE * 100}% ao ano, viraria cerca de <b className="font-medium text-foreground">{formatCurrency(r.invested)}</b> em {REFERENCE_YEARS} anos, antes de impostos.</li>
                </ul>
                {hasIncome && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Renda usada: {mask(ctx.income.value)}, {{ received: 'recebida este mês', goal: 'a meta, porque o mês ainda não entrou todo', previous: 'recebida no mês passado', none: '' }[ctx.income.source]}{name && `${where}, já com as transferências`}. “Já no mês” inclui pendentes e a fatura.
                  </p>
                )}
              </details>
            </div>
          )}
        </div>
      </div>
      <EntryFooter>
        <Button type="button" variant="ghost" className="h-12 px-4 sm:mr-auto sm:h-11" disabled={total <= 0} onClick={() => props.onSkip(r.totalHours)}>Desistir</Button>
        <Button type="button" className="h-12 flex-1 text-[15px] font-semibold sm:h-11 sm:flex-none sm:px-6" disabled={total <= 0} onClick={props.onBuy}>Continuar e lançar <ArrowRight className="h-4 w-4" /></Button>
      </EntryFooter>
    </div>
  );
}

function Stat({ dot, label, value, bad }: { dot: string; label: string; value: string; bad?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className={cn('h-2 w-2 shrink-0 rounded-full', dot)} />{label}</dt>
      <dd className={cn('mt-0.5 truncate text-sm font-semibold tabular-nums', bad && 'text-expense')}>{value}</dd>
    </div>
  );
}

function Change({ label, from, to, bad }: { label: string; from: ReactNode; to: ReactNode; bad?: boolean }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 px-4 text-sm">
      <span className="min-w-0">{label}</span>
      <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap tabular-nums">
        <span className="text-xs text-muted-foreground"><span className="sr-only">de </span>{from}</span>
        <ArrowRight className="h-3 w-3 text-muted-foreground" aria-hidden />
        <span className={cn('font-semibold', bad && 'text-expense')}><span className="sr-only">para </span>{to}</span>
      </span>
    </div>
  );
}
