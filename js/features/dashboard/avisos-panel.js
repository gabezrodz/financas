import { escapeHtml, formatBRL, formatBRLInput, formatDataBR, formatMesLabel } from '../../shared/format.js';
import { runWithBusy } from '../../core/api-activity.js';

const ICON_CLOCK = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;
const ICON_ALERT = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></svg>`;
const ICON_CHECK = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/></svg>`;
const ICON_AWARD = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="5"/><path d="M8.5 12.5L7 21l5-2.5L17 21l-1.5-8.5"/></svg>`;

function formatConquistaMensagem(c) {
  if (c.tipo === 'meta') {
    return `Parabéns! Você alcançou a meta ${c.ref}: ${formatBRL(c.valor)}.`;
  }
  if (c.tipo === 'reserva_minimo') {
    return `Parabéns! Sua reserva de emergência chegou ao mínimo de ${formatBRL(c.valor)}.`;
  }
  if (c.tipo === 'reserva_ideal') {
    return `Parabéns! Sua reserva de emergência está completa: ${formatBRL(c.valor)}.`;
  }
  return `Parabéns! Você chegou a ${formatBRL(c.valor)} em patrimônio guardado.`;
}

function describeAviso(item) {
  if (item.tipo === 'conquista') {
    return {
      icon: ICON_AWARD,
      cls: 'aviso-item aviso-conquista',
      text: formatConquistaMensagem(item.conquista),
    };
  }
  const l = item.lancamento;
  const nome = l.descricao || l.categoria || 'Lançamento';
  if (item.tipo === 'atrasado') {
    return {
      icon: ICON_ALERT,
      cls: 'aviso-item aviso-atrasado',
      text: `${nome} (${formatBRL(l.valor)}, dia ${formatDataBR(l.data)}) ainda não foi atualizado.`,
    };
  }
  if (item.tipo === 'confirmado_hoje') {
    return {
      icon: ICON_CHECK,
      cls: 'aviso-item aviso-ok',
      text: `${nome} de hoje já foi confirmado (${formatBRL(l.valor)}).`,
    };
  }
  return {
    icon: ICON_CLOCK,
    cls: 'aviso-item aviso-hoje',
    text: `Hoje está marcado: ${nome}, ${formatBRL(l.valor)}. Já aconteceu?`,
  };
}

export function renderAvisosPanel(container, {
  avisosData,
  uiState,
  onConfirmar,
  onRemarcar,
  onExcluir,
  onDispensar,
  onFecharConquista,
  onRefreshUI,
}) {
  if (!container) return;
  const { itens = [], resumoMes } = avisosData || {};
  const showAll = Boolean(uiState.avisosVerTodos);
  const inlineAction = uiState.avisoInline || null; // { kind: 'confirmar'|'remarcar', key, id }

  if (itens.length === 0) {
    const mesNome = formatMesLabel(resumoMes.mesISO).split(' ')[0].toLowerCase();
    const resumoTxt = resumoMes.restantesValor > 0
      ? `Tudo em dia. Faltam ${formatBRL(resumoMes.restantesValor)} previstos até o fim de ${mesNome}.`
      : `Tudo em dia neste mês. Nenhum lançamento previsto pendente até o fim de ${mesNome}.`;
    container.innerHTML = `
      <div class="aviso-empty" role="status">
        <span class="aviso-icon val-accent">${ICON_CHECK}</span>
        <span>${escapeHtml(resumoTxt)}</span>
      </div>
    `;
    return;
  }

  const visiveis = showAll ? itens : itens.slice(0, 3);
  const restantes = Math.max(0, itens.length - visiveis.length);

  container.innerHTML = `
    <section class="avisos-panel" aria-label="Avisos do dia">
      ${visiveis.map((item) => {
        const meta = describeAviso(item);
        const key = `${item.tipo}:${item.chave}`;
        const isConfirm = inlineAction?.kind === 'confirmar' && inlineAction.key === key;
        const isRemarcar = inlineAction?.kind === 'remarcar' && inlineAction.key === key;

        const actions = item.tipo === 'conquista'
          ? `<button type="button" class="btn btn-primary btn-sm" data-av-fechar="${escapeHtml(item.ref_id)}">Fechar</button>`
          : item.tipo === 'confirmado_hoje'
            ? `<button type="button" class="btn btn-sm" data-av-disp="${escapeHtml(item.tipo)}" data-av-ref="${escapeHtml(item.ref_id)}" data-av-data="${escapeHtml(item.data)}">Dispensar</button>`
            : `
              <button type="button" class="btn btn-primary btn-sm" data-av-open="confirmar" data-av-key="${escapeHtml(key)}" data-av-ref="${escapeHtml(item.ref_id)}">Confirmar</button>
              <button type="button" class="btn btn-sm" data-av-open="remarcar" data-av-key="${escapeHtml(key)}" data-av-ref="${escapeHtml(item.ref_id)}">Remarcar</button>
              ${item.tipo === 'atrasado' ? `<button type="button" class="btn btn-sm btn-danger" data-av-del="${escapeHtml(item.ref_id)}">Excluir</button>` : ''}
              <button type="button" class="btn btn-sm" data-av-disp="${escapeHtml(item.tipo)}" data-av-ref="${escapeHtml(item.ref_id)}" data-av-data="${escapeHtml(item.data)}">Dispensar</button>
            `;

        const inlineForm = isConfirm
          ? `
            <form class="aviso-inline" data-av-submit-confirm="${escapeHtml(item.ref_id)}">
              <label class="field-label" for="av-val-${escapeHtml(item.ref_id)}">Valor real (R$)</label>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <input id="av-val-${escapeHtml(item.ref_id)}" name="valor" inputmode="decimal" value="${escapeHtml(formatBRLInput(item.lancamento.valor))}" style="max-width:160px;" required>
                <button type="submit" class="btn btn-primary btn-sm">Efetivar</button>
                <button type="button" class="btn btn-sm" data-av-cancel>Cancelar</button>
              </div>
            </form>
          `
          : isRemarcar
            ? `
              <form class="aviso-inline" data-av-submit-remarcar="${escapeHtml(item.ref_id)}">
                <label class="field-label" for="av-dt-${escapeHtml(item.ref_id)}">Nova data</label>
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                  <input id="av-dt-${escapeHtml(item.ref_id)}" name="data" type="date" value="${escapeHtml(item.data)}" style="max-width:180px;" required>
                  <button type="submit" class="btn btn-primary btn-sm">Salvar data</button>
                  <button type="button" class="btn btn-sm" data-av-cancel>Cancelar</button>
                </div>
              </form>
            `
            : '';

        return `
          <div class="${meta.cls}">
            <div class="aviso-top">
              <span class="aviso-icon">${meta.icon}</span>
              <span class="aviso-text">${escapeHtml(meta.text)}</span>
            </div>
            <div class="aviso-actions">${actions}</div>
            ${inlineForm}
          </div>
        `;
      }).join('')}
      ${restantes > 0 ? `<button type="button" class="btn btn-sm" id="btn-avisos-ver-todos" style="align-self:flex-start;">Ver todos (${itens.length})</button>` : showAll && itens.length > 3 ? `<button type="button" class="btn btn-sm" id="btn-avisos-menos" style="align-self:flex-start;">Mostrar menos</button>` : ''}
    </section>
  `;

  container.querySelector('#btn-avisos-ver-todos')?.addEventListener('click', () => {
    uiState.avisosVerTodos = true;
    onRefreshUI?.();
  });
  container.querySelector('#btn-avisos-menos')?.addEventListener('click', () => {
    uiState.avisosVerTodos = false;
    onRefreshUI?.();
  });
  container.querySelectorAll('[data-av-open]').forEach((btn) =>
    btn.addEventListener('click', () => {
      uiState.avisoInline = { kind: btn.dataset.avOpen, key: btn.dataset.avKey, id: btn.dataset.avRef };
      onRefreshUI?.();
    })
  );
  container.querySelectorAll('[data-av-cancel]').forEach((btn) =>
    btn.addEventListener('click', () => {
      uiState.avisoInline = null;
      onRefreshUI?.();
    })
  );
  container.querySelectorAll('[data-av-submit-confirm]').forEach((form) =>
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type="submit"]');
      const card = form.closest('.aviso-item');
      await runWithBusy(btn, async () => {
        uiState.avisoInline = null;
        await onConfirmar?.(form.dataset.avSubmitConfirm, form.elements.valor.value);
      }, { container: card });
    })
  );
  container.querySelectorAll('[data-av-submit-remarcar]').forEach((form) =>
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type="submit"]');
      const card = form.closest('.aviso-item');
      await runWithBusy(btn, async () => {
        uiState.avisoInline = null;
        await onRemarcar?.(form.dataset.avSubmitRemarcar, form.elements.data.value);
      }, { container: card });
    })
  );
  container.querySelectorAll('[data-av-del]').forEach((btn) =>
    btn.addEventListener('click', () =>
      runWithBusy(btn, () => onExcluir?.(btn.dataset.avDel), { container: btn.closest('.aviso-item') })
    )
  );
  container.querySelectorAll('[data-av-disp]').forEach((btn) =>
    btn.addEventListener('click', () =>
      runWithBusy(
        btn,
        () => onDispensar?.({ tipo: btn.dataset.avDisp, ref_id: btn.dataset.avRef, data: btn.dataset.avData }),
        { container: btn.closest('.aviso-item') }
      )
    )
  );
  container.querySelectorAll('[data-av-fechar]').forEach((btn) =>
    btn.addEventListener('click', () =>
      runWithBusy(btn, () => onFecharConquista?.(btn.dataset.avFechar), { container: btn.closest('.aviso-item') })
    )
  );
}
