import { GRUPOS } from '../domain/schema.js';
import { parseValorBRL } from '../domain/lancamentos.js';
import { calcularResumoMes } from '../domain/dashboard.js';
import { escapeHtml, formatBRL, formatBRLInput, formatBRLShort, todayISO } from './format.js';

export async function renderNovoLancamentoView(root, ctx) {
  const { data, mes, params, navigate, showToast, onAuthExpired } = ctx;
  const snap = await data.getAllSnapshot();
  const cartoesAtivos = snap.Cartoes.filter((c) => c.ativo !== false);
  const categoriasAtivas = snap.Categorias.filter((c) => c.ativa !== false);
  const contasAtivas = snap.Contas.filter((c) => c.ativa !== false);

  const editId = params.get('edit');
  const editItem = editId ? snap.Lancamentos.find((l) => l.id === editId) : null;

  // Preserva rascunho em caso de erro de autenticação/rede (Review Focus #5)
  const form = editItem
    ? {
        id: editItem.id,
        tipo: editItem.tipo,
        status: editItem.status === 'dispensado' ? 'previsto' : editItem.status,
        valor: formatBRLInput(editItem.valor),
        data: editItem.data,
        descricao: editItem.descricao,
        forma_pagamento: editItem.forma_pagamento || 'pix_dinheiro',
        cartao_id: editItem.cartao_id || (cartoesAtivos[0]?.id || ''),
        grupo: editItem.grupo || GRUPOS[0].nome,
        categoria: editItem.categoria || '',
        conta_id: editItem.conta_id || '',
        recorrencia_id: editItem.recorrencia_id || '',
        parcela: editItem.parcela || '',
        repetir: false,
        modalidade: 'temporaria',
        total_parcelas: '10',
        valor_variavel: false,
      }
    : ctx.state.draftNovo || {
        id: '',
        tipo: params.get('tipo') === 'entrada' ? 'entrada' : 'saida',
        status: params.get('status') === 'previsto' ? 'previsto' : 'realizado',
        valor: '',
        data: params.get('mes') ? `${params.get('mes')}-05` : todayISO(),
        descricao: '',
        forma_pagamento: cartoesAtivos.length > 0 ? 'cartao' : 'pix_dinheiro',
        cartao_id: cartoesAtivos[0]?.id || '',
        grupo: GRUPOS[0].nome,
        categoria: '',
        conta_id: '',
        repetir: false,
        modalidade: 'temporaria',
        total_parcelas: '10',
        valor_variavel: false,
      };

  if (!editItem) ctx.state.draftNovo = form;

  const resumoMes = calcularResumoMes(mes, {
    lancamentos: snap.Lancamentos,
    recorrentes: snap.Recorrentes,
    cartoes: snap.Cartoes,
    porcentagens: snap.config.porcentagens,
  });

  function getCatsForForm() {
    if (form.tipo === 'entrada') {
      return categoriasAtivas.filter((c) => c.tipo === 'entrada').map((c) => c.categoria);
    }
    return categoriasAtivas.filter((c) => c.tipo === 'saida' && c.grupo === form.grupo).map((c) => c.categoria);
  }

  function safeParseValor() {
    try {
      return parseValorBRL(form.valor);
    } catch {
      return 0;
    }
  }

  function draw() {
    const isSaida = form.tipo === 'saida';
    const catList = getCatsForForm();
    if (catList.length > 0 && !catList.includes(form.categoria)) {
      form.categoria = catList[0];
    }
    const valorNum = safeParseValor();
    const nParc = parseInt(form.total_parcelas, 10) || 0;
    const grupoResumo = resumoMes.porGrupo.find((g) => g.nome === form.grupo) || resumoMes.porGrupo[0];
    const antes = grupoResumo ? grupoResumo.total : 0;
    const depois = antes + (isSaida ? valorNum : 0);
    const alvo = grupoResumo ? grupoResumo.alvo : 0;
    const escala = Math.max(alvo, depois, 1);
    const cardSel = cartoesAtivos.find((c) => c.id === form.cartao_id);
    const formaTxt = form.forma_pagamento === 'cartao' ? (cardSel?.nome || 'Cartão') : 'Pix e dinheiro';

    root.innerHTML = `
      <div class="grid-form">
        <form id="form-lancamento" class="card" style="display:flex;flex-direction:column;gap:14px;">
          <div class="card-header" style="margin-bottom:0;">
            <h2 class="card-title">${editItem ? 'Editar lançamento' : 'Novo lançamento'}</h2>
            ${editItem ? `<button type="button" class="btn btn-sm" id="btn-cancel-edit">Cancelar</button>` : ''}
          </div>

          <div class="grid-2" style="gap:10px;">
            <div class="field">
              <span class="field-label">Tipo</span>
              <div class="seg">
                <button type="button" class="seg-btn ${isSaida ? 'active' : ''}" data-tipo="saida">Saída</button>
                <button type="button" class="seg-btn ${!isSaida ? 'active' : ''}" data-tipo="entrada">Entrada</button>
              </div>
            </div>
            <div class="field">
              <span class="field-label">Status</span>
              <div class="seg">
                <button type="button" class="seg-btn ${form.status === 'realizado' ? 'active' : ''}" data-status="realizado">Realizado</button>
                <button type="button" class="seg-btn ${form.status === 'previsto' ? 'active' : ''}" data-status="previsto">Previsto</button>
              </div>
            </div>
          </div>

          <div class="grid-2" style="gap:10px;">
            <div class="field">
              <label class="field-label" for="nl-valor">${form.repetir && form.modalidade === 'temporaria' ? 'Valor da parcela (R$)' : 'Valor (R$)'}</label>
              <input id="nl-valor" class="num" type="text" inputmode="decimal" placeholder="0,00" value="${escapeHtml(form.valor)}" style="font-size:22px;font-weight:700;color:${isSaida ? 'var(--out)' : 'var(--in)'};" required>
            </div>
            <div class="field">
              <label class="field-label" for="nl-data">Data ${isSaida && form.forma_pagamento === 'cartao' ? '(data da compra)' : ''}</label>
              <input id="nl-data" type="date" value="${escapeHtml(form.data)}" required>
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
                ${cartoesAtivos.length === 0
                  ? `<div class="muted">Nenhum cartão cadastrado. <button type="button" class="btn btn-sm" id="go-cfg-cards">Cadastrar em Configurações</button></div>`
                  : `<div class="chips">
                      ${cartoesAtivos.map((c) => `
                        <button type="button" class="chip ${form.cartao_id === c.id ? 'ring' : ''}" data-cartao="${escapeHtml(c.id)}">
                          <span class="dot" style="background:${escapeHtml(c.cor)}"></span>${escapeHtml(c.nome)}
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
            <span class="field-label">${isSaida ? 'Categoria' : 'Subcategoria de entrada'}</span>
            ${catList.length === 0
              ? `<div class="muted">Nenhuma categoria cadastrada neste grupo. <button type="button" class="btn btn-sm" id="go-cfg-cats">Criar em Configurações</button></div>`
              : `<div class="chips">
                  ${catList.map((c) => `
                    <button type="button" class="chip ${form.categoria === c ? 'active' : ''}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>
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
                    <span class="muted">${nParc > 0 && valorNum > 0 ? `${nParc} parcelas de ${formatBRL(valorNum)} · total ${formatBRL(valorNum * nParc)}` : 'Informe valor da parcela e quantidade.'}</span>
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

        <aside class="card" style="display:flex;flex-direction:column;gap:14px;">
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
        </aside>
      </div>
    `;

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

    document.getElementById('nl-valor')?.addEventListener('input', (e) => { form.valor = e.target.value; });
    document.getElementById('nl-valor')?.addEventListener('blur', () => draw());
    document.getElementById('nl-data')?.addEventListener('change', (e) => { form.data = e.target.value; });
    document.getElementById('nl-desc')?.addEventListener('input', (e) => { form.descricao = e.target.value; });
    document.getElementById('nl-conta')?.addEventListener('change', (e) => { form.conta_id = e.target.value; });
    document.getElementById('nl-repetir')?.addEventListener('change', (e) => { form.repetir = e.target.checked; draw(); });
    document.getElementById('nl-parcelas')?.addEventListener('input', (e) => { form.total_parcelas = e.target.value; draw(); });
    document.getElementById('nl-variavel')?.addEventListener('change', (e) => { form.valor_variavel = e.target.checked; });
    document.getElementById('go-cfg-cards')?.addEventListener('click', () => navigate('config'));
    document.getElementById('go-cfg-cats')?.addEventListener('click', () => navigate('config'));
    document.getElementById('btn-cancel-edit')?.addEventListener('click', () => navigate('lancamentos'));

    document.getElementById('form-lancamento')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const valor = parseValorBRL(form.valor);
        if (form.repetir && !editItem) {
          const dia = Number(form.data.slice(8, 10)) || 1;
          const rec = await data.saveRecorrente({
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
          });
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
          ctx.state.draftNovo = null;
          showToast('Recorrente criada e lançamento do mês salvo!');
          navigate('dashboard');
          return;
        }

        await data.saveLancamento({
          id: form.id || undefined,
          data: form.data,
          tipo: form.tipo,
          valor,
          descricao: form.descricao || form.categoria || 'Sem descrição',
          forma_pagamento: form.tipo === 'saida' ? form.forma_pagamento : '',
          cartao_id: form.tipo === 'saida' && form.forma_pagamento === 'cartao' ? form.cartao_id : '',
          grupo: form.tipo === 'saida' ? form.grupo : '',
          categoria: form.categoria,
          status: form.status,
          recorrencia_id: form.recorrencia_id || '',
          parcela: form.parcela || '',
          conta_id: form.conta_id,
        });
        ctx.state.draftNovo = null;
        showToast(editItem ? 'Lançamento atualizado!' : 'Lançamento salvo!');
        navigate(editItem ? 'lancamentos' : 'dashboard');
      } catch (err) {
        if (err.name === 'AuthExpiredError') {
          onAuthExpired(err);
        } else {
          showToast(err.message || 'Erro ao salvar.');
        }
      }
    });
  }

  draw();
}
