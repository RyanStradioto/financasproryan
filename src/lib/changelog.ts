/**
 * Changelog do app — controla o modal "Novidades" que aparece ao abrir o app
 * depois de uma atualização.
 *
 * COMO ADICIONAR UMA NOVA ATUALIZAÇÃO:
 *   1. Adicione um novo objeto NO TOPO do array CHANGELOG.
 *   2. Use um `id` MAIOR que o anterior (sempre incremental).
 *   3. Pronto — usuários que ainda não viram esse id verão o modal uma vez.
 *
 * O modal nunca trava: qualquer forma de fechar (X, ESC, clique fora, botão)
 * marca o id como visto no localStorage e não reaparece para aquela versão.
 */

export type ChangelogItem = {
  icon: string;   // emoji
  title: string;
  desc: string;
};

export type ChangelogEntry = {
  id: number;       // incremental — o maior é o mais recente
  version: string;  // rótulo amigável (ex: "Junho 2026")
  date: string;     // YYYY-MM-DD
  items: ChangelogItem[];
};

export const CHANGELOG: ChangelogEntry[] = [
  {
    id: 11,
    version: 'Relatório novo',
    date: '2026-12-23',
    items: [
      { icon: '📊', title: 'Relatório e Insights numa tela só', desc: 'O período abre na hora, com o que mudou, os gastos de cada categoria e as conclusões juntas.' },
      { icon: '📄', title: 'PDF corrigido', desc: 'O arquivo agora sai com os nomes, números e acentos certos.' },
    ],
  },
  {
    id: 10,
    version: 'Previsão de saldo',
    date: '2026-12-23',
    items: [
      { icon: '🔮', title: 'Previsão de saldo', desc: 'Veja quanto você deve ter nos próximos três meses e em que dia o saldo fica mais baixo.' },
    ],
  },
  {
    id: 9,
    version: 'Contas fixas e conferência de saldo',
    date: '2026-12-23',
    items: [
      { icon: '🔁', title: 'Contas fixas', desc: 'Cadastre uma vez e o app lança todo mês. Ele já sugere as que achou no seu histórico.' },
      { icon: '⚖️', title: 'Conferir com o banco', desc: 'Em Contas, digite o saldo do banco e acerte a diferença sem contar como gasto.' },
    ],
  },
  {
    id: 8,
    version: 'Compras de outras pessoas',
    date: '2026-12-23',
    items: [
      { icon: '🤝', title: 'Emprestou o cartão?', desc: 'Ao lançar ou editar uma compra, ligue “É de outra pessoa”. Ela continua na fatura, mas sai dos seus gastos.' },
      { icon: '💸', title: 'A receber', desc: 'Veja quem te deve e marque quando a pessoa pagar.' },
    ],
  },
  {
    id: 7,
    version: 'Compras detectadas',
    date: '2026-12-23',
    items: [
      { icon: '📲', title: 'Compras pela notificação do banco', desc: 'No Android, o app detecta a compra e você só confirma. Configure em Detectadas.' },
    ],
  },
  {
    id: 6,
    version: 'Metas e avisos',
    date: '2026-12-23',
    items: [
      { icon: '🎯', title: 'Metas', desc: 'Diga quanto quer juntar e até quando. O app mostra quanto guardar por mês.' },
      { icon: '🔔', title: 'Avisos no celular', desc: 'Fatura vencendo, conta pendente e categoria perto do limite. Ative em Avisos.' },
      { icon: '🧠', title: 'Categorias que aprendem', desc: 'O app sugere pela sua história e lembra quando você corrige.' },
      { icon: '📗', title: 'Relatório em Excel', desc: 'Baixe tudo em planilha, com lançamentos, categorias, contas e mês a mês.' },
    ],
  },
  {
    id: 5,
    version: 'Novo visual',
    date: '2026-12-23',
    items: [
      { icon: '✨', title: 'App redesenhado', desc: 'Visual mais limpo, textos maiores e melhor contraste, no claro e no escuro.' },
      { icon: '📊', title: 'Dashboard em três abas', desc: 'Resumo, Gráficos e Categorias. No celular, muito menos rolagem.' },
      { icon: '📈', title: 'Gráficos novos', desc: 'Compare o gasto do mês com o anterior dia a dia e veja quanto resta em cada categoria.' },
      { icon: '🎯', title: 'Números alinhados', desc: 'Poupança, Insights e saldo das Contas agora usam o mesmo cálculo em todas as telas.' },
    ],
  },
  {
    id: 4,
    version: 'Dezembro 2026',
    date: '2026-12-23',
    items: [
      {
        icon: '🧮',
        title: 'Simule antes de comprar',
        desc: 'Veja quantas horas de trabalho a compra custa e como fica o seu mês. Está na Dashboard, em Despesas e dentro de Nova Despesa.',
      },
      {
        icon: '📅',
        title: 'Dias do mês comprometidos',
        desc: 'A Dashboard mostra quantos dias da sua renda os gastos do mês já consumiram.',
      },
      {
        icon: '🔁',
        title: 'Transferências na conta certa',
        desc: 'Em "Renda × gastos por conta", o dinheiro que você transferiu sai de uma conta e aparece na outra.',
      },
      {
        icon: '💳',
        title: 'Cartões de cara nova',
        desc: 'Seus cartões agora têm as cores do banco e se inclinam quando você passa o mouse.',
      },
    ],
  },
  {
    id: 3,
    version: 'Junho 2026 • Investimentos',
    date: '2026-06-16',
    items: [
      {
        icon: '📡',
        title: 'Cotações ao vivo',
        desc: 'Dólar, Euro, Bitcoin e Ethereum atualizados em tempo real, direto na aba Investimentos.',
      },
      {
        icon: '🧭',
        title: 'Guia de tipos de investimento',
        desc: 'Do Tesouro às criptos: risco, liquidez, potencial e pra quem serve cada um. Comece a entender o mundo dos investimentos.',
      },
      {
        icon: '📊',
        title: 'Simulador mais bonito (e sem bug no celular)',
        desc: 'Os valores não quebram mais a tela no celular, e tem um banner mostrando o poder dos juros compostos.',
      },
    ],
  },
  {
    id: 2,
    version: 'Junho 2026',
    date: '2026-06-04',
    items: [
      {
        icon: '💬',
        title: 'Aba de Feedback & Sugestões',
        desc: 'Mandou um bug ou ideia? Agora você envia direto pelo app, indica em qual página deve entrar e acompanha o status — com a resposta de cada solicitação.',
      },
      {
        icon: '🗓️',
        title: 'Relatórios no seu horário',
        desc: 'Em Configurações → Notificações você escolhe os dias da semana e o horário do resumo semanal, e o dia do mês do relatório mensal.',
      },
      {
        icon: '🏦',
        title: 'Análise por conta',
        desc: 'Escolha de quais contas quer acompanhar e receba um e-mail individual com a análise detalhada de cada conta, além do consolidado.',
      },
    ],
  },
];

/** Maior id do changelog (a versão mais recente). */
export const LATEST_CHANGELOG_ID = CHANGELOG.reduce((max, e) => Math.max(max, e.id), 0);
