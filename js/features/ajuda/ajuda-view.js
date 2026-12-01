import { GRUPOS } from '../../core/schema.js';
import { icon } from '../../shared/icons.js';
import { escapeHtml } from '../../shared/format.js';

const GRUPO_RESUMOS = Object.freeze({
  'Custo fixo': 'Essenciais do mês: aluguel, mercado, luz, água, internet, saúde. Ideal: 30% a 35% (OK até 50%).',
  'Liberdade financeira': 'Dinheiro que trabalha para você: reserva de emergência e investimentos. Ótimo: 20% a 25%.',
  Metas: 'Objetivos específicos: viagens, bens materiais ou reserva dedicada. Só use se sobrar margem (máx. 15%).',
  Conforto: 'O que facilita sua rotina sem ser obrigatório: Uber, trocas de móveis/roupas, parcelas. Máx. 15%.',
  Lazer: 'Tudo que é diversão para você: restaurantes, iFood, cafés, jogos, passeios. Faixa: 10% a 20%.',
  Conhecimento: 'Cursos, livros, formações e tudo que aumenta seu valor intelectual, profissional ou pessoal. Recomendado: pelo menos 5%.',
});

export const AJUDA_FAQS = Object.freeze([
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

export function calcularProgressoPrimeirosPassos(snap = {}) {
  const cartoesAtivos = (snap.Cartoes || []).filter((c) => c.ativo !== false);
  const catsCustom = (snap.Categorias || []).filter((c) => c.tipo === 'saida' && c.ativa !== false && !c.obrigatoria);
  const contasAtivas = (snap.Contas || []).filter((c) => c.ativa !== false);
  const recorrentesAtivas = (snap.Recorrentes || []).filter((r) => r.ativa !== false);
  const lancamentosValidos = (snap.Lancamentos || []).filter((l) => l.status !== 'dispensado');
  const metaLib = Number(snap.config?.meta_liberdade) || 0;

  const passos = [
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
      descricao: 'Estabeleça quanto quer ter investido e acompanhe sua Reserva de emergência e rendimentos.',
      feito: metaLib > 0,
      cta: 'Abrir Liberdade',
      route: 'liberdade',
      query: '',
    },
  ];

  const concluidos = passos.filter((p) => p.feito).length;
  const total = passos.length;
  const percentual = total > 0 ? Math.round((concluidos / total) * 100) : 0;

  return { passos, concluidos, total, percentual };
}

const GUIA_TELAS = Object.freeze([
  { id: 'dashboard', icon: 'home', nome: 'Dashboard', desc: 'Resumo do mês, avisos do dia, barras por grupo × alvo, forma de pagamento e visão anual.' },
  { id: 'graficos', icon: 'chart', nome: 'Gráficos', desc: 'Gráficos clicáveis para ver para onde foi o dinheiro, Meta × real, alocação e soma de categorias.' },
  { id: 'lancamentos', icon: 'list', nome: 'Lançamentos', desc: 'Extrato filtrável do mês, confirmação de previstos e a aba de Vários lançamentos em massa.' },
  { id: 'recorrentes', icon: 'repeat', nome: 'Recorrentes', desc: 'Contas fixas permanentes e compras parceladas projetadas nos próximos meses.' },
  { id: 'orcamento', icon: 'target', nome: 'Orçamento', desc: 'Tetos mensais por grupo ou categoria com alerta visual quando estiver perto de estourar.' },
  { id: 'liberdade', icon: 'trend', nome: 'Liberdade financeira', desc: 'Meta de patrimônio investido, Reserva de emergência obrigatória, rendimentos e metas.' },
  { id: 'patrimonio', icon: 'wallet', nome: 'Patrimônio', desc: 'Saldos manuais das suas contas, evolução histórica e conquistas de marcos patrimoniais.' },
  { id: 'config', icon: 'gear', nome: 'Configurações', desc: 'Cartões, porcentagens-alvo, categorias, marcos de patrimônio, backup JSON e instalação.' },
]);

export async function renderAjudaView(root, ctx) {
  const { data, navigate, onInstallApp, pwaInstaller } = ctx;
  const snap = await data.getAllSnapshot();
  const progresso = calcularProgressoPrimeirosPassos(snap);

  const ui = ctx.state.ajudaUI || { openFaq: 'privacidade' };
  ctx.state.ajudaUI = ui;

  function draw() {
    root.innerHTML = `
      <section class="panel">
        <div class="hrow">
          <div>
            <h2>Comece por aqui — Primeiros passos</h2>
            <p class="note">Siga este roteiro rápido de 5 minutos para deixar seu controle financeiro rodando redondo.</p>
          </div>
          <span class="badge ${progresso.concluidos === progresso.total ? 'badge-ok' : ''} num">
            ${progresso.concluidos} de ${progresso.total} concluídos (${progresso.percentual}%)
          </span>
        </div>

        <div class="bar-track" style="height:10px;">
          <div class="bar-fill" style="width:${progresso.percentual}%;background:var(--accent);"></div>
        </div>

        <div class="list">
          ${progresso.passos.map((p) => `
            <div class="row-item" style="align-items:flex-start;flex-wrap:wrap;">
              <div class="row grow" style="align-items:flex-start;gap:12px;">
                <span class="ln" style="${p.feito ? 'background:var(--accent);color:var(--accent-ink);' : ''}">
                  ${p.feito ? icon('check', 14) : p.titulo.slice(0, 1)}
                </span>
                <div class="col" style="gap:2px;min-width:0;">
                  <div class="row-title" style="${p.feito ? 'color:var(--ink-2);' : ''}">
                    ${escapeHtml(p.titulo)}
                    ${p.feito ? `<span class="st ok">${icon('check', 12)}concluído</span>` : ''}
                  </div>
                  <p class="note">${escapeHtml(p.descricao)}</p>
                </div>
              </div>
              <div class="row wrap" style="margin-left:auto;">
                <button type="button" class="btn btn-sm ${p.feito ? '' : 'btn-primary'}" data-ajuda-go="${p.route}" data-ajuda-q="${escapeHtml(p.query)}">
                  ${escapeHtml(p.cta)}
                </button>
                ${p.cta2 ? `
                  <button type="button" class="btn btn-sm" data-ajuda-go="${p.route2}" data-ajuda-q="${escapeHtml(p.query2 || '')}">
                    ${escapeHtml(p.cta2)}
                  </button>
                ` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      </section>

      <section class="panel">
        <div class="hrow">
          <div>
            <h2>Como funciona a divisão dos 6 grupos</h2>
            <p class="note">Toda saída entra em um destes 6 grupos fixos. Você pode ajustar as porcentagens-alvo em Configurações para a sua realidade.</p>
          </div>
          <button type="button" class="btn btn-sm" data-ajuda-go="config" data-ajuda-q="aba=porcentagens">Ajustar porcentagens</button>
        </div>

        <div class="tiles-grid" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr));">
          ${GRUPOS.map((g) => `
            <div class="tile-box" style="background:var(--sunken);border:1px solid var(--line);padding:14px;">
              <div class="row" style="justify-content:space-between;">
                <span class="row" style="gap:8px;font-weight:600;">
                  <span class="dot" style="background:${g.cor};"></span>
                  <span>${escapeHtml(g.nome)}</span>
                </span>
                <span class="badge num">${g.porcentagemInicial}% padrão</span>
              </div>
              <p class="note" style="margin-top:4px;">${escapeHtml(GRUPO_RESUMOS[g.nome] || '')}</p>
            </div>
          `).join('')}
        </div>
      </section>

      <div class="split">
        <section class="panel">
          <div>
            <h2>O que cada tela faz</h2>
            <p class="note">Toque em qualquer item para ir direto para a tela.</p>
          </div>
          <div class="list">
            ${GUIA_TELAS.map((t) => `
              <button type="button" class="chart-click-row" data-ajuda-go="${t.id}" data-ajuda-q="">
                <div class="row" style="align-items:flex-start;gap:12px;">
                  <span class="ln" style="background:var(--accent-soft);color:var(--accent);">${icon(t.icon, 15)}</span>
                  <div class="col grow" style="gap:2px;">
                    <strong>${escapeHtml(t.nome)}</strong>
                    <span class="note">${escapeHtml(t.desc)}</span>
                  </div>
                  <span class="muted" style="align-self:center;">${icon('right', 15)}</span>
                </div>
              </button>
            `).join('')}
          </div>
        </section>

        <section class="panel">
          <div class="hrow">
            <div>
              <h2>Dúvidas frequentes</h2>
              <p class="note">Clique em uma pergunta para ver a resposta.</p>
            </div>
            ${pwaInstaller && !pwaInstaller.isStandalone() ? `
              <button type="button" class="btn btn-sm btn-primary" id="ajuda-install-btn">${icon('download', 15)}Instalar no celular</button>
            ` : ''}
          </div>
          <div class="list">
            ${AJUDA_FAQS.map((f) => {
              const aberto = ui.openFaq === f.id;
              return `
                <div class="expand-row">
                  <button type="button" class="expand-btn" data-faq="${f.id}" aria-expanded="${aberto}">
                    <span class="expand-top" style="flex-wrap:nowrap;align-items:flex-start;gap:12px;">
                      <span class="expand-name" style="flex:1;min-width:0;line-height:1.4;">${escapeHtml(f.pergunta)}</span>
                      <span style="padding-top:2px;flex-shrink:0;">${icon('down', 16, 'chev')}</span>
                    </span>
                  </button>
                  ${aberto ? `
                    <div class="expand-det">
                      <p style="margin:0;line-height:1.5;">${escapeHtml(f.resposta)}</p>
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </section>
      </div>
    `;

    root.querySelectorAll('[data-ajuda-go]').forEach((b) =>
      b.addEventListener('click', () => navigate(b.dataset.ajudaGo, b.dataset.ajudaQ || ''))
    );
    root.querySelectorAll('[data-faq]').forEach((b) =>
      b.addEventListener('click', () => {
        const id = b.dataset.faq;
        ui.openFaq = ui.openFaq === id ? null : id;
        draw();
      })
    );
    document.getElementById('ajuda-install-btn')?.addEventListener('click', () => {
      onInstallApp?.();
    });
  }

  draw();
}
