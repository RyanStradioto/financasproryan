/** Uma conta só para a tela, o Excel, o PDF e as conclusões do Relatório. */
import { resolveAccountBrand } from './accountBrand';
import { buildTransferFlows, flowKey, netTransfer } from './accountFlow';
import { isNeutralTransfer } from './investmentMarker';

type Base = { id: string; date: string; amount: number | string; description?: string | null; notes?: string | null };
export type ReportRow = Base & { status: string; account_id?: string | null; category_id?: string | null };
export type ReportCardRow = Base & { bill_month: string; credit_card_id: string; category_id?: string | null; paid?: boolean | null };
type Named = { id: string; name: string; archived?: boolean | null };
export type ReportInput = {
  income: ReportRow[]; expenses: ReportRow[]; cardTxns: ReportCardRow[];
  categories: Array<Named & { icon?: string | null; monthly_budget?: number | string | null }>;
  accounts: Named[]; cards: Named[];
  start: string; end: string; accountId: string | null; today: string;
};
export type Entry = {
  id: string; kind: 'income' | 'expense'; date: string; month: string; amount: number; description: string;
  categoryId: string | null; accountId: string | null; cardId: string | null; done: boolean; status: string;
};
export type CategoryLine = { id: string | null; name: string; icon: string; value: number; change: number | null; budget: number; monthlyBudget: number; entries: Entry[] };
export type AccountLine = { id: string; name: string; income: number; expense: number; transfer: number; balance: number };
export type MonthLine = { month: string; income: number; expenses: number; left: number };

// O espelho da compra (ou o pagamento da fatura) em `expenses` sai: a compra já vem do cartão.
const isMirror = (n?: string | null) => /\[(Cartao de credito|Backfill cartao|FATURA_CARTAO)\b/i.test(n ?? '');
const cents = (v: number) => Math.round(v * 100) / 100;
const sum = (rows: Entry[]) => cents(rows.reduce((s, r) => s + r.amount, 0));
export const addMonths = (m: string, n: number) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
export const monthRange = (start: string, end: string) => {
  const out: string[] = [];
  for (let m = start; m <= end; m = addMonths(m, 1)) out.push(m);
  return out;
};

export function buildReport(input: ReportInput) {
  const { start, end, accountId, today } = input;
  const accountOfCard = new Map<string, string>();
  const byLive = [...input.accounts].sort((a, b) => Number(!!a.archived) - Number(!!b.archived));
  for (const card of input.cards) {
    const brand = resolveAccountBrand(card.name).name;
    const acc = byLive.find((a) => resolveAccountBrand(a.name).name === brand);
    if (acc) accountOfCard.set(card.id, acc.id);
  }

  const row = (kind: Entry['kind']) => (r: ReportRow): Entry => ({
    id: r.id, kind, date: r.date, month: (r.date ?? '').slice(0, 7), amount: Number(r.amount) || 0, description: r.description?.trim() || (kind === 'income' ? 'Receita' : 'Despesa'),
    categoryId: r.category_id ?? null, accountId: r.account_id ?? null, cardId: null, done: r.status === 'concluido', status: r.status,
  });
  const everything: Entry[] = [
    ...input.income.filter((r) => !isNeutralTransfer(r.notes)).map(row('income')),
    ...input.expenses.filter((r) => !isNeutralTransfer(r.notes) && !isMirror(r.notes)).map(row('expense')),
    ...input.cardTxns.filter((t) => t.bill_month && !isNeutralTransfer(t.notes)).map((t): Entry => ({
      id: t.id, kind: 'expense', date: t.date, month: t.bill_month, amount: Number(t.amount) || 0, description: t.description?.trim() || 'Compra',
      categoryId: t.category_id ?? null, accountId: accountOfCard.get(t.credit_card_id) ?? null, cardId: t.credit_card_id, done: true, status: t.paid ? 'paga' : 'aberta',
    })),
  ];
  const all = everything.filter((e) => !accountId || e.accountId === accountId);

  // Meses de antes do primeiro lançamento não contam: diluiriam a média e inflariam os limites.
  const firstMonth = everything.reduce((a, e) => (e.month && e.month < a ? e.month : a), end);
  const months = monthRange(firstMonth > start ? firstMonth : start, end);
  const inside = (e: Entry, a: string, b: string) => e.month >= a && e.month <= b;
  const entries = all.filter((e) => inside(e, start, end));
  const done = entries.filter((e) => e.done);
  const spent = done.filter((e) => e.kind === 'expense');
  const income = sum(done.filter((e) => e.kind === 'income'));
  const expenses = sum(spent);

  // Mês em andamento só se compara com o mesmo pedaço do período anterior.
  const partial = end === today.slice(0, 7);
  const cutDay = partial ? Number(today.slice(8, 10)) : 31;
  const prevEnd = addMonths(start, -1);
  const prevStart = addMonths(start, -monthRange(start, end).length);
  const upToDay = (last: string) => (e: Entry) => e.month < last || Number(e.date.slice(8, 10)) <= cutDay;
  const nowCut = done.filter(upToDay(end));
  // Só compara se o período anterior inteiro já tinha lançamentos.
  const prevCut = prevStart < firstMonth ? [] : all.filter((e) => e.done && inside(e, prevStart, prevEnd)).filter(upToDay(prevEnd));
  const change = (kind: Entry['kind']) => {
    const before = sum(prevCut.filter((e) => e.kind === kind));
    const now = sum(nowCut.filter((e) => e.kind === kind));
    return { before, now, diff: cents(now - before), pct: before > 0 ? ((now - before) / before) * 100 : null };
  };
  const spentBefore = prevCut.filter((e) => e.kind === 'expense');

  const known = new Map(input.categories.map((c) => [c.id, c]));
  const groupOf = (e: Entry) => (e.categoryId && known.has(e.categoryId) ? e.categoryId : null);
  const categories: CategoryLine[] = [...new Set(spent.map(groupOf))].map((id) => {
    const c = id ? known.get(id) : undefined;
    const list = spent.filter((e) => groupOf(e) === id).sort((a, b) => b.amount - a.amount);
    const monthlyBudget = Number(c?.monthly_budget) || 0;
    return {
      id, name: c?.name ?? 'Sem categoria', icon: c?.icon || '•', value: sum(list), entries: list, monthlyBudget, budget: monthlyBudget * months.length,
      change: spentBefore.length ? cents(sum(nowCut.filter((e) => e.kind === 'expense' && groupOf(e) === id)) - sum(spentBefore.filter((e) => groupOf(e) === id))) : null,
    };
  }).sort((a, b) => b.value - a.value);

  const line = (m: string): MonthLine => {
    const rows = all.filter((e) => e.done && e.month === m);
    const i = sum(rows.filter((e) => e.kind === 'income')); const x = sum(rows.filter((e) => e.kind === 'expense'));
    return { month: m, income: i, expenses: x, left: cents(i - x) };
  };

  // Transferência não é ganho nem gasto, mas muda o que ficou em cada conta.
  const flows = buildTransferFlows(input.income, input.expenses);
  const accountLine = (id: string, name: string, own: (e: Entry) => boolean): AccountLine => {
    const i = sum(done.filter((e) => e.kind === 'income' && own(e))); const x = sum(spent.filter(own));
    const transfer = cents(months.reduce((s, m) => s + netTransfer(flows.get(flowKey(id, m))), 0));
    return { id, name, income: i, expense: x, transfer, balance: cents(i - x + transfer) };
  };
  const ids = new Set(input.accounts.map((a) => a.id));
  const accounts = [
    ...input.accounts.filter((a) => !accountId || a.id === accountId).map((a) => accountLine(a.id, a.name, (e) => e.accountId === a.id)),
    ...(accountId ? [] : [accountLine('__none', 'Sem conta', (e) => !e.accountId || !ids.has(e.accountId))]),
  ].filter((a) => a.income || a.expense || a.transfer).sort((a, b) => b.income + b.expense - (a.income + a.expense));

  // Gasto médio: até três meses fechados antes de hoje que tenham algum lançamento.
  const closed = [-1, -2, -3].map((n) => line(addMonths(today.slice(0, 7), n))).filter((m) => m.expenses > 0);
  return {
    start, end, months, partial, cutDay, prevStart, prevEnd,
    income, expenses, left: cents(income - expenses), rate: income > 0 ? ((income - expenses) / income) * 100 : null,
    cardSpent: sum(spent.filter((e) => e.cardId)),
    pendingIncome: sum(entries.filter((e) => !e.done && e.kind === 'income')),
    pendingExpenses: sum(entries.filter((e) => !e.done && e.kind === 'expense')),
    incomeChange: change('income'), expenseChange: change('expense'),
    categories, top: [...spent].sort((a, b) => b.amount - a.amount).slice(0, 10),
    byMonth: months.map(line),
    chart: (months.length > 1 ? months : monthRange(addMonths(end, -5), end)).map(line),
    accounts, entries,
    usualMonthly: closed.length ? cents(closed.reduce((s, m) => s + m.expenses, 0) / closed.length) : 0,
  };
}
export type Report = ReturnType<typeof buildReport>;

export type Conclusion = { id: string; tone: 'bad' | 'warn' | 'good' | 'info'; title: string; text: string; to?: string };
const pctText = (v: number) => `${Math.abs(v).toFixed(0)}%`;
const oneDecimal = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('pt-BR', { month: 'long' });

/** "novembro, até o dia 23" ou "os 3 meses anteriores". */
export function previousLabel(r: Pick<Report, 'months' | 'prevEnd' | 'partial' | 'cutDay'>): string {
  const base = r.months.length === 1 ? monthName(r.prevEnd) : `os ${r.months.length} meses anteriores`;
  return r.partial && r.months.length === 1 ? `${base} até o dia ${r.cutDay}` : base;
}

export function buildConclusions(r: Report, extra: { balance: number | null; invested: number; investedNow: number }, fmt: (v: number) => string): Conclusion[] {
  const out: Conclusion[] = [];
  const soFar = r.partial ? ' até agora' : '';
  const before = previousLabel(r);
  if (r.expenses > 0 && r.left < 0) out.push({ id: 'negative', tone: 'bad', title: 'Saiu mais do que entrou', text: `Faltaram ${fmt(-r.left)}${soFar}.` });
  else if (r.rate !== null && r.rate >= 20 && r.expenses > 0) out.push({ id: 'saved', tone: 'good', title: `Sobraram ${pctText(r.rate)} do que entrou`, text: `São ${fmt(r.left)}${soFar}.` });

  const x = r.expenseChange;
  if (x.pct !== null && x.pct > 15) {
    const up = r.categories.filter((c) => c.id && (c.change ?? 0) > 0).sort((a, b) => b.change! - a.change!)[0];
    out.push({ id: 'spent-up', tone: 'warn', title: `Gastou ${pctText(x.pct)} a mais`, text: `${fmt(x.diff)} acima de ${before}.${up ? ` O que mais subiu: ${up.name}, ${fmt(up.change!)} a mais.` : ''}` });
  } else if (x.pct !== null && x.pct < -10) out.push({ id: 'spent-down', tone: 'good', title: `Gastou ${pctText(x.pct)} a menos`, text: `${fmt(-x.diff)} abaixo de ${before}.` });
  const i = r.incomeChange;
  if (i.pct !== null && Math.abs(i.pct) > 10) out.push({ id: 'income', tone: i.pct > 0 ? 'good' : 'warn', title: `Entrou ${pctText(i.pct)} a ${i.pct > 0 ? 'mais' : 'menos'}`, text: `${fmt(Math.abs(i.diff))} ${i.pct > 0 ? 'acima' : 'abaixo'} de ${before}.` });

  for (const c of r.categories.filter((k) => k.budget > 0)) {
    if (c.value > c.budget) out.push({ id: `over-${c.id}`, tone: 'warn', title: `${c.name} passou do limite`, text: `${fmt(c.value)} de ${fmt(c.budget)}, ${fmt(c.value - c.budget)} acima.`, to: '/categorias' });
    else if (r.partial && r.months.length === 1 && c.value > c.budget * 0.8) out.push({ id: `near-${c.id}`, tone: 'info', title: `${c.name} está perto do limite`, text: `Restam ${fmt(c.budget - c.value)} de ${fmt(c.budget)}.`, to: '/categorias' });
  }
  if (r.income > 0 && r.cardSpent > r.income * 0.5) out.push({ id: 'card', tone: 'warn', title: `O cartão levou ${pctText((r.cardSpent / r.income) * 100)} do que entrou`, text: `${fmt(r.cardSpent)} em faturas.`, to: '/cartoes' });

  const top = r.categories.find((c) => c.id);
  if (top && top.value > 0 && r.expenses > 0) out.push({ id: 'top', tone: 'info', title: `${top.name} é o maior gasto`, text: `${fmt(top.value)}, ${pctText((top.value / r.expenses) * 100)} do que saiu.` });
  const loose = r.categories.find((c) => !c.id);
  if (loose) out.push({ id: 'loose', tone: 'info', title: `${loose.entries.length} ${loose.entries.length === 1 ? 'gasto' : 'gastos'} sem categoria`, text: `${loose.entries.length === 1 ? 'Soma' : 'Somam'} ${fmt(loose.value)}. Com categoria, o relatório fica mais certo.` });
  if (extra.balance !== null && extra.balance > 0 && r.usualMonthly > 0) {
    const m = extra.balance / r.usualMonthly; const more = (extra.balance + extra.investedNow) / r.usualMonthly;
    out.push({ id: 'reserve', tone: m >= 6 ? 'good' : 'info', title: `Teu saldo cobre ${oneDecimal(m)} ${m < 2 ? 'mês' : 'meses'} de gastos`, text: `Pela média de ${fmt(r.usualMonthly)} por mês.${extra.investedNow > 0 ? ` Com os investimentos, ${oneDecimal(more)}.` : ''}` });
  }
  if (extra.balance !== null && extra.invested > 0) {
    const gain = extra.investedNow - extra.invested;
    out.push({ id: 'invest', tone: gain >= 0 ? 'good' : 'info', title: gain >= 0 ? 'Teus investimentos estão rendendo' : 'Teus investimentos estão abaixo do que você pôs', text: `${fmt(Math.abs(gain))} ${gain >= 0 ? 'de ganho' : 'a menos'}, ${oneDecimal(Math.abs(gain / extra.invested) * 100)}% desde que começou.`, to: '/investimentos' });
  }
  const order = { bad: 0, warn: 1, good: 2, info: 3 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}
