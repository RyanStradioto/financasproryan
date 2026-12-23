import { describe, expect, it } from 'vitest';
import { bankOf, parseNotification } from '../../supabase/functions/_shared/capture';

const NU = 'com.nu.production';
const save = (app: string, title: string, body: string) => {
  const r = parseNotification(app, title, body);
  if (r.action !== 'save') throw new Error(`ignorou: ${r.reason}`);
  return r.data;
};
const why = (title: string, body: string) => {
  const r = parseNotification(NU, title, body);
  return r.action === 'ignore' ? r.reason : 'SALVOU';
};

describe('notificações de compra', () => {
  it.each([
    [NU, 'Compra no crédito aprovada', 'Compra de R$ 45,90 APROVADA em IFOOD para o cartão com final 1234.', { bank: 'Nubank', kind: 'credit', amount: 45.9, merchant: 'IFOOD', cardFinal: '1234' }],
    [NU, 'Compra aprovada', 'Compra de R$ 1.234,56 APROVADA em MERCADO LIVRE em 3x para o cartão final 1234', { amount: 1234.56, merchant: 'MERCADO LIVRE', installments: 3 }],
    [NU, 'Compra no débito aprovada', 'Compra de R$ 20,00 aprovada no débito em Padaria São João.', { kind: 'debit', merchant: 'Padaria São João' }],
    [NU, 'Transferência enviada', 'Você fez um Pix de R$ 50,00 para Maria da Silva.', { kind: 'pix', merchant: 'Maria da Silva', amount: 50 }],
    ['br.com.alelo.mobile', 'Compra aprovada!', 'Compra aprovada de R$ 32,50 em RESTAURANTE DO ZE. Saldo disponível: R$ 210,00', { bank: 'Alelo', kind: 'debit', amount: 32.5, merchant: 'RESTAURANTE DO ZE' }],
    ['Meu Alelo', 'Transação aprovada', 'Seu saldo é R$ 300,00. Transação de R$ 18,00 no estabelecimento PADOCA REAL', { amount: 18, merchant: 'PADOCA REAL' }],
    ['br.com.vr.vrevoce', 'VR', 'Você usou R$ 27,00 em SUPERMERCADO PAGUE MENOS às 12:31', { bank: 'VR', kind: 'debit', amount: 27, merchant: 'SUPERMERCADO PAGUE MENOS' }],
  ])('%s: %s / %s', (app, title, body, expected) => {
    expect(save(app, title, body)).toMatchObject(expected);
  });

  it('guarda como não reconhecida quando há valor mas o texto é novo', () => {
    expect(save(NU, 'Olá', 'Movimentação de R$ 10,00 na sua conta')).toMatchObject({ kind: 'unknown', amount: 10 });
  });

  it('descarta o que não é compra', () => {
    expect(why('Código', 'Use o código 123456 para a compra de R$ 90,00')).toBe('codigo de seguranca');
    expect(why('Compra não aprovada', 'Compra de R$ 90,00 em LOJA não foi aprovada')).toBe('nao concluida');
    expect(why('Compra recusada', 'R$ 90,00 em LOJA')).toBe('nao concluida');
    expect(why('Estorno', 'Compra de R$ 90,00 em LOJA foi estornada')).toBe('nao concluida');
    expect(why('Pix recebido', 'Você recebeu um Pix de R$ 100,00 de João')).toBe('entrada de dinheiro');
    expect(why('Fatura fechada', 'Sua fatura de R$ 698,58 vence dia 6')).toBe('fatura');
    expect(why('Empréstimo', 'Você tem até R$ 5.000,00 disponíveis')).toBe('propaganda');
    expect(why('Oi', 'Alguém te mandou mensagem')).toBe('sem valor');
  });

  it('reconhece o banco sem confundir', () => {
    expect(bankOf('br.com.vr.app')).toBe('VR');
    expect(bankOf('ws.hanzo.Vrrh')).toBe('VR');
    expect(bankOf('SuperApp VR')).toBe('VR');
    expect(bankOf('Meu Alelo')).toBe('Alelo');
    expect(bankOf('com.avrora.tv')).toBe('com.avrora.tv');
  });
});
