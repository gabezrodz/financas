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
import { saveLoteDraft, loadLoteDraft, clearLoteDraft } from './lote-storage.js';
import { icon } from '../../shared/icons.js';
import { escapeHtml, formatBRL, todayISO } from '../../shared/format.js';

export async function renderLoteView(root, ctx) {
  const { data, navigate, render, showToast, onAuthExpired, embedded = false } = ctx;
  const mode = data.getMode?.() || 'local';
  const [categorias, cartoes] = await Promise.all([data.listCategorias(), data.listCartoes()]);
  const cartoesAtivos = cartoes.filter((c) => c.ativo !== false);
  const entradasCats = categorias.filter((c) => c.tipo === 'entrada' && c.ativa !== false).map((c) => c.categoria);

  const catsPorGrupo = (grupo) =>
    categorias.filter((c) => c.tipo === 'saida' && c.grupo === grupo && c.ativa !== false).map((c) => c.categoria);

  const createInitialUI = () => ({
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
    confirmReset: false,
    restauradoDeCache: false,
  });

  if (!ctx.state.loteUI) {
    const saved = loadLoteDraft({ mode });
    const base = createInitialUI();
    if (saved) {
      ctx.state.loteUI = {
        ...base,
        etapa: saved.etapa,
        qtd: saved.qtd,
        preencher: saved.preencher,
        campos: saved.campos,
        modelo: { ...base.modelo, ...(saved.modelo || {}) },
        linhas: saved.linhas,
        restauradoDeCache: saved.etapa === 2 && saved.linhas.length > 0,
      };
    } else {
      ctx.state.loteUI = base;
    }
  }
  const ui = ctx.state.loteUI;

  function persistDraft() {
    saveLoteDraft(ui, { mode });
  }

  function resetLote() {
    const fresh = createInitialUI();
    Object.assign(ui, fresh);
    clearLoteDraft({ mode });
    showToast('Lançamentos em massa resetados.');
    draw();
  }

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
    const modSaida = ui.modelo.tipo === 'saida';

    if (ui.etapa === 1) {
      root.innerHTML = `
        <section class="panel" style="max-width:520px;margin:0 auto;width:100%;">
          <div class="hrow">
            <div>
              <h2>Vários lançamentos</h2>
              <p class="note">Passo 1 de 2 · ideal para registrar clientes do dia ou compras de uma vez.</p>
            </div>
            <span class="badge">1 a ${LOTE_MAX_LINHAS}</span>
          </div>

          <div class="field">
            <span class="field-label">Tipo padrão do lote</span>
            <div class="seg full" role="group" aria-label="Tipo padrão do lote">
              <button type="button" class="seg-btn ${!modSaida ? 'active' : ''}" aria-pressed="${!modSaida}" data-lote-tipo="entrada">Entradas</button>
              <button type="button" class="seg-btn ${modSaida ? 'active' : ''}" aria-pressed="${modSaida}" data-lote-tipo="saida">Saídas</button>
            </div>
          </div>

          <div class="field">
            <label class="field-label" for="lote-qtd-input">Quantos lançamentos você quer fazer?</label>
            <div class="row" style="gap:10px;">
              <button type="button" class="btn btn-icon" id="lote-qtd-dec" aria-label="Diminuir quantidade">−</button>
              <input id="lote-qtd-input" class="num" type="number" inputmode="numeric" min="${LOTE_MIN_LINHAS}" max="${LOTE_MAX_LINHAS}" value="${ui.qtd}" style="width:96px;text-align:center;font-size:22px;font-weight:600;">
              <button type="button" class="btn btn-icon" id="lote-qtd-inc" aria-label="Aumentar quantidade">+</button>
            </div>
            <div class="chips" style="margin-top:6px;">
              ${[5, 10, 20].map((n) => `
                <button type="button" class="chip ${ui.qtd === n ? 'active' : ''}" data-lote-preset="${n}" aria-pressed="${ui.qtd === n}">${n}</button>
              `).join('')}
            </div>
            <p class="note">Tudo que você preencher fica salvo automaticamente neste aparelho até salvar ou resetar.</p>
          </div>

          <div class="row wrap" style="justify-content:flex-end;">
            ${!embedded ? `<button type="button" class="btn" id="lote-cancel-1">Voltar</button>` : ''}
            <button type="button" class="btn btn-primary" id="lote-start">Continuar (${ui.qtd} linhas)</button>
          </div>
        </section>
      `;

      root.querySelectorAll('[data-lote-tipo]').forEach((btn) =>
        btn.addEventListener('click', () => {
          ui.modelo.tipo = btn.dataset.loteTipo;
          const nextCats = categoriasPara(ui.modelo.tipo, ui.modelo.grupo);
          ui.modelo.categoria = nextCats[0] || '';
          persistDraft();
          draw();
        })
      );
      document.getElementById('lote-qtd-dec')?.addEventListener('click', () => {
        ui.qtd = Math.max(LOTE_MIN_LINHAS, ui.qtd - 1);
        persistDraft();
        draw();
      });
      document.getElementById('lote-qtd-inc')?.addEventListener('click', () => {
        ui.qtd = Math.min(LOTE_MAX_LINHAS, ui.qtd + 1);
        persistDraft();
        draw();
      });
      root.querySelectorAll('[data-lote-preset]').forEach((btn) =>
        btn.addEventListener('click', () => {
          ui.qtd = Number(btn.dataset.lotePreset);
          persistDraft();
          draw();
        })
      );
      document.getElementById('lote-qtd-input')?.addEventListener('input', (e) => {
        const parsed = parseInt(e.target.value, 10);
        if (!Number.isFinite(parsed)) return;
        ui.qtd = Math.max(LOTE_MIN_LINHAS, Math.min(LOTE_MAX_LINHAS, parsed));
        persistDraft();
        const startBtn = document.getElementById('lote-start');
        if (startBtn) startBtn.textContent = `Continuar (${ui.qtd} linhas)`;
        root.querySelectorAll('[data-lote-preset]').forEach((b) => {
          const active = Number(b.dataset.lotePreset) === ui.qtd;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', String(active));
        });
      });
      document.getElementById('lote-start')?.addEventListener('click', () => {
        ui.linhas = criarLinhasLote(ui.qtd, ui.modelo);
        ui.erros = new Map();
        ui.etapa = 2;
        ui.confirmReset = false;
        ui.restauradoDeCache = false;
        persistDraft();
        draw();
      });
      document.getElementById('lote-cancel-1')?.addEventListener('click', () => navigate('lancamentos'));
      return;
    }

    const modCats = categoriasPara(ui.modelo.tipo, ui.modelo.grupo);
    const todasEntradas = ui.linhas.every((l) => l.tipo === 'entrada') && !modSaida;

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

    const campoCls = (linha, campo) => {
      const replicado = ui.preencher && ui.campos.has(campo);
      if (!replicado) return '';
      return linha.overrides?.has(campo) ? 'own' : 'rep';
    };

    const camposVisiveis = CAMPOS_REPLICAVEIS_LOTE.filter((c) =>
      modSaida ? true : !['forma_pagamento', 'cartao_id', 'grupo'].includes(c.key)
    );

    const templatePanel = `
      <section class="panel">
        <div class="hrow">
          <label class="row" style="cursor:pointer;font-weight:600;">
            <input type="checkbox" id="lote-toggle-pre" ${ui.preencher ? 'checked' : ''} style="width:20px;height:20px;min-height:auto;">
            <span>Pré-preencher linhas (linha-modelo)</span>
          </label>
          <div class="row wrap">
            ${ui.restauradoDeCache ? `<span class="badge badge-ok">Rascunho salvo restaurado</span>` : ''}
            <button type="button" class="btn btn-sm" id="lote-add-row" ${ui.linhas.length >= LOTE_MAX_LINHAS ? 'disabled' : ''}>${icon('plus', 15)}Linha</button>
            <button type="button" class="btn btn-sm btn-danger" id="lote-reset">${icon('reset', 15)}Resetar</button>
          </div>
        </div>

        ${ui.confirmReset ? `
          <div class="alert late">
            <span class="ai">${icon('alert', 18)}</span>
            <span class="at"><strong>Resetar rascunho?</strong> Todas as linhas preenchidas e o cache salvo neste aparelho serão limpos.</span>
            <span class="aa">
              <button type="button" class="btn btn-sm btn-danger-solid" id="lote-reset-confirm">Confirmar reset</button>
              <button type="button" class="btn btn-sm" id="lote-reset-cancel">Continuar editando</button>
            </span>
          </div>
        ` : ''}

        ${ui.preencher ? `
          <div>
            <div class="field-label" style="margin-bottom:6px;">Campos copiados da linha-modelo</div>
            <div class="chips" role="group" aria-label="Campos para replicar">
              ${camposVisiveis.map((c) => `
                <button type="button" class="chip ${ui.campos.has(c.key) ? 'active' : ''}" aria-pressed="${ui.campos.has(c.key)}" data-lote-campo="${c.key}">${escapeHtml(c.label)}</button>
              `).join('')}
            </div>
          </div>

          <div class="lrow model">
            <div class="row" style="margin-bottom:8px;">
              <span class="ln" style="background:var(--accent);color:var(--accent-ink);">M</span>
              <strong class="small">Linha-modelo</strong>
              <span class="small mut">Alterações aqui atualizam automaticamente as células em verde abaixo.</span>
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
                <input id="lm-valor" type="text" inputmode="decimal" class="num" data-lm="valor" value="${escapeHtml(ui.modelo.valor)}" placeholder="Opcional">
              </div>
            </div>
          </div>
        ` : ''}
      </section>
    `;

    const gridCls = todasEntradas ? 'lgrid ent' : 'lgrid';
    const rowsPanel = `
      <section class="panel">
        <div class="scroll-x">
          <div class="lote-grid-wrap ${todasEntradas ? 'ent' : ''}">
            <div class="${gridCls} lhead">
              <span>#</span>
              <span>Descrição</span>
              <span>Valor (R$)</span>
              <span>Data</span>
              <span>${todasEntradas ? 'Subcategoria' : 'Categoria / Tipo'}</span>
              ${todasEntradas ? '' : '<span>Grupo / Forma</span>'}
              <span>Status</span>
              <span style="text-align:right;">Ações</span>
            </div>

            ${ui.linhas.map((l, idx) => {
              const err = ui.erros.get(idx);
              const isSaida = l.tipo === 'saida';
              const cats = categoriasPara(l.tipo, l.grupo);
              return `
                <div class="lrow ${gridCls} ${err ? 'err' : ''}">
                  <span class="ln c-n num">${idx + 1}</span>
                  <div class="c-desc col" style="gap:4px;">
                    <input type="text" class="${err && !String(l.descricao || '').trim() ? 'need' : ''}" aria-label="Descrição da linha ${idx + 1}" data-lr="${idx}" data-lf="descricao" value="${escapeHtml(l.descricao)}" placeholder="${isSaida ? `Descrição ${idx + 1}` : `Ex.: Cliente ${idx + 1}`}">
                    ${err ? `<span class="val-warn small">${escapeHtml(err)}</span>` : ''}
                  </div>
                  <input type="text" inputmode="decimal" aria-label="Valor da linha ${idx + 1}" class="num ${campoCls(l, 'valor')} ${err && !String(l.valor || '').trim() ? 'need' : ''}" data-lr="${idx}" data-lf="valor" value="${escapeHtml(l.valor)}" placeholder="0,00">
                  <input type="date" aria-label="Data da linha ${idx + 1}" class="${campoCls(l, 'data')}" data-lr="${idx}" data-lf="data" value="${escapeHtml(l.data)}">
                  <div class="col" style="gap:4px;">
                    <select aria-label="Categoria da linha ${idx + 1}" class="${campoCls(l, 'categoria')}" data-lr="${idx}" data-lf="categoria">
                      ${catSelectOptions(cats, l.categoria)}
                    </select>
                    ${!todasEntradas ? `
                      <select aria-label="Tipo da linha ${idx + 1}" class="${campoCls(l, 'tipo')}" data-lr="${idx}" data-lf="tipo">
                        <option value="entrada" ${l.tipo === 'entrada' ? 'selected' : ''}>Entrada</option>
                        <option value="saida" ${l.tipo === 'saida' ? 'selected' : ''}>Saída</option>
                      </select>
                    ` : ''}
                  </div>
                  ${todasEntradas ? '' : `
                    <div class="col" style="gap:4px;">
                      ${isSaida ? `
                        <select aria-label="Grupo da linha ${idx + 1}" class="${campoCls(l, 'grupo')}" data-lr="${idx}" data-lf="grupo">
                          ${GRUPOS.map((g) => `<option value="${escapeHtml(g.nome)}" ${l.grupo === g.nome ? 'selected' : ''}>${escapeHtml(g.nome)}</option>`).join('')}
                        </select>
                        <select aria-label="Forma de pagamento da linha ${idx + 1}" class="${campoCls(l, 'forma_pagamento')}" data-lr="${idx}" data-lf="forma_pagamento">
                          <option value="pix_dinheiro" ${l.forma_pagamento === 'pix_dinheiro' ? 'selected' : ''}>Pix e dinheiro</option>
                          <option value="cartao" ${l.forma_pagamento === 'cartao' ? 'selected' : ''}>Cartão</option>
                        </select>
                        ${l.forma_pagamento === 'cartao' ? `
                          <select aria-label="Cartão da linha ${idx + 1}" class="${campoCls(l, 'cartao_id')}" data-lr="${idx}" data-lf="cartao_id">${cardSelectOptions(l.cartao_id)}</select>
                        ` : ''}
                      ` : `<span class="small mut" style="padding:0 6px;">Entrada (Pix)</span>`}
                    </div>
                  `}
                  <select aria-label="Status da linha ${idx + 1}" class="${campoCls(l, 'status')}" data-lr="${idx}" data-lf="status">
                    <option value="realizado" ${l.status === 'realizado' ? 'selected' : ''}>Realizado</option>
                    <option value="previsto" ${l.status === 'previsto' ? 'selected' : ''}>Previsto</option>
                  </select>
                  <div class="c-act row" style="gap:4px;justify-content:flex-end;">
                    <button type="button" class="btn btn-sm btn-icon btn-ghost" data-dup="${idx}" aria-label="Duplicar linha ${idx + 1}" data-tooltip="Duplicar linha">${icon('copy', 15)}</button>
                    <button type="button" class="btn btn-sm btn-icon btn-ghost btn-danger" data-rem="${idx}" aria-label="Remover linha ${idx + 1}" ${ui.linhas.length <= 1 ? 'disabled' : ''}>${icon('trash', 15)}</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </section>
    `;

    root.innerHTML = `
      ${templatePanel}
      ${rowsPanel}
      <div class="lote-footer">
        <div class="col" style="gap:2px;">
          <strong class="num" id="lote-footer-summary"></strong>
          <span class="small mut">Campos em verde seguem a linha-modelo; marca roxa à esquerda indica edição manual. Rascunho salvo neste aparelho.</span>
        </div>
        <div class="row wrap">
          <button type="button" class="btn" id="lote-add-row-foot" ${ui.linhas.length >= LOTE_MAX_LINHAS ? 'disabled' : ''}>${icon('plus', 15)}Linha</button>
          <button type="button" class="btn btn-primary" id="lote-save-all" ${ui.salvando ? 'disabled' : ''}>
            ${ui.salvando ? 'Salvando...' : 'Salvar todos'}
          </button>
        </div>
      </div>
    `;

    updateFooterOnly();

    document.getElementById('lote-toggle-pre')?.addEventListener('change', (e) => {
      ui.preencher = e.target.checked;
      if (ui.preencher) {
        ui.linhas = aplicarModeloLote(ui.linhas, ui.modelo, ui.campos);
      }
      persistDraft();
      draw();
    });

    root.querySelectorAll('[data-lote-campo]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const k = btn.dataset.loteCampo;
        if (ui.campos.has(k)) ui.campos.delete(k);
        else ui.campos.add(k);
        if (ui.preencher) {
          ui.linhas = aplicarModeloLote(ui.linhas, ui.modelo, ui.campos);
        }
        persistDraft();
        draw();
      })
    );

    root.querySelectorAll('[data-lm]').forEach((el) => {
      const ev = el.tagName === 'SELECT' || el.type === 'date' ? 'change' : 'input';
      el.addEventListener(ev, () => {
        const field = el.dataset.lm;
        ui.modelo[field] = el.value;
        if (field === 'tipo' || field === 'grupo') {
          const nextCats = categoriasPara(ui.modelo.tipo, ui.modelo.grupo);
          if (!nextCats.includes(ui.modelo.categoria)) ui.modelo.categoria = nextCats[0] || '';
        }
        if (ui.preencher) {
          ui.linhas = aplicarModeloLote(ui.linhas, ui.modelo, ui.campos);
        }
        persistDraft();
        if (field === 'valor') {
          root.querySelectorAll('[data-lf="valor"]').forEach((inp) => {
            const rIdx = Number(inp.dataset.lr);
            const linha = ui.linhas[rIdx];
            if (linha && !linha.overrides?.has('valor')) {
              inp.value = linha.valor;
            }
          });
          updateFooterOnly();
        } else {
          draw();
        }
      });
    });

    root.querySelectorAll('[data-lr]').forEach((el) => {
      const idx = Number(el.dataset.lr);
      const field = el.dataset.lf;
      const ev = el.tagName === 'SELECT' || el.type === 'date' ? 'change' : 'input';
      el.addEventListener(ev, () => {
        ui.linhas[idx] = editarCampoLinha(ui.linhas[idx], field, el.value, ui.preencher ? ui.campos : new Set());
        if (field === 'tipo' || field === 'grupo') {
          const nextCats = categoriasPara(ui.linhas[idx].tipo, ui.linhas[idx].grupo);
          if (!nextCats.includes(ui.linhas[idx].categoria)) {
            ui.linhas[idx].categoria = nextCats[0] || '';
          }
        }
        ui.erros.delete(idx);
        persistDraft();
        if (field === 'descricao' || field === 'valor') {
          if (ui.preencher && ui.campos.has(field)) {
            el.classList.remove('rep');
            el.classList.add('own');
          }
          updateFooterOnly();
        } else {
          draw();
        }
      });
    });

    const addRow = () => {
      if (ui.linhas.length >= LOTE_MAX_LINHAS) return;
      const base = criarLinhaVazia(ui.preencher ? ui.modelo : { tipo: ui.modelo.tipo, data: todayISO(), status: 'realizado' });
      ui.linhas.push(base);
      ui.qtd = ui.linhas.length;
      persistDraft();
      draw();
    };
    document.getElementById('lote-add-row')?.addEventListener('click', addRow);
    document.getElementById('lote-add-row-foot')?.addEventListener('click', addRow);

    document.getElementById('lote-reset')?.addEventListener('click', () => {
      if (hasDirtyData()) {
        ui.confirmReset = true;
        draw();
        return;
      }
      resetLote();
    });
    document.getElementById('lote-reset-confirm')?.addEventListener('click', resetLote);
    document.getElementById('lote-reset-cancel')?.addEventListener('click', () => {
      ui.confirmReset = false;
      draw();
    });

    root.querySelectorAll('[data-dup]').forEach((btn) =>
      btn.addEventListener('click', () => {
        if (ui.linhas.length >= LOTE_MAX_LINHAS) return;
        const idx = Number(btn.dataset.dup);
        const orig = ui.linhas[idx];
        const copy = { ...orig, overrides: new Set(orig.overrides || []) };
        ui.linhas.splice(idx + 1, 0, copy);
        ui.qtd = ui.linhas.length;
        persistDraft();
        draw();
      })
    );

    root.querySelectorAll('[data-rem]').forEach((btn) =>
      btn.addEventListener('click', () => {
        if (ui.linhas.length <= 1) return;
        const idx = Number(btn.dataset.rem);
        ui.linhas.splice(idx, 1);
        ui.qtd = ui.linhas.length;
        ui.erros = new Map();
        persistDraft();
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
        clearLoteDraft({ mode });
        showToast(`${salvos.length} lançamento(s) salvo(s) na planilha!`);
        navigate('lancamentos');
      } catch (err) {
        ui.salvando = false;
        if (err?.name === 'AuthExpiredError') onAuthExpired();
        showToast(err.message || 'Erro ao salvar lançamentos.');
        draw();
      }
    });
  }

  draw();
}
