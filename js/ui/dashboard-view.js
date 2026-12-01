import { calcularResumoMes, calcularVisaoAnual } from '../domain/dashboard.js';
import { avaliarOrcamentoMes } from '../domain/orcamento.js';
import { escapeHtml, formatBRL, formatBRLShort, formatDataBR, formatMesLabel, shiftMes } from './format.js';

function renderAnualChart(meses) {
  const maxVal = Math.max(1, ...meses.flatMap((m) => [m.entradas, m.saidas]));
  const w = 640;
  const h = 190;
  const colW = w / 12;
  const labels = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;" role="img" aria-label="Consolidado anual entradas e saídas">
      ${meses.map((m, i) => {
        const x = i * colW + 10;
        const hIn = (m.entradas / maxVal) * 140;
        const hOut = (m.saidas / maxVal) * 140;
        return `
          <rect x="${x}" y="${155 - hIn}" width="14" height="${hIn}" rx="3" fill="var(--in)"><title>${labels[i]} Entradas: ${formatBRL(m.entradas)}</title></rect>
          <rect x="${x + 17}" y="${155 - hOut}" width="14" height="${hOut}" rx="3" fill="var(--out)"><title>${labels[i]} Saídas: ${formatBRL(m.saidas)}</title></rect>
          <text x="${x + 15}" y="176" text-anchor="middle" font-size="11" fill="var(--muted)">${labels[i]}</text>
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
      <div class="seg" style="max-width:240px;">
        <button type="button" class="seg-btn ${modo === 'mensal' ? 'active' : ''}" data-modo="mensal">Mensal</button>
        <button type="button" class="seg-btn ${modo === 'anual' ? 'active' : ''}" data-modo="anual">Anual ${anoAtual}</button>
      </div>
    </div>

    ${modo === 'anual' ? `
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Consolidado ${anoAtual}</h2>
          <span class="muted">Entradas (azul) × Saídas (laranja)</span>
        </div>
        ${renderAnualChart(anual)}
        <div class="list" style="margin-top:12px;">
          ${anual.map((m) => `
            <div class="row-item">
              <div class="row-main"><strong class="row-title">${escapeHtml(formatMesLabel(m.mes))}</strong></div>
              <div class="row-right num" style="gap:14px;font-size:13px;">
                <span class="val-in">+ ${formatBRLShort(m.entradas)}</span>
                <span class="val-out">− ${formatBRLShort(m.saidas)}</span>
                <strong style="min-width:80px;">${formatBRLShort(m.saldo)}</strong>
              </div>
            </div>
          `).join('')}
        </div>
      </section>
    ` : `
      ${orcamentoAlertas.length > 0 ? `
        <div class="card" style="border-color:color-mix(in srgb, var(--warn) 45%, var(--line));display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div>
            <strong class="val-warn">Alerta de orçamento</strong>
            <div class="muted">${orcamentoAlertas.map((a) => `${escapeHtml(a.nome)} (${a.percentual.toFixed(0)}%)`).join(' · ')}</div>
          </div>
          <button type="button" class="btn btn-sm" data-go="orcamento">Ver tetos</button>
        </div>
      ` : ''}

      <section class="grid-kpi">
        <div class="card">
          <div class="kpi-label">Entradas ${resumo.entradasPrevistas > 0 ? '(base c/ prev.)' : ''}</div>
          <div class="kpi-val val-in">${formatBRLShort(resumo.entradasBase)}</div>
          <div class="muted num">Realizado: ${formatBRLShort(resumo.entradasRealizadas)}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Saídas</div>
          <div class="kpi-val val-out">${formatBRLShort(resumo.saidasTotal)}</div>
          <div class="muted num">Realizado: ${formatBRLShort(resumo.saidasRealizadas)}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Saldo projetado</div>
          <div class="kpi-val ${resumo.saldoProjetado >= 0 ? 'val-accent' : 'val-warn'}">${formatBRLShort(resumo.saldoProjetado)}</div>
          <div class="muted num">Realizado: ${formatBRLShort(resumo.saldoRealizado)}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Patrimônio total</div>
          <div class="kpi-val">${formatBRLShort(snap.patrimonio.total)}</div>
          <button type="button" class="btn btn-sm" data-go="patrimonio" style="margin-top:6px;">Ver contas</button>
        </div>
      </section>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Distribuição por grupo × alvo</h2>
            <span class="muted">Base: ${formatBRLShort(resumo.entradasBase)}</span>
          </div>
          <div class="list">
            ${resumo.porGrupo.map((g) => {
              const escala = Math.max(g.alvo, g.total, 1);
              const wTotal = Math.min(100, (g.total / escala) * 100);
              const wAlvo = g.alvo > 0 ? Math.min(100, (g.alvo / escala) * 100) : 0;
              return `
                <div class="row-item" style="flex-direction:column;align-items:stretch;gap:6px;">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                    <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                      <span class="dot" style="background:${g.cor};"></span>
                      <span class="row-title">${escapeHtml(g.nome)}</span>
                      <span class="muted">${g.porcentagem}%</span>
                    </div>
                    <div class="num" style="font-size:13px;white-space:nowrap;">
                      <strong>${formatBRLShort(g.total)}</strong>
                      <span class="muted">/ ${formatBRLShort(g.alvo)}</span>
                    </div>
                  </div>
                  <div class="bar-track">
                    <div class="bar-fill" style="width:${wTotal.toFixed(1)}%;background:${g.cor};"></div>
                    ${g.alvo > 0 ? `<div class="bar-target" style="left:${wAlvo.toFixed(1)}%;"></div>` : ''}
                  </div>
                  ${g.acimaDoAlvo && g.alvo > 0 ? `<div class="val-warn" style="font-size:12px;">Acima do alvo em ${formatBRLShort(g.diferenca)}</div>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <div style="display:flex;flex-direction:column;gap:16px;">
          <section class="card">
            <div class="card-header">
              <h2 class="card-title">Por cartão e Pix/dinheiro</h2>
              <span class="muted">Data da compra</span>
            </div>
            <div class="list">
              ${resumo.porCartao.map((c) => `
                <div class="row-item">
                  <div class="row-main" style="display:flex;align-items:center;gap:10px;">
                    <span class="dot" style="background:${escapeHtml(c.cor)};width:12px;height:12px;"></span>
                    <span class="row-title">${escapeHtml(c.nome)}</span>
                  </div>
                  <strong class="num">${formatBRL(c.total)}</strong>
                </div>
              `).join('')}
              <div class="row-item">
                <div class="row-main" style="display:flex;align-items:center;gap:10px;">
                  <span class="dot" style="background:var(--accent);width:12px;height:12px;"></span>
                  <span class="row-title">Pix e dinheiro</span>
                </div>
                <strong class="num">${formatBRL(resumo.totalPixDinheiro)}</strong>
              </div>
            </div>
          </section>

          <section class="card">
            <div class="card-header">
              <h2 class="card-title">Compromissos de ${escapeHtml(proxMesLabel)}</h2>
              <button type="button" class="btn btn-sm" data-go="recorrentes">Ver todos</button>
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
                    <strong class="num val-out">${formatBRLShort(r.valor)}</strong>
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
          <button type="button" class="btn btn-sm" data-go="lancamentos">Ver todos (${resumo.lancamentosDoMes.length})</button>
        </div>
        ${resumo.lancamentosDoMes.length === 0 ? `
          <div class="empty-state">
            <strong>Sem lançamentos neste mês ainda</strong>
            <button type="button" class="btn btn-primary" data-go="novo">+ Novo lançamento</button>
          </div>
        ` : `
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
                  <strong class="num ${l.tipo === 'entrada' ? 'val-in' : 'val-out'}">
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
