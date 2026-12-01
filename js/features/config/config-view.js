import {
  GRUPOS,
  CORES_CARTOES_SUGERIDAS,
  SUGESTOES_CATEGORIAS_INVESTIMENTO,
  TIPO_INVESTIMENTO_LABELS,
  validatePorcentagens,
} from '../../core/schema.js';
import { escapeHtml } from '../../shared/format.js';

export const PORCENTAGENS_HEADER_TOOLTIP =
  'Essas margens iniciais são as recomendadas pelos estudiosos de finanças pessoais, mas você deve ajustar cada percentual de acordo com a sua realidade.';

export const GRUPO_TOOLTIPS = Object.freeze({
  'Custo fixo':
    'Aqui você deve ajustar de acordo com a sua realidade. Idealmente, valores entre 30% e 35% são ótimos, entre 40% e 50% são OK, de 50% a 70% já são alerta e acima de 70% é crítico.',
  'Liberdade financeira':
    'Dentro de liberdade financeira, os valores recomendados para você investir são: entre 20% e 25% são considerados ótimos, de 10% até 15% são considerados OK, e abaixo de 10% já é um valor crítico, pois você precisa pensar também no seu futuro.',
  Metas:
    'Todo mundo tem que ter metas, porém aqui você só deve preencher se tiver margem sobrando. Se a sua margem está apertada, diminua ou zere. Os valores das metas nunca devem superar 15%. Como metas podemos enquadrar viagens, aquisição de bens materiais, valores em dinheiro a serem guardados, etc.',
  Conforto:
    'O seu conforto também nunca deve superar 15% da sua margem, porque senão você tem chances de furar muito o seu orçamento. Como conforto, você deve listar coisas que facilitem a sua vida: por exemplo, se o Uber não é obrigatório e você escolhe usar, ele é um conforto; trocar de tênis sem estar precisando ou trocar de móveis também entra aqui.',
  Lazer:
    'O lazer fica estipulado entre 10% e 20%. Para alcançar 20%, você tem que diminuir os valores de Metas e Conforto. Não é recomendado fazer isso, mas se você quiser ter um pouco mais de lazer dependendo do momento da sua vida, você pode mexer nesse ponto. Aqui entra tudo aquilo que for de fato lazer para você.',
  Conhecimento:
    'É recomendado que seja pelo menos 5% da sua receita. Essa margem também pode ser alterada se você mexer nas demais, mas procure manter sempre pelo menos 5% em conhecimento. Aqui valem cursos, livros, formações e qualquer outra coisa que agregue valor para você.',
});

export async function renderConfigView(root, ctx) {
  const { data, localAdapter, showToast, render, onAuthExpired } = ctx;
  const [cartoes, categorias, config] = await Promise.all([
    data.listCartoes(),
    data.listCategorias(),
    data.getConfig(),
  ]);

  const requestedAba = ctx.params?.get('aba');
  const validAbas = new Set(['cartoes', 'porcentagens', 'categorias', 'entradas']);
  const localState = ctx.state.configUI || {
    aba: validAbas.has(requestedAba) ? requestedAba : 'cartoes',
    grupoSel: GRUPOS[0].nome,
    novaCor: CORES_CARTOES_SUGERIDAS[2].hex,
    pcts: { ...config.porcentagens },
    editCardId: null,
    editCat: null,
  };
  if (validAbas.has(requestedAba)) localState.aba = requestedAba;
  ctx.state.configUI = localState;

  function draw() {
    const pctCheck = validatePorcentagens(localState.pcts);
    const catSaidaGrupo = categorias.filter((c) => c.tipo === 'saida' && c.grupo === localState.grupoSel);
    const catEntrada = categorias.filter((c) => c.tipo === 'entrada');

    const secCartoes = `
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Cartões</h2>
          <span class="muted">${cartoes.filter((c) => c.ativo).length} ativos</span>
        </div>
        <div class="list">
          ${cartoes.length === 0 ? `<div class="empty-state">Nenhum cartão cadastrado ainda.</div>` : cartoes.map((c) => {
            const isEdit = localState.editCardId === c.id;
            return `
              <div class="row-item" style="flex-direction:column;align-items:stretch;gap:8px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                  <div class="row-main" style="display:flex;align-items:center;gap:10px;">
                    <span class="dot" style="background:${escapeHtml(c.cor)};width:14px;height:14px;"></span>
                    <div>
                      <div class="row-title">${escapeHtml(c.nome)} ${c.ativo ? '' : '<span class="badge">Desativado</span>'}</div>
                      <div class="row-sub">${c.dia_fechamento ? `Fecha dia ${escapeHtml(c.dia_fechamento)}` : 'Sem dia de fechamento'}</div>
                    </div>
                  </div>
                  <div class="row-right">
                    <button type="button" class="btn btn-sm" data-edit-card="${escapeHtml(c.id)}">Editar</button>
                    <button type="button" class="btn btn-sm" data-toggle-card="${escapeHtml(c.id)}">${c.ativo ? 'Desativar' : 'Reativar'}</button>
                  </div>
                </div>
                ${isEdit ? `
                  <form data-save-card="${escapeHtml(c.id)}" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:var(--surface2);padding:10px;border-radius:var(--radius-sm);">
                    <input type="text" name="nome" value="${escapeHtml(c.nome)}" placeholder="Nome" required style="flex:1 1 130px;min-width:0;">
                    <input type="color" name="cor" value="${escapeHtml(c.cor)}" aria-label="Cor do cartão" style="width:48px;padding:4px;flex:0 0 48px;">
                    <input type="number" inputmode="numeric" min="1" max="31" name="dia_fechamento" value="${escapeHtml(c.dia_fechamento)}" placeholder="Dia" style="width:76px;flex:0 0 76px;">
                    <button type="submit" class="btn btn-primary btn-sm">Salvar</button>
                  </form>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>
        <form id="form-novo-cartao" style="margin-top:14px;display:flex;flex-direction:column;gap:10px;border-top:1px solid var(--line);padding-top:14px;">
          <div class="field">
            <label class="field-label" for="card-nome">Novo cartão</label>
            <input id="card-nome" type="text" placeholder="Ex.: Inter, Itaú, Nubank" required>
          </div>
          <div class="grid-2" style="gap:8px;">
            <div class="field">
              <label class="field-label" for="card-fecha">Dia de fechamento (opcional)</label>
              <input id="card-fecha" type="number" inputmode="numeric" min="1" max="31" placeholder="Ex.: 25">
            </div>
            <div class="field">
              <label class="field-label" for="card-cor-custom">Cor personalizada</label>
              <input id="card-cor-custom" type="color" value="${escapeHtml(localState.novaCor)}" style="padding:4px;">
            </div>
          </div>
          <div class="chips">
            ${CORES_CARTOES_SUGERIDAS.map((cor) => `
              <button type="button" class="chip ${localState.novaCor.toLowerCase() === cor.hex.toLowerCase() ? 'ring' : ''}" data-pick-cor="${cor.hex}">
                <span class="dot" style="background:${cor.hex}"></span>${escapeHtml(cor.nome)}
              </button>
            `).join('')}
          </div>
          <button type="submit" class="btn btn-primary">Adicionar cartão</button>
        </form>
      </section>
    `;

    const pctAlertTitle = pctCheck.soma > 100
      ? `Atenção: a soma passou de 100% (${pctCheck.soma}%)`
      : `Atenção: a soma está abaixo de 100% (${pctCheck.soma}%)`;

    const secPorcentagens = `
      <section class="card">
        <div class="card-header">
          <div style="display:inline-flex;align-items:center;gap:8px;">
            <h2 class="card-title">Porcentagens-alvo por grupo</h2>
            <button type="button" class="info-hint" aria-label="Sobre as porcentagens-alvo" data-tooltip="${escapeHtml(PORCENTAGENS_HEADER_TOOLTIP)}">?</button>
          </div>
          <span class="badge ${pctCheck.valido ? 'badge-ok' : 'badge-warn'} num">Soma: ${pctCheck.soma}%</span>
        </div>
        <div class="list">
          ${GRUPOS.map((g) => `
            <div class="row-item">
              <div class="row-main" style="display:flex;align-items:center;gap:8px;">
                <span class="dot" style="background:${g.cor};width:12px;height:12px;"></span>
                <span class="row-title">${escapeHtml(g.nome)}</span>
                <button type="button" class="info-hint" aria-label="Orientação para ${escapeHtml(g.nome)}" data-tooltip="${escapeHtml(GRUPO_TOOLTIPS[g.nome] || '')}">?</button>
              </div>
              <div class="row-right">
                <button type="button" class="btn btn-sm" data-pct-dec="${escapeHtml(g.nome)}" aria-label="Diminuir ${escapeHtml(g.nome)}">−</button>
                <strong class="num" style="min-width:44px;text-align:center;">${localState.pcts[g.nome]}%</strong>
                <button type="button" class="btn btn-sm" data-pct-inc="${escapeHtml(g.nome)}" aria-label="Aumentar ${escapeHtml(g.nome)}">+</button>
              </div>
            </div>
          `).join('')}
        </div>
        ${pctCheck.valido ? '' : `
          <div class="danger-box" role="alert" style="margin-top:12px;">
            <strong class="val-warn">${escapeHtml(pctAlertTitle)}</strong>
            <span>${escapeHtml(pctCheck.erro)}</span>
          </div>
        `}
        <button type="button" id="btn-salvar-pct" class="btn btn-primary" style="margin-top:14px;width:100%;" ${pctCheck.valido ? '' : 'disabled'}>
          Salvar porcentagens
        </button>
      </section>
    `;

    const renderCatRow = (c, extraBtns = '') => {
      const isEdit = localState.editCat
        && localState.editCat.tipo === c.tipo
        && localState.editCat.grupo === c.grupo
        && localState.editCat.categoria === c.categoria;
      return `
        <div class="row-item" style="flex-direction:column;align-items:stretch;gap:8px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div class="row-main">
              <span class="row-title">
                ${escapeHtml(c.categoria)}
                ${c.tipo_investimento ? `<span class="badge">${escapeHtml(TIPO_INVESTIMENTO_LABELS[c.tipo_investimento] || c.tipo_investimento)}</span>` : ''}
                ${c.obrigatoria ? `<span class="badge badge-ok">Obrigatória</span>` : ''}
                ${c.ativa ? '' : '<span class="badge">Desativada</span>'}
              </span>
            </div>
            <div class="row-right">
              ${extraBtns}
              ${c.obrigatoria ? '<span class="muted" style="font-size:12px;">Fixa</span>' : `
                <button type="button" class="btn btn-sm" data-edit-cat data-tipo="${escapeHtml(c.tipo)}" data-grupo="${escapeHtml(c.grupo)}" data-categoria="${escapeHtml(c.categoria)}">Renomear</button>
                <button type="button" class="btn btn-sm" data-toggle-cat data-tipo="${escapeHtml(c.tipo)}" data-grupo="${escapeHtml(c.grupo)}" data-categoria="${escapeHtml(c.categoria)}">
                  ${c.ativa ? 'Desativar' : 'Reativar'}
                </button>
              `}
            </div>
          </div>
          ${isEdit ? `
            <form data-save-cat data-tipo="${escapeHtml(c.tipo)}" data-grupo="${escapeHtml(c.grupo)}" data-categoria="${escapeHtml(c.categoria)}" style="display:flex;flex-wrap:wrap;gap:8px;background:var(--surface2);padding:10px;border-radius:var(--radius-sm);">
              <input type="text" name="novoNome" value="${escapeHtml(c.categoria)}" required style="flex:1 1 140px;min-width:0;">
              <button type="submit" class="btn btn-primary btn-sm">Salvar</button>
              <button type="button" class="btn btn-sm" data-cancel-cat>Cancelar</button>
            </form>
          ` : ''}
        </div>
      `;
    };

    const secCategorias = `
      <section class="card" id="sec-categorias">
        <div class="card-header">
          <h2 class="card-title">Categorias de saída</h2>
          <span class="muted" data-tooltip="Escolha um dos 6 grupos abaixo para criar, renomear ou desativar categorias">Por grupo</span>
        </div>
        <div class="chips" style="margin-bottom:12px;">
          ${GRUPOS.map((g) => {
            const qtd = categorias.filter((c) => c.tipo === 'saida' && c.grupo === g.nome && c.ativa !== false).length;
            return `
              <button type="button" class="chip ${localState.grupoSel === g.nome ? 'ring' : ''}" data-pick-grupo="${escapeHtml(g.nome)}" data-tooltip="Ver e configurar categorias do grupo ${escapeHtml(g.nome)}">
                <span class="dot" style="background:${g.cor}"></span>${escapeHtml(g.nome)} <span class="muted">(${qtd})</span>
              </button>
            `;
          }).join('')}
        </div>
        <div class="list">
          ${catSaidaGrupo.length === 0 ? `<div class="empty-state">Nenhuma categoria em ${escapeHtml(localState.grupoSel)} ainda.</div>` : catSaidaGrupo.map((c) => renderCatRow(c)).join('')}
        </div>
        <form id="form-nova-cat-saida" style="margin-top:12px;display:flex;flex-direction:column;gap:8px;">
          ${localState.grupoSel === 'Liberdade financeira' ? `
            <div class="chips">
              ${SUGESTOES_CATEGORIAS_INVESTIMENTO.map((sug) => `<button type="button" class="chip" data-sug-cat="${escapeHtml(sug)}">+ ${escapeHtml(sug)}</button>`).join('')}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <input id="input-cat-saida" type="text" placeholder="Nova categoria em Liberdade financeira" style="flex:1;min-width:150px;" required>
              <select id="select-tipo-inv" aria-label="Tipo de investimento" style="max-width:170px;">
                <option value="renda_fixa">Renda fixa</option>
                <option value="renda_variavel">Renda variável</option>
                <option value="aposentadoria">Aposentadoria</option>
                <option value="outros">Outros</option>
              </select>
              <button type="submit" class="btn btn-primary">Criar</button>
            </div>
          ` : `
            <div style="display:flex;gap:8px;">
              <input id="input-cat-saida" type="text" placeholder="Nova categoria em ${escapeHtml(localState.grupoSel)}" required>
              <button type="submit" class="btn btn-primary">Criar</button>
            </div>
          `}
        </form>
        ${localState.grupoSel === 'Liberdade financeira' ? `
          <form id="form-faixa-reserva" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:8px;">
            <div class="field-label">Faixa da Reserva de emergência (R$)</div>
            <div class="grid-2" style="gap:8px;">
              <div class="field">
                <label class="field-label" for="input-res-min">Mínimo (R$)</label>
                <input id="input-res-min" type="number" inputmode="numeric" min="1" step="100" value="${escapeHtml(config.reserva_minimo)}" required>
              </div>
              <div class="field">
                <label class="field-label" for="input-res-ideal">Ideal (R$)</label>
                <input id="input-res-ideal" type="number" inputmode="numeric" min="1" step="100" value="${escapeHtml(config.reserva_ideal)}" required>
              </div>
            </div>
            <button type="submit" class="btn btn-sm" style="align-self:flex-start;">Salvar faixa da reserva</button>
          </form>
        ` : ''}
      </section>
    `;

    const secEntradas = `
      <section class="card" id="sec-entradas">
        <div class="card-header">
          <h2 class="card-title">Subcategorias de entrada</h2>
          <span class="muted" data-tooltip="Origens de receita (Salário, Clientes, Pensão, etc.)">Reordenável</span>
        </div>
        <div class="list">
          ${catEntrada.map((c, idx) => renderCatRow(c, `
            <button type="button" class="btn btn-sm" data-move-ent="${idx}" data-dir="-1" ${idx === 0 ? 'disabled' : ''} aria-label="Mover para cima">↑</button>
            <button type="button" class="btn btn-sm" data-move-ent="${idx}" data-dir="1" ${idx === catEntrada.length - 1 ? 'disabled' : ''} aria-label="Mover para baixo">↓</button>
          `)).join('')}
        </div>
        <form id="form-nova-cat-entrada" style="margin-top:12px;display:flex;gap:8px;">
          <input id="input-cat-entrada" type="text" placeholder="Ex.: Pensão, Auxílio, Freelance" required>
          <button type="submit" class="btn btn-primary">Criar</button>
        </form>
      </section>
    `;

    const secDados = `
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Conexão e dados</h2>
          <span class="badge">${data.getMode() === 'sheets' ? 'Google Sheets' : 'Modo de teste'}</span>
        </div>
        <p class="muted" style="margin:0 0 12px;">
          ${data.getMode() === 'sheets'
            ? `Planilha privada conectada (ID: ${escapeHtml(data.getSpreadsheetId() || 'carregando...')}).`
            : 'Os dados de exemplo estão salvos apenas neste aparelho. Ao conectar sua conta Google, os dados de teste são descartados e sua planilha privada é aberta.'}
        </p>
        <div class="chips">
          ${ctx.pwaInstaller && !ctx.pwaInstaller.isStandalone() ? `<button type="button" class="btn btn-primary btn-sm" id="btn-install-app">Instalar app</button>` : ''}
          ${data.getMode() === 'local' ? `<button type="button" class="btn btn-sm" id="btn-reset-demo">Restaurar dados de exemplo</button>` : ''}
          ${data.getMode() === 'local' ? `<button type="button" class="btn btn-sm btn-danger" id="btn-exit-test">Sair do modo de teste</button>` : ''}
          <button type="button" class="btn btn-sm" id="btn-export-json">Exportar backup JSON</button>
        </div>
        <form id="form-marcos-patrimonio" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:8px;">
          <label class="field-label" for="input-marcos-pat">Marcos automáticos de patrimônio (valores separados por vírgula)</label>
          <input id="input-marcos-pat" type="text" value="${escapeHtml((config.marcos_patrimonio || []).join(', '))}" placeholder="1000, 10000, 15000, 20000...">
          <button type="submit" class="btn btn-sm" style="align-self:flex-start;">Salvar marcos</button>
        </form>
      </section>
    `;

    const isMobile = window.innerWidth < 900;
    const tabs = [
      ['cartoes', 'Cartões'],
      ['porcentagens', 'Metas %'],
      ['categorias', 'Saídas'],
      ['entradas', 'Entradas'],
    ];

    root.innerHTML = isMobile
      ? `
        <div class="seg" role="tablist">
          ${tabs.map(([id, label]) => `
            <button type="button" class="seg-btn ${localState.aba === id ? 'active' : ''}" data-aba="${id}">${label}</button>
          `).join('')}
        </div>
        ${localState.aba === 'cartoes' ? secCartoes : ''}
        ${localState.aba === 'porcentagens' ? secPorcentagens : ''}
        ${localState.aba === 'categorias' ? secCategorias : ''}
        ${localState.aba === 'entradas' ? secEntradas : ''}
        ${secDados}
      `
      : `
        <div class="grid-2">
          ${secCartoes}
          ${secPorcentagens}
        </div>
        <div class="grid-2">
          ${secCategorias}
          ${secEntradas}
        </div>
        ${secDados}
      `;

    bindEvents();
  }

  function bindEvents() {
    root.querySelectorAll('[data-aba]').forEach((b) =>
      b.addEventListener('click', () => { localState.aba = b.dataset.aba; draw(); })
    );
    root.querySelectorAll('[data-pick-cor]').forEach((b) =>
      b.addEventListener('click', () => { localState.novaCor = b.dataset.pickCor; draw(); })
    );
    document.getElementById('card-cor-custom')?.addEventListener('input', (e) => { localState.novaCor = e.target.value; });
    root.querySelectorAll('[data-pick-grupo]').forEach((b) =>
      b.addEventListener('click', () => { localState.grupoSel = b.dataset.pickGrupo; draw(); })
    );

    root.querySelectorAll('[data-edit-card]').forEach((b) =>
      b.addEventListener('click', () => {
        localState.editCardId = localState.editCardId === b.dataset.editCard ? null : b.dataset.editCard;
        draw();
      })
    );
    root.querySelectorAll('[data-save-card]').forEach((f) =>
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const card = cartoes.find((c) => c.id === f.dataset.saveCard);
        if (!card) return;
        try {
          const fecha = f.elements.dia_fechamento.value.trim();
          await data.saveCartao({
            ...card,
            nome: f.elements.nome.value.trim(),
            cor: f.elements.cor.value,
            dia_fechamento: fecha ? Number(fecha) : '',
          });
          localState.editCardId = null;
          showToast('Cartão atualizado!');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );

    root.querySelectorAll('[data-toggle-card]').forEach((b) =>
      b.addEventListener('click', async () => {
        const card = cartoes.find((c) => c.id === b.dataset.toggleCard);
        if (!card) return;
        try {
          await data.saveCartao({ ...card, ativo: !card.ativo });
          showToast(card.ativo ? 'Cartão desativado.' : 'Cartão reativado.');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );

    document.getElementById('form-novo-cartao')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nome = document.getElementById('card-nome').value.trim();
      const fecha = document.getElementById('card-fecha').value.trim();
      try {
        await data.saveCartao({ nome, cor: localState.novaCor, dia_fechamento: fecha ? Number(fecha) : '', ativo: true });
        showToast('Cartão salvo!');
        render();
      } catch (err) {
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
      }
    });

    root.querySelectorAll('[data-pct-inc]').forEach((b) =>
      b.addEventListener('click', () => {
        const g = b.dataset.pctInc;
        localState.pcts[g] = Math.min(100, (Number(localState.pcts[g]) || 0) + 1);
        draw();
      })
    );
    root.querySelectorAll('[data-pct-dec]').forEach((b) =>
      b.addEventListener('click', () => {
        const g = b.dataset.pctDec;
        localState.pcts[g] = Math.max(0, (Number(localState.pcts[g]) || 0) - 1);
        draw();
      })
    );

    document.getElementById('btn-salvar-pct')?.addEventListener('click', async () => {
      const check = validatePorcentagens(localState.pcts);
      if (!check.valido) {
        showToast(check.erro);
        return;
      }
      try {
        await data.saveConfig({ porcentagens: { ...localState.pcts } });
        showToast('Porcentagens atualizadas!');
        render();
      } catch (err) {
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
      }
    });

    root.querySelectorAll('[data-sug-cat]').forEach((b) =>
      b.addEventListener('click', () => {
        const input = document.getElementById('input-cat-saida');
        if (input) {
          input.value = b.dataset.sugCat;
          input.focus();
        }
      })
    );

    document.getElementById('form-nova-cat-saida')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nome = document.getElementById('input-cat-saida').value.trim();
      const tipoInv = document.getElementById('select-tipo-inv')?.value || '';
      try {
        await data.saveCategoria({
          tipo: 'saida',
          grupo: localState.grupoSel,
          categoria: nome,
          tipo_investimento: tipoInv,
          ativa: true,
        });
        showToast('Categoria criada!');
        render();
      } catch (err) {
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
      }
    });

    document.getElementById('form-faixa-reserva')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await data.saveConfig({
          reserva_minimo: Number(document.getElementById('input-res-min').value),
          reserva_ideal: Number(document.getElementById('input-res-ideal').value),
        });
        showToast('Faixa da reserva atualizada!');
        render();
      } catch (err) {
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
      }
    });

    document.getElementById('form-nova-cat-entrada')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nome = document.getElementById('input-cat-entrada').value.trim();
      try {
        await data.saveCategoria({ tipo: 'entrada', grupo: '', categoria: nome, ativa: true });
        showToast('Subcategoria criada!');
        render();
      } catch (err) {
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
      }
    });

    root.querySelectorAll('[data-edit-cat]').forEach((b) =>
      b.addEventListener('click', () => {
        localState.editCat = { tipo: b.dataset.tipo, grupo: b.dataset.grupo, categoria: b.dataset.categoria };
        draw();
      })
    );
    root.querySelectorAll('[data-cancel-cat]').forEach((b) =>
      b.addEventListener('click', () => { localState.editCat = null; draw(); })
    );
    root.querySelectorAll('[data-save-cat]').forEach((f) =>
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const oldKey = { tipo: f.dataset.tipo, grupo: f.dataset.grupo, categoria: f.dataset.categoria };
        const alvo = categorias.find((c) => c.tipo === oldKey.tipo && c.grupo === oldKey.grupo && c.categoria === oldKey.categoria);
        if (!alvo) return;
        try {
          await data.saveCategoria({ ...alvo, categoria: f.elements.novoNome.value.trim() }, oldKey);
          localState.editCat = null;
          showToast('Nome atualizado!');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );

    root.querySelectorAll('[data-toggle-cat]').forEach((b) =>
      b.addEventListener('click', async () => {
        const key = { tipo: b.dataset.tipo, grupo: b.dataset.grupo, categoria: b.dataset.categoria };
        const alvo = categorias.find((c) => c.tipo === key.tipo && c.grupo === key.grupo && c.categoria === key.categoria);
        if (!alvo) return;
        try {
          await data.saveCategoria({ ...alvo, ativa: !alvo.ativa }, key);
          showToast(alvo.ativa ? 'Item desativado.' : 'Item reativado.');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );

    root.querySelectorAll('[data-move-ent]').forEach((b) =>
      b.addEventListener('click', async () => {
        const idx = Number(b.dataset.moveEnt);
        const dir = Number(b.dataset.dir);
        const entradas = categorias.filter((c) => c.tipo === 'entrada');
        const saidas = categorias.filter((c) => c.tipo !== 'entrada');
        const alvoIdx = idx + dir;
        if (alvoIdx < 0 || alvoIdx >= entradas.length) return;
        [entradas[idx], entradas[alvoIdx]] = [entradas[alvoIdx], entradas[idx]];
        try {
          await data.saveCategoriasAll([...entradas, ...saidas]);
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );

    document.getElementById('btn-install-app')?.addEventListener('click', () => {
      ctx.onInstallApp?.();
    });

    document.getElementById('form-marcos-patrimonio')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = document.getElementById('input-marcos-pat').value;
      const lista = raw
        .split(/[,\s;]+/)
        .map((s) => Number(s.replace(/\./g, '').trim()))
        .filter((n) => Number.isFinite(n) && n > 0)
        .sort((a, b) => a - b);
      if (lista.length === 0) {
        showToast('Informe ao menos um valor numérico válido para os marcos.');
        return;
      }
      try {
        await data.saveConfig({ marcos_patrimonio: [...new Set(lista)] });
        showToast('Marcos de patrimônio salvos!');
        render();
      } catch (err) {
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
      }
    });

    document.getElementById('btn-reset-demo')?.addEventListener('click', async () => {
      localAdapter.resetDemo();
      await data.refresh();
      ctx.state.configUI = null;
      showToast('Dados de exemplo restaurados.');
      render();
    });

    document.getElementById('btn-exit-test')?.addEventListener('click', () => {
      ctx.onExitTestMode?.();
    });

    document.getElementById('btn-export-json')?.addEventListener('click', async () => {
      const snap = await data.getAllSnapshot();
      const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `financas-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });
  }

  draw();

  // Ao chegar via atalho "Gerenciar categorias", rola direto para a seção correspondente no desktop
  if (requestedAba === 'categorias' || requestedAba === 'entradas') {
    const targetEl = document.getElementById(requestedAba === 'entradas' ? 'sec-entradas' : 'sec-categorias');
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}
