import { useMemo, useState, type FormEvent } from 'react';
import type { Conta, HistoricoContaEvento, TipoConta } from '../../core/schema.ts';
import type { DataService } from '../../core/data-service.ts';
import {
  FRASE_CONFIRMACAO_EXCLUSAO_CONTA,
  type ContaComSaldo,
} from '../patrimonio/patrimonio-domain.ts';
import { formatBRL, formatDataCompletaBR, todayISO } from '../../shared/format.ts';
import { formatMoneyBlur, sanitizeMoneyInput } from '../../shared/validation.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { Modal } from '../../shared/components/Modal.tsx';
import { handleMutationError } from '../../shared/hooks/useSnapshot.ts';
import type { ToastType } from '../../shared/components/ToastViewport.tsx';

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

type ContasModalState =
  | null
  | { type: 'encerrar-conta'; conta: ContaComSaldo; acao: 'arquivada' | 'excluida'; motivo: string; frase: string }
  | { type: 'hist-contas' };

export interface ContasSectionProps {
  data: DataService;
  contasAtivas: readonly ContaComSaldo[];
  todasContas: readonly Conta[];
  historicoContas: readonly HistoricoContaEvento[];
  navigate: (route: string, query?: string) => void;
  showToast: (msg: string, type?: ToastType) => void;
  setAuthBanner: (msg: string | null) => void;
}

export function ContasSection({
  data,
  contasAtivas,
  todasContas,
  historicoContas,
  navigate,
  showToast,
  setAuthBanner,
}: ContasSectionProps) {
  const [novaNome, setNovaNome] = useState('');
  const [novaTipo, setNovaTipo] = useState<TipoConta>('conta_corrente');
  const [novaSaldo, setNovaSaldo] = useState('0,00');
  const [modal, setModal] = useState<ContasModalState>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const contasInativas = useMemo(() => todasContas.filter((c) => c.ativa === false), [todasContas]);

  function isContaExcluidaDefinitivamente(contaId: string): boolean {
    const ultimo = historicoContas.find((h) => h.conta_id === contaId);
    return ultimo?.acao === 'excluida';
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
      showToast('Conta cadastrada!', 'success');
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
      showToast(label, 'warning');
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
      showToast('Conta reativada!', 'success');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyKey(null);
    }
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
      <section className="panel" id="sec-contas" aria-labelledby="sec-contas-title">
        <div className="hrow">
          <div>
            <h2 id="sec-contas-title">Contas bancárias e investimentos</h2>
            <p className="note">
              Cadastre, arquive ou exclua suas contas aqui. Para atualizar saldos mensais e acompanhar a evolução, acesse{' '}
              <button type="button" className="link-inline" onClick={() => navigate('patrimonio')}>
                Patrimônio
              </button>
              .
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            id="btn-hist-contas"
            data-tooltip="Ver contas arquivadas ou excluídas com seus motivos e saldos registrados"
            onClick={() => setModal({ type: 'hist-contas' })}
          >
            Histórico ({historicoContas.length})
          </button>
        </div>

        <div className="list">
          {contasAtivas.length === 0 ? (
            <div className="empty-state">Nenhuma conta ativa cadastrada.</div>
          ) : (
            contasAtivas.map((c) => (
              <div key={c.id} className="row-item">
                <div className="row-main">
                  <div className="row-title">
                    {c.nome} <span className="badge">{TIPO_CONTA_LABELS[c.tipo] || c.tipo}</span>
                  </div>
                  <div className="row-sub">
                    Saldo atual: <strong className="num">{formatBRL(c.saldoAtual)}</strong> ·{' '}
                    {c.dataUltimoSaldo ? `atualizado em ${formatDataCompletaBR(c.dataUltimoSaldo)}` : 'saldo inicial'}
                  </div>
                </div>
                <div className="row-right">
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
            ))
          )}
        </div>

        <form
          id="form-nova-conta"
          onSubmit={handleNovaConta}
          style={{
            marginTop: 4,
            paddingTop: 14,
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
              aria-label="Nome da conta"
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
              aria-label="Saldo inicial em reais"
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
              const contaAtual = todasContas.find((c) => c.id === h.conta_id);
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
    </>
  );
}
