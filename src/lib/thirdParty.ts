import { parseThirdParty } from '../../supabase/functions/_shared/thirdParty';
export * from '../../supabase/functions/_shared/thirdParty';

type Base = { id: string; description?: string | null; amount: number | string; date: string; notes?: string | null };
type CardRow = Base & { bill_month: string };

export type Receivable = {
  id: string; name: string; description: string; amount: number;
  /** Mês em que pesa: o da fatura, ou o da data no débito. */
  month: string; date: string; onCard: boolean;
  received: number; open: number; payments: Array<{ id: string; amount: number; date: string }>;
};
export type PersonDebt = { name: string; open: number; received: number; items: Receivable[] };

const cents = (v: number | string) => Math.round(Number(v) * 100);
const keyOf = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Junta compras de outras pessoas com o que elas já devolveram. */
export function buildReceivables(cardTxns: CardRow[], expenses: Base[], income: Base[]): PersonDebt[] {
  const paid = new Map<string, Receivable['payments']>();
  for (const i of income) {
    const txId = parseThirdParty(i.notes)?.txId;
    if (txId) paid.set(txId, [...(paid.get(txId) ?? []), { id: i.id, amount: Number(i.amount), date: i.date }]);
  }
  const people = new Map<string, PersonDebt>();
  const add = (r: Base, month: string, onCard: boolean) => {
    const who = parseThirdParty(r.notes);
    if (!who) return;
    const payments = paid.get(r.id) ?? [];
    const amount = cents(r.amount);
    const received = payments.reduce((s, p) => s + cents(p.amount), 0);
    // Estorno é negativo e abate; pagamento a mais não vira dívida sua.
    const open = amount < 0 ? amount : Math.max(0, amount - received);
    const p = people.get(keyOf(who.name)) ?? { name: who.name, open: 0, received: 0, items: [] };
    p.items.push({ id: r.id, name: who.name, description: r.description || 'Compra', amount: amount / 100, month, date: r.date, onCard, received: received / 100, open: open / 100, payments });
    p.open = (cents(p.open) + open) / 100;
    p.received = (cents(p.received) + received) / 100;
    people.set(keyOf(who.name), p);
  };
  cardTxns.forEach((t) => add(t, t.bill_month, true));
  // O espelho da compra do cartão também fica em despesas: já entrou acima.
  expenses.filter((e) => !/\[(Cartao de credito|Backfill cartao)/i.test(e.notes ?? '')).forEach((e) => add(e, e.date.slice(0, 7), false));
  const list = [...people.values()];
  list.forEach((p) => p.items.sort((a, b) => a.month.localeCompare(b.month) || a.date.localeCompare(b.date)));
  return list.sort((a, b) => b.open - a.open);
}
