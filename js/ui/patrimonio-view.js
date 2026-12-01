import { calcularPatrimonio, calcularProgressoMetas } from '../domain/patrimonio.js';
import { escapeHtml, formatBRL, formatBRLInput, formatBRLShort, formatDataCompletaBR, todayISO } from './format.js';

const TIPO_CONTA_LABELS = {
  conta_corrente: 'Conta corrente',
  investimento: 'Investimento',
  carteira: 'Carteira',
};

function renderEvolucaoSVG(evolucao) {
  if (!evolucao || evolucao.length < 2) {
    return `<div class="muted" style="padding:12px 0;">Registre ao menos 2 datas de saldo para ver a curva de evolução.</div>`;
  }
  const w = 600;
  const h = 150;
  const padX = 20;
  const padY = 18;
  const vals = evolucao.map((e) => e.total);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = Math.max(max - min, 1);

  const pts = evolucao.map((e, i) => {
    const x = padX + (i / (evolucao.length - 1)) * (w - padX * 2);
    const y = h - padY - ((e.total - min) / span) * (h - padY * 2);
    return { x, y, ...e };
  });
  const polyline = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = `${pts[0].x.toFixed(1)},${h - padY} ${polyline} ${pts[pts.length - 1].x.toFixed(1)},${h - padY}`;

  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;" role="img" aria-label="Evolução do patrimônio">
      <polygon points="${area}" fill="var(--accent)" opacity="0.12"></polygon>
      <polyline points="${polyline}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></polyline>
      ${pts.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="var(--accent)"><title>${formatDataCompletaBR(p.data)}: ${formatBRL(p.total)}</title></circle>`).join('')}
    </svg>
    <div class="row-sub num" style="justify-content:space-between;margin-top:4px;">
      <span>${formatDataCompletaBR(pts[0].data)} (${formatBRLShort(pts[0].total)})</span>
      <span>${formatDataCompletaBR(pts[pts.length - 1].data)} (${formatBRLShort(pts[pts.length - 1].total)})</span>
    </div>
  `;
}

export async function renderPatrimonioView(root, ctx) {
  const { data, render, showToast, onAuthExpired } = ctx;
  const snap = await data.getAllSnapshot();
  const pat = calcularPatrimonio({ contas: snap.Contas, saldos: snap.Saldos });
  const metas = calcularProgressoMetas(snap.Metas);

  let saldoContaId = null;
  let metaEditId = null;

  function draw() {
    root.innerHTML = `
      <section class="card">
        <div class="card-header">
          <div>
            <div class="kpi-label">Patrimônio total</div>
            <div class="kpi-val val-accent" style="font-size:28px;">${formatBRL(pat.total)}</div>
          </div>
          <span class="muted">${pat.porConta.length} conta(s) ativa(s)</span>
        </div>
        ${renderEvolucaoSVG(pat.evolucao)}
      </section>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Contas e investimentos</h2>
            <span class="muted">Snapshots manuais</span>
          </div>
          <div class="list">
            ${pat.porConta.length === 0 ? `<div class="empty-state">Nenhuma conta cadastrada ainda.</div>` : pat.porConta.map((c) => `
              <div class="row-item" style="flex-direction:column;align-items:stretch;gap:8px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                  <div class="row-main">
                    <div class="row-title">${escapeHtml(c.nome)} <span class="badge">${escapeHtml(TIPO_CONTA_LABELS[c.tipo] || c.tipo)}</span></div>
                    <div class="row-sub">Último registro: ${c.dataUltimoSaldo ? formatDataCompletaBR(c.dataUltimoSaldo) : 'inicial'}</div>
                  </div>
                  <div class="row-right">
                    <strong class="num">${formatBRL(c.saldoAtual)}</strong>
                    <button type="button" class="btn btn-sm" data-open-saldo="${escapeHtml(c.id)}">Atualizar</button>
                  </div>
                </div>
                ${saldoContaId === c.id ? `
                  <form data-form-saldo="${escapeHtml(c.id)}" style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;background:var(--surface2);padding:10px;border-radius:var(--radius-sm);">
                    <input type="text" inputmode="decimal" name="saldo" value="${escapeHtml(formatBRLInput(c.saldoAtual))}" placeholder="Saldo atual" required>
                    <input type="date" name="data" value="${todayISO()}" required>
                    <button type="submit" class="btn btn-primary btn-sm">Salvar</button>
                  </form>
                ` : ''}
              </div>
            `).join('')}
          </div>

          <form id="form-nova-conta" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:10px;">
            <div class="field-label">Adicionar conta ou investimento</div>
            <div class="grid-2" style="gap:8px;">
              <input id="ct-nome" type="text" placeholder="Ex.: NuInvest, Bradesco" required>
              <select id="ct-tipo">
                <option value="conta_corrente">Conta corrente</option>
                <option value="investimento">Investimento</option>
                <option value="carteira">Carteira</option>
              </select>
            </div>
            <div class="grid-2" style="gap:8px;">
              <input id="ct-saldo" type="text" inputmode="decimal" placeholder="Saldo inicial (R$)" value="0,00" required>
              <button type="submit" class="btn btn-primary">Cadastrar conta</button>
            </div>
          </form>
        </section>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Metas financeiras</h2>
            <span class="muted">${metas.length} ativa(s)</span>
          </div>
          <div class="list">
            ${metas.length === 0 ? `<div class="empty-state">Nenhuma meta cadastrada ainda.</div>` : metas.map((m) => `
              <div class="row-item" style="flex-direction:column;align-items:stretch;gap:8px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                  <div class="row-main">
                    <div class="row-title">${escapeHtml(m.nome)}</div>
                    <div class="row-sub num">
                      ${formatBRL(m.valor_atual)} de ${formatBRL(m.valor_alvo)}
                      ${m.prazo ? `· prazo ${formatDataCompletaBR(m.prazo)}` : ''}
                    </div>
                  </div>
                  <div class="row-right">
                    <strong class="num val-accent">${m.percentual.toFixed(0)}%</strong>
                    <button type="button" class="btn btn-sm" data-open-meta="${escapeHtml(m.id)}">Atualizar</button>
                  </div>
                </div>
                <div class="bar-track">
                  <div class="bar-fill" style="width:${m.percentual}%;background:var(--grupo-metas);"></div>
                </div>
                <div class="row-sub num">Faltam ${formatBRL(m.restante)}</div>
                ${metaEditId === m.id ? `
                  <form data-form-meta-atual="${escapeHtml(m.id)}" style="display:flex;gap:8px;background:var(--surface2);padding:10px;border-radius:var(--radius-sm);">
                    <input type="text" inputmode="decimal" name="valor_atual" value="${escapeHtml(formatBRLInput(m.valor_atual))}" required>
                    <button type="submit" class="btn btn-primary btn-sm">Salvar</button>
                    <button type="button" class="btn btn-danger btn-sm" data-desativar-meta="${escapeHtml(m.id)}">Arquivar</button>
                  </form>
                ` : ''}
              </div>
            `).join('')}
          </div>

          <form id="form-nova-meta" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:10px;">
            <div class="field-label">Nova meta</div>
            <input id="mt-nome" type="text" placeholder="Ex.: Reserva de emergência, Viagem" required>
            <div class="grid-2" style="gap:8px;">
              <input id="mt-alvo" type="text" inputmode="decimal" placeholder="Valor-alvo (R$)" required>
              <input id="mt-atual" type="text" inputmode="decimal" placeholder="Valor atual (R$)" value="0,00">
            </div>
            <div class="grid-2" style="gap:8px;">
              <input id="mt-prazo" type="date" aria-label="Prazo da meta">
              <button type="submit" class="btn btn-primary">Criar meta</button>
            </div>
          </form>
        </section>
      </div>
    `;

    bindEvents();
  }

  function bindEvents() {
    root.querySelectorAll('[data-open-saldo]').forEach((b) =>
      b.addEventListener('click', () => {
        saldoContaId = saldoContaId === b.dataset.openSaldo ? null : b.dataset.openSaldo;
        draw();
      })
    );
    root.querySelectorAll('[data-form-saldo]').forEach((f) =>
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await data.saveSaldo({
            conta_id: f.dataset.formSaldo,
            saldo: f.elements.saldo.value,
            data: f.elements.data.value,
          });
          saldoContaId = null;
          showToast('Saldo atualizado!');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );

    document.getElementById('form-nova-conta')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const raw = document.getElementById('ct-saldo').value.replace(/\./g, '').replace(',', '.');
        await data.saveConta({
          nome: document.getElementById('ct-nome').value.trim(),
          tipo: document.getElementById('ct-tipo').value,
          saldo_inicial: Number(raw) || 0,
          data_saldo_inicial: todayISO(),
          ativa: true,
        });
        showToast('Conta cadastrada!');
        render();
      } catch (err) {
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
      }
    });

    root.querySelectorAll('[data-open-meta]').forEach((b) =>
      b.addEventListener('click', () => {
        metaEditId = metaEditId === b.dataset.openMeta ? null : b.dataset.openMeta;
        draw();
      })
    );
    root.querySelectorAll('[data-form-meta-atual]').forEach((f) =>
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const meta = snap.Metas.find((m) => m.id === f.dataset.formMetaAtual);
        if (!meta) return;
        try {
          await data.saveMeta({ ...meta, valor_atual: f.elements.valor_atual.value });
          metaEditId = null;
          showToast('Progresso da meta atualizado!');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );
    root.querySelectorAll('[data-desativar-meta]').forEach((b) =>
      b.addEventListener('click', async () => {
        const meta = snap.Metas.find((m) => m.id === b.dataset.desativarMeta);
        if (!meta) return;
        try {
          await data.saveMeta({ ...meta, ativa: false });
          metaEditId = null;
          showToast('Meta arquivada.');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );

    document.getElementById('form-nova-meta')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await data.saveMeta({
          nome: document.getElementById('mt-nome').value.trim(),
          valor_alvo: document.getElementById('mt-alvo').value,
          valor_atual: document.getElementById('mt-atual').value || '0',
          prazo: document.getElementById('mt-prazo').value,
          ativa: true,
        });
        showToast('Meta criada!');
        render();
      } catch (err) {
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
      }
    });
  }

  draw();
}
