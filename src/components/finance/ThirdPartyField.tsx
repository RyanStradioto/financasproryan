import { useId, useState } from 'react';
import { Users } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { usePeopleNames } from '@/hooks/useReceivables';

/** "Essa compra é de outra pessoa": null = é minha; texto = nome de quem vai pagar. */
export default function ThirdPartyField({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const id = useId();
  const names = usePeopleNames();
  const [last, setLast] = useState('');
  const on = value !== null;
  return (
    <div className="rounded-2xl border border-border bg-muted/20 px-4 py-3">
      <label htmlFor={id} className="flex cursor-pointer items-center gap-2.5">
        <Users className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">É de outra pessoa</span>
          <span className="block text-xs text-muted-foreground">Fica fora dos seus gastos e vai para A receber</span>
        </span>
        <Switch id={id} checked={on} onCheckedChange={(v) => { if (!v) setLast(value ?? ''); onChange(v ? last : null); }} />
      </label>
      {on && (
        <>
          <Input aria-label="Quem vai pagar" placeholder="Quem vai te pagar?" list={`${id}-n`} maxLength={40} value={value} onChange={(e) => onChange(e.target.value)} className="mt-3 h-11 text-base" autoComplete="off" />
          <datalist id={`${id}-n`}>{names.map((n) => <option key={n} value={n} />)}</datalist>
        </>
      )}
    </div>
  );
}
