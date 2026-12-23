import { describe, expect, it } from 'vitest';
import { forecast, usualSpending, type ForecastInput } from './forecast';

const base: ForecastInput = {
  today: '2026-12-23', months: 3, balance: 1000, accountId: null, expenses: [], income: [], cardTxns: [], rules: [], ranRules: new Set(), includeDaily: false,
  cards: [{ id: 'k', name: 'Nubank', closing_day: 30, due_day: 6 }], payerOf: () => 'nu',
};
const rule = (o: object) => ({ id: 'r', type: 'expense', description: 'Faculdade', amount: 400, day: 8, account_id: 'nu', credit_card_id: null, start_month: '2026-12-01', active: true, ...o });
const exp = (o: object) => ({ id: 'e', description: 'Dentista', amount: 100, date: '2026-12-28', status: 'pendente', account_id: 'nu', notes: null, ...o });
const tx = (o: object) => ({ id: 't', description: 'iFood', amount: 50, date: '2026-12-10', bill_month: '2026-12', credit_card_id: 'k', paid: false, is_installment: false, notes: null, ...o });
const ends = (r: ReturnType<typeof forecast>) => r.months.map((m) => m.end);

describe('forecast', () => {
  it('sem nada pela frente, o saldo fica igual', () => {
    const r = forecast(base);
    expect(r.months.map((m) => m.month)).toEqual(['2026-12', '2027-01', '2027-02', '2027-03']);
    expect(ends(r)).toEqual([1000, 1000, 1000, 1000]);
    expect(r.points.at(-1)?.date).toBe('2027-03-31');
  });
  it('pendente entra na data; atrasado entra hoje; espelho de cartão não conta duas vezes', () => {
    const r = forecast({ ...base, expenses: [exp({}), exp({ id: 'a', date: '2026-12-01', amount: 30 }), exp({ id: 'm', amount: 50, notes: '[Cartao de credito|card:k|bill:2026-12|tx:t]' })], cardTxns: [tx({})] });
    expect(r.points[0].balance).toBe(970);
    expect(ends(r)[0]).toBe(870);
    expect(r.months[1].bills).toBe(-50); // vence 06/01
    expect(r.events.find((e) => e.kind === 'bill')?.date).toBe('2027-01-06');
  });
  it('esquecido há mais de 30 dias fica de fora, mas é avisado', () => {
    const r = forecast({ ...base, expenses: [exp({ date: '2026-09-03' }), exp({ id: 'b', date: '2026-11-23', amount: 10 })], cardTxns: [tx({ bill_month: '2026-08' })] });
    expect(ends(r)[0]).toBe(990);
    expect(r.stale.map((s) => s.kind)).toEqual(['pending', 'bill']);
  });
  it('conta fixa já lançada no mês não se repete, e respeita início e pausa', () => {
    expect(ends(forecast({ ...base, rules: [rule({ day: 28 })], ranRules: new Set(['r']) }))).toEqual([1000, 600, 200, -200]);
    expect(ends(forecast({ ...base, rules: [rule({ start_month: '2027-02-01' })] }))).toEqual([1000, 1000, 600, 200]);
    expect(ends(forecast({ ...base, rules: [rule({ active: false })] }))).toEqual([1000, 1000, 1000, 1000]);
  });
  it('fixa no cartão cai na fatura e sai no vencimento', () => {
    const r = forecast({ ...base, rules: [rule({ account_id: null, credit_card_id: 'k', start_month: '2027-01-01' })] });
    expect(r.months.map((m) => m.bills)).toEqual([0, 0, -400, -400]);
  });
  it('fatura paga some, parcela futura aparece no mês dela', () => {
    const r = forecast({ ...base, cardTxns: [tx({ paid: true }), tx({ id: 'p', bill_month: '2027-01', amount: 316.86, is_installment: true })] });
    expect(r.months.map((m) => m.bills)).toEqual([0, 0, -316.86, 0]);
  });
  it('acha o menor saldo', () => {
    const r = forecast({ ...base, rules: [rule({ amount: 1500, day: 3, start_month: '2027-01-01' }), rule({ id: 's', type: 'income', description: 'Salario', amount: 2000, day: 5, start_month: '2027-01-01' })] });
    expect(r.low).toEqual({ date: '2027-01-03', balance: -500 });
    expect(r.negativeOn).toBe('2027-01-03');
    expect(forecast(base).negativeOn).toBeNull();
  });
  it('por conta, só o que é dela', () => {
    const r = forecast({ ...base, accountId: 'alelo', expenses: [exp({}), exp({ id: 'x', account_id: 'alelo', amount: 10 })], cardTxns: [tx({})] });
    expect(ends(r)).toEqual([990, 990, 990, 990]);
  });

  const past = ['2026-09', '2026-10', '2026-11'].flatMap((m, i) => [
    exp({ id: `m${i}`, description: 'Mercado', amount: [300, 310, 3000][i], date: `${m}-10`, status: 'concluido' }),
    exp({ id: `f${i}`, description: 'MENSALIDADE FACULDADE', amount: 400, date: `${m}-08`, status: 'concluido' }),
    exp({ id: `a${i}`, description: 'ARRUMANDO A CONTA', amount: 999, date: `${m}-09`, status: 'concluido' }),
    exp({ id: `v${i}`, description: 'Transf', amount: 999, date: `${m}-09`, status: 'concluido', notes: '[TRANSFERENCIA|id:1|para:b]' }),
  ]);
  it('dia a dia: usa o mês do meio e tira fixas, acertos, transferências e parcelas', () => {
    const cards = ['2026-09', '2026-10', '2026-11'].flatMap((m) => [tx({ id: m, amount: 100, bill_month: m, paid: true }), tx({ id: `p${m}`, amount: 900, bill_month: m, paid: true, is_installment: true }), tx({ id: `o${m}`, amount: 900, bill_month: m, paid: true, notes: '[TERCEIRO|Ana]' })]);
    const u = usualSpending({ today: base.today, expenses: past, cardTxns: cards, cards: base.cards, rules: [rule({})] });
    expect(u.accounts.get('nu')).toBe(31000);
    expect(u.cards.get('k')).toBe(10000);
    const r = forecast({ ...base, balance: 5000, expenses: past, cardTxns: cards, rules: [rule({ active: false })], includeDaily: true });
    expect(r.usualMonthly).toBe(410);
    expect(r.months[1].daily).toBe(-310); // mês cheio fecha exato
    expect(r.months[0].daily).toBeCloseTo((-310 * 8) / 31, 1);
    expect(r.months[2].bills).toBe(-100); // fatura de janeiro inteira
    expect(r.months[1].bills).toBeCloseTo((-100 * 7) / 30, 1); // faltam 7 dos 30 dias da de dezembro
  });
  it('a conta sempre fecha: fim = começo + tudo do mês', () => {
    const r = forecast({ ...base, expenses: [...past, exp({})], cardTxns: [tx({}), tx({ id: 'z', amount: 33.33, bill_month: '2026-11', paid: true })], rules: [rule({}), rule({ id: 's', type: 'income', description: 'Sal', amount: 1234.56, day: 31 })], includeDaily: true });
    r.months.forEach((m, i) => {
      expect(Math.round((m.start + m.income + m.fixed + m.bills + m.pending + m.daily) * 100)).toBe(Math.round(m.end * 100));
      if (i) expect(m.start).toBe(r.months[i - 1].end);
    });
  });
});
