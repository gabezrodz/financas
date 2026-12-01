import { calcularResumoLiberdade } from './liberdade-domain.js';
import { icon } from '../../shared/icons.js';
import { escapeHtml, formatBRL, formatBRLInput, formatBRLShort, formatDataBR, formatMesLabel, todayISO } from '../../shared/format.js';

export const LIBERDADE_TOOLTIPS = Object.freeze({
  pagina:
    'É o grupo onde fica todo o dinheiro que trabalha para você: a reserva de emergência e os investimentos. A ideia é juntar patrimônio até poder viver dos rendimentos, sem depender do trabalho.',
  meta:
    'Quanto você precisa ter investido para viver só dos rendimentos. Você define esse número a partir de quanto quer receber por mês. O app não faz esse cálculo.',
  aportes:
    'Soma das saídas lançadas no grupo Liberdade financeira neste mês. O alvo vem da porcentagem do grupo em Configurações.',
  aportado:
    'Todo o dinheiro que você já colocou nas categorias deste grupo. Não inclui rendimentos.',
  rendimento:
    'Diferença entre quanto seus investimentos valem hoje e quanto você aportou. O valor de hoje é você quem atualiza.',
  reserva:
    'Dinheiro para imprevistos, como perder a renda ou um conserto urgente. Comece com pelo menos o mínimo e chegue ao ideal, num investimento que você possa resgatar no mesmo dia. É obrigatória.',
  distribuicao:
    'Quanto do grupo está em cada categoria, pelo valor de hoje. As categorias vêm de Configurações.',
  tipos:
    'Renda fixa: rendimento combinado ou ligado a um índice (CDB, LCI, Tesouro). Renda variável: o valor sobe e desce (ações, fundos imobiliários, ETFs). Aposentadoria: previdência privada. Outros: negócio próprio, cripto ou o que você quiser.',
  valor_hoje:
    'Quanto a categoria vale hoje. Atualize de tempos em tempos olhando o app do banco ou da corretora.',
  metas:
    'Objetivos de valor ligados a uma categoria ou ao grupo todo. Você pode criar e excluir metas; só a reserva de emergência é fixa.',
});

function formatPct(v) {
  return `${(Number.isFinite(v) ? v : 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

export async function renderLiberdadeView(root, ctx) {
  const { data, mes, navigate, render, showToast, onAuthExpired } = ctx;
  const snap = await data.getAllSnapshot();
  const resumo = calcularResumoLiberdade({
    mes,
    categorias: snap.Categorias,
    lancamentos: snap.Lancamentos,
    valoresInvestimento: snap.ValoresInvestimento,
    metas: snap.Metas,
    config: snap.config,
  });

  const ui = ctx.state.libUI || {
    editMetaLib: false,
    editCatValor: null,
    showNovaMeta: false,
    confirmDelMetaId: null,
  };
  ctx.state.libUI = ui;

  const reservaTipTexto =
    `Dinheiro para imprevistos, como perder a renda ou um conserto urgente. Comece com pelo menos ${formatBRLShort(resumo.reserva.minimo)} e chegue a ${formatBRLShort(resumo.reserva.ideal)}, num investimento que você possa resgatar no mesmo dia. É obrigatória.`;

  const tipBtn = (key, customText = null) => {
    const text = customText || LIBERDADE_TOOLTIPS[key] || '';
    return `<button type="button" class="info-hint" aria-label="Explicação" data-tooltip="${escapeHtml(text)}">?</button>`;
  };

  const mesCurto = formatMesLabel(mes, true).split(' ')[0].toLowerCase();
  const cartaoById = new Map(snap.Cartoes.map((c) => [c.id, c]));

  function draw() {
    const res = resumo;
    const progMeta = res.metaLiberdade > 0 ? Math.min(100, res.percentualMeta) : 0;

    root.innerHTML = `
      <div class="hrow" style="margin-bottom:0;">
        <div>
          <div class="row" style="gap:8px;">
            <h2 class="card-title" style="font-size:20px;">Liberdade financeira</h2>
            ${tipBtn('pagina')}
          </div>
          <div class="muted">Para onde vai o dinheiro que você guarda e quanto falta para a sua meta.</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-novo-aporte">${icon('plus', 15)}Novo aporte</button>
      </div>

      <section class="panel">
        <div class="hrow" style="align-items:flex-start;">
          <div>
            <div class="row" style="gap:6px;">
              <span class="muted">Sua meta de liberdade financeira</span>
              ${tipBtn('meta')}
            </div>
            <div class="big-num" style="font-size:32px;margin-top:4px;">
              ${res.metaLiberdade > 0 ? formatBRLShort(res.metaLiberdade) : 'Defina sua meta'}
            </div>
          </div>
          <button type="button" class="btn btn-sm" id="btn-toggle-meta-lib">${ui.editMetaLib ? 'Cancelar' : 'Editar meta'}</button>
        </div>

        ${ui.editMetaLib ? `
          <form id="form-meta-lib" class="editor" style="flex-direction:row;flex-wrap:wrap;">
            <input id="input-meta-lib" type="text" inputmode="decimal" value="${escapeHtml(formatBRLInput(res.metaLiberdade))}" placeholder="Ex.: 1.500.000,00" style="flex:1;min-width:160px;" required>
            <button type="submit" class="btn btn-primary btn-sm">Salvar meta</button>
          </form>
        ` : ''}

        <div class="col" style="gap:8px;">
          <div class="row wrap" style="justify-content:space-between;font-size:14px;">
            <span><strong class="num">${formatBRLShort(res.totalInvestidoHoje)}</strong> <span class="muted">investidos hoje${res.metaLiberdade > 0 ? ` · ${formatPct(res.percentualMeta)} da meta` : ''}</span></span>
            ${res.metaLiberdade > 0 ? `<span class="muted num">Faltam ${formatBRLShort(res.faltaMeta)}</span>` : ''}
          </div>
          <div class="bar-track" style="height:12px;">
            <div class="bar-fill" style="width:${progMeta.toFixed(1)}%;background:var(--accent);"></div>
          </div>
        </div>

        <div class="tiles-grid">
          <div class="tile-box">
            <div class="row" style="gap:6px;">
              <span class="muted">Aportes em ${escapeHtml(mesCurto)}</span>
              ${tipBtn('aportes')}
            </div>
            <strong class="num">${formatBRLShort(res.aportesMes)} <span class="muted" style="font-weight:400;">de ${formatBRLShort(res.alvoMes)}</span></strong>
          </div>
          <div class="tile-box">
            <div class="row" style="gap:6px;">
              <span class="muted">Total aportado</span>
              ${tipBtn('aportado')}
            </div>
            <strong class="num">${formatBRLShort(res.totalAportado)}</strong>
          </div>
          <div class="tile-box">
            <div class="row" style="gap:6px;">
              <span class="muted">Rendimento</span>
              ${tipBtn('rendimento')}
            </div>
            <strong class="num ${res.rendimentoValor >= 0 ? 'val-accent' : 'val-warn'}">
              ${res.rendimentoValor >= 0 ? '+ ' : '− '}${formatBRLShort(Math.abs(res.rendimentoValor))}
              <span class="muted" style="font-weight:400;">(${formatPct(res.rendimentoPct)})</span>
            </strong>
          </div>
        </div>
      </section>

      <div class="split">
        <section class="panel">
          <div class="hrow">
            <div class="row" style="gap:8px;">
              <h2>Reserva de emergência</h2>
              ${tipBtn('reserva', reservaTipTexto)}
            </div>
            <span class="lockb">${icon('lock', 13)} Obrigatória</span>
          </div>
          <div>
            <span class="big-num" style="font-size:28px;">${formatBRLShort(res.reserva.valorHoje)}</span>
            <span class="muted num"> de ${formatBRLShort(res.reserva.ideal)}</span>
          </div>
          <div class="bar-track" style="height:12px;">
            <div class="bar-fill" style="width:${res.reserva.pctIdeal.toFixed(1)}%;background:var(--s-teal);"></div>
            <div class="bar-target" style="left:${res.reserva.posMinPct.toFixed(1)}%;"></div>
          </div>
          <div class="row num muted small" style="justify-content:space-between;">
            <span>R$ 0</span>
            <span>Mínimo ${formatBRLShort(res.reserva.minimo)}</span>
            <span>Ideal ${formatBRLShort(res.reserva.ideal)}</span>
          </div>
          <p class="${res.reserva.status === 'abaixo_minimo' ? 'val-warn' : 'val-accent'}" style="margin:4px 0 0;font-weight:600;font-size:14px;">
            ${escapeHtml(res.reserva.mensagem)}
          </p>
        </section>

        <section class="panel">
          <div class="hrow">
            <div class="row" style="gap:8px;">
              <h2>Onde está o dinheiro</h2>
              ${tipBtn('distribuicao')}
            </div>
          </div>
          <div class="stack" style="height:16px;" role="img" aria-label="Distribuição: ${escapeHtml(res.categorias.map((c) => `${c.categoria} ${formatPct(c.percentualGrupo)}`).join(', '))}">
            ${res.categorias.map((c) => c.percentualGrupo > 0 ? `<span style="width:${c.percentualGrupo.toFixed(2)}%;background:${c.cor};"></span>` : '').join('')}
          </div>
          <div class="list">
            ${res.categorias.map((c) => `
              <div class="row-item" style="padding:8px 0;">
                <div class="row grow" style="gap:10px;">
                  <span class="dot" style="background:${c.cor};"></span>
                  <span>${escapeHtml(c.categoria)}</span>
                </div>
                <strong class="num">${formatPct(c.percentualGrupo)}</strong>
              </div>
            `).join('')}
          </div>
        </section>
      </div>

      <section class="panel">
        <div class="hrow">
          <div class="row" style="gap:8px;">
            <h2>Investimentos</h2>
            ${tipBtn('tipos')}
          </div>
          <button type="button" class="btn btn-sm" id="btn-gerenciar-cats-lib">Gerenciar categorias</button>
        </div>

        <div class="scroll-x">
          <div style="min-width:640px;">
            <div class="inv-grid inv-head">
              <span>Categoria</span>
              <span>Tipo</span>
              <span class="col-right">Aportado</span>
              <span class="col-right" style="display:inline-flex;justify-content:flex-end;align-items:center;gap:6px;">Valor hoje ${tipBtn('valor_hoje')}</span>
              <span class="col-right">Rendimento</span>
              <span></span>
            </div>
            ${res.categorias.map((c) => {
              const isEdit = ui.editCatValor === c.categoria;
              const rendCls = c.rendimentoValor >= 0 ? 'val-accent' : 'val-warn';
              return `
                <div class="inv-row-wrap">
                  <div class="inv-grid inv-row">
                    <span class="row" style="gap:10px;font-weight:600;">
                      <span class="dot" style="background:${c.cor};"></span>
                      ${escapeHtml(c.categoria)}
                    </span>
                    <span><span class="badge">${escapeHtml(c.tipoLabel)}</span></span>
                    <span class="col-right num">${formatBRLShort(c.totalAportado)}</span>
                    <span class="col-right num" style="font-weight:700;">
                      ${formatBRLShort(c.valorHoje)}
                      ${c.semSnapshot ? '<div class="muted" style="font-size:11px;font-weight:400;">Sem atualização</div>' : ''}
                    </span>
                    <span class="col-right num ${rendCls}">
                      ${c.rendimentoValor >= 0 ? '+ ' : '− '}${formatBRLShort(Math.abs(c.rendimentoValor))}
                      ${c.totalAportado > 0 ? `<div class="muted" style="font-size:11.5px;">(${formatPct(c.rendimentoPct)})</div>` : ''}
                    </span>
                    <span class="col-right">
                      <button type="button" class="btn btn-sm" data-upd-cat="${escapeHtml(c.categoria)}">${isEdit ? 'Fechar' : 'Atualizar'}</button>
                    </span>
                  </div>
                  ${isEdit ? `
                    <form data-save-inv="${escapeHtml(c.categoria)}" class="editor" style="flex-direction:row;flex-wrap:wrap;">
                      <input type="text" inputmode="decimal" name="valor" value="${escapeHtml(formatBRLInput(c.valorHoje))}" placeholder="Valor hoje (R$)" style="flex:1;min-width:140px;" required>
                      <input type="date" name="data" value="${todayISO()}" style="max-width:170px;" required>
                      <button type="submit" class="btn btn-primary btn-sm">Salvar valor</button>
                    </form>
                  ` : ''}
                </div>
              `;
            }).join('')}
            <div class="inv-grid inv-row" style="border-top:2px solid var(--line);font-weight:700;">
              <span>Total</span>
              <span></span>
              <span class="col-right num">${formatBRLShort(res.totalAportado)}</span>
              <span class="col-right num">${formatBRLShort(res.totalInvestidoHoje)}</span>
              <span class="col-right num ${res.rendimentoValor >= 0 ? 'val-accent' : 'val-warn'}">${res.rendimentoValor >= 0 ? '+ ' : '− '}${formatBRLShort(Math.abs(res.rendimentoValor))}</span>
              <span></span>
            </div>
          </div>
        </div>
      </section>

      <div class="split">
        <section class="panel">
          <div class="hrow">
            <div class="row" style="gap:8px;">
              <h2>Metas</h2>
              ${tipBtn('metas')}
            </div>
            <div class="row">
              <span class="muted num">${res.metas.length} ativa(s)</span>
              <button type="button" class="btn btn-sm" id="btn-toggle-nova-meta">${ui.showNovaMeta ? 'Fechar' : '+ Nova meta'}</button>
            </div>
          </div>

          ${ui.showNovaMeta ? `
            <form id="form-lib-nova-meta" class="editor">
              <div class="field">
                <label class="field-label" for="lib-meta-nome">Nome da meta</label>
                <input id="lib-meta-nome" type="text" placeholder="Ex.: Entrada do apartamento" required>
              </div>
              <div class="egrid">
                <div class="field">
                  <label class="field-label" for="lib-meta-alvo">Valor-alvo (R$)</label>
                  <input id="lib-meta-alvo" type="text" inputmode="decimal" placeholder="Ex.: 50000" required>
                </div>
                <div class="field">
                  <label class="field-label" for="lib-meta-cat">Ligada a</label>
                  <select id="lib-meta-cat">
                    <option value="*">Grupo todo</option>
                    ${res.categorias.map((c) => `<option value="${escapeHtml(c.categoria)}">${escapeHtml(c.categoria)}</option>`).join('')}
                  </select>
                </div>
              </div>
              <button type="submit" class="btn btn-primary btn-sm">Criar meta</button>
            </form>
          ` : ''}

          <div class="list">
            ${res.metas.length === 0 ? `<div class="empty-state">Nenhuma meta ativa.</div>` : res.metas.map((m) => {
              const catLabel = m.categoria === '*' ? 'Grupo todo' : m.categoria ? `Categoria: ${m.categoria}` : 'Valor manual';
              const isConfirm = ui.confirmDelMetaId === m.id;
              return `
                <div class="row-item" style="flex-direction:column;align-items:stretch;gap:8px;">
                  <div class="row wrap" style="justify-content:space-between;">
                    <div>
                      <div class="row-title">${escapeHtml(m.nome)}</div>
                      <div class="row-sub">${escapeHtml(catLabel)}</div>
                    </div>
                    <div class="row-right">
                      <span class="num"><strong>${formatBRLShort(m.valorAtual)}</strong> <span class="muted">/ ${formatBRLShort(m.valor_alvo)}</span></span>
                      ${m.obrigatoria
                        ? `<span class="lockb" title="Obrigatória">${icon('lock', 13)}</span>`
                        : isConfirm
                          ? `<button type="button" class="btn btn-sm btn-danger-solid" data-del-meta-confirm="${escapeHtml(m.id)}">Confirmar</button>
                             <button type="button" class="btn btn-sm" data-del-meta-cancel>Cancelar</button>`
                          : `<button type="button" class="btn btn-sm btn-icon btn-ghost btn-danger" data-del-meta-ask="${escapeHtml(m.id)}" aria-label="Excluir meta ${escapeHtml(m.nome)}">${icon('trash', 15)}</button>`}
                    </div>
                  </div>
                  <div class="bar-track" style="height:8px;">
                    <div class="bar-fill" style="width:${m.percentual.toFixed(1)}%;background:${m.cor};"></div>
                  </div>
                  <div class="row-sub num">
                    ${m.alcancada ? 'Meta alcançada!' : `${formatPct(m.percentual)} · faltam ${formatBRLShort(m.restante)}`}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <section class="panel">
          <div class="hrow">
            <h2>Últimos aportes</h2>
            <span class="muted">${res.ultimosAportes.length} registro(s)</span>
          </div>
          ${res.ultimosAportes.length === 0 ? `
            <div class="empty-state">Nenhum aporte registrado no grupo Liberdade financeira ainda.</div>
          ` : `
            <div class="list">
              ${res.ultimosAportes.map((a) => {
                const forma = a.forma_pagamento === 'cartao' && a.cartao_id
                  ? (cartaoById.get(a.cartao_id)?.nome || 'Cartão')
                  : 'Pix e dinheiro';
                return `
                  <div class="row-item">
                    <div class="row-main">
                      <div class="row-title">${escapeHtml(a.categoria || a.descricao)}</div>
                      <div class="row-sub num">${formatDataBR(a.data)} · ${escapeHtml(forma)}</div>
                    </div>
                    <strong class="num row-amount val-accent">${formatBRL(a.valor)}</strong>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </section>
      </div>
    `;

    bind();
  }

  function bind() {
    document.getElementById('btn-novo-aporte')?.addEventListener('click', () => {
      ctx.state.draftNovo = { tipo: 'saida', grupo: 'Liberdade financeira' };
      navigate('novo');
    });
    document.getElementById('btn-gerenciar-cats-lib')?.addEventListener('click', () => {
      if (ctx.state.configUI) ctx.state.configUI.grupoSel = 'Liberdade financeira';
      navigate('config', 'aba=categorias');
    });
    document.getElementById('btn-toggle-meta-lib')?.addEventListener('click', () => {
      ui.editMetaLib = !ui.editMetaLib;
      draw();
    });
    document.getElementById('form-meta-lib')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await data.saveConfig({ meta_liberdade: document.getElementById('input-meta-lib').value });
        ui.editMetaLib = false;
        showToast('Meta de liberdade financeira atualizada!');
        render();
      } catch (err) {
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
      }
    });

    root.querySelectorAll('[data-upd-cat]').forEach((b) =>
      b.addEventListener('click', () => {
        ui.editCatValor = ui.editCatValor === b.dataset.updCat ? null : b.dataset.updCat;
        draw();
      })
    );
    root.querySelectorAll('[data-save-inv]').forEach((f) =>
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await data.saveValorInvestimento({
            categoria: f.dataset.saveInv,
            valor: f.elements.valor.value,
            data: f.elements.data.value,
          });
          ui.editCatValor = null;
          showToast('Valor atualizado!');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );

    document.getElementById('btn-toggle-nova-meta')?.addEventListener('click', () => {
      ui.showNovaMeta = !ui.showNovaMeta;
      draw();
    });
    document.getElementById('form-lib-nova-meta')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await data.saveMeta({
          nome: document.getElementById('lib-meta-nome').value.trim(),
          valor_alvo: document.getElementById('lib-meta-alvo').value,
          categoria: document.getElementById('lib-meta-cat').value,
          ativa: true,
        });
        ui.showNovaMeta = false;
        showToast('Meta criada!');
        render();
      } catch (err) {
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
      }
    });

    root.querySelectorAll('[data-del-meta-ask]').forEach((b) =>
      b.addEventListener('click', () => {
        ui.confirmDelMetaId = b.dataset.delMetaAsk;
        draw();
      })
    );
    root.querySelectorAll('[data-del-meta-cancel]').forEach((b) =>
      b.addEventListener('click', () => {
        ui.confirmDelMetaId = null;
        draw();
      })
    );
    root.querySelectorAll('[data-del-meta-confirm]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await data.arquivarMeta({ meta_id: b.dataset.delMetaConfirm, motivo: 'Excluída pelo usuário em Liberdade financeira' });
          ui.confirmDelMetaId = null;
          showToast('Meta removida.');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );
  }

  draw();
}
