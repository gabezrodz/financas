import { GRUPOS } from '../../core/schema.js';
import { confirmarPrevisto, filterLancamentos, getCategoriasParaFiltro, roundMoney } from './lancamentos-domain.js';
import { renderLoteView } from './lote-view.js';
import { loadLoteDraft } from './lote-storage.js';
import { icon } from '../../shared/icons.js';
import { runWithBusy } from '../../core/api-activity.js';
import { escapeHtml, formatBRL, formatBRLInput, formatDataBR } from '../../shared/format.js';

export async function renderLancamentosView(root, ctx) {
  const { data, mes, params, navigate, render, showToast, onAuthExpired } = ctx;
  const aba = params?.get('aba') === 'lote' ? 'lote' : 'extrato';
  const mode = data.getMode?.() || 'local';
  const hasSavedDraft = Boolean(
    (ctx.state.loteUI?.etapa === 2 && ctx.state.loteUI?.linhas?.length > 0)
    || loadLoteDraft({ mode })?.etapa === 2
  );

  const tabBar = `
    <div class="row wrap" style="justify-content:space-between;gap:12px;">
      <div class="seg" role="tablist" aria-label="Modo de lançamentos">
        <button type="button" role="tab" class="seg-btn ${aba === 'extrato' ? 'active' : ''}" aria-selected="${aba === 'extrato'}" data-lanc-aba="extrato">
          ${icon('list', 15)}Extrato
        </button>
        <button type="button" role="tab" class="seg-btn ${aba === 'lote' ? 'active' : ''}" aria-selected="${aba === 'lote'}" data-lanc-aba="lote">
          ${icon('rows', 15)}Vários lançamentos${hasSavedDraft ? ' •' : ''}
        </button>
      </div>
      <div class="mobile-subnav" style="padding-bottom:0;">
        <button type="button" class="chip" data-sub="recorrentes">Recorrentes</button>
        <button type="button" class="chip" data-sub="orcamento">Orçamento</button>
      </div>
    </div>
  `;

  if (aba === 'lote') {
    root.innerHTML = `${tabBar}<div id="lanc-lote-root" class="stk"></div>`;
    root.querySelectorAll('[data-lanc-aba]').forEach((b) =>
      b.addEventListener('click', () => {
        const dest = b.dataset.lancAba;
        navigate('lancamentos', dest === 'lote' ? 'aba=lote' : '');
      })
    );
    root.querySelectorAll('[data-sub]').forEach((b) =>
      b.addEventListener('click', () => navigate(b.dataset.sub))
    );
    await renderLoteView(document.getElementById('lanc-lote-root'), { ...ctx, embedded: true });
    return;
  }

  const snap = await data.getAllSnapshot();
  const cartaoById = new Map(snap.Cartoes.map((c) => [c.id, c]));

  const filtros = ctx.state.lancFiltros || {
    tipo: '',
    grupo: '',
    categoria: '',
    forma_pagamento: '',
    cartao_id: '',
    status: '',
    busca: '',
  };
  ctx.state.lancFiltros = filtros;

  let confirmId = null;

  function renderCategoriaOptions() {
    const lista = getCategoriasParaFiltro(snap.Categorias, { tipo: filtros.tipo, grupo: filtros.grupo });
    const nomesValidos = new Set(lista.map((c) => c.categoria));
    if (filtros.categoria && !nomesValidos.has(filtros.categoria)) {
      filtros.categoria = '';
    }

    const entradas = lista.filter((c) => c.tipo === 'entrada');
    const saidasPorGrupo = GRUPOS
      .map((g) => ({ grupo: g.nome, itens: lista.filter((c) => c.tipo === 'saida' && c.grupo === g.nome) }))
      .filter((x) => x.itens.length > 0);

    let opts = `<option value="">Todas categorias</option>`;
    if (entradas.length > 0) {
      const inner = entradas
        .map((c) => `<option value="${escapeHtml(c.categoria)}" ${filtros.categoria === c.categoria ? 'selected' : ''}>${escapeHtml(c.categoria)}</option>`)
        .join('');
      opts += filtros.tipo === 'entrada' ? inner : `<optgroup label="Entradas">${inner}</optgroup>`;
    }
    for (const bloco of saidasPorGrupo) {
      const inner = bloco.itens
        .map((c) => `<option value="${escapeHtml(c.categoria)}" ${filtros.categoria === c.categoria ? 'selected' : ''}>${escapeHtml(c.categoria)}</option>`)
        .join('');
      opts += filtros.grupo ? inner : `<optgroup label="${escapeHtml(bloco.grupo)}">${inner}</optgroup>`;
    }
    return opts;
  }

  function renderCartaoOptions() {
    const ativos = snap.Cartoes.filter((c) => c.ativo !== false);
    const inativos = snap.Cartoes.filter((c) => c.ativo === false);
    let opts = `<option value="">Todos cartões</option>`;
    opts += ativos
      .map((c) => `<option value="${escapeHtml(c.id)}" ${filtros.cartao_id === c.id ? 'selected' : ''}>${escapeHtml(c.nome)}</option>`)
      .join('');
    if (inativos.length > 0) {
      opts += `<optgroup label="Desativados">${inativos
        .map((c) => `<option value="${escapeHtml(c.id)}" ${filtros.cartao_id === c.id ? 'selected' : ''}>${escapeHtml(c.nome)} (desativado)</option>`)
        .join('')}</optgroup>`;
    }
    return opts;
  }

  root.innerHTML = `
    ${tabBar}

    <section class="panel">
      <div class="hrow">
        <h2 class="card-title">Filtros e resumo do mês</h2>
        <div class="row wrap">
          <button type="button" class="btn btn-sm" id="btn-gerenciar-cats" data-tooltip="Criar, renomear ou desativar categorias de saída e subcategorias de entrada em Configurações">
            ${icon('gear', 15)}Gerenciar categorias
          </button>
          <button type="button" class="btn btn-sm btn-primary" id="btn-lanc-novo">${icon('plus', 15)}Novo</button>
        </div>
      </div>

      <div class="grid-2" style="gap:10px;">
        <input id="f-busca" type="search" placeholder="Buscar por descrição ou categoria..." value="${escapeHtml(filtros.busca)}" enterkeyhint="search">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;">
          <select id="f-tipo" aria-label="Filtrar por tipo">
            <option value="">Todos tipos</option>
            <option value="entrada" ${filtros.tipo === 'entrada' ? 'selected' : ''}>Entradas</option>
            <option value="saida" ${filtros.tipo === 'saida' ? 'selected' : ''}>Saídas</option>
          </select>
          <select id="f-status" aria-label="Filtrar por status">
            <option value="">Todos status</option>
            <option value="realizado" ${filtros.status === 'realizado' ? 'selected' : ''}>Realizado</option>
            <option value="previsto" ${filtros.status === 'previsto' ? 'selected' : ''}>Previsto</option>
          </select>
          <select id="f-forma" aria-label="Filtrar por forma">
            <option value="">Todas formas</option>
            <option value="cartao" ${filtros.forma_pagamento === 'cartao' ? 'selected' : ''}>Cartão</option>
            <option value="pix_dinheiro" ${filtros.forma_pagamento === 'pix_dinheiro' ? 'selected' : ''}>Pix/dinheiro</option>
          </select>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;">
        <select id="f-grupo" aria-label="Filtrar por grupo">
          <option value="">Todos os grupos</option>
          ${GRUPOS.map((g) => `<option value="${escapeHtml(g.nome)}" ${filtros.grupo === g.nome ? 'selected' : ''}>${escapeHtml(g.nome)}</option>`).join('')}
        </select>
        <select id="f-cat" aria-label="Filtrar por categoria">
          ${renderCategoriaOptions()}
        </select>
        <select id="f-cartao" aria-label="Filtrar por cartão">
          ${renderCartaoOptions()}
        </select>
        <button type="button" class="btn btn-sm" id="f-limpar" data-tooltip="Resetar todos os filtros e a busca">${icon('reset', 14)}Limpar filtros</button>
      </div>

      <div id="lanc-summary" class="summary-strip"></div>
    </section>

    <section id="lanc-results" class="panel"></section>
  `;

  function updateResults() {
    const lista = filterLancamentos(snap.Lancamentos, { ...filtros, mes })
      .sort((a, b) => b.data.localeCompare(a.data));

    const entradas = roundMoney(lista.filter((l) => l.tipo === 'entrada').reduce((a, b) => a + b.valor, 0));
    const saidas = roundMoney(lista.filter((l) => l.tipo === 'saida').reduce((a, b) => a + b.valor, 0));
    const saldo = roundMoney(entradas - saidas);

    const summaryEl = document.getElementById('lanc-summary');
    summaryEl.innerHTML = `
      <span class="muted"><strong>${lista.length}</strong> lançamento(s) exibido(s)</span>
      <div class="summary-metrics num">
        <span class="val-in" data-tooltip="Soma das entradas exibidas nos filtros atuais">Entradas: + ${formatBRL(entradas)}</span>
        <span class="val-out" data-tooltip="Soma das saídas exibidas nos filtros atuais">Saídas: − ${formatBRL(saidas)}</span>
        <span class="${saldo < 0 ? 'val-warn' : ''}" data-tooltip="Entradas menos saídas exibidas">Saldo: ${formatBRL(saldo)}</span>
      </div>
    `;

    const resultsEl = document.getElementById('lanc-results');
    resultsEl.innerHTML = lista.length === 0
      ? `
        <div class="empty-state">
          <strong>Nenhum lançamento encontrado neste mês</strong>
          <p class="muted" style="margin:0;">Ajuste os filtros ou registre um novo lançamento.</p>
          <div class="row wrap" style="justify-content:center;">
            <button type="button" class="btn btn-primary" id="btn-empty-novo">${icon('plus', 15)}Novo lançamento</button>
            <button type="button" class="btn" id="btn-empty-lote">${icon('rows', 15)}Vários lançamentos</button>
          </div>
        </div>
      `
      : `
        <div class="table-list-head">
          <span>Data, descrição e classificação</span>
          <span>Valor e ações</span>
        </div>
        <div class="list">
          ${lista.map((l) => {
            const card = l.cartao_id ? cartaoById.get(l.cartao_id) : null;
            const metaParts = l.tipo === 'entrada'
              ? ['Entrada', l.categoria || 'Sem subcategoria']
              : [l.grupo, l.categoria || 'Sem categoria', l.forma_pagamento === 'cartao' ? (card?.nome || 'Cartão') : 'Pix/dinheiro'];
            const isConfirming = confirmId === l.id;
            return `
              <div class="row-item" style="flex-direction:column;align-items:stretch;gap:8px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
                  <div class="row-main">
                    <div class="row-title">
                      ${escapeHtml(l.descricao || l.categoria || 'Sem descrição')}
                      ${l.parcela ? `<span class="badge">${escapeHtml(l.parcela)}</span>` : ''}
                      ${l.status === 'previsto' ? `<span class="st" data-tooltip="Ainda previsto — clique em Confirmar para efetivar com o valor real">${icon('clock', 12)}previsto</span>` : ''}
                    </div>
                    <div class="row-sub meta-items">
                      <span class="num">${formatDataBR(l.data)}</span>
                      ${card ? `<span class="meta-chip"><span class="dot" style="background:${escapeHtml(card.cor)}"></span>${escapeHtml(metaParts[2])}</span>` : ''}
                      ${metaParts.slice(0, card ? 2 : metaParts.length).map((part) => `<span>${escapeHtml(part)}</span>`).join('')}
                    </div>
                  </div>
                  <div class="row-right" style="flex-direction:column;align-items:flex-end;gap:6px;">
                    <strong class="num row-amount ${l.tipo === 'entrada' ? 'val-in' : 'val-out'}">
                      ${l.tipo === 'entrada' ? '+' : '−'} ${formatBRL(l.valor)}
                    </strong>
                    <div class="row" style="gap:6px;">
                      ${l.status === 'previsto' ? `<button type="button" class="btn btn-primary btn-sm" data-open-confirm="${escapeHtml(l.id)}" data-tooltip="Efetivar lançamento previsto ajustando o valor real se necessário">Confirmar</button>` : ''}
                      <button type="button" class="btn btn-sm" data-edit="${escapeHtml(l.id)}" data-tooltip="Editar dados deste lançamento">Editar</button>
                      <button type="button" class="btn btn-danger btn-sm btn-icon" data-del="${escapeHtml(l.id)}" aria-label="Excluir lançamento" data-tooltip="Excluir este lançamento">${icon('trash', 14)}</button>
                    </div>
                  </div>
                </div>
                ${isConfirming ? `
                  <form class="confirm-inline" data-confirm-form="${escapeHtml(l.id)}" style="display:flex;gap:8px;align-items:center;background:var(--sunken);padding:10px;border-radius:var(--r-sm);flex-wrap:wrap;">
                    <label class="field-label" style="white-space:nowrap;">Valor real (R$)</label>
                    <input type="text" inputmode="decimal" name="valorReal" value="${escapeHtml(formatBRLInput(l.valor))}" required style="flex:1;min-width:120px;">
                    <button type="submit" class="btn btn-primary btn-sm">Efetivar</button>
                    <button type="button" class="btn btn-sm" data-cancel-confirm>Cancelar</button>
                  </form>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>
      `;

    bindResultEvents();
  }

  function bindResultEvents() {
    document.getElementById('btn-empty-novo')?.addEventListener('click', () => navigate('novo'));
    document.getElementById('btn-empty-lote')?.addEventListener('click', () => navigate('lancamentos', 'aba=lote'));
    root.querySelectorAll('[data-edit]').forEach((b) =>
      b.addEventListener('click', () => navigate('novo', `edit=${encodeURIComponent(b.dataset.edit)}`))
    );
    root.querySelectorAll('[data-open-confirm]').forEach((b) =>
      b.addEventListener('click', () => { confirmId = b.dataset.openConfirm; updateResults(); })
    );
    root.querySelectorAll('[data-cancel-confirm]').forEach((b) =>
      b.addEventListener('click', () => { confirmId = null; updateResults(); })
    );
    root.querySelectorAll('[data-confirm-form]').forEach((formEl) =>
      formEl.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = formEl.dataset.confirmForm;
        const alvo = snap.Lancamentos.find((l) => l.id === id);
        if (!alvo) return;
        const valorReal = formEl.elements.valorReal.value;
        const submitBtn = formEl.querySelector('button[type="submit"]');
        await runWithBusy(submitBtn, async () => {
          try {
            const atualizado = confirmarPrevisto(alvo, valorReal);
            await data.saveLancamento(atualizado);
            confirmId = null;
            showToast('Lançamento efetivado!');
            render();
          } catch (err) {
            if (err.name === 'AuthExpiredError') onAuthExpired(err);
            else showToast(err.message);
          }
        }, { container: formEl.closest('.row-item') });
      })
    );
    root.querySelectorAll('[data-del]').forEach((b) =>
      b.addEventListener('click', () => {
        const id = b.dataset.del;
        const alvo = snap.Lancamentos.find((l) => l.id === id);
        const msg = alvo?.recorrencia_id && alvo?.status === 'previsto'
          ? 'Remover este previsto apenas deste mês? (Não será recriado automaticamente neste mês.)'
          : 'Excluir este lançamento?';
        if (!window.confirm(msg)) return;
        runWithBusy(b, async () => {
          try {
            await data.deleteLancamento(id);
            showToast(alvo?.recorrencia_id && alvo?.status === 'previsto' ? 'Previsto dispensado neste mês.' : 'Lançamento excluído.');
            render();
          } catch (err) {
            if (err.name === 'AuthExpiredError') onAuthExpired(err);
            else showToast(err.message);
          }
        }, { container: b.closest('.row-item') });
      })
    );
  }

  root.querySelectorAll('[data-lanc-aba]').forEach((b) =>
    b.addEventListener('click', () => {
      const dest = b.dataset.lancAba;
      navigate('lancamentos', dest === 'lote' ? 'aba=lote' : '');
    })
  );
  root.querySelectorAll('[data-sub]').forEach((b) =>
    b.addEventListener('click', () => navigate(b.dataset.sub))
  );
  document.getElementById('btn-gerenciar-cats')?.addEventListener('click', () => navigate('config', 'aba=categorias'));
  document.getElementById('btn-lanc-novo')?.addEventListener('click', () => navigate('novo'));

  function syncCatDropdown() {
    const catSel = document.getElementById('f-cat');
    if (catSel) catSel.innerHTML = renderCategoriaOptions();
  }

  document.getElementById('f-busca')?.addEventListener('input', (e) => { filtros.busca = e.target.value; updateResults(); });
  document.getElementById('f-tipo')?.addEventListener('change', (e) => { filtros.tipo = e.target.value; syncCatDropdown(); updateResults(); });
  document.getElementById('f-status')?.addEventListener('change', (e) => { filtros.status = e.target.value; updateResults(); });
  document.getElementById('f-forma')?.addEventListener('change', (e) => { filtros.forma_pagamento = e.target.value; updateResults(); });
  document.getElementById('f-grupo')?.addEventListener('change', (e) => { filtros.grupo = e.target.value; syncCatDropdown(); updateResults(); });
  document.getElementById('f-cat')?.addEventListener('change', (e) => { filtros.categoria = e.target.value; updateResults(); });
  document.getElementById('f-cartao')?.addEventListener('change', (e) => { filtros.cartao_id = e.target.value; updateResults(); });
  document.getElementById('f-limpar')?.addEventListener('click', () => {
    Object.assign(filtros, { tipo: '', grupo: '', categoria: '', forma_pagamento: '', cartao_id: '', status: '', busca: '' });
    document.getElementById('f-busca').value = '';
    document.getElementById('f-tipo').value = '';
    document.getElementById('f-status').value = '';
    document.getElementById('f-forma').value = '';
    document.getElementById('f-grupo').value = '';
    syncCatDropdown();
    document.getElementById('f-cat').value = '';
    document.getElementById('f-cartao').value = '';
    updateResults();
  });

  updateResults();
}
