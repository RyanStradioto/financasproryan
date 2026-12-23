/** Acerto de saldo: muda o saldo da conta, mas não é gasto nem receita. */
export const ADJUST_MARKER = '[AJUSTE]';
export const isAdjustment = (notes?: string | null) => !!notes && notes.includes(ADJUST_MARKER);

type Row = { id: string; description?: string | null; amount: number | string; date: string; status?: string | null; account_id?: string | null; notes?: string | null };
export type Culprit = { id: string; kind: 'pending-expense' | 'pending-income' | 'duplicate-expense' | 'duplicate-income'; description: string; amount: number; date: string };
const cents = (v: number | string) => Math.round(Number(v) * 100);

/**
 * Procura UM lançamento que explique a diferença inteira (banco − app).
 * Só aponta quando o valor bate no centavo: palpite solto atrapalha mais que ajuda.
 */
export function findCulprits(difference: number, accountId: string, expenses: Row[], income: Row[]): Culprit[] {
  const d = cents(difference);
  if (d === 0) return [];
  const mine = (r: Row) => r.account_id === accountId;
  const out: Culprit[] = [];
  const push = (r: Row, kind: Culprit['kind']) => out.push({ id: r.id, kind, description: r.description || 'Sem descrição', amount: Number(r.amount), date: r.date });
  const pending = (rows: Row[]) => rows.filter((r) => mine(r) && r.status !== 'concluido' && cents(r.amount) === Math.abs(d));
  const repeated = (rows: Row[]) => {
    const seen = new Set<string>();
    return rows.filter((r) => {
      if (!mine(r) || r.status !== 'concluido' || cents(r.amount) !== Math.abs(d)) return false;
      const k = `${r.date}|${(r.description ?? '').trim().toLowerCase()}`;
      if (seen.has(k)) return true;
      seen.add(k);
      return false;
    });
  };
  // Banco menor que o app: saiu dinheiro que o app não contou, ou uma entrada contou duas vezes.
  if (d < 0) { pending(expenses).forEach((r) => push(r, 'pending-expense')); repeated(income).forEach((r) => push(r, 'duplicate-income')); }
  else { pending(income).forEach((r) => push(r, 'pending-income')); repeated(expenses).forEach((r) => push(r, 'duplicate-expense')); }
  return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
}

/** Acertos feitos à mão, de antes desta tela, que ainda contam como gasto ou receita. */
export const isOldAdjustment = (r: Row) => /^\s*arrumando a conta\s*$/i.test(r.description ?? '') && !isAdjustment(r.notes) && !/\[(Cartao de credito|TRANSFERENCIA|INVESTIMENTO)/i.test(r.notes ?? '');
