import { isAccountTransfer, parseTransfer } from './investmentMarker';

type FlowRow = {
  account_id?: string | null;
  amount: number | string;
  date?: string | null;
  notes?: string | null;
  status?: string | null;
};

export type TransferFlow = {
  /** Total que ENTROU por transferência de outras contas. */
  in: number;
  /** Total que SAIU por transferência para outras contas. */
  out: number;
  /** Valor recebido por conta de origem (id → total). */
  from: Map<string, number>;
  /** Valor enviado por conta de destino (id → total). */
  to: Map<string, number>;
};

export const EMPTY_FLOW: TransferFlow = { in: 0, out: 0, from: new Map(), to: new Map() };

export const flowKey = (accountId: string, month: string) => `${accountId}|${month}`;

/**
 * Agrupa as transferências entre contas por conta+mês (`flowKey`).
 *
 * Transferência não é gasto nem receita, mas muda QUANTO ficou em cada conta.
 * Sem isso, a conta de origem parece ter guardado um dinheiro que já saiu dela.
 * Aportes/resgates de investimento ficam de fora de propósito: ali o dinheiro
 * continua contando como poupado.
 */
export function buildTransferFlows(income: FlowRow[], expenses: FlowRow[]): Map<string, TransferFlow> {
  const flows = new Map<string, TransferFlow>();
  const add = (row: FlowRow, side: 'in' | 'out') => {
    if (row.status !== 'concluido' || !row.account_id || !isAccountTransfer(row.notes)) return;
    const key = flowKey(row.account_id, (row.date || '').slice(0, 7));
    const flow = flows.get(key) ?? { in: 0, out: 0, from: new Map(), to: new Map() };
    const amount = Number(row.amount) || 0;
    flow[side] += amount;
    const meta = parseTransfer(row.notes);
    const other = side === 'in' ? meta?.de : meta?.para;
    const bucket = side === 'in' ? flow.from : flow.to;
    if (other) bucket.set(other, (bucket.get(other) || 0) + amount);
    flows.set(key, flow);
  };
  income.forEach((r) => add(r, 'in'));
  expenses.forEach((r) => add(r, 'out'));
  return flows;
}

/** Quanto a transferência muda o disponível da conta (positivo = recebeu mais do que enviou). */
export const netTransfer = (flow?: TransferFlow) => (flow ? flow.in - flow.out : 0);
