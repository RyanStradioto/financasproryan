import { describe, expect, it } from 'vitest';
import { dueDate, suggestRecurring } from './recurring';
import { findCulprits, isOldAdjustment } from './reconcile';
import { isNeutralTransfer } from './investmentMarker';
import { queryWithSoftDeleteFallback } from './softDeleteCompat';

const e = (description: string, date: string, amount: number, extra = {}) => ({ description, date, amount, account_id: 'nu', category_id: 'c', notes: null, ...extra });
const monthly = (name: string, day: string, values: number[]) => values.map((v, i) => e(name, `2026-${String(8 + i).padStart(2, '0')}-${day}`, v));

describe('sugestão de contas fixas', () => {
  const run = (rows: ReturnType<typeof e>[], cards: never[] | Array<ReturnType<typeof e> & { credit_card_id: string }> = [], known: Array<{ type: string; description: string }> = []) => suggestRecurring(rows, cards, [], known, '2026-12-23');
  it('acha mensalidade com reajuste e nome variando', () => {
    const r = run([...monthly('PLANO CLARO - MENSALIDADE', '19', [39.37, 39.37, 39.37]), e('Mensalidade Plano Claro ', '2026-11-20', 42.9), e('PLANO CLARO - MENSALIDADE', '2026-12-19', 42.9)]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ amount: 42.9, day: 19, months: 5, account_id: 'nu' });
  });
  it('ignora o que se repete várias vezes no mês, valor solto, parcela e acerto', () => {
    expect(run([...monthly('MERCADO', '03', [100, 90, 110, 95, 100]), ...monthly('MERCADO', '15', [100, 90, 110, 95, 100])])).toHaveLength(0);
    expect(run(monthly('PRESENTE', '10', [20, 300, 55, 900, 12]))).toHaveLength(0);
    expect(run(monthly('CELULAR (2/12)', '10', [400, 400, 400, 400, 400]))).toHaveLength(0);
    expect(run(monthly('ARRUMANDO A CONTA', '10', [40, 40, 40, 40, 40]))).toHaveLength(0);
  });
  it('não sugere o que já existe nem o que parou', () => {
    const rows = monthly('ACADEMIA', '05', [70, 70, 70, 70, 70]);
    expect(run(rows)).toHaveLength(1);
    expect(run(rows, [], [{ type: 'expense', description: 'Academia' }])).toHaveLength(0);
    expect(run(monthly('ACADEMIA', '05', [70, 70, 70]))).toHaveLength(0);
  });
  it('dia 31 cabe em fevereiro', () => { expect(dueDate('2027-02', 31)).toBe('2027-02-28'); });
});

describe('conferir saldo', () => {
  const p = { id: '1', description: 'Dentista', amount: 240, date: '2026-12-10', status: 'pendente', account_id: 'nu' };
  it('aponta só o que explica a diferença no centavo', () => {
    expect(findCulprits(-240, 'nu', [p], []).map((c) => c.kind)).toEqual(['pending-expense']);
    expect(findCulprits(-240.01, 'nu', [p], [])).toHaveLength(0);
    expect(findCulprits(-240, 'alelo', [p], [])).toHaveLength(0);
    expect(findCulprits(240, 'nu', [p], [])).toHaveLength(0);
  });
  it('aponta repetido uma vez só', () => {
    const d = { ...p, status: 'concluido' };
    expect(findCulprits(240, 'nu', [d, { ...d, id: '2' }], []).map((c) => c.id)).toEqual(['2']);
  });
  it('acerto fica fora de gastos; os antigos são reconhecidos', () => {
    expect(isNeutralTransfer('[AJUSTE]')).toBe(true);
    expect(isOldAdjustment({ ...p, description: 'ARRUMANDO A CONTA', notes: null })).toBe(true);
    expect(isOldAdjustment({ ...p, description: 'ARRUMANDO A CONTA', notes: '[Cartao de credito|card:1]' })).toBe(false);
    expect(isOldAdjustment({ ...p, description: 'ARRUMANDO A CONTA', notes: '[AJUSTE]' })).toBe(false);
  });
});

describe('leitura sem limite', () => {
  const server = (total: number, cap = 1000) => {
    const all = Array.from({ length: total }, (_, i) => ({ id: String(i).padStart(5, '0') }));
    let calls = 0;
    const query = () => {
      let from = 0; let to = cap - 1;
      const q = { order: () => q, range: (a: number, b: number) => { from = a; to = b; return q; }, then: (f: (r: unknown) => unknown) => { calls++; return Promise.resolve({ data: all.slice(from, Math.min(to + 1, from + cap)), error: null }).then(f); } };
      return q;
    };
    return { query, calls: () => calls };
  };
  it('traz tudo, mesmo passando do limite do servidor', async () => {
    for (const total of [0, 1, 499, 500, 501, 1000, 2350]) {
      const s = server(total);
      const rows = await queryWithSoftDeleteFallback<{ id: string }>(() => s.query() as never);
      expect(rows).toHaveLength(total);
      expect(new Set(rows.map((r) => r.id)).size).toBe(total);
    }
  });
  it('mês comum continua com uma chamada só', async () => {
    const s = server(70);
    await queryWithSoftDeleteFallback(() => s.query() as never);
    expect(s.calls()).toBe(1);
  });
});
