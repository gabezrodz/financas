import { GRUPOS } from '../../core/schema.js';
import { roundMoney } from '../lancamentos/lancamentos-domain.js';
import { calcularParcelaNoMes, projetarRecorrentesNoMes } from './recorrentes-domain.js';
import { escapeHtml, formatBRL, formatMesLabel, shiftMes } from '../../shared/format.js';

export async function renderRecorrentesView(root, ctx) {
  const { data, mes, navigate, render, showToast, onAuthExpired } = ctx;
  const snap = await data.getAllSnapshot();
  const cartoesAtivos = snap.Cartoes.filter((c) => c.ativo !== false);
  const cartaoById = new Map(snap.Cartoes.map((c) => [c.id, c]));

  const ativas = snap.Recorrentes.filter((r) => r.ativa !== false);
  const inativas = snap.Recorrentes.filter((r) => r.ativa === false);
  const permanentes = ativas.filter((r) => r.modalidade === 'permanente');
  const temporarias = ativas.filter((r) => r.modalidade === 'temporaria');

  const projecaoMeses = [1, 2, 3].map((offset) => {
    const m = shiftMes(mes, offset);
    const itens = projetarRecorrentesNoMes(m, snap.Recorrentes, snap.Lancamentos);
    const total = roundMoney(itens.reduce((acc, i) => acc + (i.tipo === 'saida' ? i.valor : 0), 0));
    return { mes: m, itens, total };
  });

  // Minor #1: arredonda com roundMoney e exclui parcelamentos já concluídos neste mês da soma mensal
  const totalPermanentes = roundMoney(permanentes.reduce((acc, r) => acc + (r.tipo === 'saida' ? r.valor_estimado : 0), 0));
  const totalTemporarias = roundMoney(
    temporarias.reduce((acc, r) => {
      const info = calcularParcelaNoMes(r, mes);
      return acc + (r.tipo === 'saida' && info.ativaNoMes ? r.valor_estimado : 0);
    }, 0)
  );

  let editRecId = null;

  function renderRecRow(r) {
    const info = calcularParcelaNoMes(r, mes);
    const card = r.cartao_id ? cartaoById.get(r.cartao_id) : null;
    const isEditing = editRecId === r.id;
    const concluido = r.modalidade === 'temporaria' && !info.ativaNoMes && r.ativa;
    const pctParc = concluido
      ? 100
      : info.totalParcelas ? Math.min(100, Math.round((info.numeroParcela / info.totalParcelas) * 100)) : 0;

    return `
      <div class="row-item" style="flex-direction:column;align-items:stretch;gap:8px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <div class="row-main">
            <div class="row-title">
              ${escapeHtml(r.descricao)}
              ${r.valor_variavel ? `<span class="badge" data-tooltip="Gera lançamento previsto estimado; você confirma o valor real quando a conta chegar">Valor variável</span>` : ''}
              ${info.labelParcela ? `<span class="badge badge-ok">Parcela ${escapeHtml(info.labelParcela)}</span>` : ''}
              ${concluido ? `<span class="badge">Concluído</span>` : ''}
            </div>
            <div class="row-sub">
              <span>Dia ${r.dia_vencimento}</span>
              <span>· ${escapeHtml(r.grupo || 'Entrada')}</span>
              ${r.categoria ? `<span>· ${escapeHtml(r.categoria)}</span>` : ''}
              ${card ? `<span class="dot" style="background:${escapeHtml(card.cor)}"></span><span>${escapeHtml(card.nome)}</span>` : r.tipo === 'saida' ? '<span>· Pix/dinheiro</span>' : ''}
            </div>
          </div>
          <div class="row-right" style="flex-direction:column;align-items:flex-end;gap:4px;">
            <strong class="num row-amount ${r.tipo === 'entrada' ? 'val-in' : 'val-out'}">
              ${r.tipo === 'entrada' ? '+' : '−'} ${formatBRL(r.valor_estimado)}
            </strong>
            ${r.modalidade === 'temporaria' && info.ativaNoMes ? `<span class="muted num">Restante: ${formatBRL(info.saldoRestante)}</span>` : ''}
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-sm" data-edit-rec="${escapeHtml(r.id)}" data-tooltip="Editar descrição, valor estimado ou dia de vencimento (preserva meses já realizados)">Editar</button>
              <button type="button" class="btn btn-danger btn-sm" data-toggle-rec="${escapeHtml(r.id)}" data-tooltip="${r.ativa ? 'Parar de gerar esta recorrente nos meses futuros' : 'Reativar geração automática nos meses futuros'}">${r.ativa ? 'Desativar' : 'Reativar'}</button>
            </div>
          </div>
        </div>
        ${r.modalidade === 'temporaria' && (info.totalParcelas || concluido) ? `
          <div class="bar-track" style="height:6px;">
            <div class="bar-fill" style="width:${pctParc}%;background:var(--accent);"></div>
          </div>
        ` : ''}
        ${isEditing ? `
          <form data-save-rec="${escapeHtml(r.id)}" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;background:var(--surface2);padding:10px;border-radius:var(--radius-sm);">
            <input type="text" name="descricao" value="${escapeHtml(r.descricao)}" placeholder="Descrição" required>
            <input type="text" inputmode="decimal" name="valor_estimado" value="${escapeHtml(String(r.valor_estimado).replace('.', ','))}" placeholder="Valor" required>
            <input type="number" inputmode="numeric" min="1" max="31" name="dia_vencimento" value="${r.dia_vencimento}" placeholder="Dia">
            <div style="display:flex;gap:6px;">
              <button type="submit" class="btn btn-primary btn-sm">Salvar</button>
              <button type="button" class="btn btn-sm" data-cancel-rec>Cancelar</button>
            </div>
          </form>
        ` : ''}
      </div>
    `;
  }

  function draw() {
    root.innerHTML = `
      <div class="mobile-subnav">
        <button type="button" class="chip" data-sub="lancamentos">Lançamentos</button>
        <button type="button" class="chip active" data-sub="recorrentes">Recorrentes</button>
        <button type="button" class="chip" data-sub="orcamento">Orçamento</button>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="kpi-label">
            Custos fixos permanentes / mês
            <span class="info-hint" tabindex="0" data-tooltip="Contas mensais contínuas sem data de término (aluguel, internet, assinaturas).">?</span>
          </div>
          <div class="kpi-val val-out">${formatBRL(totalPermanentes)}</div>
          <div class="muted">${permanentes.length} conta(s) sem data de fim</div>
        </div>
        <div class="card">
          <div class="kpi-label">
            Parcelamentos e temporárias / mês
            <span class="info-hint" tabindex="0" data-tooltip="Parcelamentos ativos neste mês com número finito de parcelas e saldo restante.">?</span>
          </div>
          <div class="kpi-val val-out">${formatBRL(totalTemporarias)}</div>
          <div class="muted">${temporarias.length} compromisso(s) temporário(s)</div>
        </div>
      </div>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Custos fixos permanentes</h2>
          <button type="button" class="btn btn-primary btn-sm" id="btn-nova-rec" data-tooltip="Criar nova conta recorrente ou parcelamento">+ Nova recorrente</button>
        </div>
        ${permanentes.length === 0 ? `<div class="empty-state">Nenhuma recorrente permanente cadastrada.</div>` : `
          <div class="table-list-head">
            <span>Descrição e vencimento</span>
            <span>Valor mensal e ações</span>
          </div>
          <div class="list">${permanentes.map(renderRecRow).join('')}</div>
        `}
      </section>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Parcelamentos e compromissos temporários</h2>
        </div>
        ${temporarias.length === 0 ? `<div class="empty-state">Nenhum parcelamento ativo.</div>` : `
          <div class="table-list-head">
            <span>Descrição, progresso e vencimento</span>
            <span>Parcela, saldo restante e ações</span>
          </div>
          <div class="list">${temporarias.map(renderRecRow).join('')}</div>
        `}
      </section>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Projeção dos próximos 3 meses</h2>
          <span class="muted">Permanentes + parcelamentos</span>
        </div>
        <div class="grid-2">
          ${projecaoMeses.map((pm) => `
            <div style="border:1px solid var(--line);border-radius:var(--radius-sm);padding:14px;">
              <div class="row-sub" style="justify-content:space-between;margin-bottom:8px;font-size:15px;">
                <strong style="color:var(--text);">${escapeHtml(formatMesLabel(pm.mes))}</strong>
                <strong class="num val-out">${formatBRL(pm.total)}</strong>
              </div>
              ${pm.itens.length === 0 ? `<div class="muted">Sem compromissos projetados.</div>` : pm.itens.map((it) => `
                <div class="row-sub" style="justify-content:space-between;padding:6px 0;border-top:1px solid var(--line);">
                  <span>${escapeHtml(it.descricao)} ${it.labelParcela ? `(${escapeHtml(it.labelParcela)})` : ''} ${it.valor_variavel ? '· est.' : ''}</span>
                  <span class="num ${it.tipo === 'entrada' ? 'val-in' : ''}">${it.tipo === 'entrada' ? '+' : '−'} ${formatBRL(it.valor)}</span>
                </div>
              `).join('')}
            </div>
          `).join('')}
        </div>
      </section>

      ${inativas.length > 0 ? `
        <section class="card">
          <div class="card-header"><h2 class="card-title">Desativadas (${inativas.length})</h2></div>
          <div class="list">${inativas.map(renderRecRow).join('')}</div>
        </section>
      ` : ''}
    `;

    bindEvents();
  }

  function bindEvents() {
    root.querySelectorAll('[data-sub]').forEach((b) =>
      b.addEventListener('click', () => navigate(b.dataset.sub))
    );
    document.getElementById('btn-nova-rec')?.addEventListener('click', () => {
      ctx.state.draftNovo = {
        id: '', tipo: 'saida', status: 'previsto', valor: '', data: `${mes}-05`, descricao: '',
        forma_pagamento: cartoesAtivos.length ? 'cartao' : 'pix_dinheiro',
        cartao_id: cartoesAtivos[0]?.id || '', grupo: GRUPOS[0].nome, categoria: '', conta_id: '',
        repetir: true, modalidade: 'permanente', total_parcelas: '10', valor_variavel: false, createdRecId: '',
      };
      navigate('novo');
    });

    root.querySelectorAll('[data-edit-rec]').forEach((b) =>
      b.addEventListener('click', () => { editRecId = b.dataset.editRec; draw(); })
    );
    root.querySelectorAll('[data-cancel-rec]').forEach((b) =>
      b.addEventListener('click', () => { editRecId = null; draw(); })
    );
    root.querySelectorAll('[data-save-rec]').forEach((formEl) =>
      formEl.addEventListener('submit', async (e) => {
        e.preventDefault();
        const rec = snap.Recorrentes.find((r) => r.id === formEl.dataset.saveRec);
        if (!rec) return;
        try {
          await data.saveRecorrente({
            ...rec,
            descricao: formEl.elements.descricao.value.trim(),
            valor_estimado: formEl.elements.valor_estimado.value,
            dia_vencimento: Number(formEl.elements.dia_vencimento.value) || rec.dia_vencimento,
          }, { mesCorte: mes });
          editRecId = null;
          showToast('Recorrente atualizada (histórico realizado preservado).');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );

    root.querySelectorAll('[data-toggle-rec]').forEach((b) =>
      b.addEventListener('click', async () => {
        const rec = snap.Recorrentes.find((r) => r.id === b.dataset.toggleRec);
        if (!rec) return;
        try {
          await data.saveRecorrente({ ...rec, ativa: !rec.ativa });
          showToast(rec.ativa ? 'Recorrente desativada (meses futuros não serão gerados).' : 'Recorrente reativada.');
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
