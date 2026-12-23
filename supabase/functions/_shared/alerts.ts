/**
 * Regras dos avisos. Função pura, usada pelo app (central de avisos) e pela
 * função push-alerts (notificação no celular), para os dois dizerem o mesmo.
 */

export type AlertPrefs = { bills: boolean; bill_days: number; pending: boolean; budget: boolean; budget_pct: number };
export const DEFAULT_PREFS: AlertPrefs = { bills: true, bill_days: 3, pending: true, budget: true, budget_pct: 80 };

export type Alert = {
  /** Identifica o aviso E o estágio, para nunca mandar o mesmo duas vezes. */
  key: string;
  kind: "bill" | "pending" | "budget";
  level: "danger" | "warning" | "info";
  title: string;
  body: string;
  url: string;
};

type Num = number | string | null | undefined;
export type AlertInput = {
  /** Dia de hoje em Brasília, AAAA-MM-DD. */
  today: string;
  prefs?: Partial<AlertPrefs> | null;
  cards: Array<{ id: string; name: string; closing_day: Num; due_day: Num; archived?: boolean | null }>;
  /** Compras de cartão não pagas (qualquer fatura) + todas as da fatura do mês. */
  cardTxns: Array<{ credit_card_id: string; bill_month: string; amount: Num; paid?: boolean | null; category_id?: string | null; notes?: string | null }>;
  expenses: Array<{ id: string; description?: string | null; amount: Num; date: string; status: string; notes?: string | null; category_id?: string | null }>;
  categories: Array<{ id: string; name: string; icon?: string | null; monthly_budget?: Num; archived?: boolean | null }>;
};

const LATE_LIMIT_DAYS = 30;
const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
const toUTC = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export const daysBetween = (from: string, to: string) => Math.round((toUTC(to) - toUTC(from)) / 86_400_000);
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Vencimento: se o cartão vence antes (ou no dia) do fechamento, cai no mês seguinte. */
export function billDueDate(billMonth: string, closingDay: Num, dueDay: Num): string {
  const [y, m] = billMonth.split("-").map(Number);
  const due = Number(dueDay) || 1;
  const offset = due <= Number(closingDay) ? 1 : 0;
  const lastDay = new Date(Date.UTC(y, m + offset, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + offset, Math.min(due, lastDay))).toISOString().slice(0, 10);
}

const isCardMirror = (n?: string | null) => /\[(Cartao de credito|Backfill cartao)/i.test(n ?? "");
const isNeutral = (n?: string | null) => /\[(INVESTIMENTO|TRANSFERENCIA|TERCEIRO|AJUSTE)/.test(n ?? "");

function when(days: number): string {
  if (days === 0) return "vence hoje";
  if (days === 1) return "vence amanhã";
  if (days > 1) return `vence em ${days} dias`;
  return days === -1 ? "venceu ontem" : `venceu há ${-days} dias`;
}

export function computeAlerts(input: AlertInput): Alert[] {
  const prefs = { ...DEFAULT_PREFS, ...(input.prefs ?? {}) };
  const { today } = input;
  const month = today.slice(0, 7);
  const out: Array<Alert & { order: number }> = [];

  if (prefs.bills) {
    const open = new Map<string, number>();
    for (const t of input.cardTxns) {
      if (t.paid) continue;
      const k = `${t.credit_card_id}|${t.bill_month}`;
      open.set(k, (open.get(k) ?? 0) + Number(t.amount));
    }
    for (const [k, total] of open) {
      if (total <= 0.005) continue;
      const [cardId, billMonth] = k.split("|");
      const card = input.cards.find((c) => c.id === cardId && !c.archived);
      if (!card) continue;
      const due = billDueDate(billMonth, card.closing_day, card.due_day);
      const d = daysBetween(today, due);
      if (d > prefs.bill_days || d < -LATE_LIMIT_DAYS) continue;
      const stage = d < 0 ? "late" : d === 0 ? "today" : "soon";
      out.push({
        key: `bill:${cardId}:${billMonth}:${stage}`, kind: "bill", level: d <= 0 ? "danger" : "warning",
        title: `Fatura ${card.name} ${when(d)}`,
        body: `${money(total)} em aberto, vencimento em ${dm(due)}.`,
        url: "/cartoes", order: d,
      });
    }
  }

  if (prefs.pending) {
    for (const e of input.expenses) {
      if (e.status === "concluido" || isCardMirror(e.notes) || isNeutral(e.notes)) continue;
      const d = daysBetween(today, e.date);
      if (d > 1 || d < -LATE_LIMIT_DAYS) continue;
      const stage = d < 0 ? "late" : d === 0 ? "today" : "soon";
      out.push({
        key: `pending:${e.id}:${e.date}:${stage}`, kind: "pending", level: d <= 0 ? "danger" : "warning",
        title: `${e.description?.trim() || "Conta"} ${when(d)}`,
        body: `${money(Number(e.amount))} ainda não marcada como paga.`,
        url: "/despesas", order: d,
      });
    }
  }

  if (prefs.budget) {
    const spent = new Map<string, number>();
    const add = (id: string | null | undefined, v: Num) => { if (id) spent.set(id, (spent.get(id) ?? 0) + Number(v)); };
    for (const e of input.expenses) if (e.date.startsWith(month) && !isCardMirror(e.notes) && !isNeutral(e.notes)) add(e.category_id, e.amount);
    for (const t of input.cardTxns) if (t.bill_month === month && !isNeutral(t.notes)) add(t.category_id, t.amount);
    for (const c of input.categories) {
      const budget = Number(c.monthly_budget) || 0;
      if (c.archived || budget <= 0) continue;
      const v = spent.get(c.id) ?? 0;
      const pct = (v / budget) * 100;
      if (pct < prefs.budget_pct) continue;
      const over = v > budget;
      out.push({
        key: `budget:${c.id}:${month}:${over ? "over" : "near"}`, kind: "budget", level: over ? "danger" : "warning",
        title: over ? `${c.name} passou do limite` : `${c.name} em ${Math.floor(pct)}% do limite`,
        body: over ? `${money(v)} gastos, ${money(v - budget)} acima de ${money(budget)}.` : `Restam ${money(budget - v)} de ${money(budget)} neste mês.`,
        url: "/categorias", order: over ? 50 : 60,
      });
    }
  }

  return out.sort((a, b) => a.order - b.order).map(({ order: _order, ...a }) => a);
}
