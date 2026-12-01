import { calcularResumoLiberdade } from './liberdade-domain.js';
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

const ICON_INFO = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>`;
const ICON_LOCK = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`;
const ICON_TRASH = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>`;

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
    openTip: null,
    editMetaLib: false,
    editCatValor: null,
    showNovaMeta: false,
    confirmDelMetaId: null,
  };
  ctx.state.libUI = ui;

  const reservaTipTexto =
    `Dinheiro para imprevistos, como perder a renda ou um conserto urgente. Comece com pelo menos ${formatBRLShort(resumo.reserva.minimo)} e chegue a ${formatBRLShort(resumo.reserva.ideal)}, num investimento que você possa resgatar no mesmo dia. É obrigatória.`;

  const tipBtn = (key, customText = null) => {
    const isOpen = ui.openTip === key;
    const text = customText || LIBERDADE_TOOLTIPS[key] || '';
    return `
      <span class="lib-tip-wrap">
        <button type="button" class="lib-tip-btn" data-lib-tip="${key}" aria-expanded="${isOpen}" aria-label="Explicação">${ICON_INFO}</button>
        ${isOpen ? `<span role="tooltip" class="lib-tip-popover">${escapeHtml(text)}</span>` : ''}
      </span>
    `;
  };

  const tipInlineMobile = (key, customText = null) => {
    if (ui.openTip !== key) return '';
    return `<div role="tooltip" class="lib-tip-mobile">${escapeHtml(customText || LIBERDADE_TOOLTIPS[key] || '')}</div>`;
  };

  const mesCurto = formatMesLabel(mes, true).split(' ')[0].toLowerCase();
  const cartaoById = new Map(snap.Cartoes.map((c) => [c.id, c]));

  function draw() {
    const res = resumo;
    const progMeta = res.metaLiberdade > 0 ? Math.min(100, res.percentualMeta) : 0;

    root.innerHTML = `
      <div class="card-header" style="margin-bottom:0;">
        <div>
          <div style="display:inline-flex;align-items:center;gap:4px;">
            <h2 class="card-title" style="font-size:20px;">Liberdade financeira</h2>
            ${tipBtn('pagina')}
          </div>
          ${tipInlineMobile('pagina')}
          <div class="muted">Para onde vai o dinheiro que você guarda e quanto falta para a sua meta.</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-novo-aporte">+ Novo aporte</button>
      </div>

      <section class="card">
        <div class="card-header" style="align-items:flex-start;">
          <div>
            <div style="display:inline-flex;align-items:center;gap:4px;">
              <span class="muted">Sua meta de liberdade financeira</span>
              ${tipBtn('meta')}
            </div>
            ${tipInlineMobile('meta')}
            <div class="kpi-val num" style="font-size:30px;margin-top:4px;">
              ${res.metaLiberdade > 0 ? formatBRLShort(res.metaLiberdade) : 'Defina sua meta'}
            </div>
          </div>
          <button type="button" class="btn btn-sm" id="btn-toggle-meta-lib">${ui.editMetaLib ? 'Cancelar' : 'Editar meta'}</button>
        </div>

        ${ui.editMetaLib ? `
          <form id="form-meta-lib" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;background:var(--surface2);padding:12px;border-radius:var(--radius-sm);">
            <input id="input-meta-lib" type="text" inputmode="decimal" value="${escapeHtml(formatBRLInput(res.metaLiberdade))}" placeholder="Ex.: 1.500.000,00" style="flex:1;min-width:160px;" required>
            <button type="submit" class="btn btn-primary btn-sm">Salvar meta</button>
          </form>
        ` : ''}

        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px;">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:14px;">
            <span><strong class="num">${formatBRLShort(res.totalInvestidoHoje)}</strong> <span class="muted">investidos hoje${res.metaLiberdade > 0 ? ` · ${formatPct(res.percentualMeta)} da meta` : ''}</span></span>
            ${res.metaLiberdade > 0 ? `<span class="muted num">Faltam ${formatBRLShort(res.faltaMeta)}</span>` : ''}
          </div>
          <div class="bar-track" style="height:12px;">
            <div class="bar-fill" style="width:${progMeta.toFixed(1)}%;background:var(--accent);"></div>
          </div>
        </div>

        <div class="tiles-grid">
          <div class="tile-box">
            <div style="display:inline-flex;align-items:center;gap:2px;">
              <span class="muted">Aportes em ${escapeHtml(mesCurto)}</span>
              ${tipBtn('aportes')}
            </div>
            ${tipInlineMobile('aportes')}
            <strong class="num">${formatBRLShort(res.aportesMes)} <span class="muted" style="font-weight:400;">de ${formatBRLShort(res.alvoMes)}</span></strong>
          </div>
          <div class="tile-box">
            <div style="display:inline-flex;align-items:center;gap:2px;">
              <span class="muted">Total aportado</span>
              ${tipBtn('aportado')}
            </div>
            ${tipInlineMobile('aportado')}
            <strong class="num">${formatBRLShort(res.totalAportado)}</strong>
          </div>
          <div class="tile-box">
            <div style="display:inline-flex;align-items:center;gap:2px;">
              <span class="muted">Rendimento</span>
              ${tipBtn('rendimento')}
            </div>
            ${tipInlineMobile('rendimento')}
            <strong class="num ${res.rendimentoValor >= 0 ? 'val-accent' : 'val-warn'}">
              ${res.rendimentoValor >= 0 ? '+ ' : '− '}${formatBRLShort(Math.abs(res.rendimentoValor))}
              <span class="muted" style="font-weight:400;">(${formatPct(res.rendimentoPct)})</span>
            </strong>
          </div>
        </div>
      </section>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <div style="display:inline-flex;align-items:center;gap:4px;">
              <h2 class="card-title">Reserva de emergência</h2>
              ${tipBtn('reserva', reservaTipTexto)}
            </div>
            <span class="lock-badge">${ICON_LOCK} Obrigatória</span>
          </div>
          ${tipInlineMobile('reserva', reservaTipTexto)}
          <div style="margin-bottom:10px;">
            <span class="kpi-val num">${formatBRLShort(res.reserva.valorHoje)}</span>
            <span class="muted num"> de ${formatBRLShort(res.reserva.ideal)}</span>
          </div>
          <div class="bar-track" style="height:12px;margin-bottom:8px;">
            <div class="bar-fill" style="width:${res.reserva.pctIdeal.toFixed(1)}%;background:var(--grupo-liberdade);"></div>
            <div class="bar-target" style="left:${res.reserva.posMinPct.toFixed(1)}%;"></div>
          </div>
          <div style="display:flex;justify-content:space-between;gap:8px;font-size:12.5px;" class="muted num">
            <span>R$ 0</span>
            <span>Mínimo ${formatBRLShort(res.reserva.minimo)}</span>
            <span>Ideal ${formatBRLShort(res.reserva.ideal)}</span>
          </div>
          <p class="${res.reserva.status === 'abaixo_minimo' ? 'val-warn' : 'val-accent'}" style="margin:10px 0 0;font-weight:600;font-size:14px;">
            ${escapeHtml(res.reserva.mensagem)}
          </p>
        </section>

        <section class="card">
          <div class="card-header">
            <div style="display:inline-flex;align-items:center;gap:4px;">
              <h2 class="card-title">Onde está o dinheiro</h2>
              ${tipBtn('distribuicao')}
            </div>
          </div>
          ${tipInlineMobile('distribuicao')}
          <div class="stack-bar" role="img" aria-label="Distribuição: ${escapeHtml(res.categorias.map((c) => `${c.categoria} ${formatPct(c.percentualGrupo)}`).join(', '))}">
            ${res.categorias.map((c) => c.percentualGrupo > 0 ? `<span style="width:${c.percentualGrupo.toFixed(2)}%;background:${c.cor};"></span>` : '').join('')}
          </div>
          <div class="list" style="margin-top:12px;">
            ${res.categorias.map((c) => `
              <div class="row-item" style="padding:8px 0;">
                <div class="row-main" style="display:flex;align-items:center;gap:8px;">
                  <span class="dot" style="background:${c.cor};"></span>
                  <span>${escapeHtml(c.categoria)}</span>
                </div>
                <strong class="num">${formatPct(c.percentualGrupo)}</strong>
              </div>
            `).join('')}
          </div>
        </section>
      </div>

      <section class="card">
        <div class="card-header">
          <div style="display:inline-flex;align-items:center;gap:4px;">
            <h2 class="card-title">Investimentos</h2>
            ${tipBtn('tipos')}
          </div>
          <button type="button" class="btn btn-sm" id="btn-gerenciar-cats-lib">Gerenciar categorias</button>
        </div>
        ${tipInlineMobile('tipos')}

        <div class="scroll-x">
          <div style="min-width:640px;">
            <div class="inv-grid inv-head">
              <span>Categoria</span>
              <span>Tipo</span>
              <span class="col-right">Aportado</span>
              <span class="col-right" style="display:inline-flex;justify-content:flex-end;align-items:center;gap:2px;">Valor hoje ${tipBtn('valor_hoje')}</span>
              <span class="col-right">Rendimento</span>
              <span></span>
            </div>
            ${tipInlineMobile('valor_hoje')}
            ${res.categorias.map((c) => {
              const isEdit = ui.editCatValor === c.categoria;
              const rendCls = c.rendimentoValor >= 0 ? 'val-accent' : 'val-warn';
              return `
                <div class="inv-row-wrap">
                  <div class="inv-grid inv-row">
                    <span style="display:inline-flex;align-items:center;gap:8px;font-weight:600;">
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
                    <form data-save-inv="${escapeHtml(c.categoria)}" style="display:flex;gap:8px;flex-wrap:wrap;background:var(--surface2);padding:10px;border-radius:var(--radius-sm);margin-bottom:8px;">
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

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <div style="display:inline-flex;align-items:center;gap:4px;">
              <h2 class="card-title">Metas</h2>
              ${tipBtn('metas')}
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="muted num">${res.metas.length} ativa(s)</span>
              <button type="button" class="btn btn-sm" id="btn-toggle-nova-meta">${ui.showNovaMeta ? 'Fechar' : '+ Nova meta'}</button>
            </div>
          </div>
          ${tipInlineMobile('metas')}

          ${ui.showNovaMeta ? `
            <form id="form-lib-nova-meta" style="display:flex;flex-direction:column;gap:10px;background:var(--surface2);padding:12px;border-radius:var(--radius-sm);margin-bottom:12px;">
              <div class="field">
                <label class="field-label" for="lib-meta-nome">Nome da meta</label>
                <input id="lib-meta-nome" type="text" placeholder="Ex.: Entrada do apartamento" required>
              </div>
              <div class="grid-2" style="gap:8px;">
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
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                    <div>
                      <div class="row-title">${escapeHtml(m.nome)}</div>
                      <div class="row-sub">${escapeHtml(catLabel)}</div>
                    </div>
                    <div class="row-right">
                      <span class="num"><strong>${formatBRLShort(m.valorAtual)}</strong> <span class="muted">/ ${formatBRLShort(m.valor_alvo)}</span></span>
                      ${m.obrigatoria
                        ? `<span class="lock-badge" title="Obrigatória">${ICON_LOCK}</span>`
                        : isConfirm
                          ? `<button type="button" class="btn btn-sm btn-danger-solid" data-del-meta-confirm="${escapeHtml(m.id)}">Confirmar</button>
                             <button type="button" class="btn btn-sm" data-del-meta-cancel>Cancelar</button>`
                          : `<button type="button" class="btn btn-sm" data-del-meta-ask="${escapeHtml(m.id)}" aria-label="Excluir meta ${escapeHtml(m.nome)}">${ICON_TRASH}</button>`}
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

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Últimos aportes</h2>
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

  let cleanupDocListeners = null;

  function clearDocListeners() {
    cleanupDocListeners?.();
    cleanupDocListeners = null;
  }

  function bind() {
    clearDocListeners();
    root.querySelectorAll('[data-lib-tip]').forEach((b) =>
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        ui.openTip = ui.openTip === b.dataset.libTip ? null : b.dataset.libTip;
        draw();
      })
    );

    if (ui.openTip) {
      const onDocClick = (e) => {
        if (!root.isConnected || !root.querySelector('.lib-tip-wrap')) {
          clearDocListeners();
          return;
        }
        if (ui.openTip && !e.target.closest?.('.lib-tip-wrap')) {
          ui.openTip = null;
          draw();
        }
      };
      const onKey = (e) => {
        if (!root.isConnected || !root.querySelector('.lib-tip-wrap')) {
          clearDocListeners();
          return;
        }
        if (e.key === 'Escape' && ui.openTip) {
          ui.openTip = null;
          draw();
        }
      };
      document.addEventListener('click', onDocClick);
      document.addEventListener('keydown', onKey);
      cleanupDocListeners = () => {
        document.removeEventListener('click', onDocClick);
        document.removeEventListener('keydown', onKey);
      };
    }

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
