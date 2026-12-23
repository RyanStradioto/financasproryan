/** Quantidades de parcela oferecidas nos formulários. */
export const INSTALLMENT_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24, 36, 48];

/** Dias do mês consumidos por um gasto, dado o que se ganha no mês. */
export function committedDays(spent: number, income: number, daysInMonth: number): number | null {
  if (!(income > 0)) return null;
  return (Math.max(0, spent) / income) * daysInMonth;
}

/**
 * Renda usada na simulação. No começo do mês o salário ainda não caiu (ou caiu
 * só em parte), e usar esse valor parcial faria qualquer compra parecer absurda.
 */
export function pickIncomeBase(p: { received: number; goal: number; previous: number }): {
  value: number;
  source: 'received' | 'previous' | 'goal' | 'none';
} {
  if (p.received > 0 && p.received >= p.goal * 0.95) return { value: p.received, source: 'received' };
  if (p.goal > 0) return { value: p.goal, source: 'goal' };
  if (p.previous > 0) return { value: p.previous, source: 'previous' };
  return { value: 0, source: 'none' };
}

export type PurchaseInput = {
  total: number;
  installments: number;
  income: number;
  /** Gastos do mês (contas + fatura), incluindo pendentes. */
  monthSpent: number;
  monthlyHours: number;
  hoursPerDay: number;
  daysInMonth: number;
  /** Dias até o fim do mês, contando hoje. */
  daysLeft: number;
  /** Saldo da conta que paga agora; null no cartão ou sem conta. */
  balance?: number | null;
};

export type PurchaseVerdict = 'ok' | 'warn' | 'danger' | 'unknown';

/** Rendimento anual de referência para o "e se eu investisse". */
export const REFERENCE_YEARLY_RATE = 0.1;
export const REFERENCE_YEARS = 5;

export function simulatePurchase(p: PurchaseInput) {
  const installments = Math.max(1, Math.floor(p.installments) || 1);
  const perMonth = p.total / installments;
  const hasIncome = p.income > 0;

  const hourlyRate = hasIncome && p.monthlyHours > 0 ? p.income / p.monthlyHours : null;
  const totalHours = hourlyRate ? p.total / hourlyRate : null;
  const workDays = totalHours !== null && p.hoursPerDay > 0 ? totalHours / p.hoursPerDay : null;

  const incomePct = hasIncome ? (perMonth / p.income) * 100 : null;
  const leftBefore = p.income - p.monthSpent;
  const leftAfter = leftBefore - perMonth;
  const daysLeft = Math.max(1, p.daysLeft);

  const balanceAfter = p.balance == null ? null : p.balance - perMonth;
  // Sem saldo hoje não adianta caber no mês.
  const noBalance = balanceAfter !== null && Math.round(balanceAfter * 100) < 0;

  let verdict: PurchaseVerdict = 'unknown';
  if (noBalance) verdict = 'danger';
  else if (hasIncome) {
    if (leftAfter < 0) verdict = 'danger';
    else if (perMonth > p.income * 0.3 || leftAfter < p.income * 0.1) verdict = 'warn';
    else verdict = 'ok';
  }

  return {
    installments,
    perMonth,
    hourlyRate,
    totalHours,
    workDays,
    incomePct,
    leftBefore,
    leftAfter,
    perDayBefore: Math.max(0, leftBefore) / daysLeft,
    perDayAfter: Math.max(0, leftAfter) / daysLeft,
    daysBefore: committedDays(p.monthSpent, p.income, p.daysInMonth),
    daysAfter: committedDays(p.monthSpent + perMonth, p.income, p.daysInMonth),
    invested: p.total * Math.pow(1 + REFERENCE_YEARLY_RATE, REFERENCE_YEARS),
    balanceAfter,
    noBalance,
    verdict,
  };
}
