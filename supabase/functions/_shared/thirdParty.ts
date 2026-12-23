/**
 * Compra feita para outra pessoa (ex.: emprestei o cartão). Fica marcada em `notes`:
 *   - na compra (e no espelho dela em despesas): [TERCEIRO|Nome]
 *   - no dinheiro que a pessoa devolveu (receita): [TERCEIRO|Nome|tx:<id da compra>]
 *
 * Conta na fatura, no limite e no saldo, porque o banco cobra de você.
 * NÃO conta como gasto nem como receita.
 */
type Row = { notes?: string | null };
const RE = /\[TERCEIRO\|([^\]|]*)(?:\|tx:([^\]|]+))?\]\s*/;

export const cleanPersonName = (name: string) => name.replace(/[[\]|]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);

export function parseThirdParty(notes?: string | null): { name: string; txId?: string } | null {
  const m = (notes ?? "").match(RE);
  return m ? { name: m[1].trim() || "Outra pessoa", txId: m[2] } : null;
}
export const isThirdParty = (notes?: string | null) => RE.test(notes ?? "");
export const notThirdParty = <T extends Row>(row: T) => !isThirdParty(row.notes);
export const stripThirdParty = (notes?: string | null) => (notes ?? "").replace(RE, "").trim();

/** Troca (ou tira, com nome vazio) a marca, sem mexer no resto da anotação. */
export function withThirdParty(notes: string | null | undefined, name: string | null, txId?: string): string | null {
  const rest = stripThirdParty(notes);
  const clean = cleanPersonName(name ?? "");
  if (!clean) return rest || null;
  return `[TERCEIRO|${clean}${txId ? `|tx:${txId}` : ""}]${rest ? ` ${rest}` : ""}`;
}
