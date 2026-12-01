import { calcularResumoMes, calcularVisaoAnual } from './dashboard-domain.js';
import { avaliarOrcamentoMes } from '../orcamento/orcamento-domain.js';
import { escapeHtml, formatBRL, formatBRLShort, formatDataBR, formatMesLabel, shiftMes } from '../../shared/format.js';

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

export async function renderDashboardView(root, ctx) {
  const { data, mes, navigate } = ctx;
  const snap = await data.getAllSnapshot();
  const modo = ctx.state.dashModo || 'mensal';

  const resumo = calcularResumoMes(mes, {
    lancamentos: snap.Lancamentos,
    recorrentes: snap.Recorrentes,
    cartoes: snap.Cartoes,
    porcentagens: snap.config.porcentagens,
  });
  const orcamentoAlertas = avaliarOrcamentoMes(mes, { lancamentos: snap.Lancamentos, tetos: snap.Orcamento })
    .filter((a) => a.alerta !== 'ok');

  const cartaoById = new Map(snap.Cartoes.map((c) => [c.id, c]));
  const anoAtual = Number(mes.slice(0, 4));
  const anual = modo === 'anual' ? calcularVisaoAnual(anoAtual, { lancamentos: snap.Lancamentos, recorrentes: snap.Recorrentes }) : [];
  const proxMesLabel = formatMesLabel(shiftMes(mes, 1), true);

  root.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
      <div class="mobile-subnav">
        <button type="button" class="chip" data-go="recorrentes">Recorrentes</button>
        <button type="button" class="chip" data-go="orcamento">Orçamento</button>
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
            <span class="info-hint" tabindex="0" data-tooltip="Soma das entradas realizadas e previstas do mês. Serve de base para os alvos % dos grupos.">?</span>
          </div>
          <div class="kpi-val val-in">${formatBRLShort(resumo.entradasBase)}</div>
          <div class="muted num">Realizado: ${formatBRLShort(resumo.entradasRealizadas)}</div>
        </div>
        <div class="card">
          <div class="kpi-label">
            Saídas
            <span class="info-hint" tabindex="0" data-tooltip="Total de saídas realizadas, previstas e recorrentes projetadas no mês.">?</span>
          </div>
          <div class="kpi-val val-out">${formatBRLShort(resumo.saidasTotal)}</div>
          <div class="muted num">Realizado: ${formatBRLShort(resumo.saidasRealizadas)}</div>
        </div>
        <div class="card">
          <div class="kpi-label">
            Saldo projetado
            <span class="info-hint" tabindex="0" data-tooltip="Entradas totais menos saídas totais (incluindo lançamentos previstos).">?</span>
          </div>
          <div class="kpi-val ${resumo.saldoProjetado >= 0 ? 'val-accent' : 'val-warn'}">${formatBRLShort(resumo.saldoProjetado)}</div>
          <div class="muted num">Realizado: ${formatBRLShort(resumo.saldoRealizado)}</div>
        </div>
        <div class="card">
          <div class="kpi-label">
            Patrimônio total
            <span class="info-hint" tabindex="0" data-tooltip="Soma do último saldo manual de cada conta ativa.">?</span>
          </div>
          <div class="kpi-val">${formatBRLShort(snap.patrimonio.total)}</div>
          <button type="button" class="btn btn-sm" data-go="patrimonio" style="margin-top:8px;" data-tooltip="Abrir contas, investimentos, histórico e metas">Ver contas</button>
        </div>
      </section>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Distribuição por grupo × alvo</h2>
            <span class="muted" data-tooltip="Base de entradas do mês usada para calcular cada alvo percentual">Base: ${formatBRLShort(resumo.entradasBase)}</span>
          </div>
          <div class="list">
            ${resumo.porGrupo.map((g) => {
              const escala = Math.max(g.alvo, g.total, 1);
              const wTotal = Math.min(100, (g.total / escala) * 100);
              const wAlvo = g.alvo > 0 ? Math.min(100, (g.alvo / escala) * 100) : 0;
              return `
                <div class="row-item" style="flex-direction:column;align-items:stretch;gap:7px;">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                    <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                      <span class="dot" style="background:${g.cor};"></span>
                      <span class="row-title">${escapeHtml(g.nome)}</span>
                      <span class="muted">${g.porcentagem}%</span>
                    </div>
                    <div class="num" style="font-size:15px;white-space:nowrap;">
                      <strong>${formatBRLShort(g.total)}</strong>
                      <span class="muted">/ ${formatBRLShort(g.alvo)}</span>
                    </div>
                  </div>
                  <div class="bar-track" data-tooltip="Realizado: ${formatBRLShort(g.realizado)} · Previsto: ${formatBRLShort(g.previsto)} · Alvo: ${formatBRLShort(g.alvo)}">
                    <div class="bar-fill" style="width:${wTotal.toFixed(1)}%;background:${g.cor};"></div>
                    ${g.alvo > 0 ? `<div class="bar-target" style="left:${wAlvo.toFixed(1)}%;"></div>` : ''}
                  </div>
                  ${g.acimaDoAlvo && g.alvo > 0 ? `<div class="val-warn" style="font-size:13.5px;font-weight:500;">Acima do alvo em ${formatBRLShort(g.diferenca)}</div>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <div style="display:flex;flex-direction:column;gap:18px;">
          <section class="card">
            <div class="card-header">
              <h2 class="card-title">Por cartão e Pix/dinheiro</h2>
              <span class="muted" data-tooltip="Compras no cartão são contabilizadas sempre pela data da compra, não da fatura">Data da compra</span>
            </div>
            <div class="list">
              ${resumo.porCartao.map((c) => `
                <div class="row-item">
                  <div class="row-main" style="display:flex;align-items:center;gap:10px;">
                    <span class="dot" style="background:${escapeHtml(c.cor)};width:12px;height:12px;"></span>
                    <span class="row-title">${escapeHtml(c.nome)}</span>
                  </div>
                  <strong class="num row-amount">${formatBRL(c.total)}</strong>
                </div>
              `).join('')}
              <div class="row-item">
                <div class="row-main" style="display:flex;align-items:center;gap:10px;">
                  <span class="dot" style="background:var(--accent);width:12px;height:12px;"></span>
                  <span class="row-title">Pix e dinheiro</span>
                </div>
                <strong class="num row-amount">${formatBRL(resumo.totalPixDinheiro)}</strong>
              </div>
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
                      ${l.status === 'previsto' ? `<span class="badge badge-warn" data-tooltip="Lançamento ainda não efetivado; confirme em Lançamentos quando pagar/receber">Previsto</span>` : ''}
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

  root.querySelectorAll('[data-go]').forEach((b) =>
    b.addEventListener('click', () => navigate(b.dataset.go))
  );
  root.querySelectorAll('[data-modo]').forEach((b) =>
    b.addEventListener('click', () => { ctx.state.dashModo = b.dataset.modo; ctx.render(); })
  );
}
