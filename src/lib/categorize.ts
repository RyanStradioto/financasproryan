/**
 * Sugestão de categoria sem depender de IA externa.
 *
 * Ordem: 1) o que o usuário ensinou; 2) a mesma descrição no histórico;
 * 3) palavras parecidas no histórico; 4) lista geral de palavras-chave.
 * Quando nada passa do mínimo de confiança, não sugere — errar calado é pior.
 */

export type HistoryItem = { description?: string | null; category_id?: string | null; date?: string | null };
export type CategoryRule = { keyword: string; category_id: string | null; type?: string };
export type CategoryLite = { id: string; name: string; archived?: boolean | null };
export type Suggestion = { categoryId: string; source: 'rule' | 'history' | 'similar' | 'keyword'; reason: string };

const STOP = new Set('a o as os e de da do das dos em no na nos nas com para pra por pro ao um uma pix ted doc compra pagamento pagto pgto parcela parcelas debito credito cartao via ref sao brasil ltda sa me br com'.split(' '));

export const normalize = (v: string) => v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Palavras que identificam o gasto, sem parcela, número solto nem preposição. */
export function tokens(description: string): string[] {
  return normalize(description)
    .replace(/\(?\b\d+\s*\/\s*\d+\b\)?/g, ' ')
    .replace(/\b\d+\s*[ºª°]\s*/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !/^\d+$/.test(t) && !STOP.has(t));
}

/** Assinatura estável: "TENIS BIBI (2/4)" e "Tênis Bibi - Parcela 3/4" são iguais. */
export const signature = (description: string) => tokens(description).join(' ');

const KEYWORDS: Array<[names: string[], words: string[]]> = [
  [['compra'], ['mercado livre', 'mercadolivre', 'amazon', 'shopee', 'aliexpress', 'americanas', 'magalu', 'magazine luiza', 'havan', 'casas bahia', 'presente', 'shein']],
  [['restaurante', 'aliment', 'comida', 'delivery'], ['ifood', 'rappi', 'restaurante', 'lanchonete', 'lanche', 'lanches', 'pizza', 'pizzaria', 'hamburguer', 'burger', 'burguer', 'hot dog', 'pastel', 'salgado', 'sushi', 'churrasco', 'acai', 'sorvete', 'padaria', 'cafe', 'almoco', 'jantar', 'mcdonald', 'mcdonalds', 'macdonald', 'starbucks', 'subway', 'chocolate', 'doceria', 'bar', 'boteco']],
  [['mercado', 'supermercado', 'aliment', 'casa'], ['mercado', 'supermercado', 'atacadao', 'atacado', 'hortifruti', 'sacolao', 'mercearia', 'acougue', 'carrefour', 'assai', 'pao de acucar']],
  [['transporte', 'carro', 'veiculo'], ['uber', '99pop', '99app', 'cabify', 'gasolina', 'combustivel', 'etanol', 'posto', 'autoposto', 'estacionamento', 'pedagio', 'sem parar', 'ipva', 'licenciamento', 'cnh', 'detran', 'borracharia', 'pneu', 'oficina', 'onibus', 'metro', 'shell', 'ipiranga', 'oleo do carro', 'troca de oleo']],
  [['moradia', 'casa'], ['aluguel', 'condominio', 'iptu', 'luz', 'energia', 'enel', 'cpfl', 'cemig', 'copel', 'conta de agua', 'sabesp', 'botijao', 'gas de cozinha', 'internet', 'wifi', 'claro', 'vivo', 'tim', 'encanador', 'eletricista', 'reforma']],
  [['academia', 'esporte'], ['academia', 'gympass', 'totalpass', 'wellhub', 'smart fit', 'smartfit', 'crossfit']],
  [['saude', 'farmacia'], ['farmacia', 'drogaria', 'drogasil', 'droga raia', 'remedio', 'remedios', 'medico', 'consulta', 'exame', 'dentista', 'hospital', 'psicologo', 'terapia', 'unimed']],
  [['educa', 'estudo'], ['escola', 'faculdade', 'universidade', 'curso', 'udemy', 'alura', 'livro', 'livraria', 'apostila', 'duolingo']],
  [['assinatura', 'lazer'], ['netflix', 'spotify', 'disney', 'hbo', 'globoplay', 'youtube', 'prime video', 'deezer', 'icloud', 'google one', 'chatgpt']],
  [['lazer', 'viage'], ['cinema', 'ingresso', 'ingressos', 'show', 'teatro', 'parque', 'viagem', 'hotel', 'airbnb', 'booking', 'passeio', 'steam', 'playstation', 'xbox', 'jogo']],
  [['vestuario', 'roupa', 'compra'], ['roupa', 'roupas', 'camisa', 'calca', 'jaqueta', 'tenis', 'sapato', 'renner', 'riachuelo', 'zara', 'netshoes', 'centauro']],
  [['pet', 'casa'], ['racao', 'petshop', 'pet shop', 'petz', 'cobasi', 'veterinario']],
  [['imposto', 'taxa'], ['darf', 'inss', 'imposto', 'tributo']],
  [['doac'], ['dizimo', 'doacao', 'igreja']],
];

type Model = {
  exact: Map<string, Map<string, { n: number; last: string }>>;
  byToken: Map<string, Map<string, number>>;
  valid: Map<string, string>;
};

/** Monta o modelo uma vez a partir do histórico já categorizado. */
export function buildModel(history: HistoryItem[], categories: CategoryLite[]): Model {
  const valid = new Map(categories.filter((c) => !c.archived).map((c) => [c.id, c.name]));
  const exact: Model['exact'] = new Map();
  const byToken: Model['byToken'] = new Map();
  for (const h of history) {
    if (!h.description || !h.category_id || !valid.has(h.category_id)) continue;
    const ts = tokens(h.description);
    if (ts.length === 0) continue;
    const sig = ts.join(' ');
    const e = exact.get(sig) ?? new Map();
    const cur = e.get(h.category_id) ?? { n: 0, last: '' };
    e.set(h.category_id, { n: cur.n + 1, last: (h.date ?? '') > cur.last ? h.date ?? '' : cur.last });
    exact.set(sig, e);
    for (const t of new Set(ts)) {
      const m = byToken.get(t) ?? new Map();
      m.set(h.category_id, (m.get(h.category_id) ?? 0) + 1);
      byToken.set(t, m);
    }
  }
  return { exact, byToken, valid };
}

const containsPhrase = (haystack: string, phrase: string) => ` ${haystack} `.includes(` ${phrase} `);

export function suggestCategory(description: string, model: Model, rules: CategoryRule[] = []): Suggestion | null {
  const ts = tokens(description);
  if (ts.length === 0) return null;
  const sig = ts.join(' ');
  const make = (categoryId: string, source: Suggestion['source'], reason: string): Suggestion => ({ categoryId, source, reason });

  // 1. Ensinado: a regra mais específica (mais longa) vence.
  const rule = rules
    .filter((r) => r.category_id && model.valid.has(r.category_id) && containsPhrase(sig, signature(r.keyword) || '\0'))
    .sort((a, b) => b.keyword.length - a.keyword.length)[0];
  if (rule) return make(rule.category_id!, 'rule', `você ensinou “${rule.keyword}”`);

  // 2. Mesma descrição: a mais usada; em empate, a mais recente.
  const same = model.exact.get(sig);
  if (same) {
    const [id] = [...same.entries()].sort((a, b) => b[1].n - a[1].n || b[1].last.localeCompare(a[1].last))[0];
    return make(id, 'history', 'igual a um lançamento anterior');
  }

  // 3. Palavras em comum: cada palavra vota conforme o quanto ela é "exclusiva".
  const votes = new Map<string, number>();
  let best = { word: '', weight: 0 };
  for (const t of new Set(ts)) {
    const seen = model.byToken.get(t);
    if (!seen) continue;
    const total = [...seen.values()].reduce((s, n) => s + n, 0);
    for (const [cat, n] of seen) {
      const purity = n / total;
      const weight = purity * purity * Math.log2(1 + n);
      votes.set(cat, (votes.get(cat) ?? 0) + weight);
      if (weight > best.weight) best = { word: t, weight };
    }
  }
  const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1]);
  const [first, second] = ranked;
  const strong = first && first[1] >= 1 && first[1] >= (second?.[1] ?? 0) * 1.6;
  if (strong && first[1] >= 1.5) return make(first[0], 'similar', `parecido com “${best.word}” no seu histórico`);

  // 4. Lista geral, casada com o nome das categorias do usuário.
  const text = normalize(description).replace(/[^a-z0-9]+/g, ' ').trim();
  for (const [names, words] of KEYWORDS) {
    const word = words.find((w) => containsPhrase(text, w));
    if (!word) continue;
    for (const n of names) {
      const cat = [...model.valid].find(([, name]) => normalize(name).includes(n));
      if (cat) return make(cat[0], 'keyword', `“${word}” costuma ser ${cat[1]}`);
    }
  }
  if (strong) return make(first[0], 'similar', `parecido com “${best.word}” no seu histórico`);
  return null;
}
