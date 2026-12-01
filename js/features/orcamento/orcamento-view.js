import { GRUPOS } from '../../core/schema.js';
import { avaliarOrcamentoMes } from './orcamento-domain.js';
import { filterLancamentos } from '../lancamentos/lancamentos-domain.js';
import { escapeHtml, formatBRL, formatDataBR, formatMesLabel } from '../../shared/format.js';
import { icon } from '../../shared/icons.js';

export async function renderOrcamentoView(root, ctx) {
  const { data, mes, navigate, render, showToast, onAuthExpired } = ctx;
  const snap = await data.getAllSnapshot();
  const avaliacoes = avaliarOrcamentoMes(mes, { lancamentos: snap.Lancamentos, tetos: snap.Orcamento });
  const planejadosPontuais = filterLancamentos(snap.Lancamentos, { mes, tipo: 'saida', status: 'previsto' })
    .filter((l) => !l.recorrencia_id)
    .sort((a, b) => a.data.localeCompare(b.data));

  const categoriasSaidaPorGrupo = GRUPOS
    .map((g) => ({
      grupo: g.nome,
      itens: snap.Categorias
        .filter((c) => c.tipo === 'saida' && c.ativa !== false && c.grupo === g.nome)
        .map((c) => c.categoria),
    }))
    .filter((b) => b.itens.length > 0);

  let escopoForm = 'categoria';

  function draw() {
    const temCats = categoriasSaidaPorGrupo.length > 0;

    root.innerHTML = `
      <div class="mobile-subnav">
        <button type="button" class="chip" data-sub="lancamentos">Lançamentos</button>
        <button type="button" class="chip" data-sub="recorrentes">Recorrentes</button>
        <button type="button" class="chip active" data-sub="orcamento">Orçamento</button>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Tetos de ${escapeHtml(formatMesLabel(mes))}</h2>
            <span class="muted">${avaliacoes.length} definido(s)</span>
          </div>
          ${avaliacoes.length === 0 ? `
            <div class="empty-state">
              <strong>Nenhum teto definido neste mês</strong>
              <p class="muted" style="margin:0;">Crie limites para grupos ou categorias (ex.: Uber R$ 300) ao lado.</p>
            </div>
          ` : `
            <div class="table-list-head">
              <span>Grupo / categoria e consumo</span>
              <span>Ação</span>
            </div>
            <div class="list">
              ${avaliacoes.map((a) => {
                const badgeCls = a.alerta === 'estourado' ? 'badge-warn' : a.alerta === 'atencao' ? 'badge-warn' : 'badge-ok';
                const badgeTxt = a.alerta === 'estourado' ? 'Acima do teto' : a.alerta === 'atencao' ? 'Próximo do limite' : 'Dentro do teto';
                const badgeTip = a.alerta === 'estourado' ? 'Realizado + previsto ultrapassou 100% do teto' : a.alerta === 'atencao' ? 'Consumo atingiu 80% ou mais do teto' : 'Consumo abaixo de 80% do teto';
                const barCor = a.alerta === 'estourado' ? 'var(--warn)' : a.alerta === 'atencao' ? 'var(--grupo-conforto)' : 'var(--accent)';
                return `
                  <div class="row-item" style="flex-direction:column;align-items:stretch;gap:8px;">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                      <div class="row-main">
                        <div class="row-title">
                          ${escapeHtml(a.nome)}
                          <span class="badge">${a.escopo === 'grupo' ? 'Grupo' : 'Categoria'}</span>
                          <span class="badge ${badgeCls}" data-tooltip="${badgeTip}">${badgeTxt}</span>
                        </div>
                        <div class="row-sub meta-items num">
                          <span>Realizado ${formatBRL(a.realizado)}</span>
                          <span>Previsto ${formatBRL(a.previsto)}</span>
                          <span>Teto ${formatBRL(a.teto)}</span>
                        </div>
                      </div>
                      <button type="button" class="btn btn-danger btn-sm btn-icon" data-del-escopo="${escapeHtml(a.escopo)}" data-del-nome="${escapeHtml(a.nome)}" aria-label="Remover teto" data-tooltip="Remover este teto do mês">${icon('x', 14)}</button>
                    </div>
                    <div class="bar-track">
                      <div class="bar-fill" style="width:${Math.min(100, a.percentual)}%;background:${barCor};"></div>
                    </div>
                    <div class="row-sub num" style="justify-content:space-between;">
                      <span>${a.percentual.toFixed(0)}% utilizado</span>
                      <span class="${a.restante < 0 ? 'val-warn' : 'val-accent'}">
                        ${a.restante < 0 ? `Estourou em ${formatBRL(Math.abs(a.restante))}` : `Restam ${formatBRL(a.restante)}`}
                      </span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </section>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Definir teto para ${escapeHtml(formatMesLabel(mes))}</h2>
            <button type="button" class="btn btn-sm" id="orc-go-cats" data-tooltip="Criar ou renomear categorias em Configurações">${icon('gear', 14)} Categorias</button>
          </div>
          <form id="form-teto" style="display:flex;flex-direction:column;gap:12px;">
            <div class="seg">
              <button type="button" class="seg-btn ${escopoForm === 'categoria' ? 'active' : ''}" data-escopo="categoria">Por categoria</button>
              <button type="button" class="seg-btn ${escopoForm === 'grupo' ? 'active' : ''}" data-escopo="grupo">Por grupo</button>
            </div>
            <div class="field">
              <label class="field-label" for="teto-nome">${escopoForm === 'grupo' ? 'Grupo' : 'Categoria'}</label>
              ${escopoForm === 'grupo' ? `
                <select id="teto-nome" required>
                  ${GRUPOS.map((g) => `<option value="${escapeHtml(g.nome)}">${escapeHtml(g.nome)}</option>`).join('')}
                </select>
              ` : temCats ? `
                <select id="teto-nome" required>
                  ${categoriasSaidaPorGrupo.map((b) => `
                    <optgroup label="${escapeHtml(b.grupo)}">
                      ${b.itens.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('')}
                    </optgroup>
                  `).join('')}
                </select>
              ` : `
                <div class="muted">Nenhuma categoria de saída cadastrada ainda. Clique em "Categorias" acima para criar.</div>
              `}
            </div>
            <div class="field">
              <label class="field-label" for="teto-valor">Valor teto (R$)</label>
              <input id="teto-valor" type="text" inputmode="decimal" placeholder="Ex.: 300,00" required>
            </div>
            <button type="submit" class="btn btn-primary" ${escopoForm === 'categoria' && !temCats ? 'disabled' : ''}>Salvar teto</button>
          </form>
        </section>
      </div>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Gastos planejados pontuais (${escapeHtml(formatMesLabel(mes))})</h2>
          <button type="button" class="btn btn-primary btn-sm" id="btn-planejar">+ Planejar gasto</button>
        </div>
        ${planejadosPontuais.length === 0 ? `
          <div class="empty-state">Nenhum gasto pontual planejado para este mês (ex.: presentes, viagens).</div>
        ` : `
          <div class="list">
            ${planejadosPontuais.map((l) => `
              <div class="row-item">
                <div class="row-main">
                  <div class="row-title">${escapeHtml(l.descricao || l.categoria)} <span class="badge badge-warn">Previsto</span></div>
                  <div class="row-sub"><span class="num">${formatDataBR(l.data)}</span> · ${escapeHtml(l.grupo)} · ${escapeHtml(l.categoria)}</div>
                </div>
                <div class="row-right">
                  <strong class="num val-out">− ${formatBRL(l.valor)}</strong>
                  <button type="button" class="btn btn-sm" data-edit-plan="${escapeHtml(l.id)}">Editar</button>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </section>
    `;

    bindEvents();
  }

  function bindEvents() {
    root.querySelectorAll('[data-sub]').forEach((b) =>
      b.addEventListener('click', () => navigate(b.dataset.sub))
    );
    root.querySelectorAll('[data-escopo]').forEach((b) =>
      b.addEventListener('click', () => { escopoForm = b.dataset.escopo; draw(); })
    );
    document.getElementById('orc-go-cats')?.addEventListener('click', () => navigate('config', 'aba=categorias'));
    document.getElementById('btn-planejar')?.addEventListener('click', () => {
      ctx.state.draftNovo = null;
      navigate('novo', `status=previsto&mes=${encodeURIComponent(mes)}`);
    });
    root.querySelectorAll('[data-edit-plan]').forEach((b) =>
      b.addEventListener('click', () => navigate('novo', `edit=${encodeURIComponent(b.dataset.editPlan)}`))
    );
    document.getElementById('form-teto')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nomeEl = document.getElementById('teto-nome');
      if (!nomeEl) return;
      const nome = nomeEl.value.trim();
      const valor_teto = document.getElementById('teto-valor').value.trim();
      try {
        await data.saveOrcamento({ mes, escopo: escopoForm, nome, valor_teto });
        showToast('Teto salvo!');
        render();
      } catch (err) {
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
      }
    });
    root.querySelectorAll('[data-del-escopo]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await data.deleteOrcamento({ mes, escopo: b.dataset.delEscopo, nome: b.dataset.delNome });
          showToast('Teto removido.');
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
