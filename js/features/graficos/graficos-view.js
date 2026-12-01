import { calcularDadosGraficosMes, calcularSomaCategorias } from './graficos-domain.js';
import { formatPctBR, renderDonut } from '../../shared/charts.js';
import { icon } from '../../shared/icons.js';
import { escapeHtml, formatBRL, formatBRLShort, formatDataBR, todayISO } from '../../shared/format.js';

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
    selFluxo: null,
    selMetaReal: null,
    selCompItem: null,
    selCat: null,
    selCf: null,
    somaDetAberto: false,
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

    const grupoFluxoSel = ui.selFluxo ? dados.fluxoPorGrupo.find((g) => g.nome === ui.selFluxo) : null;
    const allMrLinhas = [...dados.metaVsReal.linhas, dados.metaVsReal.total];
    const mrSel = ui.selMetaReal ? allMrLinhas.find((l) => l.nome === ui.selMetaReal) : null;

    const renderMetaRealRow = (l, bold = false) => {
      const ativo = ui.selMetaReal === l.nome;
      return `
        <button type="button" class="chart-click-row" data-graf-mr="${escapeHtml(l.nome)}" aria-pressed="${ativo}" ${bold ? 'style="border-top:1px solid var(--line);margin-top:4px;padding-top:10px;border-radius:0;"' : ''}>
          <div class="mr-row" style="padding:0;">
            <span style="font-size:13.5px;font-weight:${bold ? 700 : 500};">${escapeHtml(l.nome)}</span>
            <div style="display:flex;flex-direction:column;gap:4px;">
              <div class="mr-bar-line">
                <div class="mr-track"><span style="width:${Math.min(100, (l.metaPct / dados.metaVsReal.escalaMax) * 100).toFixed(1)}%;background:var(--meta);"></span></div>
                <span class="mr-val num muted">${l.metaPct}%</span>
              </div>
              <div class="mr-bar-line">
                <div class="mr-track"><span style="width:${Math.min(100, (l.realPct / dados.metaVsReal.escalaMax) * 100).toFixed(1)}%;background:${l.cor};"></span></div>
                <span class="mr-val num ${l.acima ? 'val-warn' : ''}" style="font-weight:700;">${formatPctBR(l.realPct)}</span>
              </div>
            </div>
          </div>
        </button>
      `;
    };

    root.innerHTML = `
      <div class="hrow" style="margin-bottom:0;">
        <span class="badge ${dados.ehFuturo ? 'badge-warn' : ''}">${escapeHtml(dados.seloPeriodo)}</span>
        <span class="note">Toque ou clique em qualquer fatia ou barra para inspecionar os valores exatos.</span>
      </div>

      <section class="band">
        <div><span class="k">Entradas</span><b class="val-in">${formatBRLShort(dados.kpis.entradas)}</b></div>
        <div><span class="k">Saídas</span><b>${formatBRLShort(dados.kpis.saidas)}</b></div>
        <div><span class="k">Investido no mês</span><b class="val-accent">${formatBRLShort(dados.kpis.investidoMes)}</b></div>
        <div><span class="k">Balanço do mês</span><b class="${dados.kpis.balanco < 0 ? 'val-warn' : ''}">${formatBRLShort(dados.kpis.balanco)}</b></div>
        <div><span class="k">Saldo em conta</span><b>${formatBRLShort(dados.kpis.saldoEmConta)}</b></div>
      </section>

      <div class="split">
        <section class="panel">
          <div class="hrow">
            <div>
              <h2>Para onde foi o dinheiro</h2>
              <p class="note">Clique numa fatia ou grupo para ver as categorias.</p>
            </div>
            ${grupoFluxoSel ? `<button type="button" class="btn btn-sm btn-ghost" data-graf-fluxo-clear>Ver total</button>` : ''}
          </div>
          <div class="donut-wrap">
            ${renderDonut({
              donutId: 'fluxo',
              selectedKey: grupoFluxoSel?.nome || null,
              parts: dados.fluxoPorGrupo,
              centerLabel: grupoFluxoSel ? grupoFluxoSel.nome : 'Saídas',
              centerValue: formatBRLShort(grupoFluxoSel ? grupoFluxoSel.valor : dados.kpis.saidas),
              centerSub: grupoFluxoSel ? formatPctBR(grupoFluxoSel.pct) : '',
              ariaLabel: `Saídas por grupo: ${dados.fluxoPorGrupo.map((g) => `${g.nome} ${formatPctBR(g.pct)}`).join(', ')}`,
            })}
            <div class="donut-legend" style="gap:4px;">
              ${dados.fluxoPorGrupo.map((g) => `
                <button type="button" class="chart-click-row donut-leg-row" data-graf-fluxo="${escapeHtml(g.nome)}" aria-pressed="${ui.selFluxo === g.nome}">
                  <span class="dot" style="background:${g.cor};"></span>
                  <span style="flex:1;">${escapeHtml(g.nome)}</span>
                  <strong class="num">${formatBRLShort(g.valor)}</strong>
                  <span class="muted num" style="min-width:48px;text-align:right;">${formatPctBR(g.pct)}</span>
                </button>
              `).join('')}
            </div>
          </div>
          ${grupoFluxoSel ? `
            <div class="det">
              <div class="hrow" style="margin:0;">
                <strong>${escapeHtml(grupoFluxoSel.nome)} · ${formatBRL(grupoFluxoSel.valor)} (${formatPctBR(grupoFluxoSel.pct)})</strong>
              </div>
              ${grupoFluxoSel.categorias.length === 0 ? `<span class="muted">Nenhum lançamento neste grupo no mês.</span>` : grupoFluxoSel.categorias.map((c) => `
                <div class="row" style="justify-content:space-between;">
                  <span>${escapeHtml(c.nome)}</span>
                  <span class="num"><strong>${formatBRL(c.valor)}</strong> <span class="muted">(${formatPctBR(c.pctGrupo)})</span></span>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </section>

        <section class="panel">
          <div class="hrow">
            <h2>Meta × real (% da renda)</h2>
            <div class="chart-legend" style="margin:0;">
              <span><i class="swl" style="background:var(--meta);"></i>Meta</span>
              <span><i class="swl" style="background:var(--accent);"></i>Real (cor do grupo)</span>
            </div>
          </div>
          <div>
            ${dados.metaVsReal.linhas.map((l) => renderMetaRealRow(l)).join('')}
            ${renderMetaRealRow(dados.metaVsReal.total, true)}
          </div>
          ${mrSel ? `
            <div class="det">
              <div class="hrow" style="margin:0;">
                <strong>${escapeHtml(mrSel.nome)}</strong>
                <span class="st ${mrSel.acima ? 'bad' : 'ok'}">
                  ${icon(mrSel.acima ? 'alert' : 'check', 13)}
                  ${mrSel.acima ? `passou ${formatBRL(Math.abs(mrSel.diferenca))}` : `folga de ${formatBRL(Math.abs(mrSel.diferenca))}`}
                </span>
              </div>
              <div class="row wrap num" style="justify-content:space-between;">
                <span>Real: <strong>${formatBRL(mrSel.valor)}</strong> (${formatPctBR(mrSel.realPct)})</span>
                <span>Meta: <strong>${formatBRL(mrSel.metaValor)}</strong> (${mrSel.metaPct}%)</span>
              </div>
            </div>
          ` : `<p class="note">Clique em qualquer linha para comparar valores exatos em R$. Escala de 0 a ${dados.metaVsReal.escalaMax}%.</p>`}
        </section>
      </div>

      <div class="split">
        <section class="panel">
          <div class="hrow">
            <div>
              <h2>Alocação dos investimentos</h2>
              <p class="note">Posição de hoje · clique numa fatia ou botão para ver a composição.</p>
            </div>
            <strong class="num" style="font-size:15px;" data-tooltip="Total investido hoje somando Reserva, Liberdade financeira e Metas: ${escapeHtml(formatBRL(dados.alocacaoInvestimentos.total))}">
              Total: ${formatBRLShort(dados.alocacaoInvestimentos.total)}
            </strong>
          </div>
          <div class="donut-wrap">
            ${renderDonut({
              donutId: 'aloc',
              selectedKey: ui.alocShowTotal ? null : fatiaAtiva.id,
              parts: dados.alocacaoInvestimentos.fatias,
              centerLabel: ui.alocShowTotal ? 'Total investido' : fatiaAtiva.curto,
              centerValue: formatBRLShort(ui.alocShowTotal ? dados.alocacaoInvestimentos.total : fatiaAtiva.total),
              centerSub: ui.alocShowTotal ? '100%' : formatPctBR(fatiaAtiva.pct),
              ariaLabel: `Alocação: ${dados.alocacaoInvestimentos.fatias.map((f) => `${f.nome} ${formatPctBR(f.pct)}`).join(', ')}`,
            })}
            <div class="donut-legend" style="gap:8px;">
              ${dados.alocacaoInvestimentos.fatias.map((f) => `
                <button type="button" class="alloc-btn" style="--c:${f.cor};" data-graf-bucket="${f.id}" aria-pressed="${!ui.alocShowTotal && f.id === fatiaAtiva.id}">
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

        <section class="panel">
          <div class="hrow">
            <h2>Composição</h2>
            <div class="seg" role="group" aria-label="Escolha o grupo">
              ${dados.alocacaoInvestimentos.fatias.map((f) => `
                <button type="button" class="seg-btn ${f.id === fatiaAtiva.id ? 'active' : ''}" aria-pressed="${f.id === fatiaAtiva.id}" data-graf-bucket="${f.id}">${escapeHtml(f.curto)}</button>
              `).join('')}
            </div>
          </div>
          <div class="meta-items">
            <strong>${escapeHtml(fatiaAtiva.nome)}</strong>
            <span class="muted num">${formatBRL(fatiaAtiva.total)}</span>
            <span class="muted num">${formatPctBR(fatiaAtiva.pct)} do investido</span>
          </div>
          ${fatiaAtiva.id === 'res' ? `
            <div class="bar-track" style="height:14px;margin-bottom:4px;">
              <div class="bar-fill" style="width:${fatiaAtiva.reservaInfo.pctIdeal.toFixed(1)}%;background:${fatiaAtiva.cor};"></div>
              <div class="bar-target" style="left:${fatiaAtiva.reservaInfo.posMinPct.toFixed(1)}%;"></div>
            </div>
            <div class="row num muted small" style="justify-content:space-between;">
              <span>R$ 0</span>
              <span>Mínimo ${formatBRLShort(fatiaAtiva.reservaInfo.minimo)}</span>
              <span>Ideal ${formatBRLShort(fatiaAtiva.reservaInfo.ideal)}</span>
            </div>
            <p style="margin:6px 0 0;font-weight:600;" class="${fatiaAtiva.reservaInfo.status === 'abaixo_minimo' ? 'val-warn' : 'val-accent'}">${escapeHtml(fatiaAtiva.reservaInfo.mensagem)}</p>
          ` : fatiaAtiva.itens.length === 0 ? `
            <div class="muted">Nenhum valor registrado neste grupo ainda.</div>
          ` : `
            <div class="col" style="gap:6px;">
              ${fatiaAtiva.itens.map((it) => {
                const pct = fatiaAtiva.total > 0 ? (it.valor / fatiaAtiva.total) * 100 : 0;
                const ativo = ui.selCompItem === `${fatiaAtiva.id}:${it.nome}`;
                return `
                  <div>
                    <button type="button" class="chart-click-row" data-graf-comp="${escapeHtml(`${fatiaAtiva.id}:${it.nome}`)}" aria-pressed="${ativo}">
                      <div class="col" style="gap:5px;">
                        <div class="row" style="justify-content:space-between;font-size:13.5px;">
                          <span>${escapeHtml(it.nome)}</span>
                          <span class="num"><strong>${formatPctBR(pct)}</strong> <span class="muted">· ${formatBRLShort(it.valor)}</span></span>
                        </div>
                        <div class="bar-track" style="height:8px;">
                          <div class="bar-fill" style="width:${Math.min(100, (it.valor / maxItemComp) * 100).toFixed(1)}%;background:${fatiaAtiva.cor};"></div>
                        </div>
                      </div>
                    </button>
                    ${ativo ? `
                      <div class="det">
                        <div class="row wrap num" style="justify-content:space-between;">
                          <span>Valor hoje: <strong>${formatBRL(it.valor)}</strong></span>
                          <span>Aportado: <strong>${formatBRL(it.aportado)}</strong></span>
                          <span>Rendimento: <strong class="${it.rendimento < 0 ? 'val-warn' : 'val-in'}">${it.rendimento >= 0 ? '+' : '−'} ${formatBRL(Math.abs(it.rendimento))}${it.rendimentoPct !== null ? ` (${formatPctBR(it.rendimentoPct)})` : ''}</strong></span>
                        </div>
                      </div>
                    ` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </section>
      </div>

      <div class="split">
        <section class="panel">
          <div class="hrow">
            <h2>Gastos por categoria</h2>
            <div class="seg" role="group" aria-label="Filtrar por forma de pagamento">
              ${[['todos', 'Todos'], ['pix', 'Pix/dinheiro'], ['cartao', 'Cartão']].map(([id, label]) => `
                <button type="button" class="seg-btn ${ui.modoPag === id ? 'active' : ''}" aria-pressed="${ui.modoPag === id}" data-graf-modo="${id}">${label}</button>
              `).join('')}
            </div>
          </div>
          <div class="chart-legend" style="justify-content:space-between;margin:0;">
            <div class="row wrap" style="gap:16px;">
              <span><i class="swl" style="background:var(--pix);"></i>Pix e dinheiro</span>
              <span><i class="swl" style="background:var(--card);"></i>Cartão</span>
            </div>
            <span class="num">Total: <strong>${formatBRLShort(totCatVal)}</strong></span>
          </div>
          ${catsVisiveis.length === 0 ? `<div class="muted">Nenhum gasto registrado com este filtro.</div>` : `
            <div class="col" style="gap:4px;">
              ${catsVisiveis.map((c) => {
                const v = valByModo(c);
                const pct = totCatVal > 0 ? (v / totCatVal) * 100 : 0;
                const ativo = ui.selCat === c.nome;
                return `
                  <div>
                    <button type="button" class="chart-click-row" data-graf-cat="${escapeHtml(c.nome)}" aria-pressed="${ativo}">
                      <div class="cat-row">
                        <div>
                          <div style="font-weight:600;font-size:13.5px;">${escapeHtml(c.nome)}</div>
                          <div class="muted" style="font-size:11.5px;">${escapeHtml(c.grupo)}</div>
                        </div>
                        <div class="stack" style="height:12px;">
                          ${ui.modoPag !== 'cartao' && c.pix > 0 ? `<span style="width:${((c.pix / maxCatVal) * 100).toFixed(1)}%;background:var(--pix);"></span>` : ''}
                          ${ui.modoPag !== 'pix' && c.cartao > 0 ? `<span style="width:${((c.cartao / maxCatVal) * 100).toFixed(1)}%;background:var(--card);"></span>` : ''}
                        </div>
                        <div class="col-right num" style="font-size:13.5px;">
                          <strong>${formatBRLShort(v)}</strong>
                          <span class="muted">${formatPctBR(pct)}</span>
                        </div>
                      </div>
                    </button>
                    ${ativo ? `
                      <div class="det">
                        <div class="row wrap num" style="justify-content:space-between;">
                          <span>Pix/dinheiro: <strong>${formatBRL(c.pix)}</strong></span>
                          <span>Cartão: <strong>${formatBRL(c.cartao)}</strong></span>
                          <span>Total: <strong>${formatBRL(c.total)}</strong> (${formatPctBR(pct)})</span>
                        </div>
                        ${(c.itens || []).slice(0, 6).map((it) => `
                          <div class="row small" style="justify-content:space-between;border-top:1px solid var(--line);padding-top:4px;">
                            <span class="muted num">${formatDataBR(it.data)} · ${escapeHtml(it.descricao)}</span>
                            <strong class="num">${formatBRL(it.valor)}</strong>
                          </div>
                        `).join('')}
                      </div>
                    ` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          `}
          ${catsOrd.length > 8 ? `
            <button type="button" class="btn btn-sm" id="btn-graf-todas-cats" style="align-self:flex-start;">
              ${ui.verTodasCats ? 'Mostrar só as 8 maiores' : `Ver todas (${catsOrd.length})`}
            </button>
          ` : ''}
        </section>

        <section class="panel">
          <div class="hrow">
            <h2>Custos fixos detalhados</h2>
            <strong class="num">${formatBRLShort(dados.custosFixos.total)}</strong>
          </div>
          ${dados.custosFixos.itens.length === 0 ? `<div class="muted">Nenhum custo fixo registrado neste mês.</div>` : `
            <div class="col" style="gap:4px;">
              ${dados.custosFixos.itens.map((c) => {
                const ativo = ui.selCf === c.nome;
                return `
                  <div>
                    <button type="button" class="chart-click-row" data-graf-cf="${escapeHtml(c.nome)}" aria-pressed="${ativo}">
                      <div class="col" style="gap:5px;">
                        <div class="row" style="justify-content:space-between;font-size:13.5px;">
                          <span>${escapeHtml(c.nome)}</span>
                          <span class="num"><strong>${formatBRLShort(c.valor)}</strong> <span class="muted">· ${formatPctBR(c.pct)}</span></span>
                        </div>
                        <div class="bar-track" style="height:8px;">
                          <div class="bar-fill" style="width:${Math.min(100, (c.valor / maxCf) * 100).toFixed(1)}%;background:var(--s-blue);"></div>
                        </div>
                      </div>
                    </button>
                    ${ativo ? `
                      <div class="det">
                        <div class="row wrap num" style="justify-content:space-between;">
                          <span>Valor exato: <strong>${formatBRL(c.valor)}</strong></span>
                          <span>Dos custos fixos: <strong>${formatPctBR(c.pct)}</strong></span>
                          <span>Da renda: <strong>${formatPctBR(c.pctRenda)}</strong></span>
                        </div>
                        ${(c.itens || []).slice(0, 6).map((it) => `
                          <div class="row small" style="justify-content:space-between;border-top:1px solid var(--line);padding-top:4px;">
                            <span class="muted num">${formatDataBR(it.data)} · ${escapeHtml(it.descricao)}</span>
                            <strong class="num">${formatBRL(it.valor)}</strong>
                          </div>
                        `).join('')}
                      </div>
                    ` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </section>
      </div>

      <section class="panel">
        <div>
          <h2>Soma de categorias</h2>
          <p class="note">Combine categorias para ver o total de um tema (ex.: tudo de comida) no Pix e no cartão. Clique na barra para ver item a item.</p>
        </div>

        ${somasSalvas.length > 0 ? `
          <div class="chips">
            ${somasSalvas.map((s) => `
              <button type="button" class="chip ring" data-load-combo="${escapeHtml(s.id)}">${escapeHtml(s.nome)} (${s.categorias.length})</button>
              <button type="button" class="btn btn-sm btn-icon btn-ghost" data-del-combo="${escapeHtml(s.id)}" aria-label="Remover combinação ${escapeHtml(s.nome)}">${icon('x', 14)}</button>
            `).join('')}
          </div>
        ` : ''}

        <div class="chips" role="group" aria-label="Selecionar categorias para somar">
          ${allCatNames.length === 0 ? `<span class="muted">Sem categorias com gasto neste mês.</span>` : allCatNames.map((nome) => `
            <button type="button" class="chip ${ui.selCats.includes(nome) ? 'active' : ''}" aria-pressed="${ui.selCats.includes(nome)}" data-toggle-soma="${escapeHtml(nome)}">${escapeHtml(nome)}</button>
          `).join('')}
        </div>

        <button type="button" class="chart-click-row" data-graf-soma-det aria-pressed="${ui.somaDetAberto}">
          <div class="donut-wrap" style="gap:20px;">
            <div>
              <div class="muted">Total combinado</div>
              <div class="big-num" style="font-size:28px;">${formatBRL(somaRes.total)}</div>
            </div>
            <div style="flex:1;min-width:220px;display:flex;flex-direction:column;gap:6px;">
              <div class="stack" style="height:16px;" role="img" aria-label="Pix e dinheiro ${formatPctBR(somaRes.pctPix)}, cartão ${formatPctBR(somaRes.pctCartao)}">
                ${somaRes.pctPix > 0 ? `<span style="width:${somaRes.pctPix.toFixed(1)}%;background:var(--pix);"></span>` : ''}
                ${somaRes.pctCartao > 0 ? `<span style="width:${somaRes.pctCartao.toFixed(1)}%;background:var(--card);"></span>` : ''}
              </div>
              <div class="row wrap num small" style="justify-content:space-between;">
                <span><strong>Pix e dinheiro</strong> ${formatBRL(somaRes.pix)} · ${formatPctBR(somaRes.pctPix)}</span>
                <span><strong>Cartão</strong> ${formatBRL(somaRes.cartao)} · ${formatPctBR(somaRes.pctCartao)}</span>
              </div>
            </div>
          </div>
        </button>

        ${ui.somaDetAberto && somaRes.detalhes.length > 0 ? `
          <div class="det">
            ${somaRes.detalhes.map((d) => `
              <div class="row wrap num" style="justify-content:space-between;">
                <span><strong>${escapeHtml(d.nome)}</strong> <span class="muted small">(${escapeHtml(d.grupo)})</span></span>
                <span class="meta-items num"><span>Pix ${formatBRL(d.pix)}</span><span>Cartão ${formatBRL(d.cartao)}</span><strong>${formatBRL(d.total)}</strong></span>
              </div>
            `).join('')}
          </div>
        ` : ''}

        <form id="form-salvar-soma" style="display:flex;gap:8px;flex-wrap:wrap;padding-top:12px;border-top:1px solid var(--line);">
          <input id="input-nome-soma" type="text" value="${escapeHtml(ui.nomeCombo)}" placeholder="Salvar combinação como (ex.: Comida)" style="flex:1;min-width:180px;">
          <button type="submit" class="btn btn-sm" ${ui.selCats.length === 0 ? 'disabled' : ''}>Salvar combinação</button>
        </form>
      </section>
    `;

    bind();
  }

  function bind() {
    const focusAfterDraw = (selector) => {
      draw();
      if (selector) root.querySelector(selector)?.focus({ preventScroll: true });
    };

    const toggleDonutSlice = (donutId, key, restoreFocus = false) => {
      const sel = restoreFocus
        ? `[data-donut-id="${CSS.escape(donutId)}"][data-donut-slice="${CSS.escape(key)}"]`
        : null;
      if (donutId === 'fluxo') {
        ui.selFluxo = ui.selFluxo === key ? null : key;
        focusAfterDraw(sel);
      } else if (donutId === 'aloc') {
        if (!ui.alocShowTotal && ui.bucket === key) {
          ui.alocShowTotal = true;
        } else {
          ui.alocShowTotal = false;
          ui.bucket = key;
        }
        ui.selCompItem = null;
        focusAfterDraw(sel);
      }
    };

    root.querySelectorAll('[data-donut-slice]').forEach((el) => {
      el.addEventListener('click', () => toggleDonutSlice(el.dataset.donutId, el.dataset.donutSlice, false));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleDonutSlice(el.dataset.donutId, el.dataset.donutSlice, true);
        }
      });
    });

    root.querySelectorAll('[data-graf-fluxo]').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.grafFluxo;
        ui.selFluxo = ui.selFluxo === k ? null : k;
        draw();
      })
    );
    root.querySelector('[data-graf-fluxo-clear]')?.addEventListener('click', () => {
      ui.selFluxo = null;
      draw();
    });

    root.querySelectorAll('[data-graf-mr]').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.grafMr;
        ui.selMetaReal = ui.selMetaReal === k ? null : k;
        draw();
      })
    );

    root.querySelectorAll('[data-graf-bucket]').forEach((b) =>
      b.addEventListener('click', () => {
        ui.alocShowTotal = false;
        ui.bucket = b.dataset.grafBucket;
        ui.selCompItem = null;
        draw();
      })
    );

    root.querySelectorAll('[data-graf-comp]').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.grafComp;
        ui.selCompItem = ui.selCompItem === k ? null : k;
        draw();
      })
    );

    root.querySelectorAll('[data-graf-cat]').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.grafCat;
        ui.selCat = ui.selCat === k ? null : k;
        draw();
      })
    );

    root.querySelectorAll('[data-graf-cf]').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.grafCf;
        ui.selCf = ui.selCf === k ? null : k;
        draw();
      })
    );

    root.querySelector('[data-graf-soma-det]')?.addEventListener('click', () => {
      ui.somaDetAberto = !ui.somaDetAberto;
      draw();
    });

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
