import { describe, expect, it } from 'vitest';
import { buildModel, signature, suggestCategory } from './categorize';
import { planGoal } from './goals';
import { billDueDate, computeAlerts, type AlertInput } from './alerts';

const cats = [{ id: 'casa', name: 'Casa' }, { id: 'ali', name: 'Alimentação' }, { id: 'tra', name: 'Transporte' }, { id: 'com', name: 'Compras' }];

describe('suggestCategory', () => {
  const model = buildModel([
    { description: 'MERCADO', category_id: 'casa', date: '2026-01-01' },
    { description: 'MERCADO', category_id: 'casa', date: '2026-02-01' },
    { description: 'JAQUETA BELA (1/7)', category_id: 'com', date: '2026-02-01' },
  ], cats);

  it('parcelas da mesma compra têm a mesma assinatura', () => {
    expect(signature('TENIS BIBI (2/4)')).toBe(signature('Tênis Bibi - Parcela 3/4'));
    expect(suggestCategory('Jaqueta Bela 4/7', model)?.categoryId).toBe('com');
  });
  it('o histórico do usuário vence a lista geral', () => {
    expect(suggestCategory('mercado', model)).toMatchObject({ categoryId: 'casa', source: 'history' });
  });
  it('o que foi ensinado vence o histórico, e a regra mais específica vence', () => {
    const rules = [{ keyword: 'mercado', category_id: 'com' }, { keyword: 'mercado praia', category_id: 'ali' }];
    expect(suggestCategory('MERCADO', model, rules)?.categoryId).toBe('com');
    expect(suggestCategory('MERCADO - PRAIA', model, rules)?.categoryId).toBe('ali');
  });
  it('conhece gastos comuns mesmo sem histórico', () => {
    const empty = buildModel([], cats);
    expect(suggestCategory('Uber *trip', empty)?.categoryId).toBe('tra');
    expect(suggestCategory('Pizza com a família', empty)?.categoryId).toBe('ali');
  });
  it('não casa pedaço de palavra nem chuta sem base', () => {
    const empty = buildModel([], cats);
    expect(suggestCategory('Barbeador', empty)).toBeNull();
    expect(suggestCategory('Xyz qualquer', empty)).toBeNull();
    expect(suggestCategory('12/12', empty)).toBeNull();
  });
});

describe('planGoal', () => {
  const now = new Date(2026, 11, 23);
  it('divide o que falta pelos meses até o prazo', () => {
    expect(planGoal({ target_amount: 5000, target_date: '2027-07-31' }, 1500, now)).toMatchObject({ remaining: 3500, monthsLeft: 7, perMonth: 500 });
  });
  it('trata sem prazo, concluída, vencida e mês corrente', () => {
    expect(planGoal({ target_amount: 100 }, 20, now)).toMatchObject({ perMonth: null, monthsLeft: null, late: false });
    expect(planGoal({ target_amount: 100, target_date: '2026-01-01' }, 150, now)).toMatchObject({ done: true, late: false, pct: 100 });
    expect(planGoal({ target_amount: 100, target_date: '2026-11-01' }, 20, now)).toMatchObject({ late: true, perMonth: null });
    expect(planGoal({ target_amount: 100, target_date: '2026-12-31' }, 20, now).perMonth).toBe(80);
  });
});

describe('avisos', () => {
  const base: AlertInput = {
    today: '2026-12-23',
    cards: [{ id: 'k', name: 'Nubank', closing_day: 30, due_day: 6 }],
    cardTxns: [], expenses: [], categories: [{ id: 'c', name: 'Lazer', monthly_budget: 100 }],
  };
  it('calcula o vencimento, inclusive em mês curto', () => {
    expect(billDueDate('2026-12', 30, 6)).toBe('2027-01-06');
    expect(billDueDate('2026-12', 10, 17)).toBe('2026-12-17');
    expect(billDueDate('2027-01', 31, 31)).toBe('2027-02-28');
  });
  it('avisa a fatura no prazo escolhido e muda de estágio no dia', () => {
    const cardTxns = [{ credit_card_id: 'k', bill_month: '2026-12', amount: 300, paid: false }];
    expect(computeAlerts({ ...base, cardTxns })).toHaveLength(0);
    const soon = computeAlerts({ ...base, today: '2027-01-03', cardTxns });
    expect(soon[0]).toMatchObject({ key: 'bill:k:2026-12:soon', title: 'Fatura Nubank vence em 3 dias' });
    expect(computeAlerts({ ...base, today: '2027-01-06', cardTxns })[0].key).toBe('bill:k:2026-12:today');
    expect(computeAlerts({ ...base, today: '2027-01-06', cardTxns: [{ ...cardTxns[0], paid: true }] })).toHaveLength(0);
    expect(computeAlerts({ ...base, today: '2027-01-06', cardTxns, prefs: { bills: false } })).toHaveLength(0);
  });
  it('avisa conta pendente e ignora paga, cartão e transferência', () => {
    const e = { id: '1', description: 'Luz', amount: 50, date: '2026-12-23', status: 'pendente' };
    expect(computeAlerts({ ...base, expenses: [e] })[0].title).toBe('Luz vence hoje');
    expect(computeAlerts({ ...base, expenses: [{ ...e, status: 'concluido' }, { ...e, notes: '[Cartao de credito|card:k]' }, { ...e, notes: '[TRANSFERENCIA|id:1|para:b]' }] })).toHaveLength(0);
  });
  it('avisa orçamento perto e estourado, somando o cartão uma vez só', () => {
    const cardTxns = [{ credit_card_id: 'k', bill_month: '2026-12', amount: 60, paid: true, category_id: 'c' }];
    const exp = (amount: number, notes = '') => ({ id: 'x', amount, date: '2026-12-02', status: 'concluido', category_id: 'c', notes });
    expect(computeAlerts({ ...base, cardTxns, expenses: [exp(60, '[Cartao de credito|card:k|tx:1]')] })).toHaveLength(0);
    expect(computeAlerts({ ...base, cardTxns, expenses: [exp(25)] })[0].title).toBe('Lazer em 85% do limite');
    expect(computeAlerts({ ...base, cardTxns, expenses: [exp(70)] })[0]).toMatchObject({ level: 'danger', key: 'budget:c:2026-12:over' });
  });
});
