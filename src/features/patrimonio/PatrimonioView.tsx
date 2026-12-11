import { useMemo, useState, type FormEvent } from 'react';
import type { Meta } from '../../core/schema.ts';
import {
  calcularProgressoMetas,
  type PatrimonioResumo,
} from './patrimonio-domain.ts';
import { calcularProximoMarco } from './conquistas-domain.ts';
import { formatMoneyBlur, sanitizeMoneyInput } from '../../shared/validation.ts';
import {
  formatBRL,
  formatBRLInput,
  formatBRLShort,
  formatDataCompletaBR,
  todayISO,
} from '../../shared/format.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { Modal } from '../../shared/components/Modal.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { SnapshotErrorState } from '../../shared/components/SnapshotErrorState.tsx';
import { handleMutationError, useSnapshot } from '../../shared/hooks/useSnapshot.ts';
import { useApp } from '../../app/AppProvider.tsx';

const TIPO_CONTA_LABELS: Record<string, string> = {
  conta_corrente: 'Conta corrente',
  investimento: 'Investimento',
  carteira: 'Carteira',
};

function formatDataHoraBR(iso: string | undefined): string {
  if (!iso) return '';
  const data = formatDataCompletaBR(iso);
  const hora = iso.length >= 16 ? iso.slice(11, 16) : '';
  return hora ? `${data} às ${hora}` : data;
}

function EvolucaoSVG({ evolucao }: { evolucao: PatrimonioResumo['evolucao'] }) {
  if (!evolucao || evolucao.length < 2) {
    return (
      <div className="muted" style={{ padding: '12px 0' }}>
        Registre ao menos 2 datas de saldo para ver a curva de evolução patrimonial.
      </div>
    );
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

  return (
    <>
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Evolução do patrimônio">
        <polygon points={area} fill="var(--accent)" opacity={0.12} />
        <polyline points={polyline} fill="none" stroke="var(--accent)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        {pts.map((p) => (
          <circle key={p.data} cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r={4.5} fill="var(--accent)">
            <title>{`${formatDataCompletaBR(p.data)}: ${formatBRL(p.total)}`}</title>
          </circle>
        ))}
      </svg>
      <div className="row-sub num" style={{ justifyContent: 'space-between', marginTop: 6 }}>
        <span>Início: {formatDataCompletaBR(pts[0].data)} ({formatBRLShort(pts[0].total)})</span>
        <span>Atual: {formatDataCompletaBR(pts[pts.length - 1].data)} ({formatBRLShort(pts[pts.length - 1].total)})</span>
      </div>
    </>
  );
}

type ModalState =
  | null
  | { type: 'arquivar-meta'; meta: Meta; motivo: string }
  | { type: 'hist-metas' };

export function PatrimonioView() {
  const { data, navigate, showToast, setAuthBanner, handleReconnect } = useApp();
  const { snap, error, retry } = useSnapshot();

  const [saldoContaId, setSaldoContaId] = useState<string | null>(null);
  const [saldoValor, setSaldoValor] = useState('');
  const [saldoData, setSaldoData] = useState(() => todayISO());

  const [modal, setModal] = useState<ModalState>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const historicoMetas = useMemo(
    () => (snap ? snap.config.historico_metas.slice().reverse() : []),
    [snap]
  );

  const pat = snap?.patrimonio ?? null;
  const metas = useMemo(() => (snap ? calcularProgressoMetas(snap.Metas) : []), [snap]);
  const metasArquivadas = useMemo(() => (snap ? snap.Metas.filter((m) => m.ativa === false) : []), [snap]);

  if (error && !snap) return <SnapshotErrorState error={error} onRetry={retry} onReconnect={handleReconnect} />;
  if (!snap || !pat) return <SkeletonView />;

  const prox = calcularProximoMarco(pat.total, snap.config?.marcos_patrimonio);
  const conquistasOrd = (snap.Conquistas || [])
    .slice()
    .sort((a, b) => String(b.atingido_em || '').localeCompare(String(a.atingido_em || '')));

  async function handleSaveSaldo(e: FormEvent, contaId: string) {
    e.preventDefault();
    if (busyKey) return;
    setBusyKey(`saldo:${contaId}`);
    try {
      await data.saveSaldo({ conta_id: contaId, saldo: saldoValor, data: saldoData });
      setSaldoContaId(null);
      showToast('Saldo atualizado!', 'success');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleReativarMeta(metaId: string) {
    if (busyKey) return;
    setBusyKey(`reativar-meta:${metaId}`);
    try {
      await data.reativarMeta(metaId);
      setModal(null);
      showToast('Meta reativada!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleArquivarMeta(e: FormEvent) {
    e.preventDefault();
    if (modal?.type !== 'arquivar-meta' || busyKey) return;
    setBusyKey('arquivar-meta');
    try {
      await data.arquivarMeta({ meta_id: modal.meta.id, motivo: modal.motivo });
      setModal(null);
      showToast('Meta arquivada com motivo registrado.');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyKey(null);
    }
  }

  function descConquista(c: { tipo: string; ref: string; valor: number }): string {
    if (c.tipo === 'meta') return `Meta alcançada: ${c.ref} (${formatBRL(c.valor)})`;
    if (c.tipo === 'reserva_minimo') return `Reserva de emergência atingiu o mínimo (${formatBRL(c.valor)})`;
    if (c.tipo === 'reserva_ideal') return `Reserva de emergência completa (${formatBRL(c.valor)})`;
    return `Marco de patrimônio: ${formatBRL(c.valor)}`;
  }

  return (
    <>
      <nav className="mobile-subnav" aria-label="Patrimônio e longo prazo" style={{ paddingBottom: 0 }}>
        <button type="button" className="chip" onClick={() => navigate('liberdade')}>Liberdade</button>
        <button type="button" className="chip active" aria-current="page">Patrimônio</button>
      </nav>

      <section className="card">
        <div className="card-header">
          <div>
            <div className="kpi-label">
              Patrimônio total
              <span
                className="info-hint"
                tabIndex={0}
                data-tooltip="Soma do último saldo manual registrado de cada conta ativa (desacoplado do fluxo mensal)."
              >
                ?
              </span>
            </div>
            <div className="kpi-val val-accent" style={{ fontSize: 30 }}>{formatBRL(pat.total)}</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="muted">{pat.porConta.length} conta(s) ativa(s)</span>
            <button
              type="button"
              className="btn btn-sm"
              id="btn-hist-metas"
              data-tooltip="Ver metas arquivadas, motivos e opção de reativação"
              onClick={() => setModal({ type: 'hist-metas' })}
            >
              Metas arquivadas ({metasArquivadas.length})
            </button>
          </div>
        </div>
        <EvolucaoSVG evolucao={pat.evolucao} />
      </section>

      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Contas e investimentos</h2>
            <span className="muted" data-tooltip="Atualize periodicamente o saldo real de cada conta ou investimento">
              Saldos atuais
            </span>
          </div>
          <div className="list">
            {pat.porConta.length === 0 ? (
              <div className="empty-state">
                <strong>Nenhuma conta ativa cadastrada</strong>
                <p className="muted" style={{ margin: 0 }}>Cadastre suas contas e investimentos em Configurações.</p>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('config', 'aba=contas')}>
                  Ir para Configurações
                </button>
              </div>
            ) : (
              pat.porConta.map((c) => {
                const isOpen = saldoContaId === c.id;
                const isBusy = busyKey === `saldo:${c.id}`;
                return (
                  <div
                    key={c.id}
                    className="row-item"
                    style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                      <div className="row-main">
                        <div className="row-title">
                          {c.nome} <span className="badge">{TIPO_CONTA_LABELS[c.tipo] || c.tipo}</span>
                        </div>
                        <div className="row-sub">
                          Último registro: {c.dataUltimoSaldo ? formatDataCompletaBR(c.dataUltimoSaldo) : 'saldo inicial'}
                        </div>
                      </div>
                      <div className="row-right" style={{ flexWrap: 'wrap' }}>
                        <strong className="num row-amount">{formatBRL(c.saldoAtual)}</strong>
                        <button
                          type="button"
                          className="btn btn-sm"
                          data-tooltip="Registrar novo saldo manual para esta conta"
                          onClick={() => {
                            if (isOpen) {
                              setSaldoContaId(null);
                            } else {
                              setSaldoContaId(c.id);
                              setSaldoValor(formatBRLInput(c.saldoAtual));
                              setSaldoData(todayISO());
                            }
                          }}
                        >
                          Atualizar
                        </button>
                      </div>
                    </div>
                    {isOpen ? (
                      <form
                        onSubmit={(e) => handleSaveSaldo(e, c.id)}
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 8,
                          background: 'var(--surface2)',
                          padding: 10,
                          borderRadius: 'var(--radius-sm)',
                        }}
                      >
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Saldo atual de ${c.nome}`}
                          value={saldoValor}
                          onChange={(e) => setSaldoValor(sanitizeMoneyInput(e.target.value))}
                          onBlur={() => setSaldoValor((v) => formatMoneyBlur(v, { allowZero: true }))}
                          placeholder="Saldo atual"
                          required
                          style={{ flex: '1 1 130px', minWidth: 0 }}
                        />
                        <input
                          type="date"
                          aria-label={`Data do saldo de ${c.nome}`}
                          value={saldoData}
                          onChange={(e) => setSaldoData(e.target.value)}
                          required
                          style={{ flex: '1 1 140px', minWidth: 0 }}
                        />
                        <button
                          type="submit"
                          className={`btn btn-primary btn-sm${isBusy ? ' is-busy' : ''}`}
                          disabled={isBusy}
                        >
                          Salvar
                        </button>
                      </form>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>

          <p className="lanc-info-footnote small mut" role="note" style={{ marginTop: 12 }}>
            <Icon name="info" size={14} />
            <span>
              Cadastrar, arquivar ou consultar histórico de contas fica em{' '}
              <button
                type="button"
                className="link-inline"
                id="btn-gerenciar-contas-cfg"
                onClick={() => navigate('config', 'aba=contas')}
              >
                Configurações
              </button>
              .
            </span>
          </p>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Metas e investimentos</h2>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              id="btn-go-liberdade"
              onClick={() => navigate('liberdade')}
            >
              Abrir Liberdade financeira
            </button>
          </div>
          <p className="muted" style={{ margin: '0 0 12px' }}>
            A meta principal, a reserva de emergência obrigatória, os rendimentos por categoria e suas metas agora vivem na tela dedicada <strong>Liberdade financeira</strong>.
          </p>
          <div className="row-sub">
            <span>{metas.length} meta(s) ativa(s) · {metasArquivadas.length} arquivada(s)</span>
          </div>
        </section>
      </div>

      <div id="pat-conquistas-slot">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Conquistas e próximo marco</h2>
            <span className="badge badge-ok num">{conquistasOrd.length} conquista(s)</span>
          </div>
          <div style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', fontSize: 14, marginBottom: 6 }}>
              <span>Próximo marco: <strong className="num">{formatBRLShort(prox.proximo)}</strong></span>
              <span className="muted num">Faltam {formatBRLShort(prox.falta)} ({prox.progressoPct.toFixed(0)}%)</span>
            </div>
            <div className="bar-track" style={{ height: 10 }}>
              <div className="bar-fill" style={{ width: `${prox.progressoPct.toFixed(1)}%`, background: 'var(--accent)' }} />
            </div>
          </div>
          {conquistasOrd.length === 0 ? (
            <div className="muted">Atualize seus saldos e metas para registrar suas primeiras conquistas.</div>
          ) : (
            <div className="list">
              {conquistasOrd.map((c) => (
                <div key={c.id} className="row-item">
                  <div className="row-main">
                    <div className="row-title">{descConquista(c)}</div>
                    <div className="row-sub num">{formatDataCompletaBR(String(c.atingido_em || '').slice(0, 10))}</div>
                  </div>
                  <span className="badge badge-ok">Atingido</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <Modal open={modal?.type === 'arquivar-meta'} onClose={() => setModal(null)} id="modal-arquivar-meta">
        {modal?.type === 'arquivar-meta' ? (
          <>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <h2 className="card-title">Arquivar meta</h2>
              <button type="button" className="btn btn-sm btn-icon" onClick={() => setModal(null)} aria-label="Fechar">
                <Icon name="x" size={14} />
              </button>
            </div>
            <div className="muted">
              Meta: <strong style={{ color: 'var(--text)' }}>{modal.meta.nome}</strong> ({formatBRL(modal.meta.valor_atual)} de {formatBRL(modal.meta.valor_alvo)})
            </div>
            <form onSubmit={handleArquivarMeta} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field">
                <label className="field-label" htmlFor="meta-arq-motivo">Motivo do arquivamento (obrigatório)</label>
                <textarea
                  id="meta-arq-motivo"
                  placeholder="Ex.: Meta concluída / substituída por outro objetivo"
                  value={modal.motivo}
                  onChange={(e) => setModal({ ...modal, motivo: e.target.value })}
                  required
                />
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="btn" onClick={() => setModal(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary">Arquivar meta</button>
              </div>
            </form>
          </>
        ) : null}
      </Modal>

      <Modal open={modal?.type === 'hist-metas'} onClose={() => setModal(null)} id="modal-hist-metas">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">Metas arquivadas e histórico</h2>
          <button type="button" className="btn btn-sm btn-icon" onClick={() => setModal(null)} aria-label="Fechar">
            <Icon name="x" size={14} />
          </button>
        </div>
        {metasArquivadas.length === 0 && historicoMetas.length === 0 ? (
          <div className="empty-state">Nenhuma meta arquivada até agora.</div>
        ) : (
          <div className="list">
            {metasArquivadas.map((m) => {
              const ev = historicoMetas.find((h) => h.meta_id === m.id && h.acao === 'arquivada');
              return (
                <div
                  key={m.id}
                  className="row-item"
                  style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div className="row-title">
                      {m.nome} <span className="badge">Arquivada</span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleReativarMeta(m.id)}
                    >
                      Reativar
                    </button>
                  </div>
                  <div className="row-sub num">
                    {formatBRL(m.valor_atual)} de {formatBRL(m.valor_alvo)}{' '}
                    {ev ? `· ${formatDataHoraBR(ev.registrado_em)}` : ''}
                  </div>
                  {ev?.motivo ? <div style={{ fontSize: 14 }}><strong>Motivo:</strong> {ev.motivo}</div> : null}
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </>
  );
}
