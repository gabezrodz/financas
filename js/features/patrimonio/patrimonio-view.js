import {
  FRASE_CONFIRMACAO_EXCLUSAO_CONTA,
  calcularPatrimonio,
  calcularProgressoMetas,
} from './patrimonio-domain.js';
import { calcularProximoMarco } from './conquistas-domain.js';
import { escapeHtml, formatBRL, formatBRLInput, formatBRLShort, formatDataCompletaBR, todayISO } from '../../shared/format.js';
import { icon } from '../../shared/icons.js';

const TIPO_CONTA_LABELS = {
  conta_corrente: 'Conta corrente',
  investimento: 'Investimento',
  carteira: 'Carteira',
};

function formatDataHoraBR(iso) {
  if (!iso) return '';
  const data = formatDataCompletaBR(iso);
  const hora = iso.length >= 16 ? iso.slice(11, 16) : '';
  return hora ? `${data} às ${hora}` : data;
}

function renderEvolucaoSVG(evolucao) {
  if (!evolucao || evolucao.length < 2) {
    return `<div class="muted" style="padding:12px 0;">Registre ao menos 2 datas de saldo para ver a curva de evolução patrimonial.</div>`;
  }
  const w = 600;
  const h = 155;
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
    <div class="row-sub num" style="justify-content:space-between;margin-top:6px;">
      <span>Início: ${formatDataCompletaBR(pts[0].data)} (${formatBRLShort(pts[0].total)})</span>
      <span>Atual: ${formatDataCompletaBR(pts[pts.length - 1].data)} (${formatBRLShort(pts[pts.length - 1].total)})</span>
    </div>
  `;
}

export async function renderPatrimonioView(root, ctx) {
  const { data, render, showToast, onAuthExpired } = ctx;
  const [snap, historicoContas, historicoMetas] = await Promise.all([
    data.getAllSnapshot(),
    data.listHistoricoContas(),
    data.listHistoricoMetas(),
  ]);
  const pat = calcularPatrimonio({ contas: snap.Contas, saldos: snap.Saldos });
  const metas = calcularProgressoMetas(snap.Metas);
  const contasInativas = snap.Contas.filter((c) => c.ativa === false);
  const metasArquivadas = snap.Metas.filter((m) => m.ativa === false);

  let saldoContaId = null;
  let metaEditId = null;
  // modal: null | { type: 'encerrar-conta', conta, acao, motivo, frase } | { type: 'hist-contas' } | { type: 'arquivar-meta', meta } | { type: 'hist-metas' }
  let modal = null;

  function isContaExcluidaDefinitivamente(contaId) {
    const ultimo = historicoContas.find((h) => h.conta_id === contaId);
    return ultimo?.acao === 'excluida';
  }

  function renderModal() {
    if (!modal) return '';

    if (modal.type === 'encerrar-conta') {
      const c = modal.conta;
      const temValores = c.saldoAtual > 0;
      const exigeFrase = modal.acao === 'excluida' && temValores;
      const fraseOk = !exigeFrase || modal.frase.trim().replace(/\s+/g, ' ').toLowerCase() === FRASE_CONFIRMACAO_EXCLUSAO_CONTA;
      const podeEnviar = modal.motivo.trim().length > 0 && fraseOk;

      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div class="card-header" style="margin-bottom:0;">
              <h2 class="card-title" id="modal-title">Arquivar ou excluir conta</h2>
              <button type="button" class="btn btn-sm btn-icon" id="modal-close" aria-label="Fechar">${icon('x', 14)}</button>
            </div>

            <div class="muted">
              Conta selecionada: <strong style="color:var(--text);">${escapeHtml(c.nome)}</strong> · Saldo atual: <strong class="num" style="color:var(--text);">${formatBRL(c.saldoAtual)}</strong>
            </div>

            <div class="field">
              <span class="field-label">Tipo de encerramento</span>
              <div class="seg">
                <button type="button" class="seg-btn ${modal.acao === 'arquivada' ? 'active' : ''}" data-enc-acao="arquivada" data-tooltip="Oculta a conta do patrimônio total, mas permite reativar depois">Arquivar conta</button>
                <button type="button" class="seg-btn ${modal.acao === 'excluida' ? 'active' : ''}" data-enc-acao="excluida" data-tooltip="Encerra a conta definitivamente com registro no histórico">Excluir definitivamente</button>
              </div>
            </div>

            <div class="field">
              <label class="field-label" for="enc-motivo">Motivo (obrigatório — fica salvo no histórico)</label>
              <textarea id="enc-motivo" placeholder="Ex.: Encerrei a conta no banco e transferi o saldo para o Nubank" required>${escapeHtml(modal.motivo)}</textarea>
            </div>

            ${exigeFrase ? `
              <div class="danger-box">
                <strong class="val-warn">Atenção: esta conta ainda possui ${formatBRL(c.saldoAtual)} registrados.</strong>
                <span>Para confirmar a exclusão mesmo com valores, digite exatamente:</span>
                <code>${FRASE_CONFIRMACAO_EXCLUSAO_CONTA}</code>
                <input id="enc-frase" type="text" placeholder="${FRASE_CONFIRMACAO_EXCLUSAO_CONTA}" value="${escapeHtml(modal.frase)}" autocomplete="off">
              </div>
            ` : ''}

            <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
              <button type="button" class="btn" id="modal-cancel">Cancelar</button>
              <button type="button" class="btn ${modal.acao === 'excluida' ? 'btn-danger-solid' : 'btn-primary'}" id="btn-confirmar-enc" ${podeEnviar ? '' : 'disabled'}>
                ${modal.acao === 'excluida' ? 'Confirmar exclusão' : 'Confirmar arquivamento'}
              </button>
            </div>
          </div>
        </div>
      `;
    }

    if (modal.type === 'hist-contas') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div class="card-header" style="margin-bottom:0;">
              <h2 class="card-title" id="modal-title">Histórico de contas (arquivamentos e exclusões)</h2>
              <button type="button" class="btn btn-sm btn-icon" id="modal-close" aria-label="Fechar">${icon('x', 14)}</button>
            </div>
            ${historicoContas.length === 0 && contasInativas.length === 0 ? `
              <div class="empty-state">Nenhum arquivamento ou exclusão de conta registrado até agora.</div>
            ` : `
              <div class="list">
                ${historicoContas.map((h) => {
                  const badgeCls = h.acao === 'excluida' ? 'badge-warn' : h.acao === 'reativada' ? 'badge-ok' : '';
                  const acaoTxt = h.acao === 'excluida'
                    ? (h.confirmacao_com_valores ? 'Excluída com valores' : 'Excluída')
                    : h.acao === 'arquivada' ? 'Arquivada' : 'Reativada';
                  const contaAtual = snap.Contas.find((c) => c.id === h.conta_id);
                  const podeReativar = h.acao === 'arquivada' && contaAtual && contaAtual.ativa === false && !isContaExcluidaDefinitivamente(h.conta_id);
                  return `
                    <div class="row-item" style="flex-direction:column;align-items:stretch;gap:6px;">
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                        <div class="row-title">
                          ${escapeHtml(h.nome)}
                          <span class="badge ${badgeCls}">${acaoTxt}</span>
                        </div>
                        <span class="muted num">${formatDataHoraBR(h.registrado_em)}</span>
                      </div>
                      <div class="row-sub">
                        <span>Saldo no momento: <strong class="num">${formatBRL(h.saldo_no_momento)}</strong></span>
                        ${h.confirmacao_com_valores ? `<span class="badge badge-warn">Frase confirmada: "${FRASE_CONFIRMACAO_EXCLUSAO_CONTA}"</span>` : ''}
                      </div>
                      <div style="font-size:14px;"><strong>Motivo:</strong> ${escapeHtml(h.motivo)}</div>
                      ${podeReativar ? `
                        <div><button type="button" class="btn btn-sm" data-reativar-conta="${escapeHtml(h.conta_id)}">Reativar conta</button></div>
                      ` : ''}
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>
        </div>
      `;
    }

    if (modal.type === 'arquivar-meta') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div class="card-header" style="margin-bottom:0;">
              <h2 class="card-title" id="modal-title">Arquivar meta</h2>
              <button type="button" class="btn btn-sm btn-icon" id="modal-close" aria-label="Fechar">${icon('x', 14)}</button>
            </div>
            <div class="muted">Meta: <strong style="color:var(--text);">${escapeHtml(modal.meta.nome)}</strong> (${formatBRL(modal.meta.valor_atual)} de ${formatBRL(modal.meta.valor_alvo)})</div>
            <form id="form-arquivar-meta" style="display:flex;flex-direction:column;gap:12px;">
              <div class="field">
                <label class="field-label" for="meta-arq-motivo">Motivo do arquivamento (obrigatório)</label>
                <textarea id="meta-arq-motivo" placeholder="Ex.: Meta concluída / substituída por outro objetivo" required></textarea>
              </div>
              <div style="display:flex;gap:8px;justify-content:flex-end;">
                <button type="button" class="btn" id="modal-cancel">Cancelar</button>
                <button type="submit" class="btn btn-primary">Arquivar meta</button>
              </div>
            </form>
          </div>
        </div>
      `;
    }

    if (modal.type === 'hist-metas') {
      return `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div class="card-header" style="margin-bottom:0;">
              <h2 class="card-title" id="modal-title">Metas arquivadas e histórico</h2>
              <button type="button" class="btn btn-sm btn-icon" id="modal-close" aria-label="Fechar">${icon('x', 14)}</button>
            </div>
            ${metasArquivadas.length === 0 && historicoMetas.length === 0 ? `
              <div class="empty-state">Nenhuma meta arquivada até agora.</div>
            ` : `
              <div class="list">
                ${metasArquivadas.map((m) => {
                  const ev = historicoMetas.find((h) => h.meta_id === m.id && h.acao === 'arquivada');
                  return `
                    <div class="row-item" style="flex-direction:column;align-items:stretch;gap:6px;">
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                        <div class="row-title">${escapeHtml(m.nome)} <span class="badge">Arquivada</span></div>
                        <button type="button" class="btn btn-sm" data-reativar-meta="${escapeHtml(m.id)}">Reativar</button>
                      </div>
                      <div class="row-sub num">${formatBRL(m.valor_atual)} de ${formatBRL(m.valor_alvo)} ${ev ? `· ${formatDataHoraBR(ev.registrado_em)}` : ''}</div>
                      ${ev?.motivo ? `<div style="font-size:14px;"><strong>Motivo:</strong> ${escapeHtml(ev.motivo)}</div>` : ''}
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>
        </div>
      `;
    }

    return '';
  }

  function draw() {
    root.innerHTML = `
      <section class="card">
        <div class="card-header">
          <div>
            <div class="kpi-label">
              Patrimônio total
              <span class="info-hint" tabindex="0" data-tooltip="Soma do último saldo manual registrado de cada conta ativa (desacoplado do fluxo mensal).">?</span>
            </div>
            <div class="kpi-val val-accent" style="font-size:30px;">${formatBRL(pat.total)}</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="muted">${pat.porConta.length} conta(s) ativa(s)</span>
            <button type="button" class="btn btn-sm" id="btn-hist-contas" data-tooltip="Ver contas arquivadas ou excluídas com seus motivos e saldos registrados">
              Histórico de contas (${historicoContas.length})
            </button>
            <button type="button" class="btn btn-sm" id="btn-hist-metas" data-tooltip="Ver metas arquivadas, motivos e opção de reativação">
              Metas arquivadas (${metasArquivadas.length})
            </button>
          </div>
        </div>
        ${renderEvolucaoSVG(pat.evolucao)}
      </section>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Contas e investimentos</h2>
            <span class="muted" data-tooltip="Atualize periodicamente o saldo real de cada conta ou investimento">Snapshots manuais</span>
          </div>
          <div class="table-list-head">
            <span>Conta / último registro</span>
            <span>Saldo atual e ações</span>
          </div>
          <div class="list">
            ${pat.porConta.length === 0 ? `<div class="empty-state">Nenhuma conta ativa cadastrada.</div>` : pat.porConta.map((c) => `
              <div class="row-item" style="flex-direction:column;align-items:stretch;gap:8px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                  <div class="row-main">
                    <div class="row-title">${escapeHtml(c.nome)} <span class="badge">${escapeHtml(TIPO_CONTA_LABELS[c.tipo] || c.tipo)}</span></div>
                    <div class="row-sub">Último registro: ${c.dataUltimoSaldo ? formatDataCompletaBR(c.dataUltimoSaldo) : 'saldo inicial'}</div>
                  </div>
                  <div class="row-right" style="flex-wrap:wrap;">
                    <strong class="num row-amount">${formatBRL(c.saldoAtual)}</strong>
                    <button type="button" class="btn btn-sm" data-open-saldo="${escapeHtml(c.id)}" data-tooltip="Registrar novo saldo manual para esta conta">Atualizar</button>
                    <button type="button" class="btn btn-danger btn-sm" data-open-enc="${escapeHtml(c.id)}" data-tooltip="Arquivar ou excluir esta conta com registro de motivo">Excluir</button>
                  </div>
                </div>
                ${saldoContaId === c.id ? `
                  <form data-form-saldo="${escapeHtml(c.id)}" style="display:flex;flex-wrap:wrap;gap:8px;background:var(--surface2);padding:10px;border-radius:var(--radius-sm);">
                    <input type="text" inputmode="decimal" name="saldo" value="${escapeHtml(formatBRLInput(c.saldoAtual))}" placeholder="Saldo atual" required style="flex:1 1 130px;min-width:0;">
                    <input type="date" name="data" value="${todayISO()}" required style="flex:1 1 140px;min-width:0;">
                    <button type="submit" class="btn btn-primary btn-sm">Salvar</button>
                  </form>
                ` : ''}
              </div>
            `).join('')}
          </div>

          <form id="form-nova-conta" style="margin-top:16px;padding-top:16px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:10px;">
            <div class="field-label">Adicionar conta ou investimento</div>
            <div class="grid-2" style="gap:8px;">
              <input id="ct-nome" type="text" placeholder="Ex.: NuInvest, Bradesco" required>
              <select id="ct-tipo" aria-label="Tipo de conta">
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
            <h2 class="card-title">Metas e investimentos</h2>
            <button type="button" class="btn btn-primary btn-sm" id="btn-go-liberdade">Abrir Liberdade financeira</button>
          </div>
          <p class="muted" style="margin:0 0 12px;">
            A meta principal, a reserva de emergência obrigatória, os rendimentos por categoria e suas metas agora vivem na tela dedicada <strong>Liberdade financeira</strong>.
          </p>
          <div class="row-sub">
            <span>${metas.length} meta(s) ativa(s) · ${metasArquivadas.length} arquivada(s)</span>
          </div>
        </section>
      </div>
      <div id="pat-conquistas-slot">
        ${(() => {
          const prox = calcularProximoMarco(pat.total, snap.config?.marcos_patrimonio);
          const conquistasOrd = (snap.Conquistas || []).slice().sort((a, b) => String(b.atingido_em || '').localeCompare(String(a.atingido_em || '')));
          const descConquista = (c) => {
            if (c.tipo === 'meta') return `Meta alcançada: ${c.ref} (${formatBRL(c.valor)})`;
            if (c.tipo === 'reserva_minimo') return `Reserva de emergência atingiu o mínimo (${formatBRL(c.valor)})`;
            if (c.tipo === 'reserva_ideal') return `Reserva de emergência completa (${formatBRL(c.valor)})`;
            return `Marco de patrimônio: ${formatBRL(c.valor)}`;
          };
          return `
            <section class="card">
              <div class="card-header">
                <h2 class="card-title">Conquistas e próximo marco</h2>
                <span class="badge badge-ok num">${conquistasOrd.length} conquista(s)</span>
              </div>
              <div style="margin-bottom:14px;">
                <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:14px;margin-bottom:6px;">
                  <span>Próximo marco: <strong class="num">${formatBRLShort(prox.proximo)}</strong></span>
                  <span class="muted num">Faltam ${formatBRLShort(prox.falta)} (${prox.progressoPct.toFixed(0)}%)</span>
                </div>
                <div class="bar-track" style="height:10px;">
                  <div class="bar-fill" style="width:${prox.progressoPct.toFixed(1)}%;background:var(--accent);"></div>
                </div>
              </div>
              ${conquistasOrd.length === 0 ? `
                <div class="muted">Atualize seus saldos e metas para registrar suas primeiras conquistas.</div>
              ` : `
                <div class="list">
                  ${conquistasOrd.map((c) => `
                    <div class="row-item">
                      <div class="row-main">
                        <div class="row-title">${escapeHtml(descConquista(c))}</div>
                        <div class="row-sub num">${formatDataCompletaBR(String(c.atingido_em || '').slice(0, 10))}</div>
                      </div>
                      <span class="badge badge-ok">Atingido</span>
                    </div>
                  `).join('')}
                </div>
              `}
            </section>
          `;
        })()}
      </div>
      ${renderModal()}
    `;

    bindEvents();
  }

  function updateEncButtonState() {
    if (modal?.type !== 'encerrar-conta') return;
    const btn = document.getElementById('btn-confirmar-enc');
    if (!btn) return;
    const exigeFrase = modal.acao === 'excluida' && modal.conta.saldoAtual > 0;
    const fraseOk = !exigeFrase || modal.frase.trim().replace(/\s+/g, ' ').toLowerCase() === FRASE_CONFIRMACAO_EXCLUSAO_CONTA;
    btn.disabled = !(modal.motivo.trim().length > 0 && fraseOk);
  }

  function bindEvents() {
    document.getElementById('btn-hist-contas')?.addEventListener('click', () => { modal = { type: 'hist-contas' }; draw(); });
    document.getElementById('btn-hist-metas')?.addEventListener('click', () => { modal = { type: 'hist-metas' }; draw(); });
    document.getElementById('btn-go-liberdade')?.addEventListener('click', () => ctx.navigate('liberdade'));

    const closeModal = () => { modal = null; draw(); };
    document.getElementById('modal-close')?.addEventListener('click', closeModal);
    document.getElementById('modal-cancel')?.addEventListener('click', closeModal);
    document.getElementById('modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });

    root.querySelectorAll('[data-open-enc]').forEach((b) =>
      b.addEventListener('click', () => {
        const conta = pat.porConta.find((c) => c.id === b.dataset.openEnc);
        if (!conta) return;
        modal = { type: 'encerrar-conta', conta, acao: 'excluida', motivo: '', frase: '' };
        draw();
      })
    );

    root.querySelectorAll('[data-enc-acao]').forEach((b) =>
      b.addEventListener('click', () => {
        if (modal?.type !== 'encerrar-conta') return;
        modal.acao = b.dataset.encAcao;
        draw();
      })
    );
    document.getElementById('enc-motivo')?.addEventListener('input', (e) => {
      if (modal?.type !== 'encerrar-conta') return;
      modal.motivo = e.target.value;
      updateEncButtonState();
    });
    document.getElementById('enc-frase')?.addEventListener('input', (e) => {
      if (modal?.type !== 'encerrar-conta') return;
      modal.frase = e.target.value;
      updateEncButtonState();
    });

    document.getElementById('btn-confirmar-enc')?.addEventListener('click', async () => {
      if (modal?.type !== 'encerrar-conta') return;
      try {
        await data.encerrarConta({
          conta_id: modal.conta.id,
          acao: modal.acao,
          motivo: modal.motivo,
          fraseConfirmacao: modal.frase,
        });
        const label = modal.acao === 'excluida' ? 'Conta excluída e registrada no histórico.' : 'Conta arquivada e registrada no histórico.';
        modal = null;
        showToast(label);
        render();
      } catch (err) {
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
      }
    });

    root.querySelectorAll('[data-reativar-conta]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await data.reativarConta(b.dataset.reativarConta, 'Reativada a partir do histórico');
          modal = null;
          showToast('Conta reativada!');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );

    root.querySelectorAll('[data-open-arq-meta]').forEach((b) =>
      b.addEventListener('click', () => {
        const meta = snap.Metas.find((m) => m.id === b.dataset.openArqMeta);
        if (!meta) return;
        modal = { type: 'arquivar-meta', meta };
        draw();
      })
    );

    document.getElementById('form-arquivar-meta')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (modal?.type !== 'arquivar-meta') return;
      try {
        await data.arquivarMeta({
          meta_id: modal.meta.id,
          motivo: document.getElementById('meta-arq-motivo').value,
        });
        modal = null;
        metaEditId = null;
        showToast('Meta arquivada com motivo registrado.');
        render();
      } catch (err) {
        if (err.name === 'AuthExpiredError') onAuthExpired(err);
        else showToast(err.message);
      }
    });

    root.querySelectorAll('[data-reativar-meta]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await data.reativarMeta(b.dataset.reativarMeta);
          modal = null;
          showToast('Meta reativada!');
          render();
        } catch (err) {
          if (err.name === 'AuthExpiredError') onAuthExpired(err);
          else showToast(err.message);
        }
      })
    );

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
        await data.saveConta({
          nome: document.getElementById('ct-nome').value.trim(),
          tipo: document.getElementById('ct-tipo').value,
          saldo_inicial: document.getElementById('ct-saldo').value,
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
