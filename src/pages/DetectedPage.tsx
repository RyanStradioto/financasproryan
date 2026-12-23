import { useState } from 'react';
import { toast } from 'sonner';
import { Check, CheckCircle2, Copy, KeyRound, Loader2, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/ui/chart-kit';
import { useSensitiveData } from '@/components/finance/SensitiveData';
import { CAPTURE_URL, localDate, useCaptureToken, useDetected, useDetectedHelpers, useResolveDetected, type Destination, type Detected, type Draft } from '@/hooks/useDetected';
import { useCategorizer } from '@/hooks/useCategorizer';
import { formatCurrency, formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const KIND = { credit: 'Crédito', debit: 'Débito', pix: 'Pix', unknown: 'Não reconhecida' } as Record<string, string>;
const selectCls = 'h-10 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm';

export default function DetectedPage() {
  const { data: items = [], isLoading, error } = useDetected();
  const helpers = useDetectedHelpers();
  const { suggest, learn, categories } = useCategorizer();
  const { approve, ignore } = useResolveDetected();
  const [edits, setEdits] = useState<Record<string, Partial<Draft>>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const draftOf = (d: Detected): Draft => {
    const e = edits[d.id] ?? {};
    const description = e.description ?? d.merchant ?? '';
    return {
      description,
      amount: Number(d.amount) || 0,
      date: localDate(d.occurred_at),
      destination: e.destination ?? helpers.destinationFor(d),
      categoryId: e.categoryId !== undefined ? e.categoryId : suggest(description)?.categoryId ?? null,
    };
  };
  const edit = (id: string, patch: Partial<Draft>) => setEdits((s) => ({ ...s, [id]: { ...s[id], ...patch } }));
  const isReady = (d: Detected) => { const x = draftOf(d); return !!x.description.trim() && !!x.destination && x.amount > 0; };

  const approveOne = async (d: Detected) => {
    const draft = draftOf(d);
    const launched = await approve.mutateAsync({ item: d, draft: { ...draft, description: draft.description.trim() } });
    if (launched && edits[d.id]?.categoryId) learn(draft.description, draft.categoryId);
    return launched;
  };
  const confirm = async (d: Detected) => {
    setBusy(d.id);
    try { if (await approveOne(d)) toast.success('Lançada'); else toast.info('Essa compra já tinha sido resolvida'); } catch (e) { toast.error((e as Error).message || 'Não consegui lançar'); } finally { setBusy(null); }
  };
  const easy = items.filter((d) => d.kind !== 'unknown' && isReady(d) && !helpers.looksDuplicate(d));
  const confirmAll = async () => {
    setBusy('all');
    let ok = 0;
    try { for (const d of easy) if (await approveOne(d)) ok++; toast.success(ok === 1 ? '1 compra lançada' : `${ok} compras lançadas`); }
    catch { toast.error(`Parei depois de lançar ${ok}. Tente de novo para continuar.`); }
    finally { setBusy(null); }
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold sm:text-[28px]">Compras detectadas</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Vindas das notificações do banco. Só entram nos gastos quando você confirma.</p>
        </div>
        {easy.length > 1 && <Button className="h-10 rounded-full px-4" disabled={!!busy} onClick={confirmAll}>{busy === 'all' ? <Loader2 className="animate-spin" /> : <Check />} Confirmar {easy.length} prontas</Button>}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-3">
          {error ? <Panel><p className="py-6 text-center text-sm text-muted-foreground">Não consegui carregar as compras. Recarregue a página.</p></Panel>
            : isLoading ? <div className="h-40 animate-pulse rounded-2xl bg-muted/50" />
            : items.length === 0 ? (
              <Panel>
                <div className="flex flex-col items-center py-6 text-center sm:py-12">
                  <CheckCircle2 className="h-9 w-9 text-income" />
                  <p className="mt-4 font-semibold">Nada para confirmar</p>
                  <p className="mt-1 max-w-sm text-sm text-muted-foreground">Quando o banco avisar uma compra no seu celular, ela aparece aqui.</p>
                </div>
              </Panel>
            ) : items.map((d) => (
              <DetectedCard key={d.id} item={d} draft={draftOf(d)} duplicate={helpers.looksDuplicate(d)} ready={isReady(d)} busy={busy === d.id} disabled={!!busy}
                accounts={helpers.accounts} cards={helpers.cards} categories={categories.filter((c) => !c.archived)}
                onEdit={(p) => edit(d.id, p)} onConfirm={() => confirm(d)}
                onIgnore={() => ignore.mutate(d.id, { onError: () => toast.error('Não consegui descartar') })} />
            ))}
        </div>
        <SetupPanel />
      </div>
    </div>
  );
}

type Opt = { id: string; name: string; icon?: string | null };
function DetectedCard({ item, draft, duplicate, ready, busy, disabled, accounts, cards, categories, onEdit, onConfirm, onIgnore }: {
  item: Detected; draft: Draft; duplicate: boolean; ready: boolean; busy: boolean; disabled: boolean;
  accounts: Opt[]; cards: Opt[]; categories: Opt[]; onEdit: (p: Partial<Draft>) => void; onConfirm: () => void; onIgnore: () => void;
}) {
  const { maskCurrency } = useSensitiveData();
  return (
    <article className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-xs text-muted-foreground">{item.bank} · {KIND[item.kind]}{item.installments > 1 && ` em ${item.installments}x`} · {formatDate(draft.date).slice(0, 5)} às {new Date(item.occurred_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
        <p className="shrink-0 text-lg font-semibold tabular-nums">{maskCurrency(formatCurrency(draft.amount))}</p>
      </div>
      {duplicate && <p className="mt-2 rounded-lg bg-warning/10 px-3 py-2 text-xs font-medium text-warning">Já existe um lançamento com este valor nesta data. Confira antes de confirmar.</p>}
      {item.raw_text && <p className="mt-2 whitespace-pre-line rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">{item.raw_text}</p>}
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <Input aria-label="Descrição" placeholder="Onde foi?" value={draft.description} maxLength={80} onChange={(e) => onEdit({ description: e.target.value })} className="h-10" />
        <select aria-label="Categoria" className={selectCls} value={draft.categoryId ?? ''} onChange={(e) => onEdit({ categoryId: e.target.value || null })}>
          <option value="">Sem categoria</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
        </select>
        <select aria-label="Conta ou cartão" className={cn(selectCls, !draft.destination && 'border-warning')} value={draft.destination} onChange={(e) => onEdit({ destination: e.target.value as Destination })}>
          <option value="">Escolha onde lançar</option>
          <optgroup label="Cartões">{cards.map((c) => <option key={c.id} value={`card:${c.id}`}>Cartão {c.name}</option>)}</optgroup>
          <optgroup label="Contas">{accounts.map((a) => <option key={a.id} value={`account:${a.id}`}>{a.name}</option>)}</optgroup>
        </select>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
        <Button variant="outline" className="h-10" disabled={disabled} onClick={onIgnore}><X /> Descartar</Button>
        <Button className="h-10" disabled={disabled || !ready} onClick={onConfirm}>{busy ? <Loader2 className="animate-spin" /> : <Check />} Confirmar</Button>
      </div>
    </article>
  );
}

function CopyRow({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
  const copy = () => navigator.clipboard.writeText(value).then(() => toast.success(`${label} copiado`), () => toast.error('Não consegui copiar. Selecione e copie à mão.'));
  return (
    <div className="mt-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-1 flex items-center gap-1 rounded-lg bg-muted/60 py-1 pl-3 pr-1">
        <code className={cn('min-w-0 flex-1 text-xs text-foreground', multiline ? 'whitespace-pre' : 'break-all')}>{value}</code>
        <button onClick={copy} aria-label={`Copiar ${label}`} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><Copy className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

function SetupPanel() {
  const { info, isLoading, create, revoke } = useCaptureToken();
  const [token, setToken] = useState('');
  const make = () => create.mutate(undefined, { onSuccess: setToken, onError: () => toast.error('Não consegui criar a chave. Tente de novo.') });
  const working = !!info?.last_used_at;
  const step = 'text-sm [&_b]:font-semibold [&_b]:text-foreground text-muted-foreground';

  return (
    <Panel
      title={<span className="flex items-center gap-2"><Smartphone className="h-[18px] w-[18px] text-primary" /> Ligar no celular (Android)</span>}
      subtitle={isLoading ? undefined : working ? `Funcionando. Última notificação: ${new Date(info!.last_used_at!).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : info ? 'Chave criada. Esperando a primeira notificação.' : 'Leva uns 5 minutos, uma vez só.'}
    >
      {!token ? (
        <>
          <p className="text-sm text-muted-foreground">{info ? 'A chave só aparece uma vez. Se precisar configurar de novo, crie outra: a antiga para de funcionar.' : 'Comece criando sua chave. Ela identifica o seu celular; não compartilhe com ninguém.'}</p>
          <Button className="mt-4 h-11 w-full" variant={info ? 'outline' : 'default'} disabled={create.isPending} onClick={make}><KeyRound /> {info ? 'Criar nova chave' : 'Criar minha chave'}</Button>
          {info && <button onClick={() => revoke.mutate(undefined, { onSuccess: () => toast.success('Captura desligada'), onError: () => toast.error('Não consegui desligar') })} className="mt-3 w-full text-center text-sm text-muted-foreground hover:text-expense">Desligar a captura</button>}
        </>
      ) : (
        <ol className="list-decimal space-y-5 pl-5 marker:font-semibold marker:text-foreground">
          <li className={step}>Instale o <a className="font-medium text-primary underline" href="https://play.google.com/store/apps/details?id=com.arlosoft.macrodroid" target="_blank" rel="noopener noreferrer">MacroDroid</a> pela Play Store e toque em <b>Adicionar macro</b>.</li>
          <li className={step}>Em <b>Gatilhos</b>, escolha <b>Notificação</b> → <b>Notificação recebida</b> → <b>Selecionar aplicativos</b> e marque <b>só Nubank, Alelo e VR</b>. No texto, use <b>Contém</b> e escreva <b>R$</b>. Libere o acesso às notificações quando ele pedir.</li>
          <li className={step}>Em <b>Ações</b>, escolha <b>Requisição HTTP</b>, método <b>POST</b>, e preencha:
            <CopyRow label="Endereço (URL)" value={CAPTURE_URL} />
          </li>
          <li className={step}>Em <b>Parâmetros de cabeçalho</b>, adicione um:
            <CopyRow label="Nome" value="x-capture-token" />
            <CopyRow label="Valor (sua chave)" value={token} />
          </li>
          <li className={step}>Em <b>Corpo do conteúdo</b>, tipo <b>text/plain</b>, cole estas 3 linhas:
            <CopyRow label="Texto" multiline value={'{not_app_name}\n{not_title}\n{notification}'} />
          </li>
          <li className={step}>Salve com o nome “FinançasPro”. Nas configurações do Android, deixe o MacroDroid <b>sem restrição de bateria</b>, senão o celular desliga ele.</li>
        </ol>
      )}
      <p className="mt-5 border-t border-border pt-4 text-xs text-muted-foreground">Só o texto das notificações desses três apps sai do celular. Códigos de acesso, propaganda e compras recusadas são descartados sem guardar.</p>
    </Panel>
  );
}
