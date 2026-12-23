import { CreditCard as CardIcon, Nfc } from 'lucide-react';
import { TiltCard } from '@/components/ui/tilt-card';
import { resolveAccountBrand } from '@/lib/accountBrand';

/** Escurece um hex (`amount` de 0 a 1) para montar o degradê do cartão. */
function shade(hex: string, amount: number) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  const [r, g, b] = Number.isNaN(n) ? [109, 33, 119] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const d = (v: number) => Math.round(v * (1 - amount));
  return `rgb(${d(r)}, ${d(g)}, ${d(b)})`;
}

/** Fundo do cartão a partir da cor da marca, escuro o bastante para texto branco. */
export function cardSurface(hex: string) {
  return `linear-gradient(135deg, ${shade(hex, 0.18)} 0%, ${shade(hex, 0.62)} 55%, ${shade(hex, 0.42)} 100%)`;
}

const day = (d: number) => String(d).padStart(2, '0');

type Props = {
  card: { name: string; color: string; closing_day: number; due_day: number };
  holder?: string | null;
};

/** Cartão de crédito em proporção real, com inclinação 3D ao passar o mouse. */
export default function CreditCardVisual({ card, holder }: Props) {
  const brand = resolveAccountBrand(card.name, card.color);
  return (
    <TiltCard
      tiltLimit={12}
      scale={1.03}
      className="mx-auto aspect-[1.586] w-full max-w-[360px] rounded-2xl border border-white/15 p-5 text-white shadow-2xl shadow-black/40"
      style={{ background: cardSurface(brand.color) }}
    >
      <div className="flex h-full flex-col justify-between">
        <div className="flex items-start justify-between gap-3">
          <p className="truncate text-lg font-black">{card.name}</p>
          {brand.logoUrl ? (
            <span className="flex h-9 shrink-0 items-center rounded-lg bg-white px-2">
              <img src={brand.logoUrl} alt="" className="h-5 max-w-[60px] object-contain" />
            </span>
          ) : (
            <CardIcon className="h-7 w-7 shrink-0 text-white/70" />
          )}
        </div>

        <div className="flex items-center gap-3">
          <svg viewBox="0 0 44 32" className="h-8 w-11" aria-hidden>
            <rect x="0.5" y="0.5" width="43" height="31" rx="6" fill="#d9c07a" stroke="#a88d45" />
            <path d="M0.5 11h13M0.5 21h13M30.5 11h13M30.5 21h13M13.5 0.5v31M30.5 0.5v31M13.5 16h17" stroke="#a88d45" fill="none" />
          </svg>
          <Nfc className="h-6 w-6 text-white/75" aria-hidden />
        </div>

        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-xs text-white/75">{holder || 'Crédito'}</p>
            <p className="mt-0.5 whitespace-nowrap font-mono text-sm font-semibold tracking-widest" aria-hidden>•••• •••• ••••</p>
          </div>
          <div className="flex shrink-0 gap-4 text-right">
            <div><p className="text-xs text-white/75">Fecha</p><p className="font-mono text-sm font-semibold">{day(card.closing_day)}</p></div>
            <div><p className="text-xs text-white/75">Vence</p><p className="font-mono text-sm font-semibold">{day(card.due_day)}</p></div>
          </div>
        </div>
      </div>
    </TiltCard>
  );
}
