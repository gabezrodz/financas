import { GRUPOS } from '../../core/schema.js';
import { icon } from '../../shared/icons.js';
import { escapeHtml } from '../../shared/format.js';
import {
  GRUPO_RESUMOS,
  AJUDA_FAQS,
  calcularProgressoPrimeirosPassos,
} from '../../../src/features/ajuda/ajuda-domain.ts';

export { AJUDA_FAQS, calcularProgressoPrimeirosPassos };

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
