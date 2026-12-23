export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

/** 14.4 -> "14,40" */
export function formatNumber(value: number, digits = 2): string {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function formatDate(date: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(date + 'T00:00:00'));
}

export function getMonthYear(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function getMonthLabel(monthStr: string): string {
  const [year, month] = monthStr.split('-');
  const date = new Date(Number(year), Number(month) - 1);
  const label = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function getStatusColor(status: string) {
  switch (status) {
    case 'concluido': return 'bg-success/10 text-success';
    case 'pendente': return 'bg-warning/10 text-warning';
    case 'agendado': return 'bg-info/10 text-info';
    default: return 'bg-muted text-muted-foreground';
  }
}

export function getStatusLabel(status: string) {
  switch (status) {
    case 'concluido': return 'Concluído';
    case 'pendente': return 'Pendente';
    case 'agendado': return 'Agendado';
    default: return status;
  }
}

/**
 * Calculates the credit card bill month (YYYY-MM) for a given purchase date and card closing day.
 * If the purchase day is AFTER the closing day, it falls into the NEXT bill month.
 */
export function calcBillMonth(purchaseDate: string, closingDay: number): string {
  const d = new Date(purchaseDate + 'T00:00:00');
  const month = d.getDate() > closingDay ? d.getMonth() + 1 : d.getMonth();
  const adjusted = new Date(d.getFullYear(), month, 1);
  return `${adjusted.getFullYear()}-${String(adjusted.getMonth() + 1).padStart(2, '0')}`;
}
