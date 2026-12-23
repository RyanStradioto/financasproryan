import { billDueDate } from './alerts';
import { billCycle, shiftMonth } from './cardAnalysis';
import { calcBillMonth } from './format';
import { notNeutralTransfer } from './investmentMarker';
import { isOldAdjustment } from './reconcile';
import { dueDate, recurringKey } from './recurring';

type Money = number | string;
type Entry = { id: string; description?: string | null; amount: Money; date: string; status?: string | null; account_id?: string | null; notes?: string | null };
type CardTx = { id: string; description?: string | null; amount: Money; date: string; bill_month: string; credit_card_id: string; paid?: boolean | null; is_installment?: boolean | null; notes?: string | null };
type Card = { id: string; name: string; closing_day: Money; due_day: Money; archived?: boolean | null };
type Rule = { id: string; type: string; description: string; amount: Money; day: number; account_id: string | null; credit_card_id: string | null; start_month: string; active: boolean };

export type EventKind = 'income' | 'fixed' | 'bill' | 'pending' | 'daily';
export type ForecastEvent = { id: string; date: string; label: string; amount: number; kind: EventKind; accountId: string | null; /** Parte da fatura que ainda é estimativa. */ estimated?: number };
export type ForecastMonth = { month: string; start: number; income: number; fixed: number; bills: number; pending: number; daily: number; end: number };

export type ForecastInput = {
  today: string; months: number; balance: number; accountId: string | null;
  expenses: Entry[]; income: Entry[]; cardTxns: CardTx[]; cards: Card[]; rules: Rule[];
  /** Contas fixas que já viraram lançamento neste mês. */
  ranRules: Set<string>;
  payerOf: (cardId: string) => string | null;
  includeDaily: boolean;
};

const DAY = 86_400_000;
/** Aberto há mais que isso quase sempre foi esquecido, não é dinheiro que ainda vai sair. */
const STALE_DAYS = 30;
const cents = (v: Money) => Math.round(Number(v) * 100);
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const addDays = (iso: string, n: number) => new Date(utc(iso) + n * DAY).toISOString().slice(0, 10);
const lastDate = (month: string) => dueDate(month, 31);
const isMirror = (n?: string | null) => /\[(Cartao de credito|Backfill cartao)/i.test(n ?? '');
const isBillPayment = (n?: string | null) => /\[FATURA_CARTAO/i.test(n ?? '');
/** Um mês fora da curva não pode puxar a previsão inteira. */
const median = (v: number[]) => { if (!v.length) return 0; const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

/** Gasto comum por mês, sem contas fixas nem parcelas: { conta: ..., por cartão: ... } em centavos. */
export function usualSpending(p: Pick<ForecastInput, 'today' | 'expenses' | 'cardTxns' | 'cards' | 'rules'>) {
  const now = p.today.slice(0, 7);
  const months = [1, 2, 3].map((n) => shiftMonth(now, -n));
  const fixed = new Set(p.rules.filter((r) => r.type === 'expense').map((r) => recurringKey(r.description)));
  const common = (r: { description?: string | null; notes?: string | null }) => notNeutralTransfer(r) && !fixed.has(recurringKey(r.description ?? ''));
  const direct = p.expenses.filter((e) => e.status === 'concluido' && !isMirror(e.notes) && !isBillPayment(e.notes) && !isOldAdjustment(e) && !/\(\s*\d+\s*\/\s*\d+\s*\)/.test(e.description ?? '') && common(e));
  const onCard = p.cardTxns.filter((t) => !t.is_installment && common(t));
  const first = [...direct.map((e) => e.date.slice(0, 7)), ...onCard.map((t) => t.bill_month)].sort()[0];
  const sample = months.filter((m) => first && m >= first);
  const by = (value: (m: string) => number) => Math.max(0, median(sample.map(value)));
  const accounts = new Map<string, number>();
  for (const id of new Set(direct.map((e) => e.account_id ?? ''))) accounts.set(id, by((m) => direct.filter((e) => (e.account_id ?? '') === id && e.date.startsWith(m)).reduce((s, e) => s + cents(e.amount), 0)));
  const cards = new Map<string, number>();
  for (const c of p.cards) cards.set(c.id, by((m) => onCard.filter((t) => t.credit_card_id === c.id && t.bill_month === m).reduce((s, t) => s + cents(t.amount), 0)));
  return { accounts, cards, months: sample.length };
}

export function forecast(p: ForecastInput) {
  const now = p.today.slice(0, 7);
  const months = Array.from({ length: p.months + 1 }, (_, i) => shiftMonth(now, i));
  const end = lastDate(months[months.length - 1]);
  const events: ForecastEvent[] = [];
  const stale: ForecastEvent[] = [];
  const staleBefore = addDays(p.today, -STALE_DAYS);
  const inScope = (id: string | null | undefined) => p.accountId === null || id === p.accountId;
  // Atrasado ainda vai acontecer: entra hoje.
  const push = (e: ForecastEvent) => {
    if (!inScope(e.accountId) || cents(e.amount) === 0) return;
    if (e.date < staleBefore) { stale.push(e); return; }
    const date = e.date < p.today ? p.today : e.date;
    if (date <= end) events.push({ ...e, date });
  };

  // 1. O que já está lançado e ainda não aconteceu.
  p.income.filter((i) => i.status !== 'concluido').forEach((i) => push({ id: `i${i.id}`, date: i.date, label: i.description || 'Receita', amount: Number(i.amount), kind: 'income', accountId: i.account_id ?? null }));
  p.expenses.filter((e) => e.status !== 'concluido' && !isMirror(e.notes)).forEach((e) => push({ id: `e${e.id}`, date: e.date, label: e.description || 'Despesa', amount: -Number(e.amount), kind: 'pending', accountId: e.account_id ?? null }));

  // 2. Contas fixas dos meses que ainda não foram lançados. As do cartão vão para a fatura.
  const onBill = new Map<string, number>();
  const toBill = (card: string, bill: string, value: number) => onBill.set(`${card}|${bill}`, (onBill.get(`${card}|${bill}`) ?? 0) + value);
  for (const r of p.rules.filter((x) => x.active)) {
    for (const m of months) {
      if (r.start_month.slice(0, 7) > m || (m === now && p.ranRules.has(r.id))) continue;
      const date = dueDate(m, r.day);
      if (r.credit_card_id) {
        const card = p.cards.find((c) => c.id === r.credit_card_id);
        if (card) toBill(card.id, calcBillMonth(date, Number(card.closing_day)), cents(r.amount));
      } else {
        push({ id: `r${r.id}${m}`, date, label: r.description, amount: Number(r.amount) * (r.type === 'income' ? 1 : -1), kind: r.type === 'income' ? 'income' : 'fixed', accountId: r.account_id });
      }
    }
  }

  const usual = usualSpending(p);
  // 3. Faturas: o que já está nelas + fixas + o que ainda deve entrar até fechar.
  p.cardTxns.filter((t) => !t.paid).forEach((t) => toBill(t.credit_card_id, t.bill_month, cents(t.amount)));
  for (const c of p.cards) {
    const closing = Number(c.closing_day);
    const openBill = calcBillMonth(p.today, closing);
    const bills = new Set([...onBill.keys()].filter((k) => k.startsWith(`${c.id}|`)).map((k) => k.split('|')[1]));
    if (p.includeDaily) for (let i = 0; i <= p.months + 1; i++) bills.add(shiftMonth(openBill, i));
    for (const bill of bills) {
      const known = onBill.get(`${c.id}|${bill}`) ?? 0;
      let guess = 0;
      if (p.includeDaily && bill >= openBill && !c.archived) {
        const cycle = billCycle(bill, closing);
        const passed = Math.min(cycle.days, Math.max(0, Math.round((utc(p.today) - cycle.start) / DAY) + 1));
        guess = Math.round((usual.cards.get(c.id) ?? 0) * (1 - passed / cycle.days));
      }
      push({ id: `b${c.id}${bill}`, date: billDueDate(bill, closing, c.due_day), label: `Fatura ${c.name}`, amount: -(known + guess) / 100, kind: 'bill', accountId: p.payerOf(c.id), estimated: guess / 100 });
    }
  }

  // 4. Dia a dia na conta, espalhado pelos dias (a partir de amanhã).
  const daily = new Map<string, number>();
  if (p.includeDaily) {
    const monthly = [...usual.accounts].filter(([id]) => p.accountId === null || id === p.accountId).reduce((s, [, v]) => s + v, 0);
    for (const m of months) {
      const days = Number(lastDate(m).slice(8, 10));
      for (let d = 1; d <= days; d++) {
        const date = `${m}-${String(d).padStart(2, '0')}`;
        // Reparte os centavos para o mês fechar exato.
        if (date > p.today) daily.set(date, Math.floor((monthly * d) / days) - Math.floor((monthly * (d - 1)) / days));
      }
    }
  }

  events.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
  const perDay = new Map<string, ForecastEvent[]>();
  events.forEach((e) => perDay.set(e.date, [...(perDay.get(e.date) ?? []), e]));

  let balance = cents(p.balance);
  const points: Array<{ date: string; balance: number; events: ForecastEvent[] }> = [];
  const table = new Map<string, Record<EventKind | 'start' | 'end', number>>();
  for (let date = p.today; date <= end; date = addDays(date, 1)) {
    const m = date.slice(0, 7);
    if (!table.has(m)) table.set(m, { start: balance, income: 0, fixed: 0, bill: 0, pending: 0, daily: 0, end: balance });
    const row = table.get(m)!;
    for (const e of perDay.get(date) ?? []) { const v = cents(e.amount); balance += v; row[e.kind] += v; }
    const usualToday = daily.get(date) ?? 0;
    balance -= usualToday; row.daily -= usualToday; row.end = balance;
    points.push({ date, balance: balance / 100, events: perDay.get(date) ?? [] });
  }
  const low = points.reduce((a, b) => (b.balance < a.balance ? b : a));
  const result: ForecastMonth[] = [...table].map(([month, r]) => ({ month, start: r.start / 100, income: r.income / 100, fixed: r.fixed / 100, bills: r.bill / 100, pending: r.pending / 100, daily: r.daily / 100, end: r.end / 100 }));
  const usualMonthly = ([...usual.accounts].filter(([id]) => p.accountId === null || id === p.accountId).reduce((s, [, v]) => s + v, 0) + [...usual.cards].filter(([id]) => inScope(p.payerOf(id))).reduce((s, [, v]) => s + v, 0)) / 100;
  return { points, months: result, events, stale, low: { date: low.date, balance: low.balance }, negativeOn: points.find((x) => x.balance < 0)?.date ?? null, usualMonthly, sampleMonths: usual.months };
}
