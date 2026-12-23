import { tokens } from './categorize';
import { isNeutralTransfer } from './investmentMarker';

type Entry = { description?: string | null; amount: number | string; date: string; notes?: string | null; category_id?: string | null; account_id?: string | null };
type CardEntry = Entry & { credit_card_id: string; is_installment?: boolean | null };
export type RecurringSuggestion = {
  key: string; type: 'expense' | 'income'; description: string; amount: number; day: number;
  category_id: string | null; account_id: string | null; credit_card_id: string | null; months: number; lastDate: string;
};

/** "FACULDADE - MENSALIDADE" e "Mensalidade faculdade" são a mesma conta. */
const GENERIC = new Set(['mensalidade', 'mensal', 'plano', 'assinatura', 'conta', 'fatura']);
export const recurringKey = (description: string) => {
  const all = tokens(description);
  const main = all.filter((t) => !GENERIC.has(t));
  return [...new Set(main.length ? main : all)].sort().join(' ');
};

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; };
const addMonth = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };

/** Dia da conta em um mês, sem estourar meses curtos. */
export function dueDate(month: string, day: number) {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(Math.min(day, new Date(y, m, 0).getDate())).padStart(2, '0')}`;
}

/** Mesmo gasto, uma vez por mês, com valor parecido: provavelmente é conta fixa. */
export function suggestRecurring(expenses: Entry[], cards: CardEntry[], income: Entry[], existing: Array<{ type: string; description: string }>, today: string): RecurringSuggestion[] {
  const now = today.slice(0, 7);
  const window = [0, 1, 2, 3, 4, 5].map((i) => addMonth(now, -i));
  const known = new Set(existing.map((r) => `${r.type}|${recurringKey(r.description)}`));
  const groups = new Map<string, { type: 'expense' | 'income'; rows: Array<Entry & { credit_card_id?: string }> }>();
  const add = (type: 'expense' | 'income', row: Entry & { credit_card_id?: string }) => {
    const name = row.description ?? '';
    if (!(Number(row.amount) > 0) || row.date > today || !window.includes(row.date.slice(0, 7)) || isNeutralTransfer(row.notes)) return;
    if (/\d+\s*\/\s*\d+|arrumando a conta|estorno/i.test(name)) return;
    const sig = recurringKey(name);
    if (!sig || known.has(`${type}|${sig}`)) return;
    const key = `${type}|${sig}`;
    const g = groups.get(key) ?? { type, rows: [] };
    g.rows.push(row);
    groups.set(key, g);
  };
  expenses.filter((e) => !/\[(Cartao de credito|Backfill cartao|FATURA_CARTAO)/i.test(e.notes ?? '')).forEach((e) => add('expense', e));
  cards.filter((c) => !c.is_installment).forEach((c) => add('expense', c));
  income.forEach((i) => add('income', i));

  const out: RecurringSuggestion[] = [];
  for (const [key, g] of groups) {
    const months = new Set(g.rows.map((r) => r.date.slice(0, 7)));
    if (months.size < 3 || g.rows.length / months.size > 1.34) continue;
    // Parou há mais de um mês: já não é fixa.
    if (!months.has(now) && !months.has(addMonth(now, -1))) continue;
    const rows = [...g.rows].sort((a, b) => b.date.localeCompare(a.date));
    const last = rows[0];
    const mid = median(rows.map((r) => Number(r.amount)));
    if (rows.filter((r) => Math.abs(Number(r.amount) - mid) <= mid * 0.2).length < rows.length * 0.7) continue;
    out.push({
      key, type: g.type, description: (last.description ?? '').trim().slice(0, 80), amount: Number(last.amount), day: median(rows.map((r) => Number(r.date.slice(8, 10)))),
      category_id: rows.find((r) => r.category_id)?.category_id ?? null,
      credit_card_id: last.credit_card_id ?? null, account_id: last.credit_card_id ? null : last.account_id ?? null,
      months: months.size, lastDate: last.date,
    });
  }
  return out.filter((s) => s.account_id || s.credit_card_id).sort((a, b) => b.months - a.months || b.amount - a.amount);
}
