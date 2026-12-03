import { useMemo, useState, type FormEvent } from 'react';
import { GRUPOS } from '../../core/schema.ts';
import { avaliarOrcamentoMes, selecionarTetosParaCopiar } from './orcamento-domain.ts';
import { filterLancamentos } from '../lancamentos/lancamentos-domain.ts';
import { formatBRL, formatDataBR, formatMesLabel, shiftMes } from '../../shared/format.ts';
import { formatMoneyBlur, sanitizeMoneyInput } from '../../shared/validation.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { SnapshotErrorState } from '../../shared/components/SnapshotErrorState.tsx';
import { handleMutationError, useSnapshot } from '../../shared/hooks/useSnapshot.ts';
import { useApp } from '../../app/AppProvider.tsx';

export function OrcamentoView() {
  const { data, mes, navigate, showToast, setAuthBanner, handleReconnect, legacyState } = useApp();
  const { snap, error, retry } = useSnapshot();
  const [escopoForm, setEscopoForm] = useState<'categoria' | 'grupo'>('categoria');
  const [nomeSel, setNomeSel] = useState('');
  const [valorTeto, setValorTeto] = useState('');
  const [saving, setSaving] = useState(false);
  const [copyingPrev, setCopyingPrev] = useState(false);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const mesAnterior = shiftMes(mes, -1);
  const tetosParaCopiar = useMemo(
    () => (snap ? selecionarTetosParaCopiar(mesAnterior, mes, snap.Orcamento) : []),
    [mes, mesAnterior, snap]
  );

  const avaliacoes = useMemo(
    () => (snap ? avaliarOrcamentoMes(mes, { lancamentos: snap.Lancamentos, tetos: snap.Orcamento }) : []),
    [mes, snap]
  );

  const planejadosPontuais = useMemo(
    () =>
      snap
        ? filterLancamentos(snap.Lancamentos, { mes, tipo: 'saida', status: 'previsto' })
            .filter((l) => !l.recorrencia_id)
            .sort((a, b) => a.data.localeCompare(b.data))
        : [],
    [mes, snap]
  );

  const categoriasSaidaPorGrupo = useMemo(() => {
    if (!snap) return [];
    return GRUPOS.map((g) => ({
      grupo: g.nome,
      itens: snap.Categorias.filter((c) => c.tipo === 'saida' && c.ativa !== false && c.grupo === g.nome).map(
        (c) => c.categoria
      ),
    })).filter((b) => b.itens.length > 0);
  }, [snap]);

  if (error && !snap) return <SnapshotErrorState error={error} onRetry={retry} onReconnect={handleReconnect} />;
  if (!snap) return <SkeletonView />;

  const temCats = categoriasSaidaPorGrupo.length > 0;
  const firstOption =
    escopoForm === 'grupo' ? GRUPOS[0].nome : categoriasSaidaPorGrupo[0]?.itens[0] || '';
  const allOptions =
    escopoForm === 'grupo'
      ? GRUPOS.map((g) => g.nome)
      : categoriasSaidaPorGrupo.flatMap((b) => b.itens);
  const effectiveNome = allOptions.includes(nomeSel) ? nomeSel : firstOption;

  async function handleSaveTeto(e: FormEvent) {
    e.preventDefault();
    if (!effectiveNome || saving) return;
    setSaving(true);
    try {
      await data.saveOrcamento({ mes, escopo: escopoForm, nome: effectiveNome, valor_teto: valorTeto.trim() });
      setValorTeto('');
      showToast('Teto salvo!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteTeto(escopo: 'grupo' | 'categoria', nome: string) {
    const key = `${escopo}:${nome}`;
    if (deletingKey) return;
    setDeletingKey(key);
    try {
      await data.deleteOrcamento({ mes, escopo, nome });
      showToast('Teto removido.');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setDeletingKey(null);
    }
  }

  async function handleCopyPrevMes() {
    if (copyingPrev || tetosParaCopiar.length === 0) return;
    setCopyingPrev(true);
    try {
      const qtd = await data.copiarTetosDeMes(mesAnterior, mes);
      showToast(`${qtd} teto(s) copiado(s) de ${formatMesLabel(mesAnterior, true)}!`, 'success');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setCopyingPrev(false);
    }
  }

  return (
    <>
      <div className="mobile-subnav">
        <button type="button" className="chip" onClick={() => navigate('lancamentos')}>Lançamentos</button>
        <button type="button" className="chip" onClick={() => navigate('recorrentes')}>Recorrentes</button>
        <button type="button" className="chip active" onClick={() => navigate('orcamento')}>Orçamento</button>
      </div>

      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Tetos de {formatMesLabel(mes)}</h2>
            <div className="row wrap" style={{ gap: 8 }}>
              {tetosParaCopiar.length > 0 ? (
                <button
                  type="button"
                  className={`btn btn-sm${copyingPrev ? ' is-busy' : ''}`}
                  id="btn-copiar-tetos"
                  disabled={copyingPrev}
                  aria-busy={copyingPrev || undefined}
                  data-tooltip={`Copiar ${tetosParaCopiar.length} teto(s) definidos em ${formatMesLabel(mesAnterior)} para este mês`}
                  onClick={handleCopyPrevMes}
                >
                  <Icon name="copy" size={14} />
                  Copiar de {formatMesLabel(mesAnterior, true)} ({tetosParaCopiar.length})
                </button>
              ) : null}
              <span className="muted">{avaliacoes.length} definido(s)</span>
            </div>
          </div>
          {avaliacoes.length === 0 ? (
            <div className="empty-state">
              <strong>Nenhum teto definido neste mês</strong>
              <p className="muted" style={{ margin: 0 }}>
                Crie limites para grupos ou categorias (ex.: Uber R$ 300) ao lado.
              </p>
            </div>
          ) : (
            <>
              <div className="table-list-head">
                <span>Grupo / categoria e consumo</span>
                <span>Ação</span>
              </div>
              <div className="list">
                {avaliacoes.map((a) => {
                  const badgeCls =
                    a.alerta === 'estourado' || a.alerta === 'atencao' ? 'badge-warn' : 'badge-ok';
                  const badgeTxt =
                    a.alerta === 'estourado'
                      ? 'Acima do teto'
                      : a.alerta === 'atencao'
                        ? 'Próximo do limite'
                        : 'Dentro do teto';
                  const badgeTip =
                    a.alerta === 'estourado'
                      ? 'Realizado + previsto ultrapassou 100% do teto'
                      : a.alerta === 'atencao'
                        ? 'Consumo atingiu 80% ou mais do teto'
                        : 'Consumo abaixo de 80% do teto';
                  const barCor =
                    a.alerta === 'estourado'
                      ? 'var(--warn)'
                      : a.alerta === 'atencao'
                        ? 'var(--grupo-conforto)'
                        : 'var(--accent)';
                  const key = `${a.escopo}:${a.nome}`;
                  const busy = deletingKey === key;

                  return (
                    <div
                      key={key}
                      className={`row-item${busy ? ' is-busy-surface' : ''}`}
                      style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div className="row-main">
                          <div className="row-title">
                            {a.nome}{' '}
                            <span className="badge">{a.escopo === 'grupo' ? 'Grupo' : 'Categoria'}</span>{' '}
                            <span className={`badge ${badgeCls}`} data-tooltip={badgeTip}>
                              {badgeTxt}
                            </span>
                          </div>
                          <div className="row-sub meta-items num">
                            <span>Realizado {formatBRL(a.realizado)}</span>
                            <span>Previsto {formatBRL(a.previsto)}</span>
                            <span>Teto {formatBRL(a.teto)}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`btn btn-danger btn-sm btn-icon${busy ? ' is-busy' : ''}`}
                          disabled={busy}
                          aria-busy={busy || undefined}
                          aria-label="Remover teto"
                          data-tooltip="Remover este teto do mês"
                          onClick={() => handleDeleteTeto(a.escopo, a.nome)}
                        >
                          <Icon name="x" size={14} />
                        </button>
                      </div>
                      <div className="bar-track">
                        <div className="bar-fill" style={{ width: `${Math.min(100, a.percentual)}%`, background: barCor }} />
                      </div>
                      <div className="row-sub num" style={{ justifyContent: 'space-between' }}>
                        <span>{a.percentual.toFixed(0)}% utilizado</span>
                        <span className={a.restante < 0 ? 'val-warn' : 'val-accent'}>
                          {a.restante < 0
                            ? `Estourou em ${formatBRL(Math.abs(a.restante))}`
                            : `Restam ${formatBRL(a.restante)}`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Definir teto para {formatMesLabel(mes)}</h2>
            <button
              type="button"
              className="btn btn-sm"
              id="orc-go-cats"
              data-tooltip="Criar ou renomear categorias em Configurações"
              onClick={() => navigate('config', 'aba=categorias')}
            >
              <Icon name="gear" size={14} /> Categorias
            </button>
          </div>
          <form id="form-teto" onSubmit={handleSaveTeto} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="seg">
              <button
                type="button"
                className={`seg-btn${escopoForm === 'categoria' ? ' active' : ''}`}
                onClick={() => setEscopoForm('categoria')}
              >
                Por categoria
              </button>
              <button
                type="button"
                className={`seg-btn${escopoForm === 'grupo' ? ' active' : ''}`}
                onClick={() => setEscopoForm('grupo')}
              >
                Por grupo
              </button>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="teto-nome">
                {escopoForm === 'grupo' ? 'Grupo' : 'Categoria'}
              </label>
              {escopoForm === 'grupo' ? (
                <select
                  id="teto-nome"
                  required
                  value={effectiveNome}
                  onChange={(e) => setNomeSel(e.target.value)}
                >
                  {GRUPOS.map((g) => (
                    <option key={g.nome} value={g.nome}>{g.nome}</option>
                  ))}
                </select>
              ) : temCats ? (
                <select
                  id="teto-nome"
                  required
                  value={effectiveNome}
                  onChange={(e) => setNomeSel(e.target.value)}
                >
                  {categoriasSaidaPorGrupo.map((b) => (
                    <optgroup key={b.grupo} label={b.grupo}>
                      {b.itens.map((n) => (
                        <option key={n} value={n}>{n}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              ) : (
                <div className="muted">
                  Nenhuma categoria de saída cadastrada ainda. Clique em &quot;Categorias&quot; acima para criar.
                </div>
              )}
            </div>
            <div className="field">
              <label className="field-label" htmlFor="teto-valor">Valor teto (R$)</label>
              <input
                id="teto-valor"
                type="text"
                inputMode="decimal"
                placeholder="Ex.: 300,00"
                value={valorTeto}
                onChange={(e) => setValorTeto(sanitizeMoneyInput(e.target.value))}
                onBlur={() => setValorTeto((v) => formatMoneyBlur(v))}
                required
              />
            </div>
            <button
              type="submit"
              className={`btn btn-primary${saving ? ' is-busy' : ''}`}
              disabled={saving || (escopoForm === 'categoria' && !temCats)}
              aria-busy={saving || undefined}
            >
              Salvar teto
            </button>
          </form>
        </section>
      </div>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Gastos planejados pontuais ({formatMesLabel(mes)})</h2>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            id="btn-planejar"
            onClick={() => {
              legacyState.draftNovo = null;
              navigate('novo', `status=previsto&mes=${encodeURIComponent(mes)}`);
            }}
          >
            + Planejar gasto
          </button>
        </div>
        {planejadosPontuais.length === 0 ? (
          <div className="empty-state">Nenhum gasto pontual planejado para este mês (ex.: presentes, viagens).</div>
        ) : (
          <div className="list">
            {planejadosPontuais.map((l) => (
              <div key={l.id} className="row-item">
                <div className="row-main">
                  <div className="row-title">
                    {l.descricao || l.categoria} <span className="badge badge-warn">Previsto</span>
                  </div>
                  <div className="row-sub">
                    <span className="num">{formatDataBR(l.data)}</span> · {l.grupo} · {l.categoria}
                  </div>
                </div>
                <div className="row-right">
                  <strong className="num val-out">− {formatBRL(l.valor)}</strong>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => navigate('novo', `edit=${encodeURIComponent(l.id)}`)}
                  >
                    Editar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
