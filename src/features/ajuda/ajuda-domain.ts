import type { AppState, GrupoNome, ParsedConfig } from '../../core/schema.ts';

export const GRUPO_RESUMOS: Readonly<Record<GrupoNome, string>> = Object.freeze({
  'Custo fixo': 'Essenciais do mês: aluguel, mercado, luz, água, internet, saúde. Ideal: 30% a 35% (OK até 50%).',
  'Liberdade financeira': 'Dinheiro que trabalha para você: reserva de emergência e investimentos. Ótimo: 20% a 25%.',
  Metas: 'Objetivos específicos: viagens, bens materiais ou reserva dedicada. Só use se sobrar margem (máx. 15%).',
  Conforto: 'O que facilita sua rotina sem ser obrigatório: Uber, trocas de móveis/roupas, parcelas. Máx. 15%.',
  Lazer: 'Tudo que é diversão para você: restaurantes, iFood, cafés, jogos, passeios. Faixa: 10% a 20%.',
  Conhecimento: 'Cursos, livros, formações e tudo que aumenta seu valor intelectual, profissional ou pessoal. Recomendado: pelo menos 5%.',
});

export interface AjudaFaqItem {
  id: string;
  pergunta: string;
  resposta: string;
}

export const AJUDA_FAQS: readonly AjudaFaqItem[] = Object.freeze([
  {
    id: 'privacidade',
    pergunta: 'Onde ficam salvos os meus dados? Alguém tem acesso?',
    resposta: 'Tudo fica salvo exclusivamente na sua própria planilha privada ("Financas App - Backend") no seu Google Drive. O aplicativo não tem servidor próprio nem envia seus dados para terceiros.',
  },
  {
    id: 'cartao',
    pergunta: 'Compras no cartão entram pela data da compra ou da fatura?',
    resposta: 'Sempre pela data da compra. Assim seus gráficos e metas mensais refletem exatamente o mês em que o gasto aconteceu — e o parcelamento distribui cada parcela automaticamente pelos meses seguintes.',
  },
  {
    id: 'previsto',
    pergunta: 'Qual é a diferença entre Realizado e Previsto?',
    resposta: 'Realizado é o dinheiro que já saiu ou entrou. Previsto é o que você já sabe que vai acontecer (como contas fixas, parcelas ou receitas agendadas): ele aparece hachurado nas barras e entra nos avisos do Dashboard para você confirmar o valor real no dia.',
  },
  {
    id: 'lote',
    pergunta: 'Como lançar vários clientes ou gastos de uma vez?',
    resposta: 'Abra Lançamentos e toque na aba "Vários lançamentos". Você pode configurar a linha-modelo (campos em verde são copiados para todas as linhas; marca roxa indica edição manual) e tudo fica salvo em rascunho neste aparelho até você salvar ou resetar.',
  },
  {
    id: 'google',
    pergunta: 'Por que o app pede para reconectar com o Google de tempos em tempos?',
    resposta: 'Como o app roda 100% no seu navegador sem servidor intermediário, o Google expira a permissão temporária após cerca de 1 hora por segurança. Basta clicar em "Reconectar Google" no aviso do topo que os dados atualizam automaticamente.',
  },
  {
    id: 'instalar',
    pergunta: 'Posso usar como aplicativo no celular?',
    resposta: 'Sim! Ele é um PWA: no Android você instala direto pelo botão "Instalar app", e no iPhone basta usar Compartilhar → Adicionar à Tela de Início no Safari para abrir em tela cheia.',
  },
]);

export interface PassoPrimeirosPassos {
  id: string;
  titulo: string;
  descricao: string;
  feito: boolean;
  cta: string;
  route: string;
  query: string;
  cta2?: string;
  route2?: string;
  query2?: string;
}

export interface ProgressoPrimeirosPassos {
  passos: PassoPrimeirosPassos[];
  concluidos: number;
  total: number;
  percentual: number;
}

export function calcularProgressoPrimeirosPassos(
  snap: Partial<AppState> & { config?: Partial<ParsedConfig> } = {}
): ProgressoPrimeirosPassos {
  const cartoesAtivos = (snap.Cartoes || []).filter((c) => c.ativo !== false);
  const catsCustom = (snap.Categorias || []).filter((c) => c.tipo === 'saida' && c.ativa !== false && !c.obrigatoria);
  const contasAtivas = (snap.Contas || []).filter((c) => c.ativa !== false);
  const recorrentesAtivas = (snap.Recorrentes || []).filter((r) => r.ativa !== false);
  const lancamentosValidos = (snap.Lancamentos || []).filter((l) => l.status !== 'dispensado');
  const metaLib = Number(snap.config?.meta_liberdade) || 0;

  const passos: PassoPrimeirosPassos[] = [
    {
      id: 'cartoes',
      titulo: '1. Cadastre seus cartões',
      descricao: 'Adicione seus cartões com cor e dia de fechamento para separar gastos no cartão de Pix/dinheiro.',
      feito: cartoesAtivos.length > 0,
      cta: 'Abrir Cartões',
      route: 'config',
      query: 'aba=cartoes',
    },
    {
      id: 'categorias',
      titulo: '2. Crie suas categorias e ajuste suas porcentagens',
      descricao: 'Personalize categorias dentro dos 6 grupos (ex.: Aluguel, Mercado, iFood) e revise suas metas %.',
      feito: catsCustom.length > 0,
      cta: 'Configurar categorias',
      route: 'config',
      query: 'aba=categorias',
    },
    {
      id: 'contas',
      titulo: '3. Cadastre suas contas e saldo inicial',
      descricao: 'Informe suas contas bancárias e corretoras para acompanhar a evolução do seu patrimônio total.',
      feito: contasAtivas.length > 0,
      cta: 'Abrir Patrimônio',
      route: 'patrimonio',
      query: '',
    },
    {
      id: 'recorrentes',
      titulo: '4. Registre contas fixas e parcelas',
      descricao: 'Aluguel, internet, cursos e compras parceladas passam a gerar previstos automaticamente mês a mês.',
      feito: recorrentesAtivas.length > 0,
      cta: 'Abrir Recorrentes',
      route: 'recorrentes',
      query: '',
    },
    {
      id: 'lancamentos',
      titulo: '5. Faça seu primeiro lançamento (ou vários de uma vez)',
      descricao: 'Registre entradas e saídas no botão + Novo ou use a aba Vários lançamentos para lançar em massa.',
      feito: lancamentosValidos.length > 0,
      cta: 'Novo lançamento',
      route: 'novo',
      query: '',
      cta2: 'Vários lançamentos',
      route2: 'lancamentos',
      query2: 'aba=lote',
    },
    {
      id: 'liberdade',
      titulo: '6. Defina sua meta de liberdade financeira',
      descricao: 'Estabeleça quanto quer acumular e a faixa da sua reserva de emergência para acompanhar o progresso.',
      feito: metaLib > 0,
      cta: 'Abrir Liberdade',
      route: 'liberdade',
      query: '',
    },
  ];

  const concluidos = passos.filter((p) => p.feito).length;
  const total = passos.length;
  return {
    passos,
    concluidos,
    total,
    percentual: Math.round((concluidos / total) * 100),
  };
}
