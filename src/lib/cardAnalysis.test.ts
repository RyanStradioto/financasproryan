import { describe, expect, it } from 'vitest';
import { analyzeBill, analyzeTrend, billCycle, cycleDay, type CardTx } from './cardAnalysis';
import { calcBillMonth } from './format';

let n = 0;
const tx = (bill_month: string, date: string, amount: number, extra: Partial<CardTx> = {}): CardTx => ({ id: String(++n), bill_month, date, amount, credit_card_id: 'k', category_id: 'a', ...extra });
const close30 = () => 30;

describe('ciclo da fatura', () => {
  it('bate com a regra de fechamento do app em todos os dias do ano', () => {
    for (const closing of [5, 20, 28, 30, 31]) {
      for (let i = 0; i < 365; i++) {
        const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
        const bill = calcBillMonth(date, closing);
        const c = billCycle(bill, closing);
        const pos = (Date.parse(date) - c.start) / 86_400_000 + 1;
        expect(pos >= 1 && pos <= c.days, `${date} fecha ${closing}`).toBe(true);
      }
    }
  });
  it('parcela de compra antiga entra no dia 1', () => {
    expect(cycleDay('2026-05-03', '2026-12', 30)).toBe(1);
    expect(cycleDay('2026-12-01', '2026-12', 30)).toBe(1); // novembro fechou no dia 30
  });
});

describe('analyzeBill', () => {
  const rows = [
    tx('2026-12', '2026-11-17', 400, { is_installment: true }), tx('2026-12', '2026-12-10', 100), tx('2026-12', '2026-12-28', 50), tx('2026-12', '2026-12-11', -30, { category_id: 'b' }),
    tx('2026-11', '2026-11-05', 200), tx('2026-11', '2026-11-25', 300, { category_id: 'b' }),
  ];
  it('fatura aberta compara até o mesmo dia e a linha para em hoje', () => {
    const r = analyzeBill(rows, '2026-12', close30, '2026-12-23');
    expect(r.open).toBe(true);
    expect([r.until, r.days]).toEqual([23, 30]);
    expect(r.total).toBe(520);
    expect(r.pace[0].atual).toBe(400);
    expect(r.pace[r.until].atual).toBeNull();
    expect(r.difference).toBe(270); // 470 até o dia 23 contra 200
    expect(r.categories).toEqual([{ id: 'a', value: 550, previous: 200, count: 3 }]);
  });
  it('fatura fechada compara os totais', () => {
    const r = analyzeBill(rows, '2026-12', close30, '2027-01-15');
    expect(r.open).toBe(false);
    expect(r.difference).toBe(20);
    expect(r.pace.filter((p) => p.atual !== null).at(-1)?.atual).toBe(520);
  });
});

describe('analyzeTrend', () => {
  it('deixa a fatura atual fora da média e separa o futuro', () => {
    const r = analyzeTrend([tx('2026-10', '2026-10-02', 100), tx('2026-11', '2026-11-02', 300), tx('2026-12', '2026-12-02', 900), tx('2027-02', '2026-12-02', 80), tx('2026-12', '2026-12-05', 20, { is_recurring: true, description: 'Netflix' }), tx('2026-11', '2026-11-05', 18, { is_recurring: true, description: 'NETFLIX' })], '2026-12', 6);
    expect(r.months.map((m) => m.month)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(r.average).toBe(209);
    expect(r.committed).toEqual([{ month: '2027-01', total: 0 }, { month: '2027-02', total: 80 }]);
    expect(r.subscriptions).toHaveLength(1);
    expect(r.subscriptions[0].amount).toBe(20);
  });
});
