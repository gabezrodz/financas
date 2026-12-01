import { GRUPOS } from '../../core/schema.js';
import { parseValorBRL } from './lancamentos-domain.js';
import { calcularResumoMes } from '../dashboard/dashboard-domain.js';
import { icon } from '../../shared/icons.js';
import { runWithBusy } from '../../core/api-activity.js';
import { escapeHtml, formatBRL, formatBRLInput, formatBRLShort, formatDataBR, todayISO } from '../../shared/format.js';

function openSaveSuccessPopup({
  titulo,
  descricao,
  valor,
  tipo,
  dataISO,
  detalhe,
  secondaryLabel,
  onSecondary,
  onContinue,
}) {
  document.querySelectorAll('.save-popup-backdrop').forEach((el) => el.remove());

  const isSaida = tipo === 'saida';
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop save-popup-backdrop';
  backdrop.innerHTML = `
    <div class="modal-panel save-popup" role="dialog" aria-modal="true" aria-labelledby="save-popup-title">
      <div class="save-popup-head">
        <span class="save-popup-check" aria-hidden="true">${icon('check', 20)}</span>
        <div class="grow">
          <h2 class="card-title" id="save-popup-title">${escapeHtml(titulo)}</h2>
          <p class="note">Registrado com sucesso na planilha.</p>
        </div>
        <button type="button" class="btn btn-sm btn-icon btn-ghost" data-popup-close aria-label="Fechar">${icon('x', 14)}</button>
      </div>
      <div class="save-popup-summary">
        <div class="row" style="justify-content:space-between;align-items:baseline;">
          <strong>${escapeHtml(descricao)}</strong>
          <strong class="num ${isSaida ? 'val-out' : 'val-in'}">${isSaida ? '− ' : '+ '}${formatBRL(valor)}</strong>
        </div>
        <div class="muted meta-items">
          <span class="num">${formatDataBR(dataISO)}</span>
          ${detalhe.map((d) => `<span>${escapeHtml(d)}</span>`).join('')}
        </div>
      </div>
      <div class="save-popup-actions">
        <button type="button" class="btn" data-popup-secondary>${escapeHtml(secondaryLabel)}</button>
        <button type="button" class="btn btn-primary" data-popup-continue>Adicionar outro</button>
      </div>
    </div>
  `;

  const closeAndContinue = () => {
    backdrop.remove();
    onContinue?.();
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeAndContinue();
  });
  backdrop.querySelector('[data-popup-close]')?.addEventListener('click', closeAndContinue);
  backdrop.querySelector('[data-popup-continue]')?.addEventListener('click', closeAndContinue);
  backdrop.querySelector('[data-popup-secondary]')?.addEventListener('click', () => {
    backdrop.remove();
    onSecondary?.();
  });

  document.body.appendChild(backdrop);
  backdrop.querySelector('[data-popup-continue]')?.focus();
}

export async function renderNovoLancamentoView(root, ctx) {
  const { data, mes, params, navigate, render, showToast, onAuthExpired } = ctx;
  const snap = await data.getAllSnapshot();
  const cartoesAtivos = snap.Cartoes.filter((c) => c.ativo !== false);
  const categoriasAtivas = snap.Categorias.filter((c) => c.ativa !== false);
  const contasAtivas = snap.Contas.filter((c) => c.ativa !== false);

  const editId = params.get('edit');
  const editItem = editId ? snap.Lancamentos.find((l) => l.id === editId) : null;

  // Ao editar histórico, mantém visível cartão/categoria mesmo se desativados (escopo §5.7)
  const cartoesDisponiveis = cartoesAtivos.slice();
  if (editItem?.cartao_id && !cartoesDisponiveis.some((c) => c.id === editItem.cartao_id)) {
    const inativo = snap.Cartoes.find((c) => c.id === editItem.cartao_id);
    if (inativo) cartoesDisponiveis.push(inativo);
  }

  const form = editItem
    ? {
        id: editItem.id,
        tipo: editItem.tipo,
        status: editItem.status === 'dispensado' ? 'previsto' : editItem.status,
        valor: formatBRLInput(editItem.valor),
        data: editItem.data,
        descricao: editItem.descricao,
        forma_pagamento: editItem.forma_pagamento || 'pix_dinheiro',
        cartao_id: editItem.cartao_id || (cartoesDisponiveis[0]?.id || ''),
        grupo: editItem.grupo || GRUPOS[0].nome,
        categoria: editItem.categoria || '',
        conta_id: editItem.conta_id || '',
        recorrencia_id: editItem.recorrencia_id || '',
        parcela: editItem.parcela || '',
        repetir: false,
        modalidade: 'temporaria',
        total_parcelas: '10',
        valor_variavel: false,
        createdRecId: '',
      }
    : ctx.state.draftNovo || {
        id: '',
        tipo: params.get('tipo') === 'entrada' ? 'entrada' : 'saida',
        status: params.get('status') === 'previsto' ? 'previsto' : 'realizado',
        valor: '',
        data: params.get('mes') ? `${params.get('mes')}-05` : todayISO(),
        descricao: '',
        forma_pagamento: cartoesDisponiveis.length > 0 ? 'cartao' : 'pix_dinheiro',
        cartao_id: cartoesDisponiveis[0]?.id || '',
        grupo: GRUPOS[0].nome,
        categoria: '',
        conta_id: '',
        repetir: false,
        modalidade: 'temporaria',
        total_parcelas: '10',
        valor_variavel: false,
        createdRecId: '',
      };

  if (!editItem) ctx.state.draftNovo = form;

  const resumoMes = calcularResumoMes(mes, {
    lancamentos: snap.Lancamentos,
    recorrentes: snap.Recorrentes,
    cartoes: snap.Cartoes,
    porcentagens: snap.config.porcentagens,
  });

  function getCatsForForm() {
    const base = form.tipo === 'entrada'
      ? categoriasAtivas.filter((c) => c.tipo === 'entrada').map((c) => ({ nome: c.categoria, ativa: true }))
      : categoriasAtivas.filter((c) => c.tipo === 'saida' && c.grupo === form.grupo).map((c) => ({ nome: c.categoria, ativa: true }));

    if (
      editItem &&
      editItem.categoria &&
      editItem.tipo === form.tipo &&
      (form.tipo === 'entrada' || editItem.grupo === form.grupo) &&
      !base.some((c) => c.nome === editItem.categoria)
    ) {
      base.push({ nome: editItem.categoria, ativa: false });
    }
    return base;
  }

  function safeParseValor() {
    try {
      return parseValorBRL(form.valor);
    } catch {
      return 0;
    }
  }

  function renderPreviewHTML() {
    const isSaida = form.tipo === 'saida';
    const valorNum = safeParseValor();
    const grupoResumo = resumoMes.porGrupo.find((g) => g.nome === form.grupo) || resumoMes.porGrupo[0];
    const antes = grupoResumo ? grupoResumo.total : 0;
    const depois = antes + (isSaida ? valorNum : 0);
    const alvo = grupoResumo ? grupoResumo.alvo : 0;
    const escala = Math.max(alvo, depois, 1);
    const cardSel = cartoesDisponiveis.find((c) => c.id === form.cartao_id);
    const formaTxt = form.forma_pagamento === 'cartao' ? (cardSel?.nome || 'Cartão') : 'Pix e dinheiro';

    return `
      <h2 class="card-title">Prévia</h2>
      <div>
        <div class="kpi-val ${isSaida ? 'val-out' : 'val-in'}">
          ${isSaida ? '− ' : '+ '}${formatBRL(valorNum)}
        </div>
        <div style="font-weight:600;margin-top:4px;">${escapeHtml(form.descricao || 'Sem descrição')}</div>
        <div class="muted" style="margin-top:2px;">
          ${isSaida ? `${escapeHtml(form.grupo)} · ${escapeHtml(form.categoria || 'Sem categoria')} · ${escapeHtml(formaTxt)}` : `Entrada · ${escapeHtml(form.categoria || 'Sem subcategoria')}`}
          ${form.status === 'previsto' ? ' · previsto' : ''}
        </div>
      </div>

      ${isSaida && grupoResumo ? `
        <div style="border-top:1px solid var(--line);padding-top:12px;">
          <div class="row-sub" style="justify-content:space-between;margin-bottom:6px;">
            <span>Impacto em <strong>${escapeHtml(form.grupo)}</strong> (${grupoResumo.porcentagem}%)</span>
            <span class="num">Alvo ${formatBRLShort(alvo)}</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${Math.min(100, (depois / escala) * 100).toFixed(1)}%;background:${grupoResumo.cor};"></div>
            ${alvo > 0 ? `<div class="bar-target" style="left:${Math.min(100, (alvo / escala) * 100).toFixed(1)}%;"></div>` : ''}
          </div>
          <div style="font-size:13px;margin-top:8px;color:${depois > alvo && alvo > 0 ? 'var(--warn)' : 'var(--accent)'};">
            ${alvo === 0
              ? 'Cadastre entradas no mês para calcular o alvo em reais.'
              : depois > alvo
                ? `Fica acima do alvo em ${formatBRLShort(depois - alvo)}`
                : `Ainda sobram ${formatBRLShort(alvo - depois)} no alvo do grupo`}
          </div>
        </div>
      ` : ''}
    `;
  }

  function updateDynamicText() {
    const preview = document.getElementById('nl-preview');
    if (preview) preview.innerHTML = renderPreviewHTML();
    const parcSummary = document.getElementById('nl-parc-summary');
    if (parcSummary) {
      const nParc = parseInt(form.total_parcelas, 10) || 0;
      const valorNum = safeParseValor();
      parcSummary.textContent = nParc > 0 && valorNum > 0
        ? `${nParc} parcelas de ${formatBRL(valorNum)} · total ${formatBRL(valorNum * nParc)}`
        : 'Informe valor da parcela e quantidade.';
    }
  }

  function draw() {
    const isSaida = form.tipo === 'saida';
    const catList = getCatsForForm();
    if (catList.length > 0 && !catList.some((c) => c.nome === form.categoria)) {
      form.categoria = catList[0].nome;
    }

    root.innerHTML = `
      <div class="grid-form">
        <form id="form-lancamento" class="panel" style="gap:14px;">
          <div class="hrow">
            <h2>${editItem ? 'Editar lançamento' : 'Novo lançamento'}</h2>
            ${editItem
              ? `<button type="button" class="btn btn-sm" id="btn-cancel-edit">Cancelar</button>`
              : `<button type="button" class="btn btn-sm btn-ghost" id="btn-reset-novo" data-tooltip="Limpar todos os campos do formulário">${icon('reset', 14)}Limpar</button>`}
          </div>

          <div class="grid-2" style="gap:10px;">
            <div class="field">
              <span class="field-label">Tipo</span>
              <div class="seg full">
                <button type="button" class="seg-btn ${isSaida ? 'active' : ''}" aria-pressed="${isSaida}" data-tipo="saida">Saída</button>
                <button type="button" class="seg-btn ${!isSaida ? 'active' : ''}" aria-pressed="${!isSaida}" data-tipo="entrada">Entrada</button>
              </div>
            </div>
            <div class="field">
              <span class="field-label">Status</span>
              <div class="seg full">
                <button type="button" class="seg-btn ${form.status === 'realizado' ? 'active' : ''}" aria-pressed="${form.status === 'realizado'}" data-status="realizado">Realizado</button>
                <button type="button" class="seg-btn ${form.status === 'previsto' ? 'active' : ''}" aria-pressed="${form.status === 'previsto'}" data-status="previsto">Previsto</button>
              </div>
            </div>
          </div>

          <div class="grid-2" style="gap:10px;">
            <div class="field">
              <label class="field-label" for="nl-valor">${form.repetir && form.modalidade === 'temporaria' ? 'Valor da parcela (R$)' : 'Valor (R$)'}</label>
              <div class="big-input" style="color:${isSaida ? 'var(--ink)' : 'var(--pos)'};">
                <span>R$</span>
                <input id="nl-valor" class="num" type="text" inputmode="decimal" placeholder="0,00" value="${escapeHtml(form.valor)}" required>
              </div>
            </div>
            <div class="field">
              <label class="field-label" for="nl-data">Data ${isSaida && form.forma_pagamento === 'cartao' ? '(data da compra)' : ''}</label>
              <input id="nl-data" type="date" value="${escapeHtml(form.data)}" required style="height:56px;">
            </div>
          </div>

          <div class="field">
            <label class="field-label" for="nl-desc">Descrição</label>
            <input id="nl-desc" type="text" placeholder="Ex.: Mercado, iFood, Salário" value="${escapeHtml(form.descricao)}" enterkeyhint="done">
          </div>

          ${isSaida ? `
            <div class="field">
              <span class="field-label">Forma de pagamento</span>
              <div class="chips">
                <button type="button" class="chip ${form.forma_pagamento === 'cartao' ? 'active' : ''}" data-forma="cartao">Cartão</button>
                <button type="button" class="chip ${form.forma_pagamento === 'pix_dinheiro' ? 'active' : ''}" data-forma="pix_dinheiro">Pix e dinheiro</button>
              </div>
            </div>

            ${form.forma_pagamento === 'cartao' ? `
              <div class="field">
                <span class="field-label">Cartão</span>
                ${cartoesDisponiveis.length === 0
                  ? `<div class="muted">Nenhum cartão cadastrado. <button type="button" class="btn btn-sm" id="go-cfg-cards">Cadastrar em Configurações</button></div>`
                  : `<div class="chips">
                      ${cartoesDisponiveis.map((c) => `
                        <button type="button" class="chip ${form.cartao_id === c.id ? 'ring' : ''}" data-cartao="${escapeHtml(c.id)}">
                          <span class="dot" style="background:${escapeHtml(c.cor)}"></span>${escapeHtml(c.nome)}${c.ativo === false ? ' (desativado)' : ''}
                        </button>
                      `).join('')}
                    </div>`}
              </div>
            ` : ''}

            <div class="field">
              <span class="field-label">Grupo</span>
              <div class="chips">
                ${GRUPOS.map((g) => `
                  <button type="button" class="chip ${form.grupo === g.nome ? 'ring' : ''}" data-grupo="${escapeHtml(g.nome)}">
                    <span class="dot" style="background:${g.cor}"></span>${escapeHtml(g.nome)}
                  </button>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <div class="field">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <span class="field-label">${isSaida ? 'Categoria' : 'Subcategoria de entrada'}</span>
              <button type="button" class="btn btn-sm" id="go-cfg-cats-always" data-tooltip="Criar, renomear ou desativar categorias em Configurações">${icon('gear', 14)}Gerenciar</button>
            </div>
            ${catList.length === 0
              ? `<div class="muted">Nenhuma categoria cadastrada neste grupo. Clique em "Gerenciar" acima para criar.</div>`
              : `<div class="chips">
                  ${catList.map((c) => `
                    <button type="button" class="chip ${form.categoria === c.nome ? 'active' : ''}" data-cat="${escapeHtml(c.nome)}">${escapeHtml(c.nome)}${c.ativa ? '' : ' (desativada)'}</button>
                  `).join('')}
                </div>`}
          </div>

          ${contasAtivas.length > 0 ? `
            <div class="field">
              <label class="field-label" for="nl-conta">Conta (opcional)</label>
              <select id="nl-conta">
                <option value="">Sem conta vinculada</option>
                ${contasAtivas.map((c) => `<option value="${escapeHtml(c.id)}" ${form.conta_id === c.id ? 'selected' : ''}>${escapeHtml(c.nome)}</option>`).join('')}
              </select>
            </div>
          ` : ''}

          ${!editItem ? `
            <div style="border-top:1px solid var(--line);padding-top:12px;display:flex;flex-direction:column;gap:10px;">
              <label style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;min-height:44px;">
                <span style="font-weight:600;font-size:14px;">Repetir todo mês</span>
                <input id="nl-repetir" type="checkbox" ${form.repetir ? 'checked' : ''} style="width:22px;height:22px;min-height:auto;">
              </label>

              ${form.repetir ? `
                <div class="seg">
                  <button type="button" class="seg-btn ${form.modalidade === 'permanente' ? 'active' : ''}" data-mod="permanente">Permanente</button>
                  <button type="button" class="seg-btn ${form.modalidade === 'temporaria' ? 'active' : ''}" data-mod="temporaria">Temporária (parcelas)</button>
                </div>
                ${form.modalidade === 'temporaria' ? `
                  <div class="field">
                    <label class="field-label" for="nl-parcelas">Total de parcelas</label>
                    <input id="nl-parcelas" type="number" inputmode="numeric" min="2" max="120" value="${escapeHtml(form.total_parcelas)}">
                    <span id="nl-parc-summary" class="muted"></span>
                  </div>
                ` : `
                  <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--muted);cursor:pointer;">
                    <input id="nl-variavel" type="checkbox" ${form.valor_variavel ? 'checked' : ''} style="width:18px;height:18px;min-height:auto;">
                    Valor variável (ex.: água, luz — confirma o real depois)
                  </label>
                `}
              ` : ''}
            </div>
          ` : ''}

          <button type="submit" class="btn btn-primary" style="width:100%;">
            ${editItem ? 'Salvar alterações' : form.repetir ? 'Salvar recorrente e lançamento do mês' : 'Salvar lançamento'}
          </button>
        </form>

        <aside id="nl-preview" class="card" style="display:flex;flex-direction:column;gap:14px;"></aside>
      </div>
    `;

    updateDynamicText();
    bindEvents();
  }

  function bindEvents() {
    root.querySelectorAll('[data-tipo]').forEach((b) =>
      b.addEventListener('click', () => { form.tipo = b.dataset.tipo; form.categoria = ''; draw(); })
    );
    root.querySelectorAll('[data-status]').forEach((b) =>
      b.addEventListener('click', () => { form.status = b.dataset.status; draw(); })
    );
    root.querySelectorAll('[data-forma]').forEach((b) =>
      b.addEventListener('click', () => { form.forma_pagamento = b.dataset.forma; draw(); })
    );
    root.querySelectorAll('[data-cartao]').forEach((b) =>
      b.addEventListener('click', () => { form.cartao_id = b.dataset.cartao; draw(); })
    );
    root.querySelectorAll('[data-grupo]').forEach((b) =>
      b.addEventListener('click', () => { form.grupo = b.dataset.grupo; form.categoria = ''; draw(); })
    );
    root.querySelectorAll('[data-cat]').forEach((b) =>
      b.addEventListener('click', () => { form.categoria = b.dataset.cat; draw(); })
    );
    root.querySelectorAll('[data-mod]').forEach((b) =>
      b.addEventListener('click', () => { form.modalidade = b.dataset.mod; draw(); })
    );

    // Atualiza prévia sem reconstruir o formulário (preserva foco e cliques em botões/chips)
    document.getElementById('nl-valor')?.addEventListener('input', (e) => { form.valor = e.target.value; updateDynamicText(); });
    document.getElementById('nl-data')?.addEventListener('change', (e) => { form.data = e.target.value; });
    document.getElementById('nl-desc')?.addEventListener('input', (e) => { form.descricao = e.target.value; updateDynamicText(); });
    document.getElementById('nl-conta')?.addEventListener('change', (e) => { form.conta_id = e.target.value; });
    document.getElementById('nl-repetir')?.addEventListener('change', (e) => { form.repetir = e.target.checked; draw(); });
    document.getElementById('nl-parcelas')?.addEventListener('input', (e) => { form.total_parcelas = e.target.value; updateDynamicText(); });
    document.getElementById('nl-variavel')?.addEventListener('change', (e) => { form.valor_variavel = e.target.checked; });
    document.getElementById('go-cfg-cards')?.addEventListener('click', () => navigate('config', 'aba=cartoes'));
    document.getElementById('go-cfg-cats-always')?.addEventListener('click', () => navigate('config', form.tipo === 'entrada' ? 'aba=entradas' : 'aba=categorias'));
    document.getElementById('btn-cancel-edit')?.addEventListener('click', () => navigate('lancamentos'));
    document.getElementById('btn-reset-novo')?.addEventListener('click', () => {
      Object.assign(form, {
        tipo: 'saida',
        status: 'realizado',
        valor: '',
        data: todayISO(),
        descricao: '',
        forma_pagamento: cartoesDisponiveis.length > 0 ? 'cartao' : 'pix_dinheiro',
        cartao_id: cartoesDisponiveis[0]?.id || '',
        grupo: GRUPOS[0].nome,
        categoria: '',
        conta_id: '',
        repetir: false,
        modalidade: 'temporaria',
        total_parcelas: '10',
        valor_variavel: false,
        createdRecId: '',
      });
      showToast('Formulário limpo.');
      draw();
    });

    document.getElementById('form-lancamento')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = e.currentTarget.querySelector('button[type="submit"]');
      await runWithBusy(submitBtn, async () => {
        try {
          const valor = parseValorBRL(form.valor);
          if (form.repetir && !editItem) {
            const dia = Number(form.data.slice(8, 10)) || 1;
            const recPayload = {
              id: form.createdRecId || undefined,
              descricao: form.descricao || form.categoria || 'Recorrente',
              tipo: form.tipo,
              valor_estimado: valor,
              valor_variavel: form.modalidade === 'permanente' ? form.valor_variavel : false,
              forma_pagamento: form.tipo === 'saida' ? form.forma_pagamento : '',
              cartao_id: form.tipo === 'saida' && form.forma_pagamento === 'cartao' ? form.cartao_id : '',
              grupo: form.tipo === 'saida' ? form.grupo : '',
              categoria: form.categoria,
              dia_vencimento: dia,
              modalidade: form.modalidade,
              total_parcelas: form.modalidade === 'temporaria' ? Number(form.total_parcelas) : null,
              parcela_inicial: 1,
              data_inicio: form.data,
              ativa: true,
            };
            const rec = form.createdRecId
              ? { ...recPayload, id: form.createdRecId }
              : await data.saveRecorrente(recPayload);
            form.createdRecId = rec.id;

            await data.saveLancamento({
              data: form.data,
              tipo: form.tipo,
              valor,
              descricao: rec.descricao,
              forma_pagamento: rec.forma_pagamento,
              cartao_id: rec.cartao_id,
              grupo: rec.grupo,
              categoria: rec.categoria,
              status: form.status,
              recorrencia_id: rec.id,
              parcela: rec.modalidade === 'temporaria' ? `1/${rec.total_parcelas}` : '',
              conta_id: form.conta_id,
            });
            const savedDesc = rec.descricao;
            const savedData = form.data;
            const savedTipo = form.tipo;
            const savedGrupo = rec.grupo;
            const savedCat = rec.categoria;
            const savedMod = rec.modalidade === 'temporaria'
              ? `Parcela 1/${rec.total_parcelas}`
              : 'Recorrente mensal';

            ctx.state.draftNovo = {
              ...form,
              id: '',
              valor: '',
              descricao: '',
              createdRecId: '',
            };
            await render();
            openSaveSuccessPopup({
              titulo: 'Recorrente salva!',
              descricao: savedDesc,
              valor,
              tipo: savedTipo,
              dataISO: savedData,
              detalhe: [savedTipo === 'saida' ? savedGrupo : 'Entrada', savedCat, savedMod].filter(Boolean),
              secondaryLabel: 'Ver recorrentes',
              onSecondary: () => navigate('recorrentes'),
              onContinue: () => document.getElementById('nl-valor')?.focus(),
            });
            return;
          }

          const savedDesc = form.descricao || form.categoria || 'Sem descrição';
          const savedData = form.data;
          const savedTipo = form.tipo;
          const savedGrupo = form.tipo === 'saida' ? form.grupo : '';
          const savedCat = form.categoria;
          const savedStatus = form.status;

          await data.saveLancamento({
            id: form.id || undefined,
            data: savedData,
            tipo: savedTipo,
            valor,
            descricao: savedDesc,
            forma_pagamento: savedTipo === 'saida' ? form.forma_pagamento : '',
            cartao_id: savedTipo === 'saida' && form.forma_pagamento === 'cartao' ? form.cartao_id : '',
            grupo: savedGrupo,
            categoria: savedCat,
            status: savedStatus,
            recorrencia_id: form.recorrencia_id || '',
            parcela: form.parcela || '',
            conta_id: form.conta_id,
          });
          if (editItem) {
            ctx.state.draftNovo = null;
            showToast('Lançamento atualizado!');
            navigate('lancamentos');
            return;
          }
          ctx.state.draftNovo = {
            ...form,
            id: '',
            valor: '',
            descricao: '',
            createdRecId: '',
          };
          await render();
          openSaveSuccessPopup({
            titulo: 'Lançamento salvo!',
            descricao: savedDesc,
            valor,
            tipo: savedTipo,
            dataISO: savedData,
            detalhe: [
              savedTipo === 'saida' ? savedGrupo : 'Entrada',
              savedCat,
              savedStatus === 'previsto' ? 'Previsto' : 'Realizado',
            ].filter(Boolean),
            secondaryLabel: 'Ver lançamentos',
            onSecondary: () => navigate('lancamentos'),
            onContinue: () => document.getElementById('nl-valor')?.focus(),
          });
        } catch (err) {
          if (err.name === 'AuthExpiredError') {
            onAuthExpired(err);
          } else {
            showToast(err.message || 'Erro ao salvar.');
          }
        }
      });
    });
  }

  draw();
}
