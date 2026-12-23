import { ArrowRight, CalendarCheck2, Clock, CreditCard, Landmark, PiggyBank, Wallet, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { usePurchaseContext } from '@/hooks/usePurchaseContext';
import { REFERENCE_YEARLY_RATE, REFERENCE_YEARS, simulatePurchase } from '@/lib/purchaseSimulation';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';

export const INSTALLMENT_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24, 36, 48];

type Props = {
  amount: string;
  onAmountChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** Valor total já convertido em número (0 quando vazio). */
  total: number;
  description: string;
  onDescriptionChange: (v: string) => void;
  installments: string;
  onInstallmentsChange: (v: string) => void;
  payWithCard: boolean;
  onPayWithCardChange: (v: boolean) => void;
  onBuy: () => void;
  onSkip: (hours: number | null) => void;
};

const dec = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

function formatHours(h: number) {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  return `${dec(h)} ${h < 1.05 ? 'hora' : 'horas'}`;
}

const VERDICT = {
  ok: { box: 'border-income/30 bg-income/[0.07]', text: 'text-income', title: 'Cabe no seu mês' },
  warn: { box: 'border-warning/30 bg-warning/[0.08]', text: 'text-warning', title: 'Cabe, mas aperta' },
  danger: { box: 'border-expense/30 bg-expense/[0.08]', text: 'text-expense', title: 'Não cabe no seu mês' },
  unknown: { box: 'border-border bg-muted/30', text: 'text-foreground', title: 'Falta sua renda' },
} as const;

export default function PurchaseSimulator(props: Props) {
  const { total, installments, payWithCard } = props;
  const { maskCurrency } = useSensitiveData();
  const ctx = usePurchaseContext();
  const mask = (v: number) => maskCurrency(formatCurrency(v));

  const r = simulatePurchase({
    total,
    installments: parseInt(installments) || 1,
    income: ctx.income.value,
    monthSpent: ctx.monthSpent,
    monthlyHours: ctx.monthlyHours,
    hoursPerDay: ctx.hoursPerDay,
    daysInMonth: ctx.daysInMonth,
    daysLeft: ctx.daysLeft,
  });
  const v = VERDICT[r.verdict];
  const isSplit = r.installments > 1;
  const incomeLabel = {
    received: 'recebida este mês',
    goal: 'meta das suas contas, porque o mês ainda não foi todo recebido',
    previous: 'recebida no mês passado',
    none: '',
  }[ctx.income.source];

  return (
    <div className="space-y-3 pb-2">
      <div className="rounded-2xl border border-primary/25 bg-primary/[0.07] p-4 focus-within:border-primary/60">
        <Label htmlFor="sim-amount" className="text-xs font-semibold text-muted-foreground">Quanto custa?</Label>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="shrink-0 text-xl font-semibold text-primary">R$</span>
          <input
            id="sim-amount"
            autoFocus
            inputMode="decimal"
            placeholder="0,00"
            value={props.amount}
            onChange={props.onAmountChange}
            style={{ fontSize: '26px', lineHeight: 1.2, outline: 'none', boxShadow: 'none' }}
            className="w-0 min-w-0 flex-1 border-none bg-transparent font-mono font-semibold text-foreground placeholder:text-muted-foreground/30"
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="sim-desc" className="text-xs font-medium text-muted-foreground">O que é? (opcional)</Label>
        <Input id="sim-desc" value={props.description} onChange={(e) => props.onDescriptionChange(e.target.value)} placeholder="Ex: tênis novo" style={{ fontSize: '16px' }} className="h-11" />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className="text-xs font-medium text-muted-foreground">Pagamento</Label>
          <Select value={payWithCard ? 'card' : 'account'} onValueChange={(x) => props.onPayWithCardChange(x === 'card')}>
            <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="account"><span className="flex items-center gap-2"><Landmark className="h-3.5 w-3.5" /> Conta / Pix</span></SelectItem>
              <SelectItem value="card"><span className="flex items-center gap-2"><CreditCard className="h-3.5 w-3.5" /> Cartão</span></SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-medium text-muted-foreground">Parcelas</Label>
          <Select value={installments} onValueChange={props.onInstallmentsChange}>
            <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              {INSTALLMENT_OPTIONS.map((n) => <SelectItem key={n} value={String(n)}>{n === 1 ? 'À vista' : `${n}x`}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {total <= 0 ? (
        <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
          Digite o valor para ver quanto essa compra custa do seu tempo e do seu mês.
        </p>
      ) : ctx.loading ? (
        <div className="h-64 animate-pulse rounded-2xl bg-muted/40" />
      ) : (
        <>
          <div className={cn('rounded-2xl border p-4', v.box)} aria-live="polite">
            <p className={cn('text-sm font-semibold', v.text)}>{v.title}</p>
            {r.totalHours !== null ? (
              <>
                <p className="mt-1 text-2xl font-semibold leading-tight tabular-nums">{formatHours(r.totalHours)} de trabalho</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {r.workDays !== null && r.workDays >= 1 && <>São {dec(r.workDays)} dias da sua jornada. </>}
                  Sua hora vale {mask(r.hourlyRate ?? 0)}.
                </p>
              </>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">
                {ctx.income.value > 0
                  ? <>Informe sua jornada em <Link to="/configuracoes" className="font-semibold text-primary underline">Configurações</Link> para ver o custo em horas.</>
                  : <>Cadastre uma receita ou a meta das contas em <Link to="/configuracoes" className="font-semibold text-primary underline">Configurações</Link> para comparar.</>}
              </p>
            )}
          </div>

          {ctx.income.value > 0 && (
            <div className="divide-y divide-border/60 rounded-2xl border border-border/60 bg-muted/20 px-3.5">
              <Row icon={Wallet} label={isSplit ? 'Peso da parcela na renda' : 'Peso na renda do mês'}
                value={`${dec(r.incomePct ?? 0)}%`}
                hint={isSplit ? `${formatCurrency(r.perMonth)} por mês, durante ${r.installments} meses` : undefined} />
              <Row icon={PiggyBank} label="Sobra do mês" from={mask(r.leftBefore)} value={mask(r.leftAfter)} bad={r.leftAfter < 0}
                hint="já contando pendentes e a fatura deste mês" />
              <Row icon={Clock} label="Pode gastar por dia" from={mask(r.perDayBefore)} value={mask(r.perDayAfter)} bad={r.perDayAfter <= 0}
                hint={`até o fim do mês (${ctx.daysLeft} ${ctx.daysLeft === 1 ? 'dia' : 'dias'})`} />
              <Row icon={CalendarCheck2} label="Dias do mês comprometidos" from={dec(r.daysBefore ?? 0)} value={`${dec(r.daysAfter ?? 0)} de ${ctx.daysInMonth}`} bad={(r.daysAfter ?? 0) > ctx.daysInMonth} />
            </div>
          )}

          <p className="rounded-xl bg-muted/30 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
            Investindo {formatCurrency(total)} a {REFERENCE_YEARLY_RATE * 100}% ao ano, em {REFERENCE_YEARS} anos seriam cerca de <b className="text-foreground">{formatCurrency(r.invested)}</b>, antes de impostos.
          </p>

          <div className="rounded-xl border border-border/60 px-3.5 py-3">
            <p className="text-xs font-semibold">Antes de decidir</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
              <li>Eu ainda vou querer isso daqui a uma semana?</li>
              <li>Já tenho algo que resolve?</li>
              <li>{isSplit ? 'Eu compraria se tivesse que pagar tudo à vista?' : 'Esse dinheiro já tinha outro destino?'}</li>
            </ul>
          </div>

          {ctx.income.value > 0 && (
            <p className="text-xs text-muted-foreground">
              Renda usada: {mask(ctx.income.value)} ({incomeLabel}). {isSplit || payWithCard ? 'O efeito no mês supõe que a primeira cobrança caia neste mês.' : ''}
            </p>
          )}
        </>
      )}

      <div className="grid gap-2 pt-1 min-[430px]:grid-cols-2">
        <Button type="button" variant="outline" className="h-12" disabled={total <= 0} onClick={() => props.onSkip(r.totalHours)}>
          Desistir da compra
        </Button>
        <Button type="button" className="h-12" disabled={total <= 0} onClick={props.onBuy}>
          Continuar e lançar <ArrowRight className="ml-1.5 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function Row({ icon: Icon, label, from, value, hint, bad }: { icon: LucideIcon; label: string; from?: string; value: string; hint?: string; bad?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <span className="flex min-w-0 items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0">
          <span className="block text-xs font-semibold">{label}</span>
          {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
        </span>
      </span>
      <span className="shrink-0 text-right tabular-nums">
        {from !== undefined && <span className="block text-xs text-muted-foreground line-through">{from}</span>}
        <span className={cn('block text-sm font-semibold', bad && 'text-expense')}>{value}</span>
      </span>
    </div>
  );
}
