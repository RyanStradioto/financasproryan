/** Exporta o relatório em .xlsx, com valores e datas de verdade (dá para somar e filtrar). */
export type ExcelRow = { date: string; type: 'Receita' | 'Despesa'; description: string; category: string; account: string; payment: string; status: string; amount: number };
export type ExcelReport = {
  period: string;
  accountName: string;
  summary: { income: number; expenses: number; balance: number; savingsRate: number };
  rows: ExcelRow[];
  categories: Array<{ name: string; value: number; budget: number }>;
  accounts: Array<{ name: string; income: number; expense: number; transfer: number; balance: number }>;
  months: Array<{ month: string; income: number; expenses: number }>;
};

const MONEY = 'R$ #,##0.00;[Red]-R$ #,##0.00';
const head = (value: string) => ({ value, type: String, fontWeight: 'bold' as const, backgroundColor: '#e6f4ee' });
const text = (value: string) => ({ value: value.slice(0, 32000), type: String });
const money = (value: number, bold = false) => ({ value: Math.round(value * 100) / 100, type: Number, format: MONEY, ...(bold ? { fontWeight: 'bold' as const } : {}) });
const pct = (value: number) => ({ value, type: Number, format: '0.0%' });
const day = (iso: string) => ({ value: new Date(`${iso}T00:00:00Z`), type: Date, format: 'dd/mm/yyyy' });
const bold = (value: string) => ({ value, type: String, fontWeight: 'bold' as const });

export function buildSheets(r: ExcelReport) {
  const spent = r.categories.reduce((s, c) => s + c.value, 0);
  return [
    {
      sheet: 'Resumo',
      columns: [{ width: 26 }, { width: 18 }],
      data: [
        [{ value: 'Relatório FinançasPro', type: String, fontWeight: 'bold' as const, fontSize: 16 }],
        [text('Período'), text(r.period)],
        [text('Conta'), text(r.accountName)],
        [],
        [head('Item'), head('Valor')],
        [text('Receitas'), money(r.summary.income)],
        [text('Despesas'), money(r.summary.expenses)],
        [bold('Sobra'), money(r.summary.balance, true)],
        [text('Taxa de poupança'), pct(r.summary.savingsRate / 100)],
      ],
    },
    {
      sheet: 'Lançamentos',
      stickyRowsCount: 1,
      columns: [{ width: 12 }, { width: 10 }, { width: 42 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 12 }, { width: 16 }],
      data: [
        ['Data', 'Tipo', 'Descrição', 'Categoria', 'Conta', 'Pagamento', 'Status', 'Valor'].map(head),
        ...[...r.rows].sort((a, b) => a.date.localeCompare(b.date)).map((x) => [
          day(x.date), text(x.type), text(x.description), text(x.category), text(x.account), text(x.payment), text(x.status),
          money(x.type === 'Despesa' ? -x.amount : x.amount),
        ]),
      ],
    },
    {
      sheet: 'Categorias',
      stickyRowsCount: 1,
      columns: [{ width: 24 }, { width: 16 }, { width: 12 }, { width: 18 }],
      data: [
        ['Categoria', 'Gasto', '% do total', 'Limite mensal'].map(head),
        ...r.categories.map((c) => [text(c.name), money(c.value), pct(spent > 0 ? c.value / spent : 0), c.budget > 0 ? money(c.budget) : null]),
      ],
    },
    {
      sheet: 'Contas',
      stickyRowsCount: 1,
      columns: [{ width: 24 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 16 }],
      data: [['Conta', 'Entradas', 'Saídas', 'Transferências', 'Resultado'].map(head), ...r.accounts.map((a) => [text(a.name), money(a.income), money(a.expense), money(a.transfer), money(a.balance)])],
    },
    {
      sheet: 'Mês a mês',
      stickyRowsCount: 1,
      columns: [{ width: 12 }, { width: 16 }, { width: 16 }, { width: 16 }],
      data: [['Mês', 'Receitas', 'Despesas', 'Sobra'].map(head), ...r.months.map((m) => [text(m.month), money(m.income), money(m.expenses), money(m.income - m.expenses)])],
    },
  ];
}

export async function downloadExcel(report: ExcelReport, fileName: string) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  await writeExcelFile(buildSheets(report)).toFile(fileName);
}
