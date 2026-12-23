import { Link } from 'react-router-dom';
import { ScanLine } from 'lucide-react';
import { useDetected } from '@/hooks/useDetected';

/** Aparece só quando há compras esperando confirmação. */
export default function DetectedBanner() {
  const { data = [] } = useDetected();
  if (data.length === 0) return null;
  return (
    <Link to="/detectadas" className="flex w-full items-center gap-3 rounded-2xl border border-primary/40 bg-primary/[0.07] px-4 py-3 hover:bg-primary/10">
      <ScanLine className="h-[18px] w-[18px] shrink-0 text-primary" />
      <span className="min-w-0 flex-1 text-sm"><b className="font-semibold">{data.length} {data.length === 1 ? 'compra detectada' : 'compras detectadas'}</b> <span className="text-muted-foreground">esperando sua confirmação.</span></span>
      <span className="shrink-0 text-sm font-medium text-primary">Conferir</span>
    </Link>
  );
}
