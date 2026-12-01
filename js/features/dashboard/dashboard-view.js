import { calcularResumoMes, calcularVisaoAnual } from './dashboard-domain.js';
import { calcularAvisosDoDia } from './avisos-domain.js';
import { renderAvisosPanel } from './avisos-panel.js';
import { avaliarOrcamentoMes } from '../orcamento/orcamento-domain.js';
import { escapeHtml, formatBRL, formatBRLShort, formatDataBR, formatMesLabel, shiftMes, todayISO } from '../../shared/format.js';

function renderAnualChart(meses) {
  const maxVal = Math.max(1, ...meses.flatMap((m) => [m.entradas, m.saidas]));
  const w = 640;
  const h = 195;
  const colW = w / 12;
  const labels = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;" role="img" aria-label="Consolidado anual entradas e saídas">
      ${meses.map((m, i) => {
        const x = i * colW + 10;
        const hIn = (m.entradas / maxVal) * 140;
        const hOut = (m.saidas / maxVal) * 140;
        return `
          <rect x="${x}" y="${158 - hIn}" width="14" height="${hIn}" rx="3" fill="var(--in)"><title>${labels[i]} Entradas: ${formatBRL(m.entradas)}</title></rect>
          <rect x="${x + 17}" y="${158 - hOut}" width="14" height="${hOut}" rx="3" fill="var(--out)"><title>${labels[i]} Saídas: ${formatBRL(m.saidas)}</title></rect>
          <text x="${x + 15}" y="180" text-anchor="middle" font-size="12" fill="var(--muted)">${labels[i]}</text>
        `;
      }).join('')}
    </svg>
  `;
}

const CHEVRON_SVG = `<svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;

export async function renderDashboardView(root, ctx) {
  const { data, mes, navigate, render, showToast, onAuthExpired } = ctx;
  const snap = await data.getAllSnapshot();
  const modo = ctx.state.dashModo || 'mensal';
  const aberto = ctx.state.dashExpandido || null;

  const resumo = calcularResumoMes(mes, {
    lancamentos: snap.Lancamentos,
    recorrentes: snap.Recorrentes,
    cartoes: snap.Cartoes,
    porcentagens: snap.config.porcentagens,
  });
  const orcamentoAlertas = avaliarOrcamentoMes(mes, { lancamentos: snap.Lancamentos, tetos: snap.Orcamento })
    .filter((a) => a.alerta !== 'ok');

  const hoje = todayISO();
  const avisosData = calcularAvisosDoDia({
    hojeISO: hoje,
    lancamentos: snap.Lancamentos,
    avisos: snap.Avisos,
    conquistas: snap.Conquistas,
  });

  const cartaoById = new Map(snap.Cartoes.map((c) => [c.id, c]));
  const anoAtual = Number(mes.slice(0, 4));
  const anual = modo === 'anual' ? calcularVisaoAnual(anoAtual, { lancamentos: snap.Lancamentos, recorrentes: snap.Recorrentes }) : [];
  const proxMesLabel = formatMesLabel(shiftMes(mes, 1), true);
  const pctRealizado = resumo.saidasTotal > 0 ? Math.min(100, (resumo.saidasRealizadas / resumo.saidasTotal) * 100) : 0;

  const formaNome = (item) => {
    if (item.forma_pagamento === 'cartao' && item.cartao_id) {
      return cartaoById.get(item.cartao_id)?.nome || 'Cartão';
    }
    return 'Pix e dinheiro';
  };

  const renderPrevList = (items, metaFn, emptyMsg) => {
    if (!items || items.length === 0) return `<div class="expand-det"><span class="muted">${escapeHtml(emptyMsg)}</span></div>`;
    return `
      <div class="expand-det">
        ${items.map((x) => `
          <div class="expand-det-row">
            <span class="num muted" style="min-width:44px;">${formatDataBR(x.data)}</span>
            <span style="flex:1;min-width:0;">${escapeHtml(x.descricao || x.categoria)} <span class="muted">· ${escapeHtml(metaFn(x))}</span></span>
            <strong class="num">${formatBRLShort(x.valor)}</strong>
          </div>
        `).join('')}
      </div>
    `;
  };

  const maxForma = Math.max(1, ...resumo.porFormaPagamento.map((f) => f.total));

  root.innerHTML = `
    <div id="dash-avisos-root"></div>

    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
      <div class="mobile-subnav">
        <button type="button" class="chip" data-go="graficos">Gráficos</button>
        <button type="button" class="chip" data-go="recorrentes">Recorrentes</button>
        <button type="button" class="chip" data-go="orcamento">Orçamento</button>
        <button type="button" class="chip" data-go="patrimonio">Patrimônio</button>
      </div>
      <div class="seg" style="max-width:260px;margin-left:auto;">
        <button type="button" class="seg-btn ${modo === 'mensal' ? 'active' : ''}" data-modo="mensal" data-tooltip="Resumo detalhado do mês selecionado">Mensal</button>
        <button type="button" class="seg-btn ${modo === 'anual' ? 'active' : ''}" data-modo="anual" data-tooltip="Consolidado mês a mês dos 12 meses de ${anoAtual}">Anual ${anoAtual}</button>
      </div>
    </div>

    ${modo === 'anual' ? `
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Consolidado anual — ${anoAtual}</h2>
          <span class="muted">Azul: entradas · Laranja: saídas (inclui projeção de recorrentes)</span>
        </div>
        ${renderAnualChart(anual)}
        <div class="scroll-x" style="margin-top:16px;">
          <div style="min-width:420px;">
            <div class="table-head table-anual-head">
              <span>Mês</span>
              <span class="col-right" data-tooltip="Total de entradas (realizadas + previstas)">Entradas</span>
              <span class="col-right" data-tooltip="Total de saídas (realizadas + previstas + recorrentes)">Saídas</span>
              <span class="col-right" data-tooltip="Diferença entre entradas e saídas no mês">Saldo</span>
            </div>
            <div class="list">
              ${anual.map((m) => `
                <div class="table-anual-row">
                  <strong>${escapeHtml(formatMesLabel(m.mes))}</strong>
                  <span class="num col-right val-in">+ ${formatBRLShort(m.entradas)}</span>
                  <span class="num col-right val-out">− ${formatBRLShort(m.saidas)}</span>
                  <strong class="num col-right ${m.saldo < 0 ? 'val-warn' : ''}">${formatBRLShort(m.saldo)}</strong>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </section>
    ` : `
      ${orcamentoAlertas.length > 0 ? `
        <div class="card" style="border-color:color-mix(in srgb, var(--warn) 45%, var(--line));display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div>
            <strong class="val-warn">Alerta de orçamento</strong>
            <div class="muted">${orcamentoAlertas.map((a) => `${escapeHtml(a.nome)} (${a.percentual.toFixed(0)}%)`).join(' · ')}</div>
          </div>
          <button type="button" class="btn btn-sm" data-go="orcamento" data-tooltip="Abrir tela de tetos mensais">Ver tetos</button>
        </div>
      ` : ''}

      <section class="grid-kpi">
        <div class="card">
          <div class="kpi-label">
            Entradas ${resumo.entradasPrevistas > 0 ? '(c/ prev.)' : ''}
            <button type="button" class="info-hint" aria-label="Sobre entradas" data-tooltip="Soma das entradas realizadas e previstas do mês. Serve de base para os alvos % dos grupos.">?</button>
          </div>
          <div class="kpi-val val-in">${formatBRLShort(resumo.entradasBase)}</div>
          <div class="muted num">Realizado: ${formatBRLShort(resumo.entradasRealizadas)}</div>
        </div>
        <div class="card">
          <div class="kpi-label">
            Saídas realizadas
            <button type="button" class="info-hint" aria-label="Sobre saídas" data-tooltip="Saídas já efetivadas no mês e valor adicional ainda previsto.">?</button>
          </div>
          <div class="kpi-val val-out">${formatBRLShort(resumo.saidasRealizadas)}</div>
          <div class="muted num">${resumo.saidasPrevistas > 0 ? `+ ${formatBRLShort(resumo.saidasPrevistas)} previstos` : 'Sem saídas previstas'}</div>
        </div>
        <div class="card">
          <div class="kpi-label">
            Saldo do mês
            <button type="button" class="info-hint" aria-label="Sobre saldo do mês" data-tooltip="Entradas do mês menos todas as saídas (já descontando os lançamentos previstos).">?</button>
          </div>
          <div class="kpi-val ${resumo.saldoProjetado >= 0 ? 'val-accent' : 'val-warn'}">${formatBRLShort(resumo.saldoProjetado)}</div>
          <div class="muted">${resumo.saidasPrevistas > 0 ? 'Já descontando os previstos' : `Realizado: ${formatBRLShort(resumo.saldoRealizado)}`}</div>
        </div>
        <div class="card">
          <div class="kpi-label">
            Realizado × previsto
            <button type="button" class="info-hint" aria-label="Sobre realizado versus previsto" data-tooltip="Quanto das saídas totais previstas para o mês já foi efetivado.">?</button>
          </div>
          <div class="num" style="font-weight:700;font-size:16px;">${formatBRLShort(resumo.saidasRealizadas)} <span class="muted" style="font-weight:400;">de ${formatBRLShort(resumo.saidasTotal)}</span></div>
          <div class="bar-track" style="margin-top:10px;height:8px;">
            <div class="bar-fill" style="width:${pctRealizado.toFixed(1)}%;background:var(--accent);"></div>
          </div>
        </div>
      </section>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Gastos por grupo × alvo</h2>
            <button type="button" class="btn btn-sm" data-go="graficos">Ver todos os gráficos</button>
          </div>
          <div class="chart-legend">
            <span><i class="swl" style="background:var(--muted);"></i>Realizado</span>
            <span><i class="swl bar-prev" style="--c:var(--muted);"></i>Previsto</span>
            <span><i class="legend-mark"></i>Alvo do grupo</span>
            <span class="muted">· Clique para ver previstos</span>
          </div>
          <div class="list">
            ${resumo.porGrupo.map((g, i) => {
              const key = `g-${i}`;
              const isOpen = aberto === key;
              const escala = Math.max(g.alvo * 1.25, g.total, 1);
              const wReal = Math.min(100, (g.realizado / escala) * 100);
              const wPrev = Math.min(100 - wReal, (g.previsto / escala) * 100);
              const wAlvo = g.alvo > 0 ? Math.min(100, (g.alvo / escala) * 100) : 0;
              const pctReal = resumo.entradasBase > 0 ? ((g.realizado / resumo.entradasBase) * 100).toFixed(1).replace('.', ',') : '0,0';
              const avisoTxt = g.alvo > 0 && g.realizado > g.alvo
                ? `Acima do alvo em ${formatBRLShort(g.realizado - g.alvo)}`
                : g.excessoComPrevistos > 0
                  ? `Com os previstos, passa do alvo em ${formatBRLShort(g.excessoComPrevistos)}`
                  : '';
              return `
                <div class="expand-row">
                  <button type="button" class="expand-btn" data-expand="${key}" aria-expanded="${isOpen}">
                    <span class="expand-top">
                      <span class="expand-name">
                        <span class="dot" style="background:${g.cor};"></span>
                        <span>${escapeHtml(g.nome)}</span>
                        <span class="muted" style="font-weight:400;">alvo ${g.porcentagem}% · real ${pctReal}%</span>
                      </span>
                      <span class="expand-vals num">
                        <strong>${formatBRLShort(g.realizado)}</strong>
                        ${g.previsto > 0 ? `<span class="muted">+ ${formatBRLShort(g.previsto)} prev.</span>` : ''}
                        <span class="muted">/ ${formatBRLShort(g.alvo)}</span>
                        ${CHEVRON_SVG}
                      </span>
                    </span>
                    <span class="bar-track bar-flex">
                      ${wReal > 0 ? `<span class="bar-seg" style="width:${wReal.toFixed(1)}%;background:${g.cor};"></span>` : ''}
                      ${wPrev > 0 ? `<span class="bar-seg bar-prev" style="width:${wPrev.toFixed(1)}%;--c:${g.cor};"></span>` : ''}
                      ${g.alvo > 0 ? `<span class="bar-target" style="left:${wAlvo.toFixed(1)}%;"></span>` : ''}
                    </span>
                    ${avisoTxt ? `<span class="val-warn" style="font-size:13px;font-weight:600;">${escapeHtml(avisoTxt)}</span>` : ''}
                  </button>
                  ${isOpen ? renderPrevList(g.itensPrevistos, formaNome, 'Nenhum gasto previsto neste grupo.') : ''}
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <div style="display:flex;flex-direction:column;gap:16px;">
          <section class="card">
            <div class="card-header">
              <h2 class="card-title">Por forma de pagamento</h2>
              <span class="muted" data-tooltip="Compras no cartão são contabilizadas sempre pela data da compra, não da fatura">Data da compra</span>
            </div>
            <div class="chart-legend">
              <span><i class="swl" style="background:var(--muted);"></i>Realizado</span>
              <span><i class="swl bar-prev" style="--c:var(--muted);"></i>Previsto</span>
            </div>
            <div class="list">
              ${resumo.porFormaPagamento.map((f, i) => {
                const key = `f-${i}`;
                const isOpen = aberto === key;
                const wReal = Math.min(100, (f.realizado / maxForma) * 100);
                const wPrev = Math.min(100 - wReal, (f.previsto / maxForma) * 100);
                return `
                  <div class="expand-row">
                    <button type="button" class="expand-btn" data-expand="${key}" aria-expanded="${isOpen}">
                      <span class="expand-top">
                        <span class="expand-name">
                          <span class="dot" style="background:${escapeHtml(f.cor)};width:12px;height:12px;"></span>
                          <span>${escapeHtml(f.nome)}</span>
                        </span>
                        <span class="expand-vals num">
                          <strong>${formatBRL(f.realizado)}</strong>
                          ${f.previsto > 0 ? `<span class="muted">+ ${formatBRLShort(f.previsto)} prev.</span>` : ''}
                          ${CHEVRON_SVG}
                        </span>
                      </span>
                      <span class="bar-track bar-flex" style="height:8px;">
                        ${wReal > 0 ? `<span class="bar-seg" style="width:${wReal.toFixed(1)}%;background:${escapeHtml(f.cor)};"></span>` : ''}
                        ${wPrev > 0 ? `<span class="bar-seg bar-prev" style="width:${wPrev.toFixed(1)}%;--c:${escapeHtml(f.cor)};"></span>` : ''}
                      </span>
                    </button>
                    ${isOpen ? renderPrevList(f.itensPrevistos, (x) => x.grupo || x.categoria, 'Nenhum gasto previsto aqui.') : ''}
                  </div>
                `;
              }).join('')}
            </div>
          </section>

          <section class="card">
            <div class="card-header">
              <h2 class="card-title">Compromissos de ${escapeHtml(proxMesLabel)}</h2>
              <button type="button" class="btn btn-sm" data-go="recorrentes" data-tooltip="Gerenciar contas fixas permanentes e parcelamentos">Ver todos</button>
            </div>
            ${resumo.proximasRecorrentes.length === 0 ? `
              <div class="muted">Nenhuma recorrente projetada para o próximo mês.</div>
            ` : `
              <div class="list">
                ${resumo.proximasRecorrentes.slice(0, 5).map((r) => `
                  <div class="row-item">
                    <div class="row-main">
                      <div class="row-title">${escapeHtml(r.descricao)}</div>
                      <div class="row-sub">
                        ${r.labelParcela ? `Parcela ${escapeHtml(r.labelParcela)}` : `Fixo · dia ${r.data.slice(8, 10)}`}
                        ${r.valor_variavel ? '· estimado' : ''}
                      </div>
                    </div>
                    <strong class="num row-amount ${r.tipo === 'entrada' ? 'val-in' : 'val-out'}">
                      ${r.tipo === 'entrada' ? '+' : '−'} ${formatBRLShort(r.valor)}
                    </strong>
                  </div>
                `).join('')}
              </div>
            `}
          </section>
        </div>
      </div>

      <section class="card">
        <div class="card-header">
          <div>
            <div class="muted">Patrimônio total</div>
            <div class="kpi-val num">${formatBRLShort(snap.patrimonio.total)}</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm" data-go="patrimonio">Ver Patrimônio</button>
            <button type="button" class="btn btn-sm" data-go="liberdade">Liberdade financeira</button>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Lançamentos de ${escapeHtml(formatMesLabel(mes))}</h2>
          <button type="button" class="btn btn-sm" data-go="lancamentos" data-tooltip="Abrir extrato completo com filtros e busca">Ver todos (${resumo.lancamentosDoMes.length})</button>
        </div>
        ${resumo.lancamentosDoMes.length === 0 ? `
          <div class="empty-state">
            <strong>Sem lançamentos neste mês ainda</strong>
            <button type="button" class="btn btn-primary" data-go="novo">+ Novo lançamento</button>
          </div>
        ` : `
          <div class="table-list-head">
            <span>Descrição e classificação</span>
            <span>Valor</span>
          </div>
          <div class="list">
            ${resumo.lancamentosDoMes.slice(0, 6).map((l) => {
              const card = l.cartao_id ? cartaoById.get(l.cartao_id) : null;
              return `
                <div class="row-item">
                  <div class="row-main">
                    <div class="row-title">
                      ${escapeHtml(l.descricao || l.categoria || 'Sem descrição')}
                      ${l.parcela ? `<span class="badge">${escapeHtml(l.parcela)}</span>` : ''}
                      ${l.status === 'previsto' ? `<span class="badge badge-warn">Previsto</span>` : ''}
                    </div>
                    <div class="row-sub">
                      <span class="num">${formatDataBR(l.data)}</span>
                      <span>· ${escapeHtml(l.tipo === 'entrada' ? `Entrada · ${l.categoria}` : `${l.grupo} · ${l.categoria}${card ? ` · ${card.nome}` : ' · Pix'}`)}</span>
                    </div>
                  </div>
                  <strong class="num row-amount ${l.tipo === 'entrada' ? 'val-in' : 'val-out'}">
                    ${l.tipo === 'entrada' ? '+' : '−'} ${formatBRL(l.valor)}
                  </strong>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </section>
    `}
  `;

  const renderAvisos = () => {
    renderAvisosPanel(document.getElementById('dash-avisos-root'), {
      avisosData,
      uiState: ctx.state,
      onRefreshUI: renderAvisos,
      onConfirmar: async (id, valorReal) => {
        try {
          await data.confirmarPrevistoInline(id, valorReal, hoje);
          showToast('Lançamento confirmado!');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      },
      onRemarcar: async (id, novaData) => {
        try {
          await data.remarcarLancamento(id, novaData);
          showToast('Lançamento remarcado.');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      },
      onExcluir: async (id) => {
        try {
          await data.deleteLancamento(id);
          showToast('Lançamento excluído.');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      },
      onDispensar: async (payload) => {
        try {
          await data.dispensarAviso(payload);
          showToast('Aviso dispensado.');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      },
      onFecharConquista: async (id) => {
        try {
          await data.marcarConquistaVista?.(id);
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      },
    });
  };
  renderAvisos();

  root.querySelectorAll('[data-go]').forEach((b) =>
    b.addEventListener('click', () => navigate(b.dataset.go))
  );
  root.querySelectorAll('[data-modo]').forEach((b) =>
    b.addEventListener('click', () => {
      ctx.state.dashModo = b.dataset.modo;
      ctx.render();
    })
  );
  root.querySelectorAll('[data-expand]').forEach((b) =>
    b.addEventListener('click', () => {
      ctx.state.dashExpandido = ctx.state.dashExpandido === b.dataset.expand ? null : b.dataset.expand;
      ctx.render();
    })
  );
}
