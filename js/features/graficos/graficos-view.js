import { calcularDadosGraficosMes, calcularSomaCategorias } from './graficos-domain.js';
import { formatPctBR, renderDonut } from '../../shared/charts.js';
import { escapeHtml, formatBRLShort, todayISO } from '../../shared/format.js';

export async function renderGraficosView(root, ctx) {
  const { data, mes, showToast, render, onAuthExpired } = ctx;
  const snap = await data.getAllSnapshot();

  const dados = calcularDadosGraficosMes({
    mes,
    hojeISO: todayISO(),
    lancamentos: snap.Lancamentos,
    recorrentes: snap.Recorrentes,
    categorias: snap.Categorias,
    valoresInvestimento: snap.ValoresInvestimento,
    contas: snap.Contas,
    saldos: snap.Saldos,
    config: snap.config,
  });

  const allCatNames = dados.gastosPorCategoria.map((c) => c.nome);
  const ui = ctx.state.grafUI || {
    bucket: 'lib',
    modoPag: 'todos',
    verTodasCats: false,
    selCats: allCatNames.slice(0, 4),
    nomeCombo: '',
  };
  ctx.state.grafUI = ui;

  function draw() {
    const fatiaAtiva = dados.alocacaoInvestimentos.fatias.find((f) => f.id === ui.bucket)
      || dados.alocacaoInvestimentos.fatias[1];
    const maxItemComp = Math.max(1, ...(fatiaAtiva.itens || []).map((i) => i.valor));

    const valByModo = (c) => (ui.modoPag === 'pix' ? c.pix : ui.modoPag === 'cartao' ? c.cartao : c.total);
    const catsOrd = dados.gastosPorCategoria
      .filter((c) => valByModo(c) > 0)
      .sort((a, b) => valByModo(b) - valByModo(a));
    const maxCatVal = catsOrd.length ? valByModo(catsOrd[0]) : 1;
    const totCatVal = catsOrd.reduce((acc, c) => acc + valByModo(c), 0);
    const catsVisiveis = ui.verTodasCats ? catsOrd : catsOrd.slice(0, 8);

    const maxCf = Math.max(1, ...dados.custosFixos.itens.map((c) => c.valor));
    const somaRes = calcularSomaCategorias({
      categoriasSelecionadas: ui.selCats,
      gastosPorCategoria: dados.gastosPorCategoria,
    });
    const somasSalvas = snap.config.somas_salvas || [];

    const renderMetaRealRow = (l, bold = false) => `
      <div class="mr-row" ${bold ? 'style="border-top:1px solid var(--line);padding-top:10px;margin-top:4px;"' : ''}>
        <span style="font-size:13.5px;font-weight:${bold ? 700 : 500};">${escapeHtml(l.nome)}</span>
        <div style="display:flex;flex-direction:column;gap:4px;">
          <div class="mr-bar-line">
            <div class="mr-track"><span style="width:${Math.min(100, (l.metaPct / dados.metaVsReal.escalaMax) * 100).toFixed(1)}%;background:var(--muted);opacity:0.45;"></span></div>
            <span class="mr-val num muted">${l.metaPct}%</span>
          </div>
          <div class="mr-bar-line">
            <div class="mr-track"><span style="width:${Math.min(100, (l.realPct / dados.metaVsReal.escalaMax) * 100).toFixed(1)}%;background:${l.cor};"></span></div>
            <span class="mr-val num ${l.acima ? 'val-warn' : ''}" style="font-weight:700;">${formatPctBR(l.realPct)}</span>
          </div>
        </div>
      </div>
    `;

    root.innerHTML = `
      <div class="card-header" style="margin-bottom:0;">
        <span class="badge ${dados.ehFuturo ? 'badge-warn' : ''}">${escapeHtml(dados.seloPeriodo)}</span>
        <span class="muted">Troque o mês no topo para atualizar o fluxo; a alocação mostra sempre a posição de hoje.</span>
      </div>

      <section class="grid-kpi-5">
        <div class="card"><div class="kpi-label">Entradas</div><div class="kpi-val val-in">${formatBRLShort(dados.kpis.entradas)}</div></div>
        <div class="card"><div class="kpi-label">Saídas</div><div class="kpi-val val-out">${formatBRLShort(dados.kpis.saidas)}</div></div>
        <div class="card"><div class="kpi-label">Investido no mês</div><div class="kpi-val val-accent">${formatBRLShort(dados.kpis.investidoMes)}</div></div>
        <div class="card"><div class="kpi-label">Balanço do mês</div><div class="kpi-val ${dados.kpis.balanco < 0 ? 'val-warn' : ''}">${formatBRLShort(dados.kpis.balanco)}</div></div>
        <div class="card"><div class="kpi-label">Saldo em conta</div><div class="kpi-val">${formatBRLShort(dados.kpis.saldoEmConta)}</div></div>
      </section>

      <div class="grid-2">
        <section class="card">
          <div class="card-header"><h2 class="card-title">Para onde foi o dinheiro</h2></div>
          <div class="donut-wrap">
            ${renderDonut({
              parts: dados.fluxoPorGrupo,
              centerLabel: 'Saídas',
              centerValue: formatBRLShort(dados.kpis.saidas),
              ariaLabel: `Saídas por grupo: ${dados.fluxoPorGrupo.map((g) => `${g.nome} ${formatPctBR(g.pct)}`).join(', ')}`,
            })}
            <div class="donut-legend">
              ${dados.fluxoPorGrupo.map((g) => `
                <div class="donut-leg-row">
                  <span class="dot" style="background:${g.cor};"></span>
                  <span style="flex:1;">${escapeHtml(g.nome)}</span>
                  <strong class="num">${formatBRLShort(g.valor)}</strong>
                  <span class="muted num" style="min-width:48px;text-align:right;">${formatPctBR(g.pct)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Meta × real (% da renda)</h2>
            <div class="chart-legend" style="margin:0;">
              <span><i class="swl" style="background:var(--muted);opacity:0.45;"></i>Meta</span>
              <span><i class="swl" style="background:var(--accent);"></i>Real (cor do grupo)</span>
            </div>
          </div>
          <div>
            ${dados.metaVsReal.linhas.map((l) => renderMetaRealRow(l)).join('')}
            ${renderMetaRealRow(dados.metaVsReal.total, true)}
          </div>
          <div class="muted" style="margin-top:8px;">Valores acima da meta aparecem em destaque. Escala de 0 a ${dados.metaVsReal.escalaMax}%.</div>
        </section>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Alocação dos investimentos</h2>
              <div class="muted">Posição de hoje · clique num item para ver a composição</div>
            </div>
          </div>
          <div class="donut-wrap">
            ${renderDonut({
              parts: dados.alocacaoInvestimentos.fatias,
              centerLabel: 'Investido',
              centerValue: formatBRLShort(dados.alocacaoInvestimentos.total),
              ariaLabel: `Alocação: ${dados.alocacaoInvestimentos.fatias.map((f) => `${f.nome} ${formatPctBR(f.pct)}`).join(', ')}`,
            })}
            <div class="donut-legend" style="gap:8px;">
              ${dados.alocacaoInvestimentos.fatias.map((f) => `
                <button type="button" class="alloc-btn" style="--c:${f.cor};" data-graf-bucket="${f.id}" aria-pressed="${f.id === fatiaAtiva.id}">
                  <span class="dot" style="background:${f.cor};width:12px;height:12px;"></span>
                  <span style="flex:1;display:flex;flex-direction:column;">
                    <strong>${escapeHtml(f.nome)}</strong>
                    <span class="muted num">${formatBRLShort(f.total)}</span>
                  </span>
                  <strong class="num" style="font-size:17px;">${formatPctBR(f.pct)}</strong>
                </button>
              `).join('')}
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Composição</h2>
            <div class="seg" role="group" aria-label="Escolha o grupo">
              ${dados.alocacaoInvestimentos.fatias.map((f) => `
                <button type="button" class="seg-btn ${f.id === fatiaAtiva.id ? 'active' : ''}" data-graf-bucket="${f.id}">${escapeHtml(f.curto)}</button>
              `).join('')}
            </div>
          </div>
          <div style="margin-bottom:12px;">
            <strong>${escapeHtml(fatiaAtiva.nome)}</strong>
            <span class="muted num"> · ${formatBRLShort(fatiaAtiva.total)} · ${formatPctBR(fatiaAtiva.pct)} do investido</span>
          </div>
          ${fatiaAtiva.id === 'res' ? `
            <div class="bar-track" style="height:14px;margin-bottom:8px;">
              <div class="bar-fill" style="width:${fatiaAtiva.reservaInfo.pctIdeal.toFixed(1)}%;background:${fatiaAtiva.cor};"></div>
              <div class="bar-target" style="left:${fatiaAtiva.reservaInfo.posMinPct.toFixed(1)}%;"></div>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:12.5px;" class="muted num">
              <span>R$ 0</span>
              <span>Mínimo ${formatBRLShort(fatiaAtiva.reservaInfo.minimo)}</span>
              <span>Ideal ${formatBRLShort(fatiaAtiva.reservaInfo.ideal)}</span>
            </div>
            <p style="margin:10px 0 0;font-weight:600;" class="${fatiaAtiva.reservaInfo.status === 'abaixo_minimo' ? 'val-warn' : 'val-accent'}">${escapeHtml(fatiaAtiva.reservaInfo.mensagem)}</p>
          ` : fatiaAtiva.itens.length === 0 ? `
            <div class="muted">Nenhum valor registrado neste grupo ainda.</div>
          ` : `
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${fatiaAtiva.itens.map((it) => {
                const pct = fatiaAtiva.total > 0 ? (it.valor / fatiaAtiva.total) * 100 : 0;
                return `
                  <div style="display:flex;flex-direction:column;gap:4px;">
                    <div style="display:flex;justify-content:space-between;gap:8px;font-size:13.5px;">
                      <span>${escapeHtml(it.nome)}</span>
                      <span class="num"><strong>${formatPctBR(pct)}</strong> <span class="muted">· ${formatBRLShort(it.valor)}</span></span>
                    </div>
                    <div class="bar-track" style="height:8px;">
                      <div class="bar-fill" style="width:${Math.min(100, (it.valor / maxItemComp) * 100).toFixed(1)}%;background:${fatiaAtiva.cor};"></div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </section>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Gastos por categoria</h2>
            <div class="seg" role="group" aria-label="Filtrar por forma de pagamento">
              ${[['todos', 'Todos'], ['pix', 'Pix/dinheiro'], ['cartao', 'Cartão']].map(([id, label]) => `
                <button type="button" class="seg-btn ${ui.modoPag === id ? 'active' : ''}" data-graf-modo="${id}">${label}</button>
              `).join('')}
            </div>
          </div>
          <div class="chart-legend" style="justify-content:space-between;">
            <div style="display:flex;gap:12px;">
              <span><i class="swl" style="background:#5F6B76;"></i>Pix e dinheiro</span>
              <span><i class="swl" style="background:#7C5CE0;"></i>Cartão</span>
            </div>
            <span class="num">Total: <strong>${formatBRLShort(totCatVal)}</strong></span>
          </div>
          ${catsVisiveis.length === 0 ? `<div class="muted">Nenhum gasto registrado com este filtro.</div>` : `
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${catsVisiveis.map((c) => {
                const v = valByModo(c);
                const pct = totCatVal > 0 ? (v / totCatVal) * 100 : 0;
                return `
                  <div class="cat-row">
                    <div>
                      <div style="font-weight:600;font-size:13.5px;">${escapeHtml(c.nome)}</div>
                      <div class="muted" style="font-size:11.5px;">${escapeHtml(c.grupo)}</div>
                    </div>
                    <div class="stack-bar" style="height:12px;">
                      ${ui.modoPag !== 'cartao' && c.pix > 0 ? `<span style="width:${((c.pix / maxCatVal) * 100).toFixed(1)}%;background:#5F6B76;"></span>` : ''}
                      ${ui.modoPag !== 'pix' && c.cartao > 0 ? `<span style="width:${((c.cartao / maxCatVal) * 100).toFixed(1)}%;background:#7C5CE0;"></span>` : ''}
                    </div>
                    <div class="col-right num" style="font-size:13.5px;">
                      <strong>${formatBRLShort(v)}</strong>
                      <span class="muted">${formatPctBR(pct)}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `}
          ${catsOrd.length > 8 ? `
            <button type="button" class="btn btn-sm" id="btn-graf-todas-cats" style="margin-top:12px;align-self:flex-start;">
              ${ui.verTodasCats ? 'Mostrar só as 8 maiores' : `Ver todas (${catsOrd.length})`}
            </button>
          ` : ''}
        </section>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Custos fixos detalhados</h2>
            <strong class="num">${formatBRLShort(dados.custosFixos.total)}</strong>
          </div>
          ${dados.custosFixos.itens.length === 0 ? `<div class="muted">Nenhum custo fixo registrado neste mês.</div>` : `
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${dados.custosFixos.itens.map((c) => `
                <div style="display:flex;flex-direction:column;gap:4px;">
                  <div style="display:flex;justify-content:space-between;gap:8px;font-size:13.5px;">
                    <span>${escapeHtml(c.nome)}</span>
                    <span class="num"><strong>${formatBRLShort(c.valor)}</strong> <span class="muted">· ${formatPctBR(c.pct)}</span></span>
                  </div>
                  <div class="bar-track" style="height:8px;">
                    <div class="bar-fill" style="width:${Math.min(100, (c.valor / maxCf) * 100).toFixed(1)}%;background:var(--grupo-custo-fixo);"></div>
                  </div>
                </div>
              `).join('')}
            </div>
          `}
        </section>
      </div>

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Soma de categorias</h2>
            <div class="muted">Combine categorias para ver o total de um tema (ex.: tudo de comida) no Pix e no cartão.</div>
          </div>
        </div>

        ${somasSalvas.length > 0 ? `
          <div class="chips" style="margin-bottom:10px;">
            ${somasSalvas.map((s) => `
              <button type="button" class="chip ring" data-load-combo="${escapeHtml(s.id)}">${escapeHtml(s.nome)} (${s.categorias.length})</button>
              <button type="button" class="btn btn-sm" data-del-combo="${escapeHtml(s.id)}" aria-label="Remover combinação ${escapeHtml(s.nome)}">✕</button>
            `).join('')}
          </div>
        ` : ''}

        <div class="chips" role="group" aria-label="Selecionar categorias para somar" style="margin-bottom:14px;">
          ${allCatNames.length === 0 ? `<span class="muted">Sem categorias com gasto neste mês.</span>` : allCatNames.map((nome) => `
            <button type="button" class="chip ${ui.selCats.includes(nome) ? 'active' : ''}" data-toggle-soma="${escapeHtml(nome)}">${escapeHtml(nome)}</button>
          `).join('')}
        </div>

        <div class="donut-wrap" style="gap:20px;margin-bottom:14px;">
          <div>
            <div class="muted">Total combinado</div>
            <div class="kpi-val num">${formatBRLShort(somaRes.total)}</div>
          </div>
          <div style="flex:1;min-width:220px;display:flex;flex-direction:column;gap:6px;">
            <div class="stack-bar" role="img" aria-label="Pix e dinheiro ${formatPctBR(somaRes.pctPix)}, cartão ${formatPctBR(somaRes.pctCartao)}">
              ${somaRes.pctPix > 0 ? `<span style="width:${somaRes.pctPix.toFixed(1)}%;background:#5F6B76;"></span>` : ''}
              ${somaRes.pctCartao > 0 ? `<span style="width:${somaRes.pctCartao.toFixed(1)}%;background:#7C5CE0;"></span>` : ''}
            </div>
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:13.5px;" class="num">
              <span><strong>Pix e dinheiro</strong> ${formatBRLShort(somaRes.pix)} · ${formatPctBR(somaRes.pctPix)}</span>
              <span><strong>Cartão</strong> ${formatBRLShort(somaRes.cartao)} · ${formatPctBR(somaRes.pctCartao)}</span>
            </div>
          </div>
        </div>

        <form id="form-salvar-soma" style="display:flex;gap:8px;flex-wrap:wrap;padding-top:12px;border-top:1px solid var(--line);">
          <input id="input-nome-soma" type="text" value="${escapeHtml(ui.nomeCombo)}" placeholder="Salvar combinação como (ex.: Comida)" style="flex:1;min-width:180px;">
          <button type="submit" class="btn btn-sm" ${ui.selCats.length === 0 ? 'disabled' : ''}>Salvar combinação</button>
        </form>
      </section>
    `;

    bind();
  }

  function bind() {
    root.querySelectorAll('[data-graf-bucket]').forEach((b) =>
      b.addEventListener('click', () => {
        ui.bucket = b.dataset.grafBucket;
        draw();
      })
    );
    root.querySelectorAll('[data-graf-modo]').forEach((b) =>
      b.addEventListener('click', () => {
        ui.modoPag = b.dataset.grafModo;
        draw();
      })
    );
    document.getElementById('btn-graf-todas-cats')?.addEventListener('click', () => {
      ui.verTodasCats = !ui.verTodasCats;
      draw();
    });
    root.querySelectorAll('[data-toggle-soma]').forEach((b) =>
      b.addEventListener('click', () => {
        const nome = b.dataset.toggleSoma;
        const idx = ui.selCats.indexOf(nome);
        if (idx >= 0) ui.selCats.splice(idx, 1);
        else ui.selCats.push(nome);
        draw();
      })
    );
    root.querySelectorAll('[data-load-combo]').forEach((b) =>
      b.addEventListener('click', () => {
        const combo = (snap.config.somas_salvas || []).find((s) => s.id === b.dataset.loadCombo);
        if (!combo) return;
        ui.selCats = combo.categorias.slice();
        draw();
      })
    );
    root.querySelectorAll('[data-del-combo]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          const next = (snap.config.somas_salvas || []).filter((s) => s.id !== b.dataset.delCombo);
          await data.saveConfig({ somas_salvas: next });
          showToast('Combinação removida.');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );
    document.getElementById('form-salvar-soma')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nome = document.getElementById('input-nome-soma').value.trim();
      if (!nome || ui.selCats.length === 0) return;
      try {
        const current = snap.config.somas_salvas || [];
        const next = [...current.filter((s) => s.nome.toLowerCase() !== nome.toLowerCase()), {
          id: `soma-${Date.now().toString(36)}`,
          nome,
          categorias: ui.selCats.slice(),
        }];
        await data.saveConfig({ somas_salvas: next });
        ui.nomeCombo = '';
        showToast(`Combinação "${nome}" salva!`);
        render();
      } catch (err) {
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
      }
    });
  }

  draw();
}
