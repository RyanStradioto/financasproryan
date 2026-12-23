import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { MoreVertical, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Panel } from '@/components/ui/chart-kit';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { useDeleteGoal, useGoals, useSaveGoal, type GoalWithPlan } from '@/hooks/useGoals';
import { useInvestments } from '@/hooks/useInvestments';
import { useMonthlySurplus } from '@/hooks/useMonthlySurplus';
import { planGoal } from '@/lib/goals';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';

const ICONS = ['🎯', '✈️', '🏠', '🚗', '💍', '🎓', '💻', '🛟', '👶', '🎁', '🏍️', '🏖️'];
const parse = (v: string) => parseFloat(v.replace(/\./g, '').replace(',', '.')) || 0;
const mask = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 11);
  return d ? (parseInt(d, 10) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '';
};
const toMask = (v: number) => (v > 0 ? v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
const monthYear = (iso: string) => {
  const [y, m] = iso.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
};

export default function GoalsPage() {
  const { maskCurrency } = useSensitiveData();
  const fmt = (v: number) => maskCurrency(formatCurrency(v));
  const { goals, isLoading, error } = useGoals();
  const surplus = useMonthlySurplus();
  const [editing, setEditing] = useState<GoalWithPlan | 'new' | null>(null);
  const [adding, setAdding] = useState<GoalWithPlan | null>(null);
  const [removing, setRemoving] = useState<GoalWithPlan | null>(null);
  const del = useDeleteGoal();

  const perMonth = goals.reduce((s, g) => s + (g.plan.perMonth ?? 0), 0);
  const saved = goals.reduce((s, g) => s + Math.min(g.plan.saved, g.plan.target), 0);
  const target = goals.reduce((s, g) => s + g.plan.target, 0);

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold sm:text-[28px]">Metas</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Diga quanto e até quando. O app calcula quanto guardar por mês.</p>
        </div>
        <Button className="h-10 rounded-full px-4" onClick={() => setEditing('new')}><Plus /> Nova meta</Button>
      </div>

      {error ? (
        <Panel><p className="py-6 text-center text-sm text-muted-foreground">Não consegui carregar suas metas agora. Tente recarregar a página.</p></Panel>
      ) : isLoading ? (
        <div className="h-40 animate-pulse rounded-2xl bg-muted/50" />
      ) : goals.length === 0 ? (
        <Panel>
          <div className="flex flex-col items-center py-10 text-center">
            <Target className="h-9 w-9 text-muted-foreground" />
            <p className="mt-4 font-semibold">Qual é o próximo plano?</p>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">Uma viagem, a reserva de emergência, a troca do carro. Comece com um valor e um prazo.</p>
            <Button className="mt-5 rounded-full px-5" onClick={() => setEditing('new')}><Plus /> Criar primeira meta</Button>
          </div>
        </Panel>
      ) : (
        <>
          <section className="grid gap-5 rounded-2xl border border-border bg-card p-5 sm:grid-cols-3">
            <Stat label="Guardado" value={fmt(saved)} hint={`de ${fmt(target)}`} />
            <Stat label="Guardar por mês" value={fmt(perMonth)} hint="somando todas com prazo" />
            {surplus !== null && (
              <Stat
                label="Sua sobra média"
                value={fmt(surplus)}
                hint={perMonth === 0 ? 'últimos 3 meses' : perMonth <= surplus ? 'dá conta das metas' : `faltam ${fmt(perMonth - surplus)} por mês`}
                bad={perMonth > surplus}
              />
            )}
          </section>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {goals.map((g) => <GoalCard key={g.id} goal={g} fmt={fmt} onEdit={() => setEditing(g)} onAdd={() => setAdding(g)} onDelete={() => setRemoving(g)} />)}
          </div>
        </>
      )}

      {editing && <GoalDialog goal={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {adding && <AddDialog goal={adding} fmt={fmt} onClose={() => setAdding(null)} />}
      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Excluir “{removing?.name}”?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Só a meta é apagada. Seus lançamentos e investimentos continuam iguais.</p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setRemoving(null)}>Cancelar</Button>
            <Button variant="destructive" disabled={del.isPending} onClick={() => removing && del.mutate(removing.id, { onSuccess: () => { toast.success('Meta excluída'); setRemoving(null); }, onError: () => toast.error('Não consegui excluir a meta') })}>Excluir</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ label, value, hint, bad }: { label: string; value: string; hint: string; bad?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-xl font-semibold tabular-nums">{value}</p>
      <p className={cn('mt-0.5 text-xs', bad ? 'text-expense' : 'text-muted-foreground')}>{hint}</p>
    </div>
  );
}

function GoalCard({ goal, fmt, onEdit, onAdd, onDelete }: { goal: GoalWithPlan; fmt: (v: number) => string; onEdit: () => void; onAdd: () => void; onDelete: () => void }) {
  const p = goal.plan;
  return (
    <article className="flex flex-col rounded-2xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-muted text-xl" aria-hidden>{goal.icon}</span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold">{goal.name}</h2>
          <p className="truncate text-xs text-muted-foreground">
            {goal.target_date ? `até ${monthYear(goal.target_date)}` : 'sem prazo'}{goal.investmentName && ` · ${goal.investmentName}`}
          </p>
        </div>
        <Popover>
          <PopoverTrigger asChild><button aria-label={`Ações de ${goal.name}`} className="-mr-2 flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"><MoreVertical className="h-4 w-4" /></button></PopoverTrigger>
          <PopoverContent align="end" className="w-40 p-1">
            <PopoverClose asChild><button onClick={onEdit} className="flex h-10 w-full items-center gap-2.5 rounded-md px-3 text-sm hover:bg-muted"><Pencil className="h-4 w-4" /> Editar</button></PopoverClose>
            <PopoverClose asChild><button onClick={onDelete} className="flex h-10 w-full items-center gap-2.5 rounded-md px-3 text-sm text-expense hover:bg-expense/10"><Trash2 className="h-4 w-4" /> Excluir</button></PopoverClose>
          </PopoverContent>
        </Popover>
      </div>
      <p className="mt-5 text-xl font-semibold tabular-nums">{fmt(p.saved)} <span className="text-sm font-normal text-muted-foreground">de {fmt(p.target)}</span></p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(p.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={goal.name}>
        <div className="h-full rounded-full bg-primary" style={{ width: `${p.pct}%` }} />
      </div>
      <p className="mt-2 flex-1 text-sm text-muted-foreground">
        {p.done ? <b className="font-semibold text-income">Meta alcançada!</b>
          : p.late ? <>O prazo passou e faltam <b className="font-semibold text-foreground">{fmt(p.remaining)}</b>.</>
          : p.perMonth !== null ? <>Guarde <b className="font-semibold text-foreground">{fmt(p.perMonth)}</b> por mês, {p.monthsLeft === 1 ? 'falta 1 mês' : `faltam ${p.monthsLeft} meses`}.</>
          : <>Faltam <b className="font-semibold text-foreground">{fmt(p.remaining)}</b>.</>}
      </p>
      {!p.done && (goal.investment_id && goal.investmentName
        ? <p className="mt-4 text-xs text-muted-foreground">Atualiza sozinha com a caixinha.</p>
        : <Button variant="secondary" className="mt-4 h-10" onClick={onAdd}><Plus /> Adicionar valor</Button>)}
    </article>
  );
}

function MoneyInput({ id, value, onChange, autoFocus }: { id: string; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span>
      <Input id={id} inputMode="numeric" autoFocus={autoFocus} placeholder="0,00" value={value} onChange={(e) => onChange(mask(e.target.value))} className="h-11 pl-10 tabular-nums" />
    </div>
  );
}

function GoalDialog({ goal, onClose }: { goal: GoalWithPlan | null; onClose: () => void }) {
  const { maskCurrency } = useSensitiveData();
  const { data: investments = [] } = useInvestments();
  const save = useSaveGoal();
  const [name, setName] = useState(goal?.name ?? '');
  const [icon, setIcon] = useState(goal?.icon ?? '🎯');
  const [target, setTarget] = useState(toMask(Number(goal?.target_amount ?? 0)));
  const [savedAmount, setSaved] = useState(toMask(Number(goal?.saved_amount ?? 0)));
  const [until, setUntil] = useState(goal?.target_date?.slice(0, 7) ?? '');
  const [inv, setInv] = useState(goal?.investment_id ?? 'manual');

  const linked = investments.find((i) => i.id === inv);
  // O prazo é o último dia do mês escolhido.
  const targetDate = until ? `${until}-${String(new Date(+until.slice(0, 4), +until.slice(5, 7), 0).getDate()).padStart(2, '0')}` : null;
  const plan = useMemo(
    () => planGoal({ target_amount: parse(target), target_date: targetDate }, linked ? Number(linked.current_value) : parse(savedAmount)),
    [target, targetDate, linked, savedAmount],
  );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast.error('Dê um nome para a meta');
    if (parse(target) <= 0) return toast.error('Informe quanto você quer juntar');
    save.mutate(
      { id: goal?.id, name: name.trim(), icon, target_amount: parse(target), saved_amount: parse(savedAmount), target_date: targetDate, investment_id: linked ? linked.id : null },
      { onSuccess: () => { toast.success(goal ? 'Meta atualizada' : 'Meta criada'); onClose(); }, onError: () => toast.error('Não consegui salvar a meta. Tente de novo.') },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{goal ? 'Editar meta' : 'Nova meta'}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5"><Label htmlFor="g-name">O que você quer?</Label><Input id="g-name" autoFocus={!goal} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Viagem para a praia" className="h-11" /></div>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Ícone">
            {ICONS.map((i) => <button key={i} type="button" role="radio" aria-checked={icon === i} aria-label={`Ícone ${i}`} onClick={() => setIcon(i)} className={cn('flex h-10 w-10 items-center justify-center rounded-full text-lg', icon === i ? 'bg-primary/20 ring-2 ring-primary' : 'bg-muted')}>{i}</button>)}
          </div>
          <div className="grid gap-4 min-[400px]:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="g-target">Quanto custa?</Label><MoneyInput id="g-target" value={target} onChange={setTarget} /></div>
            <div className="space-y-1.5"><Label htmlFor="g-date">Até quando? (opcional)</Label><Input id="g-date" type="month" value={until} onChange={(e) => setUntil(e.target.value)} className="h-11" /></div>
          </div>
          <div className="space-y-1.5">
            <Label>Onde está guardado?</Label>
            <Select value={inv} onValueChange={setInv}>
              <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="manual">Vou informar o valor</SelectItem>
                {investments.map((i) => <SelectItem key={i.id} value={i.id}>{i.icon} {i.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {!linked && <div className="space-y-1.5"><Label htmlFor="g-saved">Já tenho guardado</Label><MoneyInput id="g-saved" value={savedAmount} onChange={setSaved} /></div>}
          {plan.target > 0 && (
            <p className="rounded-xl bg-muted/50 p-3.5 text-sm" aria-live="polite">
              {plan.done ? 'Você já tem o valor dessa meta.'
                : plan.late ? 'Esse prazo já passou. Escolha um mês à frente.'
                : plan.perMonth !== null ? <>Guarde <b className="font-semibold">{maskCurrency(formatCurrency(plan.perMonth))}</b> por mês durante {plan.monthsLeft} {plan.monthsLeft === 1 ? 'mês' : 'meses'}.</>
                : <>Faltam <b className="font-semibold">{maskCurrency(formatCurrency(plan.remaining))}</b>. Escolha um prazo para ver o valor por mês.</>}
            </p>
          )}
          <Button type="submit" className="h-11 w-full" disabled={save.isPending}>{save.isPending ? 'Salvando...' : goal ? 'Salvar' : 'Criar meta'}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AddDialog({ goal, fmt, onClose }: { goal: GoalWithPlan; fmt: (v: number) => string; onClose: () => void }) {
  const save = useSaveGoal();
  const [value, setValue] = useState('');
  const [mode, setMode] = useState<1 | -1>(1);
  const next = Math.round((Number(goal.saved_amount) + mode * parse(value)) * 100) / 100;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (parse(value) <= 0) return toast.error('Informe um valor');
    if (next < 0) return toast.error('Você não tem tudo isso guardado nesta meta');
    save.mutate({ id: goal.id, saved_amount: next }, {
      onSuccess: () => { toast.success(next >= goal.plan.target ? `Você alcançou “${goal.name}”! 🎉` : 'Valor atualizado'); onClose(); },
      onError: () => toast.error('Não consegui salvar. Tente de novo.'),
    });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{goal.icon} {goal.name}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 rounded-full border border-border p-1">
            {([[1, 'Guardei'], [-1, 'Retirei']] as const).map(([m, l]) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={cn('h-9 rounded-full text-sm font-medium', mode === m ? 'bg-secondary' : 'text-muted-foreground')}>{l}</button>)}
          </div>
          <MoneyInput id="g-add" autoFocus value={value} onChange={setValue} />
          <p className="text-sm text-muted-foreground">Ficará com <b className="font-semibold text-foreground">{fmt(Math.max(0, next))}</b> de {fmt(goal.plan.target)}. Isso só acompanha a meta: não cria lançamento nem mexe no saldo.</p>
          <Button type="submit" className="h-11 w-full" disabled={save.isPending}>Salvar</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
