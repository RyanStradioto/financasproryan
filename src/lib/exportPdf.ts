/** Exporta o relatório em PDF. A fonte padrão tem acentos, mas não tem emoji. */
import type { Conclusion, Report } from './report';
import { formatCurrency, formatDate } from './format';

/** Mantém letras, números e acentos do português; tira emoji e símbolos que a fonte não desenha. */
export const pdfText = (s: string) => s.normalize('NFC').replace(/[\u2013\u2014\u2212]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '').replace(/[\s\u00A0]+/g, ' ').trim();

export async function buildPdf(r: Report, meta: { period: string; accountName: string; conclusions: Conclusion[]; monthLabel: (m: string) => string }) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF();
  const width = doc.internal.pageSize.getWidth(); const height = doc.internal.pageSize.getHeight();
  const money = (v: number) => pdfText(formatCurrency(v));
  let y = 22;
  doc.setFont('helvetica', 'bold').setFontSize(18).text('Relatório financeiro', 14, y);
  y += 7;
  doc.setFont('helvetica', 'normal').setFontSize(11).setTextColor(100).text(pdfText(`${meta.period}, ${meta.accountName}`), 14, y);
  doc.setTextColor(20);
  y += 10;
  const table = (title: string, head: string[], body: string[][], right: number[]) => {
    if (!body.length) return;
    if (y > height - 50) { doc.addPage(); y = 20; }
    doc.setFont('helvetica', 'bold').setFontSize(12).text(title, 14, y);
    autoTable(doc, {
      startY: y + 3, head: [head], body: body.map((l) => l.map(pdfText)), theme: 'striped', margin: { left: 14, right: 14, bottom: 18 },
      styles: { fontSize: 9, cellPadding: 2 }, headStyles: { fillColor: [20, 110, 80], textColor: 255 },
      columnStyles: Object.fromEntries(right.map((c) => [c, { halign: 'right' as const }])),
      didParseCell: (d) => { if (d.section === 'head' && right.includes(d.column.index)) d.cell.styles.halign = 'right'; },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 11;
  };
  const share = (v: number) => (r.expenses > 0 ? `${((v / r.expenses) * 100).toFixed(1).replace('.', ',')}%` : '-');
  const catName = new Map(r.categories.map((c) => [c.id, c.name]));
  table('Resumo', ['Item', 'Valor'], [['Entrou', money(r.income)], ['Saiu', money(r.expenses)], ['Sobrou', money(r.left)], ...(r.rate !== null ? [['Quanto sobrou do que entrou', `${r.rate.toFixed(1).replace('.', ',')}%`]] : [])], [1]);
  table('O que vale saber', ['Ponto', 'Detalhe'], meta.conclusions.map((c) => [c.title, c.text]), []);
  table('Gastos por categoria', ['Categoria', 'Valor', '% do total'], r.categories.map((c) => [c.name, money(c.value), share(c.value)]), [1, 2]);
  table('Maiores gastos', ['Descrição', 'Categoria', 'Data', 'Valor'], r.top.map((e) => [e.description, catName.get(e.categoryId) ?? 'Sem categoria', formatDate(e.date), money(e.amount)]), [3]);
  table('Por conta', ['Conta', 'Entrou', 'Saiu', 'Transferências', 'Ficou'], r.accounts.map((a) => [a.name, money(a.income), money(a.expense), money(a.transfer), money(a.balance)]), [1, 2, 3, 4]);
  if (r.byMonth.length > 1) table('Mês a mês', ['Mês', 'Entrou', 'Saiu', 'Sobrou'], r.byMonth.map((m) => [meta.monthLabel(m.month), money(m.income), money(m.expenses), money(m.left)]), [1, 2, 3]);
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) doc.setPage(i).setFont('helvetica', 'normal').setFontSize(8).setTextColor(120).text(`FinançasPro, página ${i} de ${pages}`, width / 2, height - 8, { align: 'center' });
  return doc;
}
