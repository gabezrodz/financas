import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { HistoricoContaEvento, HistoricoMetaEvento, Meta, TipoConta } from '../../core/schema.ts';
import {
  FRASE_CONFIRMACAO_EXCLUSAO_CONTA,
  calcularPatrimonio,
  calcularProgressoMetas,
  type ContaComSaldo,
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
  | { type: 'encerrar-conta'; conta: ContaComSaldo; acao: 'arquivada' | 'excluida'; motivo: string; frase: string }
  | { type: 'hist-contas' }
  | { type: 'arquivar-meta'; meta: Meta; motivo: string }
  | { type: 'hist-metas' };

export function PatrimonioView() {
  const { data, navigate, showToast, setAuthBanner, handleReconnect, snapshotVersion } = useApp();
  const { snap, error, retry } = useSnapshot();
  const [historicoContas, setHistoricoContas] = useState<HistoricoContaEvento[]>([]);
  const [historicoMetas, setHistoricoMetas] = useState<HistoricoMetaEvento[]>([]);

  const [saldoContaId, setSaldoContaId] = useState<string | null>(null);
  const [saldoValor, setSaldoValor] = useState('');
  const [saldoData, setSaldoData] = useState(() => todayISO());

  const [novaNome, setNovaNome] = useState('');
  const [novaTipo, setNovaTipo] = useState<TipoConta>('conta_corrente');
  const [novaSaldo, setNovaSaldo] = useState('0,00');

  const [modal, setModal] = useState<ModalState>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([data.listHistoricoContas(), data.listHistoricoMetas()])
      .then(([hc, hm]) => {
        if (!active) return;
        setHistoricoContas(hc);
        setHistoricoMetas(hm);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [data, snapshotVersion]);

  const pat = useMemo(
    () => (snap ? calcularPatrimonio({ contas: snap.Contas, saldos: snap.Saldos }) : null),
    [snap]
  );
  const metas = useMemo(() => (snap ? calcularProgressoMetas(snap.Metas) : []), [snap]);
  const contasInativas = useMemo(() => (snap ? snap.Contas.filter((c) => c.ativa === false) : []), [snap]);
  const metasArquivadas = useMemo(() => (snap ? snap.Metas.filter((m) => m.ativa === false) : []), [snap]);

  if (error && !snap) return <SnapshotErrorState error={error} onRetry={retry} onReconnect={handleReconnect} />;
  if (!snap || !pat) return <SkeletonView />;

  const prox = calcularProximoMarco(pat.total, snap.config?.marcos_patrimonio);
  const conquistasOrd = (snap.Conquistas || [])
    .slice()
    .sort((a, b) => String(b.atingido_em || '').localeCompare(String(a.atingido_em || '')));

  function isContaExcluidaDefinitivamente(contaId: string): boolean {
    const ultimo = historicoContas.find((h) => h.conta_id === contaId);
    return ultimo?.acao === 'excluida';
  }

  async function handleSaveSaldo(e: FormEvent, contaId: string) {
    e.preventDefault();
    if (busyKey) return;
    setBusyKey(`saldo:${contaId}`);
    try {
      await data.saveSaldo({ conta_id: contaId, saldo: saldoValor, data: saldoData });
      setSaldoContaId(null);
      showToast('Saldo atualizado!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleNovaConta(e: FormEvent) {
    e.preventDefault();
    if (busyKey) return;
    setBusyKey('nova-conta');
    try {
      await data.saveConta({
        nome: novaNome.trim(),
        tipo: novaTipo,
        saldo_inicial: novaSaldo,
        data_saldo_inicial: todayISO(),
        ativa: true,
      });
      setNovaNome('');
      setNovaSaldo('0,00');
      showToast('Conta cadastrada!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleConfirmEncerrar() {
    if (modal?.type !== 'encerrar-conta' || busyKey) return;
    setBusyKey('encerrar-conta');
    try {
      await data.encerrarConta({
        conta_id: modal.conta.id,
        acao: modal.acao,
        motivo: modal.motivo,
        fraseConfirmacao: modal.frase,
      });
      const label =
        modal.acao === 'excluida'
          ? 'Conta excluída e registrada no histórico.'
          : 'Conta arquivada e registrada no histórico.';
      setModal(null);
      showToast(label);
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleReativarConta(contaId: string) {
    if (busyKey) return;
    setBusyKey(`reativar-conta:${contaId}`);
    try {
      await data.reativarConta(contaId, 'Reativada a partir do histórico');
      setModal(null);
      showToast('Conta reativada!');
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

  const encExigeFrase =
    modal?.type === 'encerrar-conta' && modal.acao === 'excluida' && modal.conta.saldoAtual > 0;
  const encFraseOk =
    modal?.type === 'encerrar-conta' &&
    (!encExigeFrase ||
      modal.frase.trim().replace(/\s+/g, ' ').toLowerCase() === FRASE_CONFIRMACAO_EXCLUSAO_CONTA);
  const encPodeEnviar =
    modal?.type === 'encerrar-conta' && modal.motivo.trim().length > 0 && encFraseOk;

  return (
    <>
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
              id="btn-hist-contas"
              data-tooltip="Ver contas arquivadas ou excluídas com seus motivos e saldos registrados"
              onClick={() => setModal({ type: 'hist-contas' })}
            >
              Histórico de contas ({historicoContas.length})
            </button>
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
              Snapshots manuais
            </span>
          </div>
          <div className="table-list-head">
            <span>Conta / último registro</span>
            <span>Saldo atual e ações</span>
          </div>
          <div className="list">
            {pat.porConta.length === 0 ? (
              <div className="empty-state">Nenhuma conta ativa cadastrada.</div>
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
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          data-tooltip="Arquivar ou excluir esta conta com registro de motivo"
                          onClick={() =>
                            setModal({
                              type: 'encerrar-conta',
                              conta: c,
                              acao: 'excluida',
                              motivo: '',
                              frase: '',
                            })
                          }
                        >
                          Excluir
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
                          value={saldoValor}
                          onChange={(e) => setSaldoValor(sanitizeMoneyInput(e.target.value))}
                          onBlur={() => setSaldoValor((v) => formatMoneyBlur(v, { allowZero: true }))}
                          placeholder="Saldo atual"
                          required
                          style={{ flex: '1 1 130px', minWidth: 0 }}
                        />
                        <input
                          type="date"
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

          <form
            id="form-nova-conta"
            onSubmit={handleNovaConta}
            style={{
              marginTop: 16,
              paddingTop: 16,
              borderTop: '1px solid var(--line)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div className="field-label">Adicionar conta ou investimento</div>
            <div className="grid-2" style={{ gap: 8 }}>
              <input
                id="ct-nome"
                type="text"
                placeholder="Ex.: NuInvest, Bradesco"
                value={novaNome}
                onChange={(e) => setNovaNome(e.target.value)}
                required
              />
              <select
                id="ct-tipo"
                aria-label="Tipo de conta"
                value={novaTipo}
                onChange={(e) => setNovaTipo(e.target.value as TipoConta)}
              >
                <option value="conta_corrente">Conta corrente</option>
                <option value="investimento">Investimento</option>
                <option value="carteira">Carteira</option>
              </select>
            </div>
            <div className="grid-2" style={{ gap: 8 }}>
              <input
                id="ct-saldo"
                type="text"
                inputMode="decimal"
                placeholder="Saldo inicial (R$)"
                value={novaSaldo}
                onChange={(e) => setNovaSaldo(sanitizeMoneyInput(e.target.value))}
                onBlur={() => setNovaSaldo((v) => formatMoneyBlur(v, { allowZero: true }))}
                required
              />
              <button
                type="submit"
                className={`btn btn-primary${busyKey === 'nova-conta' ? ' is-busy' : ''}`}
                disabled={busyKey === 'nova-conta'}
              >
                Cadastrar conta
              </button>
            </div>
          </form>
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

      <Modal open={modal?.type === 'encerrar-conta'} onClose={() => setModal(null)} id="modal-encerrar-conta">
        {modal?.type === 'encerrar-conta' ? (
          <>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <h2 className="card-title">Arquivar ou excluir conta</h2>
              <button type="button" className="btn btn-sm btn-icon" onClick={() => setModal(null)} aria-label="Fechar">
                <Icon name="x" size={14} />
              </button>
            </div>

            <div className="muted">
              Conta selecionada: <strong style={{ color: 'var(--text)' }}>{modal.conta.nome}</strong> · Saldo atual:{' '}
              <strong className="num" style={{ color: 'var(--text)' }}>{formatBRL(modal.conta.saldoAtual)}</strong>
            </div>

            <div className="field">
              <span className="field-label">Tipo de encerramento</span>
              <div className="seg">
                <button
                  type="button"
                  className={`seg-btn${modal.acao === 'arquivada' ? ' active' : ''}`}
                  data-tooltip="Oculta a conta do patrimônio total, mas permite reativar depois"
                  onClick={() => setModal({ ...modal, acao: 'arquivada' })}
                >
                  Arquivar conta
                </button>
                <button
                  type="button"
                  className={`seg-btn${modal.acao === 'excluida' ? ' active' : ''}`}
                  data-tooltip="Encerra a conta definitivamente com registro no histórico"
                  onClick={() => setModal({ ...modal, acao: 'excluida' })}
                >
                  Excluir definitivamente
                </button>
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="enc-motivo">
                Motivo (obrigatório — fica salvo no histórico)
              </label>
              <textarea
                id="enc-motivo"
                placeholder="Ex.: Encerrei a conta no banco e transferi o saldo para o Nubank"
                value={modal.motivo}
                onChange={(e) => setModal({ ...modal, motivo: e.target.value })}
                required
              />
            </div>

            {encExigeFrase ? (
              <div className="danger-box">
                <strong className="val-warn">
                  Atenção: esta conta ainda possui {formatBRL(modal.conta.saldoAtual)} registrados.
                </strong>
                <span>Para confirmar a exclusão mesmo com valores, digite exatamente:</span>
                <code>{FRASE_CONFIRMACAO_EXCLUSAO_CONTA}</code>
                <input
                  id="enc-frase"
                  type="text"
                  placeholder={FRASE_CONFIRMACAO_EXCLUSAO_CONTA}
                  value={modal.frase}
                  onChange={(e) => setModal({ ...modal, frase: e.target.value })}
                  autoComplete="off"
                />
              </div>
            ) : null}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button type="button" className="btn" onClick={() => setModal(null)}>Cancelar</button>
              <button
                type="button"
                className={`btn ${modal.acao === 'excluida' ? 'btn-danger-solid' : 'btn-primary'}${busyKey === 'encerrar-conta' ? ' is-busy' : ''}`}
                id="btn-confirmar-enc"
                disabled={!encPodeEnviar || busyKey === 'encerrar-conta'}
                onClick={handleConfirmEncerrar}
              >
                {modal.acao === 'excluida' ? 'Confirmar exclusão' : 'Confirmar arquivamento'}
              </button>
            </div>
          </>
        ) : null}
      </Modal>

      <Modal open={modal?.type === 'hist-contas'} onClose={() => setModal(null)} id="modal-hist-contas">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">Histórico de contas (arquivamentos e exclusões)</h2>
          <button type="button" className="btn btn-sm btn-icon" onClick={() => setModal(null)} aria-label="Fechar">
            <Icon name="x" size={14} />
          </button>
        </div>
        {historicoContas.length === 0 && contasInativas.length === 0 ? (
          <div className="empty-state">Nenhum arquivamento ou exclusão de conta registrado até agora.</div>
        ) : (
          <div className="list">
            {historicoContas.map((h) => {
              const badgeCls = h.acao === 'excluida' ? 'badge-warn' : h.acao === 'reativada' ? 'badge-ok' : '';
              const acaoTxt =
                h.acao === 'excluida'
                  ? h.confirmacao_com_valores
                    ? 'Excluída com valores'
                    : 'Excluída'
                  : h.acao === 'arquivada'
                    ? 'Arquivada'
                    : 'Reativada';
              const contaAtual = snap.Contas.find((c) => c.id === h.conta_id);
              const podeReativar =
                h.acao === 'arquivada' &&
                contaAtual &&
                contaAtual.ativa === false &&
                !isContaExcluidaDefinitivamente(h.conta_id);
              return (
                <div
                  key={h.id}
                  className="row-item"
                  style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <div className="row-title">
                      {h.nome} <span className={`badge ${badgeCls}`}>{acaoTxt}</span>
                    </div>
                    <span className="muted num">{formatDataHoraBR(h.registrado_em)}</span>
                  </div>
                  <div className="row-sub">
                    <span>Saldo no momento: <strong className="num">{formatBRL(h.saldo_no_momento)}</strong></span>
                    {h.confirmacao_com_valores ? (
                      <span className="badge badge-warn">Frase confirmada: &quot;{FRASE_CONFIRMACAO_EXCLUSAO_CONTA}&quot;</span>
                    ) : null}
                  </div>
                  <div style={{ fontSize: 14 }}><strong>Motivo:</strong> {h.motivo}</div>
                  {podeReativar ? (
                    <div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => handleReativarConta(h.conta_id)}
                      >
                        Reativar conta
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </Modal>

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
