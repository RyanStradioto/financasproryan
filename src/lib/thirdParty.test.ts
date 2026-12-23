import { describe, expect, it } from 'vitest';
import { buildReceivables, isThirdParty, parseThirdParty, stripThirdParty, withThirdParty } from './thirdParty';
import { isNeutralTransfer } from './investmentMarker';
import { computeAlerts } from './alerts';
import { parseStructuredCardMarker } from './paymentMethod';

const CARD = '[Cartao de credito|card:c1|bill:2026-12|tx:t1]';

describe('compras de outra pessoa', () => {
  it('marca, troca e tira o nome sem perder o resto', () => {
    const a = withThirdParty(`${CARD} obs`, 'Mãe do Bruno')!;
    expect(parseThirdParty(a)).toEqual({ name: 'Mãe do Bruno', txId: undefined });
    expect(parseStructuredCardMarker(a)?.transactionId).toBe('t1');
    const b = withThirdParty(a, 'Bruno')!;
    expect(b.match(/TERCEIRO/g)).toHaveLength(1);
    expect(withThirdParty(b, '')).toBe(`${CARD} obs`);
    expect(withThirdParty(null, '  ')).toBeNull();
  });
  it('não deixa o nome quebrar a marca', () => {
    const n = withThirdParty(null, 'Zé [x]|tx:9')!;
    expect(parseThirdParty(n)).toEqual({ name: 'Zé xtx:9', txId: undefined });
    expect(stripThirdParty(n)).toBe('');
  });
  it('sai de gastos e receitas', () => {
    expect(isNeutralTransfer('[TERCEIRO|Ana]')).toBe(true);
    expect(isNeutralTransfer('presente para terceiro')).toBe(false);
    expect(isThirdParty(null)).toBe(false);
  });
  it('soma o que falta receber, com pagamento parcial e sem contar o espelho', () => {
    const [p, ...others] = buildReceivables(
      [
        { id: 't1', description: 'Monitor', amount: '316.86', date: '2026-12-10', bill_month: '2026-12', notes: '[TERCEIRO|Mãe do Bruno]' },
        { id: 't2', description: 'Monitor', amount: 316.86, date: '2026-12-10', bill_month: '2027-01', notes: '[TERCEIRO|mae do bruno]' },
        { id: 't3', description: 'Meu', amount: 50, date: '2026-12-10', bill_month: '2026-12', notes: null },
      ],
      [{ id: 'e1', description: 'Monitor', amount: 316.86, date: '2026-12-10', notes: `${CARD} [TERCEIRO|Mãe do Bruno]` }],
      [{ id: 'i1', amount: 100, date: '2026-12-20', notes: '[TERCEIRO|Mãe do Bruno|tx:t1]' }],
    );
    expect(others).toHaveLength(0);
    expect(p.items.map((i) => i.open)).toEqual([216.86, 316.86]);
    expect(p.open).toBe(533.72);
    expect(p.received).toBe(100);
  });
  it('conta na fatura, mas não no limite da categoria', () => {
    const base = { today: '2027-01-05', cards: [{ id: 'c1', name: 'Nu', closing_day: 30, due_day: 6 }], expenses: [], categories: [{ id: 'k', name: 'Compras', monthly_budget: 100 }] };
    const tx = { credit_card_id: 'c1', amount: 300, paid: false, category_id: 'k', notes: '[TERCEIRO|Ana]' };
    const out = computeAlerts({ ...base, cardTxns: [{ ...tx, bill_month: '2026-12' }, { ...tx, bill_month: '2027-01' }] });
    expect(out.map((a) => a.kind)).toEqual(['bill']);
    expect(out[0].body).toContain('300,00');
  });
});
