import { describe, it, expect } from 'vitest';
import { committedDays, pickIncomeBase, simulatePurchase } from './purchaseSimulation';
import { buildTransferFlows, flowKey, netTransfer } from './accountFlow';

const base = {
  total: 600, installments: 1, income: 3000, monthSpent: 1500,
  monthlyHours: 150, hoursPerDay: 8, daysInMonth: 30, daysLeft: 10,
};

describe('simulatePurchase', () => {
  it('converte a compra em horas e dias de trabalho', () => {
    const r = simulatePurchase(base);
    expect(r.hourlyRate).toBe(20);
    expect(r.totalHours).toBe(30);
    expect(r.workDays).toBe(3.75);
    expect(r.incomePct).toBe(20);
  });

  it('mostra o efeito no mês e nos dias comprometidos', () => {
    const r = simulatePurchase(base);
    expect(r.leftBefore).toBe(1500);
    expect(r.leftAfter).toBe(900);
    expect(r.perDayBefore).toBe(150);
    expect(r.perDayAfter).toBe(90);
    expect(r.daysBefore).toBe(15);
    expect(r.daysAfter).toBe(21);
    expect(r.verdict).toBe('ok');
  });

  it('parcelado pesa só a parcela no mês, mas as horas são do total', () => {
    const r = simulatePurchase({ ...base, installments: 6 });
    expect(r.perMonth).toBe(100);
    expect(r.leftAfter).toBe(1400);
    expect(r.totalHours).toBe(30);
  });

  it('classifica compras apertadas e que não cabem', () => {
    expect(simulatePurchase({ ...base, total: 1300 }).verdict).toBe('warn');
    expect(simulatePurchase({ ...base, total: 1600 }).verdict).toBe('danger');
  });

  it('olha o saldo da conta escolhida antes do mês', () => {
    expect(simulatePurchase({ ...base, balance: 599.99 })).toMatchObject({ noBalance: true, verdict: 'danger' });
    expect(simulatePurchase({ ...base, balance: 600 })).toMatchObject({ noBalance: false, verdict: 'ok', balanceAfter: 0 });
    // Parcelado na conta: hoje sai só a primeira parcela.
    expect(simulatePurchase({ ...base, installments: 6, balance: 100 }).noBalance).toBe(false);
    expect(simulatePurchase({ ...base, balance: null }).balanceAfter).toBeNull();
    expect(simulatePurchase({ ...base, income: 0, balance: 10 }).verdict).toBe('danger');
  });

  it('não inventa números sem renda ou sem jornada', () => {
    const noIncome = simulatePurchase({ ...base, income: 0 });
    expect(noIncome.verdict).toBe('unknown');
    expect(noIncome.totalHours).toBeNull();
    expect(noIncome.daysAfter).toBeNull();
    expect(simulatePurchase({ ...base, monthlyHours: 0 }).totalHours).toBeNull();
  });
});

describe('committedDays', () => {
  it('é proporcional à renda e pode passar do mês', () => {
    expect(committedDays(1500, 3000, 30)).toBe(15);
    expect(committedDays(6000, 3000, 30)).toBe(60);
    expect(committedDays(-50, 3000, 30)).toBe(0);
    expect(committedDays(100, 0, 30)).toBeNull();
  });
});

describe('pickIncomeBase', () => {
  it('ignora renda parcial no começo do mês', () => {
    expect(pickIncomeBase({ received: 3000, goal: 3000, previous: 2000 }).source).toBe('received');
    expect(pickIncomeBase({ received: 245, goal: 3000, previous: 2900 })).toEqual({ value: 3000, source: 'goal' });
    expect(pickIncomeBase({ received: 0, goal: 0, previous: 2900 }).source).toBe('previous');
    expect(pickIncomeBase({ received: 500, goal: 0, previous: 2900 }).source).toBe('received');
    expect(pickIncomeBase({ received: 0, goal: 0, previous: 0 }).source).toBe('none');
  });
});

describe('buildTransferFlows', () => {
  const leg = (account_id: string, amount: number, notes: string, status = 'concluido') =>
    ({ account_id, amount, notes, status, date: '2026-07-05' });

  it('caso ALELO: recebeu 1500, enviou 1255 ao Nubank, ficam 245', () => {
    const flows = buildTransferFlows(
      [leg('alelo', 1500, ''), leg('nubank', 1255, '[TRANSFERENCIA|id:1|de:alelo]')],
      [leg('alelo', 1255, '[TRANSFERENCIA|id:1|para:nubank]')],
    );
    const alelo = flows.get(flowKey('alelo', '2026-07'));
    expect(1500 + netTransfer(alelo)).toBe(245);
    expect(alelo?.to.get('nubank')).toBe(1255);
    expect(netTransfer(flows.get(flowKey('nubank', '2026-07')))).toBe(1255);
  });

  it('ignora investimento, pendente e gasto comum', () => {
    const flows = buildTransferFlows([], [
      leg('a', 10, '[INVESTIMENTO]'), leg('a', 20, 'mercado'),
      leg('a', 30, '[TRANSFERENCIA|id:2|para:b]', 'pendente'),
    ]);
    expect(flows.size).toBe(0);
  });
});
