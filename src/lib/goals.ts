export type GoalInput = { target_amount: number | string; target_date?: string | null };
export type GoalPlan = {
  saved: number;
  target: number;
  remaining: number;
  pct: number;
  done: boolean;
  /** Meses que faltam (mínimo 1). null = sem prazo. */
  monthsLeft: number | null;
  /** Quanto guardar por mês para chegar no prazo. null = sem prazo ou já concluída. */
  perMonth: number | null;
  late: boolean;
};

export function planGoal(goal: GoalInput, savedAmount: number, today = new Date()): GoalPlan {
  const target = Number(goal.target_amount) || 0;
  const saved = Math.max(0, savedAmount);
  const remaining = Math.max(0, Math.round((target - saved) * 100) / 100);
  const done = target > 0 && remaining === 0;
  let monthsLeft: number | null = null;
  let late = false;
  if (goal.target_date) {
    const [y, m, d] = goal.target_date.split('-').map(Number);
    late = !done && new Date(y, m - 1, d, 23, 59, 59) < today;
    monthsLeft = Math.max(1, (y - today.getFullYear()) * 12 + (m - 1 - today.getMonth()));
  }
  // Arredonda para cima: guardar centavos a menos não fecharia a meta.
  const perMonth = done || monthsLeft === null || late ? null : Math.ceil((remaining / monthsLeft) * 100) / 100;
  return { saved, target, remaining, pct: target > 0 ? Math.min(100, (saved / target) * 100) : 0, done, monthsLeft, perMonth, late };
}
