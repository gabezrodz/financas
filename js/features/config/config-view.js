import {
  GRUPOS,
  CORES_CARTOES_SUGERIDAS,
  SUGESTOES_CATEGORIAS_INVESTIMENTO,
  SUGESTAO_TIPO_INVESTIMENTO,
  TIPO_INVESTIMENTO_LABELS,
  getDefaultPorcentagens,
  validatePorcentagens,
} from '../../core/schema.js';
import { icon } from '../../shared/icons.js';
import { escapeHtml } from '../../shared/format.js';

export const PORCENTAGENS_HEADER_TOOLTIP =
  'Essas margens iniciais são as recomendadas pelos estudiosos de finanças pessoais, mas você deve ajustar cada percentual de acordo com a sua realidade.';

export const TIPO_INVESTIMENTO_TOOLTIP =
  'Aqui você dá o nome específico de onde aplica (ex.: CDB, Tesouro Direto, Ações, FIIs, Previdência) e escolhe o tipo de investimento (Renda fixa, Renda variável, Aposentadoria ou Outros) usado nos gráficos e na tela Liberdade financeira. Você pode alterar o nome ou o tipo depois clicando na tag.';

export function nomeConfirmacaoBate(digitado, esperado) {
  const alvo = String(esperado || '').trim().toLowerCase();
  if (!alvo) return false;
  return String(digitado || '').trim().toLowerCase() === alvo;
}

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

function renderSwatches(currentHex, { pickAttr = 'data-pick-cor', customId = 'card-cor-custom', customName = '' } = {}) {
  const cur = String(currentHex || '#EC7000').toLowerCase();
  const isPreset = CORES_CARTOES_SUGERIDAS.some((c) => c.hex.toLowerCase() === cur);
  return `
    <div class="swatches" role="group" aria-label="Escolher cor do cartão">
      ${CORES_CARTOES_SUGERIDAS.map((cor) => `
        <button
          type="button"
          class="swatch"
          style="background:${cor.hex};"
          ${pickAttr}="${cor.hex}"
          aria-pressed="${cur === cor.hex.toLowerCase()}"
          aria-label="${escapeHtml(cor.nome)}"
          title="${escapeHtml(cor.nome)}"
        ></button>
      `).join('')}
      <label class="swatch custom" title="Escolher outra cor" aria-label="Escolher cor personalizada" style="${!isPreset ? `box-shadow:0 0 0 2px var(--surface),0 0 0 4px var(--ink);` : ''}">
        <span>+</span>
        <input type="color" ${customId ? `id="${customId}"` : ''} ${customName ? `name="${customName}"` : ''} value="${escapeHtml(currentHex || '#EC7000')}" aria-label="Cor personalizada">
      </label>
    </div>
  `;
}

export async function renderConfigView(root, ctx) {
  const { data, localAdapter, navigate, showToast, render, onAuthExpired } = ctx;
  const [cartoes, categorias, config] = await Promise.all([
    data.listCartoes(),
    data.listCategorias(),
    data.getConfig(),
  ]);

  const requestedAba = ctx.params?.get('aba');
  const validAbas = new Set(['cartoes', 'porcentagens', 'categorias', 'entradas']);
  const localState = ctx.state.configUI || {
    aba: validAbas.has(requestedAba) ? requestedAba : 'cartoes',
    novaCor: CORES_CARTOES_SUGERIDAS[2].hex,
    editCardCor: null,
    pcts: { ...config.porcentagens },
    editCardId: null,
    editCat: null,
    addCatGrupo: null,
  };
  if (validAbas.has(requestedAba)) localState.aba = requestedAba;
  ctx.state.configUI = localState;

  function draw() {
    const pctCheck = validatePorcentagens(localState.pcts);
    const defaultPcts = getDefaultPorcentagens();
    const isDefaultPcts = GRUPOS.every((g) => Number(localState.pcts[g.nome]) === defaultPcts[g.nome]);
    const catEntrada = categorias.filter((c) => c.tipo === 'entrada');

    const secCartoes = `
      <section class="panel">
        <div class="hrow">
          <h2>Cartões</h2>
          <span class="note">${cartoes.filter((c) => c.ativo).length} ativos</span>
        </div>
        <div class="list">
          ${cartoes.length === 0 ? `<div class="empty-state">Nenhum cartão cadastrado ainda.</div>` : cartoes.map((c) => {
            const isEdit = localState.editCardId === c.id;
            const editCor = isEdit && localState.editCardCor ? localState.editCardCor : c.cor;
            return `
              <div class="row-item" style="flex-direction:column;align-items:stretch;gap:8px;">
                <div class="row" style="justify-content:space-between;gap:10px;">
                  <div class="row grow" style="gap:12px;">
                    <span class="cardmini" style="background:${escapeHtml(c.cor)};" aria-hidden="true"></span>
                    <div class="col" style="gap:1px;min-width:0;">
                      <div class="row-title">${escapeHtml(c.nome)} ${c.ativo ? '' : '<span class="badge">Desativado</span>'}</div>
                      <div class="row-sub">${c.dia_fechamento ? `Fecha dia ${escapeHtml(c.dia_fechamento)}` : 'Sem dia de fechamento'}</div>
                    </div>
                  </div>
                  <div class="row">
                    <button type="button" class="btn btn-sm" data-edit-card="${escapeHtml(c.id)}">${isEdit ? 'Fechar' : 'Editar'}</button>
                    <button type="button" class="btn btn-sm btn-ghost" data-toggle-card="${escapeHtml(c.id)}">${c.ativo ? 'Desativar' : 'Reativar'}</button>
                  </div>
                </div>
                ${isEdit ? `
                  <form data-save-card="${escapeHtml(c.id)}" class="editor">
                    <div class="egrid">
                      <div class="field">
                        <label class="field-label">Nome</label>
                        <input type="text" name="nome" value="${escapeHtml(c.nome)}" placeholder="Nome" required>
                      </div>
                      <div class="field">
                        <label class="field-label">Dia de fechamento</label>
                        <input type="number" inputmode="numeric" min="1" max="31" name="dia_fechamento" value="${escapeHtml(c.dia_fechamento)}" placeholder="Opcional">
                      </div>
                    </div>
                    <div class="row wrap" style="gap:12px;">
                      <span class="cardmini" id="edit-card-prev" style="background:${escapeHtml(editCor)};"></span>
                      ${renderSwatches(editCor, { pickAttr: 'data-edit-cor', customId: 'edit-card-cor-custom', customName: 'cor' })}
                    </div>
                    <div class="row wrap">
                      <button type="submit" class="btn btn-primary btn-sm">Salvar cartão</button>
                      <button type="button" class="btn btn-sm btn-danger" data-ask-del-card="${escapeHtml(c.id)}">${icon('trash', 14)}Excluir</button>
                      <button type="button" class="btn btn-sm btn-ghost" data-edit-card="${escapeHtml(c.id)}">Cancelar</button>
                    </div>
                    ${localState.confirmDelCardId === c.id ? `
                      <div class="alert late" role="alert" style="flex-direction:column;align-items:stretch;">
                        <div class="row" style="align-items:flex-start;">
                          <span class="ai">${icon('alert', 18)}</span>
                          <span class="at">
                            <strong>Excluir cartão "${escapeHtml(c.nome)}"?</strong><br>
                            <span class="small">Ele sai da lista de cartões, mas lançamentos antigos continuam no histórico. Digite <strong>${escapeHtml(c.nome)}</strong> abaixo para confirmar:</span>
                          </span>
                        </div>
                        <div class="row wrap">
                          <input type="text" data-del-card-input data-expected="${escapeHtml(c.nome)}" placeholder="Digite ${escapeHtml(c.nome)}" autocomplete="off" style="flex:1 1 160px;">
                          <button type="button" class="btn btn-sm btn-danger-solid" data-confirm-del-card="${escapeHtml(c.id)}" data-expected="${escapeHtml(c.nome)}" disabled>Confirmar exclusão</button>
                          <button type="button" class="btn btn-sm" data-cancel-del-card>Cancelar</button>
                        </div>
                      </div>
                    ` : ''}
                  </form>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>

        <form id="form-novo-cartao" style="display:flex;flex-direction:column;gap:12px;border-top:1px solid var(--line);padding-top:14px;">
          <strong class="small mut">Adicionar cartão</strong>
          <div class="egrid">
            <div class="field">
              <label class="field-label" for="card-nome">Nome do cartão</label>
              <input id="card-nome" type="text" placeholder="Ex.: Inter, Itaú, Nubank" required>
            </div>
            <div class="field">
              <label class="field-label" for="card-fecha">Dia de fechamento (opcional)</label>
              <input id="card-fecha" type="number" inputmode="numeric" min="1" max="31" placeholder="Ex.: 25">
            </div>
          </div>
          <div class="row wrap" style="gap:12px;">
            <span class="cardmini" id="new-card-prev" style="background:${escapeHtml(localState.novaCor)};" aria-hidden="true"></span>
            ${renderSwatches(localState.novaCor, { pickAttr: 'data-pick-cor', customId: 'card-cor-custom' })}
          </div>
          <div>
            <button type="submit" class="btn btn-primary">Adicionar cartão</button>
          </div>
        </form>
      </section>
    `;

    const renderPctFeedbackHtml = (check) => {
      if (check.valido) {
        return `<p class="note">Tudo certo: a soma fecha em 100% da renda. Os alvos do dashboard usam esses valores.</p>`;
      }
      const title = check.soma > 100
        ? `Atenção: a soma passou de 100% (${check.soma}%)`
        : `Atenção: a soma está abaixo de 100% (${check.soma}%)`;
      return `
        <div class="alert late" role="alert">
          <span class="ai">${icon('alert', 18)}</span>
          <span class="at"><strong>${escapeHtml(title)}</strong><br><span class="small">${escapeHtml(check.erro)}</span></span>
        </div>
      `;
    };

    const renderPctStackHtml = (check) => {
      const denom = Math.max(100, check.soma || 100);
      return GRUPOS.map((g) => {
        const val = Math.max(0, Number(localState.pcts[g.nome]) || 0);
        return val > 0 ? `<span style="width:${((val / denom) * 100).toFixed(2)}%;background:${g.cor};"></span>` : '';
      }).join('');
    };

    const secPorcentagens = `
      <section class="panel">
        <div class="hrow">
          <div class="row" style="gap:8px;">
            <h2>Porcentagem da renda por grupo</h2>
            <button type="button" class="info-hint" aria-label="Sobre as porcentagens-alvo" data-tooltip="${escapeHtml(PORCENTAGENS_HEADER_TOOLTIP)}">?</button>
          </div>
          <span id="pct-total-badge" class="badge ${pctCheck.valido ? 'badge-ok' : 'badge-warn'} num">Total: ${pctCheck.soma}%</span>
        </div>

        <div class="list">
          ${GRUPOS.map((g) => `
            <div class="row-item" style="padding:10px 0;">
              <div class="row grow" style="gap:8px;">
                <span class="dot" style="background:${g.cor};"></span>
                <span style="font-weight:500;">${escapeHtml(g.nome)}</span>
                <button type="button" class="info-hint" aria-label="Orientação para ${escapeHtml(g.nome)}" data-tooltip="${escapeHtml(GRUPO_TOOLTIPS[g.nome] || '')}">?</button>
              </div>
              <div class="row" style="gap:6px;">
                <button type="button" class="btn btn-sm btn-icon" data-pct-dec="${escapeHtml(g.nome)}" aria-label="Diminuir ${escapeHtml(g.nome)}">−</button>
                <span class="pct-input-wrap" title="Clique para digitar a porcentagem">
                  <input
                    type="number"
                    inputmode="numeric"
                    min="0"
                    max="100"
                    step="1"
                    class="pct-input num"
                    data-pct-input="${escapeHtml(g.nome)}"
                    value="${localState.pcts[g.nome]}"
                    aria-label="Porcentagem de ${escapeHtml(g.nome)}"
                  >
                  <span class="pct-suffix" aria-hidden="true">%</span>
                </span>
                <button type="button" class="btn btn-sm btn-icon" data-pct-inc="${escapeHtml(g.nome)}" aria-label="Aumentar ${escapeHtml(g.nome)}">+</button>
              </div>
            </div>
          `).join('')}
        </div>

        <div id="pct-stack" class="stack" role="img" aria-label="Distribuição das porcentagens: soma ${pctCheck.soma}%">
          ${renderPctStackHtml(pctCheck)}
        </div>

        <div id="pct-feedback">${renderPctFeedbackHtml(pctCheck)}</div>

        <div class="row wrap" style="justify-content:space-between;">
          <button type="button" id="btn-reset-pct" class="btn btn-sm" ${isDefaultPcts ? 'hidden' : ''}>${icon('reset', 14)}Restaurar padrão</button>
          <button type="button" id="btn-salvar-pct" class="btn btn-primary" ${pctCheck.valido ? '' : 'disabled'}>
            Salvar porcentagens
          </button>
        </div>
      </section>
    `;

    const isCatEditing = (c) => localState.editCat
      && localState.editCat.tipo === c.tipo
      && localState.editCat.grupo === c.grupo
      && localState.editCat.categoria === c.categoria;

    const renderCatEditor = (c) => {
      const confirmingDel = Boolean(localState.confirmDelCat);
      const isLib = c.tipo === 'saida' && c.grupo === 'Liberdade financeira';
      const curTipo = c.tipo_investimento || 'outros';
      return `
        <form data-save-cat data-tipo="${escapeHtml(c.tipo)}" data-grupo="${escapeHtml(c.grupo)}" data-categoria="${escapeHtml(c.categoria)}" class="editor">
          <div class="row wrap">
            <input type="text" name="novoNome" value="${escapeHtml(c.categoria)}" required style="flex:1 1 160px;">
            ${isLib ? `
              <select name="tipo_investimento" aria-label="Tipo de investimento" style="width:auto;min-width:155px;">
                <option value="renda_fixa" ${curTipo === 'renda_fixa' ? 'selected' : ''}>Renda fixa</option>
                <option value="renda_variavel" ${curTipo === 'renda_variavel' ? 'selected' : ''}>Renda variável</option>
                <option value="aposentadoria" ${curTipo === 'aposentadoria' ? 'selected' : ''}>Aposentadoria</option>
                <option value="outros" ${curTipo === 'outros' ? 'selected' : ''}>Outros</option>
              </select>
            ` : ''}
            <button type="submit" class="btn btn-primary btn-sm">${isLib ? 'Salvar' : 'Renomear'}</button>
            <button type="button" class="btn btn-sm" data-toggle-cat data-tipo="${escapeHtml(c.tipo)}" data-grupo="${escapeHtml(c.grupo)}" data-categoria="${escapeHtml(c.categoria)}">
              ${c.ativa ? 'Desativar' : 'Reativar'}
            </button>
            <button type="button" class="btn btn-sm btn-danger" data-ask-del-cat>
              ${icon('trash', 14)}Excluir
            </button>
            <button type="button" class="btn btn-sm btn-ghost" data-cancel-cat>Fechar</button>
          </div>
          ${isLib ? `
            <p class="note">Você pode mudar o nome ou reclassificar o tipo de investimento (Renda fixa, Renda variável, Aposentadoria ou Outros) sempre que precisar.</p>
          ` : ''}
          ${confirmingDel ? `
            <div class="alert late" role="alert" style="flex-direction:column;align-items:stretch;">
              <div class="row" style="align-items:flex-start;">
                <span class="ai">${icon('alert', 18)}</span>
                <span class="at">
                  <strong>Excluir "${escapeHtml(c.categoria)}"?</strong><br>
                  <span class="small">Ela sai da lista, mas lançamentos antigos continuam no histórico. Digite <strong>${escapeHtml(c.categoria)}</strong> abaixo para confirmar:</span>
                </span>
              </div>
              <div class="row wrap">
                <input type="text" data-del-cat-input data-expected="${escapeHtml(c.categoria)}" placeholder="Digite ${escapeHtml(c.categoria)}" autocomplete="off" style="flex:1 1 160px;">
                <button type="button" class="btn btn-sm btn-danger-solid" data-confirm-del-cat data-tipo="${escapeHtml(c.tipo)}" data-grupo="${escapeHtml(c.grupo)}" data-categoria="${escapeHtml(c.categoria)}" disabled>Confirmar exclusão</button>
                <button type="button" class="btn btn-sm" data-cancel-del-cat>Cancelar</button>
              </div>
            </div>
          ` : ''}
        </form>
      `;
    };

    const secCategorias = `
      <section class="panel" id="sec-categorias">
        <div>
          <h2>Categorias de saída</h2>
          <p class="note">Clique em qualquer categoria para renomear, desativar ou excluir. O histórico antigo nunca é perdido.</p>
        </div>

        <div class="grows">
          ${GRUPOS.map((g) => {
            const lista = categorias.filter((c) => c.tipo === 'saida' && c.grupo === g.nome);
            const editandoAqui = lista.find((c) => isCatEditing(c));
            const addingHere = localState.addCatGrupo === g.nome;
            const isLib = g.nome === 'Liberdade financeira';
            return `
              <div>
                <div class="col" style="gap:2px;">
                  <div class="gname">
                    <span class="dot" style="background:${g.cor};"></span>
                    <span>${escapeHtml(g.nome)}</span>
                    ${isLib ? `<button type="button" class="info-hint" aria-label="Sobre tipos de investimento" data-tooltip="${escapeHtml(TIPO_INVESTIMENTO_TOOLTIP)}">?</button>` : ''}
                  </div>
                  ${isLib ? `<span class="note">Aparecem na tela Liberdade financeira. Clique numa tag para editar nome ou tipo.</span>` : ''}
                </div>
                <div class="col" style="gap:8px;min-width:0;">
                  <div class="chips">
                    ${lista.map((c) => {
                      if (c.obrigatoria) {
                        return `<span class="tag" title="Categoria obrigatória do sistema">${escapeHtml(c.categoria)} ${icon('lock', 12)}</span>`;
                      }
                      const tipoLbl = c.tipo_investimento ? (TIPO_INVESTIMENTO_LABELS[c.tipo_investimento] || c.tipo_investimento) : '';
                      const showTipo = tipoLbl && tipoLbl.toLowerCase() !== c.categoria.trim().toLowerCase();
                      return `
                        <button
                          type="button"
                          class="tag ${c.ativa ? '' : 'off'}"
                          aria-expanded="${isCatEditing(c)}"
                          data-edit-cat
                          data-tipo="saida"
                          data-grupo="${escapeHtml(g.nome)}"
                          data-categoria="${escapeHtml(c.categoria)}"
                        >
                          ${escapeHtml(c.categoria)}
                          ${showTipo ? `<span class="small mut">· ${escapeHtml(tipoLbl)}</span>` : ''}
                        </button>
                      `;
                    }).join('')}
                    <button type="button" class="tag add" data-open-add-cat="${escapeHtml(g.nome)}">+ Adicionar</button>
                  </div>

                  ${editandoAqui ? renderCatEditor(editandoAqui) : ''}

                  ${addingHere ? `
                    <form data-form-add-cat="${escapeHtml(g.nome)}" class="editor">
                      ${isLib ? `
                        <div class="row" style="gap:6px;">
                          <span class="small mut">Escolha onde você aplica (o tipo é preenchido automaticamente, e pode ser editado depois):</span>
                          <button type="button" class="info-hint" aria-label="Explicação sobre categoria e tipo de investimento" data-tooltip="${escapeHtml(TIPO_INVESTIMENTO_TOOLTIP)}">?</button>
                        </div>
                        <div class="chips">
                          ${SUGESTOES_CATEGORIAS_INVESTIMENTO.map((sug) => `<button type="button" class="chip" data-sug-cat="${escapeHtml(sug)}">+ ${escapeHtml(sug)}</button>`).join('')}
                        </div>
                      ` : ''}
                      <div class="row wrap">
                        <input id="input-cat-saida" type="text" placeholder="${isLib ? 'Ex.: CDB Nubank, Tesouro IPCA, ETFs...' : `Nova categoria em ${escapeHtml(g.nome)}`}" required style="flex:1 1 160px;">
                        ${isLib ? `
                          <select id="select-tipo-inv" aria-label="Tipo de investimento" style="width:auto;min-width:155px;">
                            <option value="renda_fixa">Renda fixa</option>
                            <option value="renda_variavel">Renda variável</option>
                            <option value="aposentadoria">Aposentadoria</option>
                            <option value="outros">Outros</option>
                          </select>
                        ` : ''}
                        <button type="submit" class="btn btn-primary btn-sm">Criar</button>
                        <button type="button" class="btn btn-sm btn-ghost" data-close-add-cat>Cancelar</button>
                      </div>
                    </form>
                  ` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <form id="form-faixa-reserva" style="padding-top:14px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:8px;">
          <div class="field-label">Faixa da Reserva de emergência (R$)</div>
          <div class="egrid">
            <div class="field">
              <label class="field-label" for="input-res-min">Mínimo (R$)</label>
              <input id="input-res-min" type="number" inputmode="numeric" min="1" step="any" value="${escapeHtml(config.reserva_minimo)}" required>
            </div>
            <div class="field">
              <label class="field-label" for="input-res-ideal">Ideal (R$)</label>
              <input id="input-res-ideal" type="number" inputmode="numeric" min="1" step="any" value="${escapeHtml(config.reserva_ideal)}" required>
            </div>
            <div>
              <button type="submit" class="btn btn-sm">Salvar faixa da reserva</button>
            </div>
          </div>
        </form>
      </section>
    `;

    const entEditando = catEntrada.find((c) => isCatEditing(c));
    const secEntradas = `
      <section class="panel" id="sec-entradas">
        <div class="hrow">
          <div>
            <h2>Subcategorias de entrada</h2>
            <p class="note">Clique numa tag para renomear, desativar ou excluir, ou use as setas para reordenar.</p>
          </div>
        </div>
        <div class="list">
          ${catEntrada.map((c, idx) => `
            <div class="row-item" style="padding:8px 0;">
              <button type="button" class="tag ${c.ativa ? '' : 'off'}" aria-expanded="${isCatEditing(c)}" data-edit-cat data-tipo="entrada" data-grupo="" data-categoria="${escapeHtml(c.categoria)}">
                ${escapeHtml(c.categoria)} ${icon('edit', 12)}
              </button>
              <div class="row">
                <button type="button" class="btn btn-sm btn-icon btn-ghost" data-move-ent="${idx}" data-dir="-1" ${idx === 0 ? 'disabled' : ''} aria-label="Mover para cima">${icon('up', 14)}</button>
                <button type="button" class="btn btn-sm btn-icon btn-ghost" data-move-ent="${idx}" data-dir="1" ${idx === catEntrada.length - 1 ? 'disabled' : ''} aria-label="Mover para baixo">${icon('down', 14)}</button>
              </div>
            </div>
          `).join('')}
        </div>
        ${entEditando ? renderCatEditor(entEditando) : ''}
        <form id="form-nova-cat-entrada" class="row wrap">
          <input id="input-cat-entrada" type="text" placeholder="Ex.: Pensão, Auxílio, Freelance" required style="flex:1 1 180px;">
          <button type="submit" class="btn btn-primary btn-sm">Criar</button>
        </form>
      </section>
    `;

    const secDados = `
      <section class="panel">
        <div class="hrow">
          <h2>Conexão, marcos e aplicativo</h2>
          <span class="badge">${data.getMode() === 'sheets' ? 'Google Sheets' : 'Modo de teste'}</span>
        </div>
        <p class="note">
          ${data.getMode() === 'sheets'
            ? `Planilha privada conectada (ID: ${escapeHtml(data.getSpreadsheetId() || 'carregando...')}).`
            : 'Os dados de exemplo estão salvos apenas neste aparelho. Ao conectar sua conta Google, os dados de teste são descartados e sua planilha privada é aberta.'}
        </p>
        <div class="chips">
          ${ctx.pwaInstaller && !ctx.pwaInstaller.isStandalone() ? `<button type="button" class="btn btn-primary btn-sm" id="btn-install-app">${icon('download', 15)}Instalar app</button>` : ''}
          ${data.getMode() === 'local' ? `<button type="button" class="btn btn-sm" id="btn-reset-demo">${icon('reset', 15)}Restaurar exemplo</button>` : ''}
          ${data.getMode() === 'local' ? `<button type="button" class="btn btn-sm btn-danger" id="btn-exit-test">${icon('logout', 15)}Sair do modo de teste</button>` : ''}
          <button type="button" class="btn btn-sm" id="btn-export-json">${icon('download', 15)}Exportar backup JSON</button>
          <button type="button" class="btn btn-sm btn-ghost" id="btn-open-ajuda">${icon('info', 15)}Ajuda e primeiros passos</button>
        </div>
        <form id="form-marcos-patrimonio" style="padding-top:14px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:8px;">
          <label class="field-label" for="input-marcos-pat">Marcos automáticos de patrimônio (valores separados por vírgula)</label>
          <div class="row wrap">
            <input id="input-marcos-pat" type="text" value="${escapeHtml((config.marcos_patrimonio || []).join(', '))}" placeholder="1000, 10000, 15000, 20000..." style="flex:1 1 220px;">
            <button type="submit" class="btn btn-sm">Salvar marcos</button>
          </div>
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
        <div class="seg full" role="tablist">
          ${tabs.map(([id, label]) => `
            <button type="button" role="tab" class="seg-btn ${localState.aba === id ? 'active' : ''}" aria-selected="${localState.aba === id}" data-aba="${id}">${label}</button>
          `).join('')}
        </div>
        ${localState.aba === 'cartoes' ? secCartoes : ''}
        ${localState.aba === 'porcentagens' ? secPorcentagens : ''}
        ${localState.aba === 'categorias' ? secCategorias : ''}
        ${localState.aba === 'entradas' ? secEntradas : ''}
        ${secDados}
      `
      : `
        <div class="split">
          ${secCartoes}
          ${secPorcentagens}
        </div>
        ${secCategorias}
        <div class="split">
          ${secEntradas}
          ${secDados}
        </div>
      `;

    bindEvents();
  }

  function bindEvents() {
    root.querySelectorAll('[data-aba]').forEach((b) =>
      b.addEventListener('click', () => { localState.aba = b.dataset.aba; draw(); })
    );
    const syncSwatchRing = (container, hex) => {
      if (!container) return;
      const target = String(hex || '').toLowerCase();
      let matched = false;
      container.querySelectorAll('.swatch:not(.custom)').forEach((s) => {
        const val = (s.dataset.pickCor || s.dataset.editCor || '').toLowerCase();
        const on = val === target;
        if (on) matched = true;
        s.setAttribute('aria-pressed', String(on));
      });
      const custom = container.querySelector('.swatch.custom');
      if (custom) {
        custom.style.boxShadow = matched ? '' : '0 0 0 2px var(--surface), 0 0 0 4px var(--ink)';
      }
    };

    root.querySelectorAll('[data-pick-cor]').forEach((b) =>
      b.addEventListener('click', () => {
        localState.novaCor = b.dataset.pickCor;
        const pv = document.getElementById('new-card-prev');
        if (pv) pv.style.background = localState.novaCor;
        syncSwatchRing(b.closest('.swatches'), localState.novaCor);
      })
    );
    const onNewCustomCor = (e) => {
      localState.novaCor = e.target.value;
      const pv = document.getElementById('new-card-prev');
      if (pv) pv.style.background = localState.novaCor;
      syncSwatchRing(e.target.closest('.swatches'), localState.novaCor);
    };
    document.getElementById('card-cor-custom')?.addEventListener('input', onNewCustomCor);
    document.getElementById('card-cor-custom')?.addEventListener('change', onNewCustomCor);

    root.querySelectorAll('[data-edit-cor]').forEach((b) =>
      b.addEventListener('click', () => {
        localState.editCardCor = b.dataset.editCor;
        const pv = document.getElementById('edit-card-prev');
        if (pv) pv.style.background = localState.editCardCor;
        syncSwatchRing(b.closest('.swatches'), localState.editCardCor);
      })
    );
    const onEditCustomCor = (e) => {
      localState.editCardCor = e.target.value;
      const pv = document.getElementById('edit-card-prev');
      if (pv) pv.style.background = localState.editCardCor;
      syncSwatchRing(e.target.closest('.swatches'), localState.editCardCor);
    };
    document.getElementById('edit-card-cor-custom')?.addEventListener('input', onEditCustomCor);
    document.getElementById('edit-card-cor-custom')?.addEventListener('change', onEditCustomCor);

    root.querySelectorAll('[data-edit-card]').forEach((b) =>
      b.addEventListener('click', () => {
        const id = b.dataset.editCard;
        if (localState.editCardId === id) {
          localState.editCardId = null;
          localState.editCardCor = null;
          localState.confirmDelCardId = null;
        } else {
          const card = cartoes.find((c) => c.id === id);
          localState.editCardId = id;
          localState.editCardCor = card?.cor || '#EC7000';
          localState.confirmDelCardId = null;
        }
        draw();
      })
    );

    root.querySelectorAll('[data-ask-del-card]').forEach((b) =>
      b.addEventListener('click', () => {
        localState.confirmDelCardId = b.dataset.askDelCard;
        draw();
        root.querySelector('[data-del-card-input]')?.focus();
      })
    );
    root.querySelectorAll('[data-cancel-del-card]').forEach((b) =>
      b.addEventListener('click', () => {
        localState.confirmDelCardId = null;
        draw();
      })
    );
    root.querySelectorAll('[data-del-card-input]').forEach((inp) =>
      inp.addEventListener('input', () => {
        const btn = root.querySelector('[data-confirm-del-card]');
        if (btn) btn.disabled = !nomeConfirmacaoBate(inp.value, inp.dataset.expected);
      })
    );
    root.querySelectorAll('[data-confirm-del-card]').forEach((b) =>
      b.addEventListener('click', async () => {
        const inp = root.querySelector('[data-del-card-input]');
        if (!nomeConfirmacaoBate(inp?.value, b.dataset.expected)) {
          showToast(`Digite "${b.dataset.expected}" para confirmar a exclusão.`);
          return;
        }
        try {
          await data.deleteCartao(b.dataset.confirmDelCard);
          localState.editCardId = null;
          localState.editCardCor = null;
          localState.confirmDelCardId = null;
          showToast(`Cartão "${b.dataset.expected}" excluído.`);
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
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
            cor: localState.editCardCor || f.elements.cor?.value || card.cor,
            dia_fechamento: fecha ? Number(fecha) : '',
          });
          localState.editCardId = null;
          localState.editCardCor = null;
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

    const syncPctUI = (syncInputs = false) => {
      const check = validatePorcentagens(localState.pcts);
      const defs = getDefaultPorcentagens();
      const isDef = GRUPOS.every((g) => Number(localState.pcts[g.nome]) === defs[g.nome]);

      if (syncInputs) {
        root.querySelectorAll('[data-pct-input]').forEach((inp) => {
          inp.value = String(localState.pcts[inp.dataset.pctInput] ?? 0);
        });
      }

      const badge = document.getElementById('pct-total-badge');
      if (badge) {
        badge.textContent = `Total: ${check.soma}%`;
        badge.className = `badge ${check.valido ? 'badge-ok' : 'badge-warn'} num`;
      }

      const stack = document.getElementById('pct-stack');
      if (stack) {
        const denom = Math.max(100, check.soma || 100);
        stack.setAttribute('aria-label', `Distribuição das porcentagens: soma ${check.soma}%`);
        stack.innerHTML = GRUPOS.map((g) => {
          const val = Math.max(0, Number(localState.pcts[g.nome]) || 0);
          return val > 0 ? `<span style="width:${((val / denom) * 100).toFixed(2)}%;background:${g.cor};"></span>` : '';
        }).join('');
      }

      const fb = document.getElementById('pct-feedback');
      if (fb) {
        if (check.valido) {
          fb.innerHTML = `<p class="note">Tudo certo: a soma fecha em 100% da renda. Os alvos do dashboard usam esses valores.</p>`;
        } else {
          const title = check.soma > 100
            ? `Atenção: a soma passou de 100% (${check.soma}%)`
            : `Atenção: a soma está abaixo de 100% (${check.soma}%)`;
          fb.innerHTML = `
            <div class="alert late" role="alert">
              <span class="ai">${icon('alert', 18)}</span>
              <span class="at"><strong>${escapeHtml(title)}</strong><br><span class="small">${escapeHtml(check.erro)}</span></span>
            </div>
          `;
        }
      }

      const saveBtn = document.getElementById('btn-salvar-pct');
      if (saveBtn) saveBtn.disabled = !check.valido;

      const resetBtn = document.getElementById('btn-reset-pct');
      if (resetBtn) resetBtn.hidden = isDef;
    };

    root.querySelectorAll('[data-pct-inc]').forEach((b) =>
      b.addEventListener('click', () => {
        const g = b.dataset.pctInc;
        localState.pcts[g] = Math.min(100, (Number(localState.pcts[g]) || 0) + 1);
        syncPctUI(true);
      })
    );
    root.querySelectorAll('[data-pct-dec]').forEach((b) =>
      b.addEventListener('click', () => {
        const g = b.dataset.pctDec;
        localState.pcts[g] = Math.max(0, (Number(localState.pcts[g]) || 0) - 1);
        syncPctUI(true);
      })
    );
    root.querySelectorAll('[data-pct-input]').forEach((inp) => {
      const g = inp.dataset.pctInput;
      inp.addEventListener('focus', () => inp.select());
      inp.addEventListener('input', () => {
        const raw = inp.value.trim();
        if (raw === '') {
          localState.pcts[g] = 0;
          syncPctUI(false);
          return;
        }
        const parsed = parseInt(raw, 10);
        if (!Number.isFinite(parsed)) return;
        const clamped = Math.max(0, Math.min(100, parsed));
        localState.pcts[g] = clamped;
        if (parsed > 100 || parsed < 0) inp.value = String(clamped);
        syncPctUI(false);
      });
      inp.addEventListener('blur', () => {
        inp.value = String(localState.pcts[g] ?? 0);
        syncPctUI(false);
      });
    });
    document.getElementById('btn-reset-pct')?.addEventListener('click', () => {
      localState.pcts = getDefaultPorcentagens();
      showToast('Porcentagens restauradas para o padrão (30/25/15/15/10/5%). Clique em Salvar para confirmar.');
      syncPctUI(true);
    });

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

    root.querySelectorAll('[data-open-add-cat]').forEach((b) =>
      b.addEventListener('click', () => {
        const g = b.dataset.openAddCat;
        localState.addCatGrupo = localState.addCatGrupo === g ? null : g;
        localState.editCat = null;
        draw();
        document.getElementById('input-cat-saida')?.focus();
      })
    );
    root.querySelectorAll('[data-close-add-cat]').forEach((b) =>
      b.addEventListener('click', () => { localState.addCatGrupo = null; draw(); })
    );

    root.querySelectorAll('[data-sug-cat]').forEach((b) =>
      b.addEventListener('click', () => {
        const sug = b.dataset.sugCat;
        const input = document.getElementById('input-cat-saida');
        const sel = document.getElementById('select-tipo-inv');
        if (input) {
          input.value = sug;
          input.focus();
        }
        if (sel && SUGESTAO_TIPO_INVESTIMENTO[sug]) {
          sel.value = SUGESTAO_TIPO_INVESTIMENTO[sug];
        }
      })
    );

    root.querySelectorAll('[data-form-add-cat]').forEach((f) =>
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const grupo = f.dataset.formAddCat;
        const nome = document.getElementById('input-cat-saida').value.trim();
        const tipoInv = document.getElementById('select-tipo-inv')?.value || '';
        try {
          await data.saveCategoria({
            tipo: 'saida',
            grupo,
            categoria: nome,
            tipo_investimento: tipoInv,
            ativa: true,
          });
          localState.addCatGrupo = null;
          showToast('Categoria criada!');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );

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
        const key = { tipo: b.dataset.tipo, grupo: b.dataset.grupo, categoria: b.dataset.categoria };
        const same = localState.editCat
          && localState.editCat.tipo === key.tipo
          && localState.editCat.grupo === key.grupo
          && localState.editCat.categoria === key.categoria;
        localState.editCat = same ? null : key;
        localState.confirmDelCat = false;
        localState.addCatGrupo = null;
        draw();
      })
    );
    root.querySelectorAll('[data-cancel-cat]').forEach((b) =>
      b.addEventListener('click', () => { localState.editCat = null; localState.confirmDelCat = false; draw(); })
    );
    root.querySelectorAll('[data-ask-del-cat]').forEach((b) =>
      b.addEventListener('click', () => {
        localState.confirmDelCat = true;
        draw();
        root.querySelector('[data-del-cat-input]')?.focus();
      })
    );
    root.querySelectorAll('[data-cancel-del-cat]').forEach((b) =>
      b.addEventListener('click', () => { localState.confirmDelCat = false; draw(); })
    );
    root.querySelectorAll('[data-del-cat-input]').forEach((inp) =>
      inp.addEventListener('input', () => {
        const btn = root.querySelector('[data-confirm-del-cat]');
        if (btn) btn.disabled = !nomeConfirmacaoBate(inp.value, inp.dataset.expected);
      })
    );
    root.querySelectorAll('[data-confirm-del-cat]').forEach((b) =>
      b.addEventListener('click', async () => {
        const key = { tipo: b.dataset.tipo, grupo: b.dataset.grupo, categoria: b.dataset.categoria };
        const inp = root.querySelector('[data-del-cat-input]');
        if (!nomeConfirmacaoBate(inp?.value, key.categoria)) {
          showToast(`Digite "${key.categoria}" para confirmar a exclusão.`);
          return;
        }
        try {
          await data.deleteCategoria(key);
          localState.editCat = null;
          localState.confirmDelCat = false;
          showToast(`"${key.categoria}" excluída.`);
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );
    root.querySelectorAll('[data-save-cat]').forEach((f) =>
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const oldKey = { tipo: f.dataset.tipo, grupo: f.dataset.grupo, categoria: f.dataset.categoria };
        const alvo = categorias.find((c) => c.tipo === oldKey.tipo && c.grupo === oldKey.grupo && c.categoria === oldKey.categoria);
        if (!alvo) return;
        try {
          const nextTipoInv = f.elements.tipo_investimento?.value;
          await data.saveCategoria(
            {
              ...alvo,
              categoria: f.elements.novoNome.value.trim(),
              ...(nextTipoInv ? { tipo_investimento: nextTipoInv } : {}),
            },
            oldKey
          );
          localState.editCat = null;
          localState.confirmDelCat = false;
          showToast(nextTipoInv ? 'Categoria atualizada!' : 'Nome atualizado!');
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
          localState.editCat = null;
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
    document.getElementById('btn-open-ajuda')?.addEventListener('click', () => {
      navigate('ajuda');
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

  if (requestedAba === 'categorias' || requestedAba === 'entradas') {
    const targetEl = document.getElementById(requestedAba === 'entradas' ? 'sec-entradas' : 'sec-categorias');
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}
