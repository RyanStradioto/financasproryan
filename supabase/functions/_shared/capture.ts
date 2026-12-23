/**
 * Lê o texto de uma notificação de banco e diz se é uma compra.
 * Função pura e tolerante: os bancos mudam o texto sem avisar.
 */
export type Captured = {
  bank: string;
  kind: "credit" | "debit" | "pix" | "unknown";
  merchant: string | null;
  amount: number;
  installments: number;
  cardFinal: string | null;
};
export type CaptureResult = { action: "save"; data: Captured } | { action: "ignore"; reason: string };

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function bankOf(app: string): string {
  const a = plain(app);
  if (/nubank|com\.nu\.|\bnu\b/.test(a)) return "Nubank";
  if (/alelo/.test(a)) return "Alelo";
  if (/(^|[^a-z])vr([^a-z]|$)|hanzo\.vrrh|vrbeneficios|vr\.?beneficios/.test(a)) return "VR";
  return app.trim().slice(0, 40) || "Outro";
}

const AMOUNT = /R\$\s?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/gi;
function toNumber(raw: string): number {
  if (raw.includes(",")) return parseFloat(raw.replace(/\./g, "").replace(",", "."));
  // "1.234" é milhar; "45.90" é centavo.
  return /^\d{1,3}(\.\d{3})+$/.test(raw) ? parseFloat(raw.replace(/\./g, "")) : parseFloat(raw);
}

/** Primeiro valor que não seja saldo, limite, cashback etc. */
function findAmount(text: string): number | null {
  for (const m of text.matchAll(AMOUNT)) {
    const before = plain(text.slice(Math.max(0, m.index! - 28), m.index!));
    if (/(saldo|limite|disponivel|restam?|cashback|desconto|fatura)[^.;\n]*$/.test(before)) continue;
    const v = toNumber(m[1]);
    if (v > 0 && v < 1_000_000) return Math.round(v * 100) / 100;
  }
  return null;
}

const STOP = /\s+(?:para o cart[aã]o|com o cart[aã]o|no cart[aã]o|cart[aã]o|com final|final \d|no valor|foi aprovad|aprovad|realizad|em \d{1,2}\s?x|parcelad|[aà]s \d|no dia|dia \d|em \d{1,2}\/\d|saldo|seu saldo|usando|via pix|pelo pix|por pix|com sucesso|no (?:d[eé]bito|cr[eé]dito)|R\$)|[;!\n]|,\s|\.\s|\.$|\s[-–|•]\s/i;

function findMerchant(text: string, pix: boolean): string | null {
  const patterns = pix
    ? [/\b(?:para|a favor de|destinat[aá]rio:?)\s+(.+)/is]
    : [/\b(?:estabelecimento|local|loja)\s*:?\s+(.+)/is, /\bAPROVAD[AO]\s+(?:no (?:d[eé]bito|cr[eé]dito)\s+)?(?:em|no|na)\s+(.+)/is, /R\$\s?[\d.,]*\d\s+(?:foi\s+)?(?:aprovad[ao]\s+)?(?:em|no|na)\s+(?!d[eé]bito|cr[eé]dito|cart[aã]o|\d{1,2}\s?x)(.+)/is, /\b(?:em|no|na)\s+(?!d[eé]bito|cr[eé]dito|cart[aã]o|seu|sua|valor|dia|\d)(.+)/is];
  for (const p of patterns) {
    const m = text.match(p);
    if (!m) continue;
    const name = m[1].split(STOP)[0].replace(/^o estabelecimento\s+/i, "").replace(/["“”*]/g, "").replace(/\s+/g, " ").trim().replace(/[.,;:]+$/, "");
    if (name.length >= 2 && /[a-z]/i.test(name)) return name.slice(0, 80);
  }
  return null;
}

export function parseNotification(app: string, title: string, body: string): CaptureResult {
  const text = `${title}\n${body}`.replace(/\u00a0/g, " ").trim().slice(0, 1000);
  const t = plain(text);
  const ignore = (reason: string): CaptureResult => ({ action: "ignore", reason });

  if (!/r\$/.test(t)) return ignore("sem valor");
  // Códigos e senhas nunca passam daqui.
  if (/\b(codigo|token|senha|autentic|verificacao)\b/.test(t)) return ignore("codigo de seguranca");
  if (/\b(nao (foi )?(aprovad|autorizad|realizad|concluid)|recusad|negad|cancelad|estorn|reembols|falhou|insuficiente)/.test(t)) return ignore("nao concluida");
  if (/\b(voce )?(recebeu|recebid|credito de|deposito|rendeu|rendimento|cashback)\b/.test(t) && !/\bcompra\b/.test(t)) return ignore("entrada de dinheiro");
  if (/\b(fatura|boleto|vencimento)\b/.test(t) && !/\bcompra\b/.test(t)) return ignore("fatura");
  if (/\b(emprestimo|oferta|promocao|aproveite|ganhe|concorra|simule|contrate|aumento de limite|ate r\$|a partir de r\$)/.test(t)) return ignore("propaganda");

  const amount = findAmount(text);
  if (!amount) return ignore("sem valor de compra");

  const pix = /\bpix\b|transferencia (enviada|realizada)|voce (enviou|transferiu)/.test(t);
  const purchase = /\b(compra|pagamento|transacao|gasto|voce (pagou|gastou|usou))\b/.test(t);
  const bank = bankOf(app);
  const parts = text.match(/\b(\d{1,2})\s?x\b|em (\d{1,2}) (?:vezes|parcelas)/i);
  const installments = Math.min(48, Math.max(1, Number(parts?.[1] ?? parts?.[2] ?? 1)));
  const cardFinal = text.match(/final\s*:?\s*(\d{4})/i)?.[1] ?? null;
  const merchant = findMerchant(text, pix && !/\bcompra\b/.test(t));

  if (!pix && !purchase) return { action: "save", data: { bank, kind: "unknown", merchant: null, amount, installments: 1, cardFinal: null } };
  const benefit = bank === "Alelo" || bank === "VR";
  const kind = pix && !/\bcompra\b/.test(t) ? "pix" : benefit || /\bdebito\b/.test(t) ? "debit" : "credit";
  return { action: "save", data: { bank, kind, merchant, amount, installments: kind === "credit" ? installments : 1, cardFinal } };
}
