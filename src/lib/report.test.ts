import { describe, expect, it } from 'vitest';
import { buildConclusions, buildReport, monthRange, previousLabel, type ReportInput } from './report';
import { buildPdf, pdfText } from './exportPdf';

const base: ReportInput = {
  income: [], expenses: [], cardTxns: [], start: '2026-12', end: '2026-12', accountId: null, today: '2026-12-23',
  categories: [{ id: 'm', name: 'Mercado', icon: '🛒', monthly_budget: 100 }, { id: 'l', name: 'Lazer', icon: '🎬' }],
  accounts: [{ id: 'nu', name: 'Nubank' }, { id: 'al', name: 'ALELO' }], cards: [{ id: 'k', name: 'Nubank' }, { id: 'z', name: 'Cartão da Loja' }],
};
const row = (o: object) => ({ id: 'r', date: '2026-12-10', amount: 100, description: 'x', status: 'concluido', account_id: 'nu', category_id: 'm', notes: null, ...o });
const tx = (o: object) => ({ id: 't', date: '2026-12-05', amount: 50, description: 'iFood', bill_month: '2026-12', credit_card_id: 'k', category_id: 'l', notes: null, ...o });
const total = (l: Array<{ value: number }>) => Math.round(l.reduce((s, c) => s + c.value, 0) * 100) / 100;
const fmt = (v: number) => v.toFixed(2);

const full: ReportInput = {
  ...base,
  income: [row({ id: 'i1', amount: 1000 }), row({ id: 'i2', amount: 200, account_id: 'al' }), row({ id: 'i3', amount: 999, notes: '[INVESTIMENTO]' }), row({ id: 'i4', amount: 70, status: 'pendente' }), row({ id: 'i5', amount: 30, notes: '[TRANSFERENCIA|id:1|de:al]' })],
  expenses: [row({ id: 'e1', amount: 120.1 }), row({ id: 'e2', amount: 33.33, category_id: null }), row({ id: 'e3', amount: 10, category_id: 'apagada', account_id: null }), row({ id: 'e4', amount: 50, notes: '[Cartao de credito|card:k|bill:2026-12|tx:t]' }),
    row({ id: 'e5', amount: 50, notes: '[Backfill cartao]' }), row({ id: 'e6', amount: 400, notes: '[FATURA_CARTAO]' }), row({ id: 'e7', amount: 30, account_id: 'al', notes: '[TRANSFERENCIA|id:1|para:nu]' }), row({ id: 'e8', amount: 25, status: 'agendado', date: '2026-12-29' })],
  cardTxns: [tx({}), tx({ id: 't2', amount: 316.86, notes: '[TERCEIRO|Bruno]' }), tx({ id: 't3', amount: -20, category_id: 'l' }), tx({ id: 't4', amount: 40, credit_card_id: 'z' })],
};

describe('relatório', () => {
  it('soma sem contar cartão duas vezes e sem dinheiro neutro', () => {
    const r = buildReport(full);
    expect(r.income).toBe(1200);
    expect(r.expenses).toBe(233.43); // 120,10 + 33,33 + 10 + 50 − 20 + 40
    expect([r.pendingIncome, r.pendingExpenses]).toEqual([70, 25]);
    expect(r.cardSpent).toBe(70);
  });
  it('categorias, contas e meses fecham com o total, inclusive sem categoria e estorno', () => {
    const r = buildReport(full);
    expect(total(r.categories)).toBe(r.expenses);
    expect(r.categories.find((c) => c.id === null)?.value).toBe(43.33);
    expect(total(r.accounts.map((a) => ({ value: a.expense })))).toBe(r.expenses);
    expect(total(r.accounts.map((a) => ({ value: a.income })))).toBe(r.income);
    expect(total(r.accounts.map((a) => ({ value: a.balance })))).toBe(r.left);
    expect(r.accounts.find((a) => a.id === 'al')).toMatchObject({ income: 200, transfer: -30, balance: 170 });
    expect(r.byMonth).toEqual([{ month: '2026-12', income: 1200, expenses: 233.43, left: 966.57 }]);
  });
  it('por conta leva o cartão da mesma marca', () => {
    const r = buildReport({ ...full, accountId: 'nu' });
    expect(r.expenses).toBe(183.43);
    expect(r.accounts.map((a) => a.id)).toEqual(['nu']);
  });
  it('mês em andamento compara só até o mesmo dia; mês fechado compara inteiro', () => {
    const expenses = [row({ id: 'a', date: '2026-11-10', amount: 80 }), row({ id: 'b', date: '2026-11-28', amount: 500 }), row({ id: 'c', amount: 100 })];
    const now = buildReport({ ...base, expenses });
    expect(now.expenseChange).toMatchObject({ before: 80, now: 100, pct: 25 });
    expect(now.categories[0].change).toBe(20);
    expect(previousLabel(now)).toBe('novembro até o dia 23');
    const later = buildReport({ ...base, expenses, today: '2027-01-05' });
    expect(later.expenseChange.before).toBe(580);
    expect(previousLabel(later)).toBe('novembro');
  });
  it('sem período anterior não inventa comparação', () => {
    const r = buildReport(full);
    expect(r.expenseChange.pct).toBeNull();
    expect(r.categories.every((c) => c.change === null)).toBe(true);
  });
  it('vários meses somam o limite e viram o ano', () => {
    const r = buildReport({ ...base, start: '2025-12', end: '2026-02', today: '2026-12-23', expenses: [row({ date: '2025-12-31' }), row({ id: 'q', date: '2026-02-01' })] });
    expect(r.months).toEqual(monthRange('2025-12', '2026-02'));
    expect(monthRange('2025-12', '2026-02')).toEqual(['2025-12', '2026-01', '2026-02']);
    expect(r.categories[0]).toMatchObject({ value: 200, budget: 300 });
    expect([r.prevStart, r.prevEnd]).toEqual(['2025-09', '2025-11']);
  });
  it('meses de antes do primeiro lançamento não entram na média, no limite nem na comparação', () => {
    const expenses = [row({ date: '2026-10-05' }), row({ id: 'q', date: '2026-11-05' }), row({ id: 'w' })];
    const r = buildReport({ ...base, start: '2026-01', expenses });
    expect(r.months).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(r.categories[0].budget).toBe(300);
    expect(buildReport({ ...base, start: '2026-11', expenses }).expenseChange.pct).toBeNull(); // set/out: setembro não existia
    expect(buildReport({ ...base, start: '2026-01', end: '2026-01' }).months).toEqual(['2026-01']);
  });
  it('conclusões: limite estourado antes, sem categoria avisada, nada em conta vazia', () => {
    const c = buildConclusions(buildReport(full), { balance: null, invested: 0, investedNow: 0 }, fmt);
    expect(c[0]).toMatchObject({ id: 'over-m', tone: 'warn' });
    expect(c.find((x) => x.id === 'loose')?.title).toBe('2 gastos sem categoria');
    expect(buildConclusions(buildReport(base), { balance: 0, invested: 0, investedNow: 0 }, fmt)).toEqual([]);
  });
  it('conclusões: gastou mais do que entrou, e reserva pela média dos meses fechados', () => {
    const r = buildReport({ ...base, expenses: [row({}), row({ id: 'n', date: '2026-11-10', amount: 200 }), row({ id: 'o', date: '2026-10-10', amount: 100 })] });
    const c = buildConclusions(r, { balance: 450, invested: 100, investedNow: 90 }, fmt);
    expect(c[0]).toMatchObject({ id: 'negative', tone: 'bad' });
    expect(r.usualMonthly).toBe(150);
    expect(c.find((x) => x.id === 'reserve')?.title).toBe('Teu saldo cobre 3 meses de gastos');
    expect(c.find((x) => x.id === 'invest')?.text).toContain('10.00 a menos');
  });
});

describe('PDF', () => {
  it('mantém números, maiúsculas e acentos; tira só emoji', () => {
    expect(pdfText('🛒 RODAS SANDERO (8/12) – Açaí de Dezembro 2026')).toBe('RODAS SANDERO (8/12) - Açaí de Dezembro 2026');
  });
  it('gera o arquivo com todas as tabelas', async () => {
    const r = buildReport({ ...full, start: '2026-10' });
    const doc = await buildPdf(r, { period: 'Dezembro de 2026', accountName: 'Todas as contas', conclusions: buildConclusions(r, { balance: 10, invested: 0, investedNow: 0 }, fmt), monthLabel: (m) => m });
    const raw = doc.output();
    for (const t of ['Dezembro de 2026', 'Resumo', 'Mercado', 'Sem categoria', 'Por conta', 'R$ 233,43']) expect(raw).toContain(t);
  });
});
