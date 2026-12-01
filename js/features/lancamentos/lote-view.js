import { GRUPOS } from '../../core/schema.js';
import {
  CAMPOS_REPLICAVEIS_LOTE,
  LOTE_MAX_LINHAS,
  LOTE_MIN_LINHAS,
  criarLinhaVazia,
  criarLinhasLote,
  aplicarModeloLote,
  editarCampoLinha,
  validarLote,
  resumirLote,
} from './lote-domain.js';
import { escapeHtml, formatBRL, todayISO } from '../../shared/format.js';

export async function renderLoteView(root, ctx) {
  const { data, navigate, render, showToast, onAuthExpired } = ctx;
  const [categorias, cartoes] = await Promise.all([data.listCategorias(), data.listCartoes()]);
  const cartoesAtivos = cartoes.filter((c) => c.ativo !== false);
  const entradasCats = categorias.filter((c) => c.tipo === 'entrada' && c.ativa !== false).map((c) => c.categoria);

  const catsPorGrupo = (grupo) =>
    categorias.filter((c) => c.tipo === 'saida' && c.grupo === grupo && c.ativa !== false).map((c) => c.categoria);

  const ui = ctx.state.loteUI || {
    etapa: 1,
    qtd: 5,
    preencher: true,
    campos: new Set(['tipo', 'data', 'categoria', 'status']),
    modelo: {
      tipo: 'entrada',
      data: todayISO(),
      categoria: entradasCats[0] || 'Clientes',
      forma_pagamento: 'pix_dinheiro',
      cartao_id: cartoesAtivos[0]?.id || '',
      grupo: GRUPOS[4].nome,
      status: 'realizado',
      valor: '',
    },
    linhas: [],
    erros: new Map(),
    salvando: false,
  };
  ctx.state.loteUI = ui;

  function hasDirtyData() {
    return ui.etapa === 2 && ui.linhas.some((l) => String(l.descricao || '').trim() || String(l.valor || '').trim());
  }

  function categoriasPara(tipo, grupo) {
    return tipo === 'entrada' ? entradasCats : catsPorGrupo(grupo);
  }

  function updateFooterOnly() {
    const el = document.getElementById('lote-footer-summary');
    if (!el) return;
    const res = resumirLote(ui.linhas);
    const parts = [];
    if (res.totalEntradas > 0) parts.push(`+ ${formatBRL(res.totalEntradas)}`);
    if (res.totalSaidas > 0) parts.push(`− ${formatBRL(res.totalSaidas)}`);
    if (parts.length === 0) parts.push(formatBRL(0));
    el.textContent = `${res.quantidade} ${res.quantidade === 1 ? 'lançamento' : 'lançamentos'} · ${parts.join(' · ')}`;
  }

  function draw() {
    if (ui.etapa === 1) {
      root.innerHTML = `
        <section class="card" style="max-width:480px;margin:0 auto;width:100%;">
          <div class="card-header">
            <h2 class="card-title">Quantos lançamentos?</h2>
            <span class="badge">1 a ${LOTE_MAX_LINHAS}</span>
          </div>
          <p class="muted" style="margin:0 0 14px;">
            Ideal para registrar vários atendimentos, compras ou receitas de uma vez em uma única gravação na planilha.
          </p>
          <div style="display:flex;align-items:center;gap:10px;max-width:260px;margin-bottom:16px;">
            <button type="button" class="btn" id="lote-qtd-dec" aria-label="Diminuir quantidade">−</button>
            <input id="lote-qtd-input" type="number" inputmode="numeric" min="${LOTE_MIN_LINHAS}" max="${LOTE_MAX_LINHAS}" value="${ui.qtd}" style="text-align:center;">
            <button type="button" class="btn" id="lote-qtd-inc" aria-label="Aumentar quantidade">+</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary" id="lote-start">Continuar (${ui.qtd} linhas)</button>
            <button type="button" class="btn" id="lote-cancel-1">Cancelar</button>
          </div>
        </section>
      `;
      document.getElementById('lote-qtd-dec')?.addEventListener('click', () => {
        ui.qtd = Math.max(LOTE_MIN_LINHAS, ui.qtd - 1);
        draw();
      });
      document.getElementById('lote-qtd-inc')?.addEventListener('click', () => {
        ui.qtd = Math.min(LOTE_MAX_LINHAS, ui.qtd + 1);
        draw();
      });
      document.getElementById('lote-qtd-input')?.addEventListener('change', (e) => {
        ui.qtd = Math.max(LOTE_MIN_LINHAS, Math.min(LOTE_MAX_LINHAS, parseInt(e.target.value, 10) || 1));
        draw();
      });
      document.getElementById('lote-start')?.addEventListener('click', () => {
        ui.linhas = criarLinhasLote(ui.qtd, ui.modelo);
        ui.erros = new Map();
        ui.etapa = 2;
        draw();
      });
      document.getElementById('lote-cancel-1')?.addEventListener('click', () => navigate('dashboard'));
      return;
    }

    const isDesktop = window.innerWidth >= 900;
    const modCats = categoriasPara(ui.modelo.tipo, ui.modelo.grupo);
    const modSaida = ui.modelo.tipo === 'saida';

    const catSelectOptions = (cats, current) => {
      const list = cats.includes(current) || !current ? cats : [current, ...cats];
      const placeholder = !current ? `<option value="" selected>Selecione...</option>` : '';
      if (list.length === 0) return placeholder || `<option value="">Sem categorias</option>`;
      return placeholder + list.map((c) => `<option value="${escapeHtml(c)}" ${c === current ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('');
    };

    const cardSelectOptions = (current) => {
      const placeholder = !current ? `<option value="" selected>Selecione...</option>` : '';
      return placeholder + cartoesAtivos.map((c) => `<option value="${escapeHtml(c.id)}" ${c.id === current ? 'selected' : ''}>${escapeHtml(c.nome)}</option>`).join('');
    };

    const templateCard = `
      <section class="card ${isDesktop ? '' : 'lote-sticky-model'}">
        <div class="card-header" style="margin-bottom:10px;">
          <label style="display:inline-flex;align-items:center;gap:10px;cursor:pointer;font-weight:600;">
            <input type="checkbox" id="lote-toggle-pre" ${ui.preencher ? 'checked' : ''} style="width:20px;height:20px;min-height:auto;">
            <span>Pré-preencher linhas (linha-modelo)</span>
          </label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm" id="lote-add-row" ${ui.linhas.length >= LOTE_MAX_LINHAS ? 'disabled' : ''}>+ Adicionar linha</button>
            <button type="button" class="btn btn-sm" id="lote-back">Sair</button>
          </div>
        </div>
        ${ui.preencher ? `
          <div style="margin-bottom:10px;">
            <div class="field-label" style="margin-bottom:6px;">Campos para replicar</div>
            <div class="chips" role="group" aria-label="Campos para replicar">
              ${CAMPOS_REPLICAVEIS_LOTE.map((c) => `
                <button type="button" class="chip ${ui.campos.has(c.key) ? 'active' : ''}" data-lote-campo="${c.key}">${escapeHtml(c.label)}</button>
              `).join('')}
            </div>
          </div>
          <div class="lote-model-grid">
            <div class="field">
              <label class="field-label" for="lm-tipo">Tipo</label>
              <select id="lm-tipo" data-lm="tipo">
                <option value="entrada" ${ui.modelo.tipo === 'entrada' ? 'selected' : ''}>Entrada</option>
                <option value="saida" ${ui.modelo.tipo === 'saida' ? 'selected' : ''}>Saída</option>
              </select>
            </div>
            <div class="field">
              <label class="field-label" for="lm-data">Data</label>
              <input id="lm-data" type="date" data-lm="data" value="${escapeHtml(ui.modelo.data)}">
            </div>
            <div class="field">
              <label class="field-label" for="lm-status">Status</label>
              <select id="lm-status" data-lm="status">
                <option value="realizado" ${ui.modelo.status === 'realizado' ? 'selected' : ''}>Realizado</option>
                <option value="previsto" ${ui.modelo.status === 'previsto' ? 'selected' : ''}>Previsto</option>
              </select>
            </div>
            ${modSaida ? `
              <div class="field">
                <label class="field-label" for="lm-grupo">Grupo</label>
                <select id="lm-grupo" data-lm="grupo">
                  ${GRUPOS.map((g) => `<option value="${escapeHtml(g.nome)}" ${ui.modelo.grupo === g.nome ? 'selected' : ''}>${escapeHtml(g.nome)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label class="field-label" for="lm-forma">Forma</label>
                <select id="lm-forma" data-lm="forma_pagamento">
                  <option value="pix_dinheiro" ${ui.modelo.forma_pagamento === 'pix_dinheiro' ? 'selected' : ''}>Pix e dinheiro</option>
                  <option value="cartao" ${ui.modelo.forma_pagamento === 'cartao' ? 'selected' : ''}>Cartão</option>
                </select>
              </div>
              ${ui.modelo.forma_pagamento === 'cartao' ? `
                <div class="field">
                  <label class="field-label" for="lm-cartao">Cartão</label>
                  <select id="lm-cartao" data-lm="cartao_id">${cardSelectOptions(ui.modelo.cartao_id)}</select>
                </div>
              ` : ''}
            ` : ''}
            <div class="field">
              <label class="field-label" for="lm-cat">${modSaida ? 'Categoria' : 'Subcategoria'}</label>
              <select id="lm-cat" data-lm="categoria">${catSelectOptions(modCats, ui.modelo.categoria)}</select>
            </div>
            <div class="field">
              <label class="field-label" for="lm-valor">Valor padrão (R$)</label>
              <input id="lm-valor" type="text" inputmode="decimal" data-lm="valor" value="${escapeHtml(ui.modelo.valor)}" placeholder="Opcional">
            </div>
          </div>
        ` : ''}
      </section>
    `;

    const rowsHtml = isDesktop
      ? `
        <section class="card scroll-x">
          <table class="lote-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Descrição</th>
                <th>Valor (R$)</th>
                <th>Data</th>
                <th>Tipo</th>
                <th>Grupo / Forma</th>
                <th>Categoria</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              ${ui.linhas.map((l, idx) => {
                const err = ui.erros.get(idx);
                const isSaida = l.tipo === 'saida';
                const cats = categoriasPara(l.tipo, l.grupo);
                const ov = (k) => (l.overrides?.has(k) ? 'lote-override' : '');
                return `
                  <tr class="${err ? 'lote-row-err' : ''}">
                    <td class="num">
                      ${idx + 1}
                      ${l.overrides?.size ? `<div class="badge" style="margin-top:4px;" title="Campos editados manualmente">${l.overrides.size}m</div>` : ''}
                    </td>
                    <td>
                      <input type="text" data-lr="${idx}" data-lf="descricao" value="${escapeHtml(l.descricao)}" placeholder="Ex.: Cliente ${idx + 1}">
                      ${err ? `<div class="val-warn" style="font-size:12px;margin-top:4px;">${escapeHtml(err)}</div>` : ''}
                    </td>
                    <td style="min-width:118px;">
                      <input type="text" inputmode="decimal" class="num ${ov('valor')}" data-lr="${idx}" data-lf="valor" value="${escapeHtml(l.valor)}" placeholder="0,00">
                    </td>
                    <td><input type="date" class="${ov('data')}" data-lr="${idx}" data-lf="data" value="${escapeHtml(l.data)}"></td>
                    <td>
                      <select class="${ov('tipo')}" data-lr="${idx}" data-lf="tipo">
                        <option value="entrada" ${l.tipo === 'entrada' ? 'selected' : ''}>Entrada</option>
                        <option value="saida" ${l.tipo === 'saida' ? 'selected' : ''}>Saída</option>
                      </select>
                    </td>
                    <td>
                      ${isSaida ? `
                        <div style="display:flex;flex-direction:column;gap:4px;">
                          <select class="${ov('grupo')}" data-lr="${idx}" data-lf="grupo">
                            ${GRUPOS.map((g) => `<option value="${escapeHtml(g.nome)}" ${l.grupo === g.nome ? 'selected' : ''}>${escapeHtml(g.nome)}</option>`).join('')}
                          </select>
                          <select class="${ov('forma_pagamento')}" data-lr="${idx}" data-lf="forma_pagamento">
                            <option value="pix_dinheiro" ${l.forma_pagamento === 'pix_dinheiro' ? 'selected' : ''}>Pix/dinheiro</option>
                            <option value="cartao" ${l.forma_pagamento === 'cartao' ? 'selected' : ''}>Cartão</option>
                          </select>
                          ${l.forma_pagamento === 'cartao' ? `
                            <select class="${ov('cartao_id')}" data-lr="${idx}" data-lf="cartao_id">${cardSelectOptions(l.cartao_id)}</select>
                          ` : ''}
                        </div>
                      ` : '<span class="muted">Entrada</span>'}
                    </td>
                    <td>
                      <select class="${ov('categoria')}" data-lr="${idx}" data-lf="categoria">${catSelectOptions(cats, l.categoria)}</select>
                    </td>
                    <td>
                      <select class="${ov('status')}" data-lr="${idx}" data-lf="status">
                        <option value="realizado" ${l.status === 'realizado' ? 'selected' : ''}>Realizado</option>
                        <option value="previsto" ${l.status === 'previsto' ? 'selected' : ''}>Previsto</option>
                      </select>
                    </td>
                    <td>
                      <div style="display:flex;gap:4px;">
                        <button type="button" class="btn btn-sm" data-lote-dup="${idx}" title="Duplicar linha">⧉</button>
                        <button type="button" class="btn btn-sm btn-danger" data-lote-del="${idx}" ${ui.linhas.length <= 1 ? 'disabled' : ''} title="Remover linha">✕</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </section>
      `
      : `
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${ui.linhas.map((l, idx) => {
            const err = ui.erros.get(idx);
            const isSaida = l.tipo === 'saida';
            const cats = categoriasPara(l.tipo, l.grupo);
            const ov = (k) => (l.overrides?.has(k) ? 'lote-override' : '');
            return `
              <section class="card ${err ? 'lote-row-err' : ''}">
                <div class="card-header" style="margin-bottom:${l.collapsed ? '0' : '10px'};">
                  <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                    <strong class="num">#${idx + 1}</strong>
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(l.descricao || l.categoria || 'Novo')}</span>
                    ${l.valor ? `<span class="badge num">R$ ${escapeHtml(l.valor)}</span>` : ''}
                    ${l.overrides?.size ? `<span class="badge">${l.overrides.size} manual</span>` : ''}
                  </div>
                  <div style="display:flex;gap:6px;">
                    <button type="button" class="btn btn-sm" data-lote-col="${idx}">${l.collapsed ? 'Abrir' : 'Recolher'}</button>
                    <button type="button" class="btn btn-sm" data-lote-dup="${idx}" aria-label="Duplicar">⧉</button>
                    <button type="button" class="btn btn-sm btn-danger" data-lote-del="${idx}" ${ui.linhas.length <= 1 ? 'disabled' : ''} aria-label="Remover">✕</button>
                  </div>
                </div>
                ${err ? `<div class="val-warn" style="font-size:13px;margin-bottom:8px;">${escapeHtml(err)}</div>` : ''}
                ${l.collapsed ? '' : `
                  <div style="display:flex;flex-direction:column;gap:8px;">
                    <input type="text" data-lr="${idx}" data-lf="descricao" value="${escapeHtml(l.descricao)}" placeholder="Descrição (ex.: Cliente ${idx + 1})">
                    <div class="grid-2" style="gap:8px;">
                      <input type="text" inputmode="decimal" class="num ${ov('valor')}" data-lr="${idx}" data-lf="valor" value="${escapeHtml(l.valor)}" placeholder="Valor (R$)">
                      <input type="date" class="${ov('data')}" data-lr="${idx}" data-lf="data" value="${escapeHtml(l.data)}">
                    </div>
                    <div class="grid-2" style="gap:8px;">
                      <select class="${ov('tipo')}" data-lr="${idx}" data-lf="tipo">
                        <option value="entrada" ${l.tipo === 'entrada' ? 'selected' : ''}>Entrada</option>
                        <option value="saida" ${l.tipo === 'saida' ? 'selected' : ''}>Saída</option>
                      </select>
                      <select class="${ov('status')}" data-lr="${idx}" data-lf="status">
                        <option value="realizado" ${l.status === 'realizado' ? 'selected' : ''}>Realizado</option>
                        <option value="previsto" ${l.status === 'previsto' ? 'selected' : ''}>Previsto</option>
                      </select>
                    </div>
                    ${isSaida ? `
                      <div class="grid-2" style="gap:8px;">
                        <select class="${ov('grupo')}" data-lr="${idx}" data-lf="grupo">
                          ${GRUPOS.map((g) => `<option value="${escapeHtml(g.nome)}" ${l.grupo === g.nome ? 'selected' : ''}>${escapeHtml(g.nome)}</option>`).join('')}
                        </select>
                        <select class="${ov('forma_pagamento')}" data-lr="${idx}" data-lf="forma_pagamento">
                          <option value="pix_dinheiro" ${l.forma_pagamento === 'pix_dinheiro' ? 'selected' : ''}>Pix/dinheiro</option>
                          <option value="cartao" ${l.forma_pagamento === 'cartao' ? 'selected' : ''}>Cartão</option>
                        </select>
                      </div>
                      ${l.forma_pagamento === 'cartao' ? `
                        <select class="${ov('cartao_id')}" data-lr="${idx}" data-lf="cartao_id">${cardSelectOptions(l.cartao_id)}</select>
                      ` : ''}
                    ` : ''}
                    <select class="${ov('categoria')}" data-lr="${idx}" data-lf="categoria">${catSelectOptions(cats, l.categoria)}</select>
                  </div>
                `}
              </section>
            `;
          }).join('')}
        </div>
      `;

    root.innerHTML = `
      ${templateCard}
      ${rowsHtml}
      <div class="lote-footer">
        <strong id="lote-footer-summary" class="num"></strong>
        <button type="button" class="btn btn-primary" id="lote-save-all" ${ui.salvando ? 'disabled' : ''}>
          ${ui.salvando ? 'Salvando...' : 'Salvar todos'}
        </button>
      </div>
    `;

    updateFooterOnly();
    bindStep2();
  }

  function bindStep2() {
    document.getElementById('lote-toggle-pre')?.addEventListener('change', (e) => {
      ui.preencher = e.target.checked;
      draw();
    });
    const novaLinhaComDefaults = () => {
      if (ui.preencher) return criarLinhaVazia(ui.modelo);
      const grupoPadrao = GRUPOS[4].nome;
      return criarLinhaVazia({
        tipo: 'saida',
        grupo: grupoPadrao,
        categoria: catsPorGrupo(grupoPadrao)[0] || '',
        cartao_id: cartoesAtivos[0]?.id || '',
      });
    };

    document.getElementById('lote-add-row')?.addEventListener('click', () => {
      if (ui.linhas.length >= LOTE_MAX_LINHAS) return;
      ui.linhas.push(novaLinhaComDefaults());
      draw();
    });
    document.getElementById('lote-back')?.addEventListener('click', () => {
      if (hasDirtyData() && !window.confirm('Você tem dados preenchidos que ainda não foram salvos. Descartar?')) {
        return;
      }
      ctx.state.loteUI = null;
      navigate('dashboard');
    });
    root.querySelectorAll('[data-lote-campo]').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.loteCampo;
        if (ui.campos.has(k)) ui.campos.delete(k);
        else ui.campos.add(k);
        if (ui.preencher) ui.linhas = aplicarModeloLote(ui.linhas, ui.modelo, ui.campos);
        draw();
      })
    );
    root.querySelectorAll('[data-lm]').forEach((el) => {
      const ev = el.tagName === 'INPUT' && el.type === 'text' ? 'input' : 'change';
      el.addEventListener(ev, () => {
        const k = el.dataset.lm;
        ui.modelo[k] = el.value;
        if (k === 'tipo' || k === 'grupo') {
          const cats = categoriasPara(ui.modelo.tipo, ui.modelo.grupo);
          ui.modelo.categoria = cats[0] || '';
        }
        if (k === 'forma_pagamento' && el.value === 'cartao' && !ui.modelo.cartao_id) {
          ui.modelo.cartao_id = cartoesAtivos[0]?.id || '';
        }
        if (ui.preencher) {
          ui.linhas = aplicarModeloLote(ui.linhas, ui.modelo, ui.campos);
        }
        if (ev === 'change') {
          draw();
        } else {
          if (k === 'valor' && ui.preencher && ui.campos.has('valor')) {
            root.querySelectorAll('input[data-lf="valor"]').forEach((inp) => {
              const idx = Number(inp.dataset.lr);
              if (!ui.linhas[idx]?.overrides?.has('valor')) {
                inp.value = ui.modelo.valor;
              }
            });
          }
          updateFooterOnly();
        }
      });
    });

    root.querySelectorAll('[data-lr]').forEach((el) => {
      const idx = Number(el.dataset.lr);
      const campo = el.dataset.lf;
      const isText = el.tagName === 'INPUT' && el.type === 'text';
      el.addEventListener(isText ? 'input' : 'change', () => {
        const camposAtivos = ui.preencher ? ui.campos : new Set();
        ui.linhas[idx] = editarCampoLinha(ui.linhas[idx], campo, el.value, camposAtivos);
        if (campo === 'tipo' || campo === 'grupo') {
          const cats = categoriasPara(ui.linhas[idx].tipo, ui.linhas[idx].grupo);
          ui.linhas[idx].categoria = cats[0] || '';
          draw();
          return;
        }
        if (campo === 'forma_pagamento') {
          if (el.value === 'cartao' && !ui.linhas[idx].cartao_id) {
            ui.linhas[idx].cartao_id = cartoesAtivos[0]?.id || '';
          }
          draw();
          return;
        }
        ui.erros.delete(idx);
        updateFooterOnly();
      });

      if (isText) {
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && idx === ui.linhas.length - 1 && ui.linhas.length < LOTE_MAX_LINHAS) {
            e.preventDefault();
            ui.linhas.push(criarLinhaVazia(ui.preencher ? ui.modelo : {}));
            draw();
          }
        });
      }
    });

    root.querySelectorAll('[data-lote-col]').forEach((b) =>
      b.addEventListener('click', () => {
        const i = Number(b.dataset.loteCol);
        ui.linhas[i].collapsed = !ui.linhas[i].collapsed;
        draw();
      })
    );
    root.querySelectorAll('[data-lote-dup]').forEach((b) =>
      b.addEventListener('click', () => {
        if (ui.linhas.length >= LOTE_MAX_LINHAS) return;
        const i = Number(b.dataset.loteDup);
        const clone = { ...ui.linhas[i], overrides: new Set(ui.linhas[i].overrides || []) };
        ui.linhas.splice(i + 1, 0, clone);
        draw();
      })
    );
    root.querySelectorAll('[data-lote-del]').forEach((b) =>
      b.addEventListener('click', () => {
        if (ui.linhas.length <= 1) return;
        ui.linhas.splice(Number(b.dataset.loteDel), 1);
        ui.erros = new Map();
        draw();
      })
    );

    document.getElementById('lote-save-all')?.addEventListener('click', async () => {
      const check = validarLote(ui.linhas);
      if (!check.valido) {
        ui.erros = check.errosPorLinha;
        showToast(`Corrija ${check.errosPorLinha.size} linha(s) destacada(s) antes de salvar.`);
        draw();
        return;
      }
      ui.salvando = true;
      draw();
      try {
        const salvos = await data.saveLancamentosBatch(ui.linhas);
        ctx.state.loteUI = null;
        showToast(`${salvos.length} lançamentos salvos de uma vez!`);
        navigate('lancamentos');
      } catch (err) {
        ui.salvando = false;
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
        draw();
      }
    });
  }

  draw();
}
