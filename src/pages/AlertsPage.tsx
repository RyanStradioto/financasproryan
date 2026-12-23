import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { BellRing, CheckCircle2, ChevronRight, CreditCard, PieChart, Receipt } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/chart-kit';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { useAlertPrefs, useAlerts, useSaveAlertPrefs } from '@/hooks/useAlerts';
import { usePush } from '@/hooks/usePush';
import { DEFAULT_PREFS, type AlertPrefs } from '@/lib/alerts';
import { cn } from '@/lib/utils';

const ICON = { bill: CreditCard, pending: Receipt, budget: PieChart };

export default function AlertsPage() {
  const alerts = useAlerts();
  const { isVisible } = useSensitiveData();
  const { data: prefs = DEFAULT_PREFS } = useAlertPrefs();
  const save = useSaveAlertPrefs();
  const set = (patch: Partial<AlertPrefs>) => save.mutate({ ...prefs, ...patch }, { onError: () => toast.error('Não consegui salvar a preferência') });
  const hide = (s: string) => (isVisible ? s : s.replace(/-?R\$\s?[\d.,]+/g, 'R$ •••'));

  return (
    <div className="space-y-4 animate-fade-in">
      <div>
        <h1 className="text-2xl font-semibold sm:text-[28px]">Avisos</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">Faturas, contas e limites que precisam de você</p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Panel title={alerts.length ? `${alerts.length} ${alerts.length === 1 ? 'aviso' : 'avisos'} agora` : undefined}>
          {alerts.length === 0 ? (
            <div className="flex flex-col items-center py-12 text-center">
              <CheckCircle2 className="h-9 w-9 text-income" />
              <p className="mt-4 font-semibold">Tudo em dia</p>
              <p className="mt-1 text-sm text-muted-foreground">Nenhuma fatura, conta ou limite pedindo atenção.</p>
            </div>
          ) : (
            <ul className="-my-2 divide-y divide-border">
              {alerts.map((a) => {
                const Icon = ICON[a.kind];
                return (
                  <li key={a.key}>
                    <Link to={a.url} className="group flex items-center gap-3 py-3.5">
                      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted', a.level === 'danger' ? 'text-expense' : 'text-warning')}><Icon className="h-[18px] w-[18px]" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{a.title}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{hide(a.body)}</span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <div className="space-y-4">
          <PushPanel />
          <Panel title="O que avisar">
            <div className="-my-2 divide-y divide-border">
              <Pref id="p-bills" label="Fatura vencendo" checked={prefs.bills} onChange={(bills) => set({ bills })}>
                <PickNumber label="Dias antes" value={prefs.bill_days} options={[1, 2, 3, 5, 7]} format={(n) => (n === 1 ? '1 dia antes' : `${n} dias antes`)} onChange={(bill_days) => set({ bill_days })} />
              </Pref>
              <Pref id="p-pending" label="Conta pendente" hint="Um dia antes, no dia e se atrasar" checked={prefs.pending} onChange={(pending) => set({ pending })} />
              <Pref id="p-budget" label="Categoria perto do limite" checked={prefs.budget} onChange={(budget) => set({ budget })}>
                <PickNumber label="Percentual do limite" value={prefs.budget_pct} options={[70, 80, 90, 100]} format={(n) => `ao chegar em ${n}%`} onChange={(budget_pct) => set({ budget_pct })} />
              </Pref>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function PushPanel() {
  const { state, enable, disable, test } = usePush();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try { await fn(); if (ok) toast.success(ok); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const text = {
    loading: 'Verificando este aparelho...',
    unsupported: 'Este navegador não recebe notificações. No celular, use o Chrome (Android) ou o Safari (iPhone).',
    'needs-install': 'No iPhone, primeiro coloque o app na tela inicial: no Safari, toque em Compartilhar e em “Adicionar à Tela de Início”. Depois abra por lá e volte aqui.',
    denied: 'As notificações estão bloqueadas. Libere nas permissões do site, nas configurações do navegador.',
    off: 'Receba às 9h e às 18h, só quando houver algo novo.',
    on: 'Ativadas neste aparelho. Chegam às 9h e às 18h, só quando houver algo novo.',
  }[state];
  return (
    <Panel title={<span className="flex items-center gap-2"><BellRing className="h-[18px] w-[18px] text-primary" /> Notificações no celular</span>}>
      <p className="text-sm text-muted-foreground">{text}</p>
      {state === 'off' && <Button className="mt-4 h-11 w-full" disabled={busy} onClick={() => run(async () => { await enable(); await test(); }, 'Notificações ativadas')}>{busy ? 'Ativando...' : 'Ativar neste aparelho'}</Button>}
      {state === 'on' && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => run(test, 'Teste enviado')}>Enviar teste</Button>
          <Button variant="outline" disabled={busy} onClick={() => run(disable, 'Notificações desativadas')}>Desativar</Button>
        </div>
      )}
    </Panel>
  );
}

function Pref({ id, label, hint, checked, onChange, children }: { id: string; label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; children?: React.ReactNode }) {
  return (
    <div className="py-3.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="min-w-0 cursor-pointer text-sm font-medium">{label}{hint && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{hint}</span>}</label>
        <Switch id={id} checked={checked} onCheckedChange={onChange} />
      </div>
      {checked && children && <div className="mt-2.5">{children}</div>}
    </div>
  );
}

function PickNumber({ label, value, options, format, onChange }: { label: string; value: number; options: number[]; format: (n: number) => string; onChange: (n: number) => void }) {
  const list = options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
  return (
    <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger aria-label={label} className="h-10"><SelectValue /></SelectTrigger>
      <SelectContent>{list.map((n) => <SelectItem key={n} value={String(n)}>{format(n)}</SelectItem>)}</SelectContent>
    </Select>
  );
}
