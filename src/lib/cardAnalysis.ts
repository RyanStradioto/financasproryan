/** Contas da tela de análises do cartão. Tudo por FATURA (bill_month), não por mês de compra. */
export type CardTx = {
  id: string; description?: string | null; amount: number | string; date: string; bill_month: string;
  credit_card_id: string; category_id?: string | null; is_installment?: boolean | null; is_recurring?: boolean | null;
  installment_number?: number | null; total_installments?: number | null; paid?: boolean | null;
};

const DAY = 86_400_000;
const utc = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const sum = (rows: CardTx[]) => Math.round(rows.reduce((s, t) => s + Number(t.amount) * 100, 0)) / 100;

export const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(utc(y, m + n, 1)).toISOString().slice(0, 7);
};

/** Primeiro e último dia da fatura: do dia seguinte ao fechamento anterior até o fechamento. */
export function billCycle(billMonth: string, closingDay: number) {
  const close = (month: string) => { const [y, m] = month.split('-').map(Number); return utc(y, m, Math.min(closingDay || 31, lastDay(y, m))); };
  const start = close(shiftMonth(billMonth, -1)) + DAY;
  return { start, days: Math.round((close(billMonth) - start) / DAY) + 1 };
}

/** Em que dia da fatura a data cai. Parcela de compra antiga já chega no dia 1. */
export function cycleDay(date: string, billMonth: string, closingDay: number) {
  const { start, days } = billCycle(billMonth, closingDay);
  const [y, m, d] = date.split('-').map(Number);
  return Math.min(days, Math.max(1, Math.round((utc(y, m, d) - start) / DAY) + 1));
}

export function analyzeBill(rows: CardTx[], billMonth: string, closing: (cardId: string) => number, today: string) {
  const current = rows.filter((t) => t.bill_month === billMonth);
  const prevMonth = shiftMonth(billMonth, -1);
  const previous = rows.filter((t) => t.bill_month === prevMonth);
  const total = sum(current);
  const prevTotal = sum(previous);
  const purchases = current.filter((t) => Number(t.amount) > 0);

  const cardIds = [...new Set([...current, ...previous].map((t) => t.credit_card_id))];
  const length = (m: string) => Math.max(28, ...cardIds.map((id) => billCycle(m, closing(id)).days));
  const days = length(billMonth);
  // Fatura ainda correndo: a linha para em hoje. Já fechada: vai até o fim.
  const elapsed = cardIds.length ? Math.max(...cardIds.map((id) => {
    const c = billCycle(billMonth, closing(id));
    const [y, m, d] = today.split('-').map(Number);
    return Math.round((utc(y, m, d) - c.start) / DAY) + 1;
  })) : 0;
  const open = elapsed >= 1 && elapsed < days;
  const future = elapsed < 1;
  const until = open ? elapsed : days;

  const perDay = (list: CardTx[], m: string) => {
    const out = new Map<number, number>();
    list.forEach((t) => { const d = cycleDay(t.date, m, closing(t.credit_card_id)); out.set(d, (out.get(d) ?? 0) + Number(t.amount)); });
    return out;
  };
  const cur = perDay(current, billMonth);
  const prev = perDay(previous, prevMonth);
  const prevDays = length(prevMonth);
  let a = 0; let b = 0;
  const pace = Array.from({ length: Math.max(days, prevDays) }, (_, i) => {
    a += cur.get(i + 1) ?? 0; b += prev.get(i + 1) ?? 0;
    return { day: i + 1, atual: i + 1 <= until ? Math.round(a * 100) / 100 : null, anterior: i + 1 <= prevDays ? Math.round(b * 100) / 100 : null };
  });
  // Lançamento com data futura fica fora da linha até o dia chegar.
  const compareTotal = open ? pace[until - 1].atual ?? 0 : total;
  const comparePrev = open ? pace[Math.min(until, prevDays) - 1].anterior ?? 0 : prevTotal;

  const byCat = (list: CardTx[]) => {
    const m = new Map<string, number>();
    list.forEach((t) => { const k = t.category_id ?? ''; m.set(k, (m.get(k) ?? 0) + Number(t.amount)); });
    return m;
  };
  const before = byCat(previous);
  const categories = [...byCat(current)].map(([id, value]) => ({ id, value: Math.round(value * 100) / 100, previous: Math.round((before.get(id) ?? 0) * 100) / 100, count: purchases.filter((t) => (t.category_id ?? '') === id).length }))
    .filter((c) => c.value > 0).sort((x, y) => y.value - x.value);

  return {
    billMonth, prevMonth, days, total, prevTotal, open, future, until, pace, categories,
    difference: Math.round((compareTotal - comparePrev) * 100) / 100, hasPrevious: previous.length > 0,
    purchases: [...purchases].sort((x, y) => Number(y.amount) - Number(x.amount)),
    average: purchases.length ? sum(purchases) / purchases.length : 0,
    installments: sum(current.filter((t) => t.is_installment)),
    paid: current.length > 0 && current.every((t) => t.paid),
  };
}

/** Faturas passadas (com a atual) e o que já está comprometido nas próximas. */
export function analyzeTrend(rows: CardTx[], nowMonth: string, range: number, ahead = 6) {
  const past = Array.from({ length: range }, (_, i) => shiftMonth(nowMonth, i - range + 1));
  const next = Array.from({ length: ahead }, (_, i) => shiftMonth(nowMonth, i + 1));
  const totalOf = (m: string) => sum(rows.filter((t) => t.bill_month === m));
  const firstData = rows.map((t) => t.bill_month).sort()[0];
  const months = past.filter((m) => firstData && m >= firstData).map((month) => ({ month, total: totalOf(month) }));
  // A fatura atual ainda está crescendo: fica fora da média.
  const closed = months.filter((m) => m.month < nowMonth);
  const average = closed.length ? closed.reduce((s, m) => s + m.total, 0) / closed.length : 0;
  const committed = next.map((month) => ({ month, total: totalOf(month) }));
  while (committed.length && committed[committed.length - 1].total === 0) committed.pop();

  const names = months.map((m) => m.month);
  const cat = new Map<string, number[]>();
  rows.forEach((t) => {
    const i = names.indexOf(t.bill_month);
    if (i < 0) return;
    const k = t.category_id ?? '';
    const v = cat.get(k) ?? names.map(() => 0);
    v[i] += Number(t.amount);
    cat.set(k, v);
  });
  const categories = [...cat].map(([id, values]) => ({ id, values, total: values.reduce((s, v) => s + v, 0) })).filter((c) => c.total > 0).sort((x, y) => y.total - x.total);

  const subs = new Map<string, { name: string; category: string | null; amount: number; month: string }>();
  rows.filter((t) => t.is_recurring && Number(t.amount) > 0 && t.bill_month <= nowMonth).forEach((t) => {
    const name = (t.description || 'Assinatura').trim();
    const old = subs.get(name.toLowerCase());
    if (!old || t.bill_month > old.month) subs.set(name.toLowerCase(), { name, category: t.category_id ?? null, amount: Number(t.amount), month: t.bill_month });
  });
  const subscriptions = [...subs.values()].filter((s) => s.month >= shiftMonth(nowMonth, -1)).sort((x, y) => y.amount - x.amount);

  const all = rows.filter((t) => t.bill_month > nowMonth);
  return { months, committed, average, categories, subscriptions, committedTotal: sum(all) };
}
