import { useMemo, useState, type FormEvent } from 'react';
import { resolveMetodoPagamento } from '../../core/schema.ts';
import { calcularResumoLiberdade } from './liberdade-domain.ts';
import { parseValorBRL } from '../lancamentos/lancamentos-domain.ts';
import {
  formatBRL,
  formatBRLInput,
  formatBRLShort,
  formatDataBR,
  formatMesLabel,
  todayISO,
} from '../../shared/format.ts';
import { formatMoneyBlur, sanitizeMoneyInput } from '../../shared/validation.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { SnapshotErrorState } from '../../shared/components/SnapshotErrorState.tsx';
import { handleMutationError, useSnapshot } from '../../shared/hooks/useSnapshot.ts';
import { useApp } from '../../app/AppProvider.tsx';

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

type TipKey = keyof typeof LIBERDADE_TOOLTIPS;

function formatPct(v: number): string {
  return `${(Number.isFinite(v) ? v : 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

function TipButton({ tipKey, customText }: { tipKey: TipKey; customText?: string }) {
  const text = customText || LIBERDADE_TOOLTIPS[tipKey] || '';
  return (
    <button type="button" className="info-hint" aria-label="Explicação" data-tooltip={text}>
      ?
    </button>
  );
}

export function LiberdadeView() {
  const { data, mes, navigate, showToast, setAuthBanner, handleReconnect } = useApp();
  const { snap, error, retry } = useSnapshot();

  const [editMetaLib, setEditMetaLib] = useState(false);
  const [metaLibVal, setMetaLibVal] = useState('');
  const [editCatValor, setEditCatValor] = useState<string | null>(null);
  const [catValInput, setCatValInput] = useState('');
  const [catDataInput, setCatDataInput] = useState(() => todayISO());
  const [showNovaMeta, setShowNovaMeta] = useState(false);
  const [novaMetaNome, setNovaMetaNome] = useState('');
  const [novaMetaAlvo, setNovaMetaAlvo] = useState('');
  const [novaMetaCat, setNovaMetaCat] = useState('*');
  const [confirmDelMetaId, setConfirmDelMetaId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const resumo = useMemo(() => {
    if (!snap) return null;
    return calcularResumoLiberdade({
      mes,
      categorias: snap.Categorias,
      lancamentos: snap.Lancamentos,
      valoresInvestimento: snap.ValoresInvestimento,
      metas: snap.Metas,
      config: snap.config,
    });
  }, [mes, snap]);

  const cartaoById = useMemo(
    () => new Map((snap?.Cartoes || []).map((c) => [c.id, c])),
    [snap]
  );

  if (error && !snap) return <SnapshotErrorState error={error} onRetry={retry} onReconnect={handleReconnect} />;
  if (!snap || !resumo) return <SkeletonView />;

  const res = resumo;
  const progMeta = res.metaLiberdade > 0 ? Math.min(100, res.percentualMeta) : 0;
  const mesCurto = formatMesLabel(mes, true).split(' ')[0].toLowerCase();
  const reservaTipTexto = `Dinheiro para imprevistos, como perder a renda ou um conserto urgente. Comece com pelo menos ${formatBRLShort(res.reserva.minimo)} e chegue a ${formatBRLShort(res.reserva.ideal)}, num investimento que você possa resgatar no mesmo dia. É obrigatória.`;

  async function handleSaveMetaLib(e: FormEvent) {
    e.preventDefault();
    if (busyKey) return;
    setBusyKey('meta-lib');
    try {
      await data.saveConfig({ meta_liberdade: parseValorBRL(metaLibVal) });
      setEditMetaLib(false);
      showToast('Meta de liberdade financeira atualizada!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSaveInv(e: FormEvent, categoria: string) {
    e.preventDefault();
    if (busyKey) return;
    setBusyKey(`inv:${categoria}`);
    try {
      await data.saveValorInvestimento({
        categoria,
        valor: catValInput,
        data: catDataInput,
      });
      setEditCatValor(null);
      showToast('Valor atualizado!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCriarMeta(e: FormEvent) {
    e.preventDefault();
    if (busyKey) return;
    setBusyKey('nova-meta');
    try {
      await data.saveMeta({
        nome: novaMetaNome.trim(),
        valor_alvo: novaMetaAlvo,
        categoria: novaMetaCat,
        ativa: true,
      });
      setShowNovaMeta(false);
      setNovaMetaNome('');
      setNovaMetaAlvo('');
      setNovaMetaCat('*');
      showToast('Meta criada!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteMeta(metaId: string) {
    if (busyKey) return;
    setBusyKey(`del-meta:${metaId}`);
    try {
      await data.arquivarMeta({
        meta_id: metaId,
        motivo: 'Excluída pelo usuário em Liberdade financeira',
      });
      setConfirmDelMetaId(null);
      showToast('Meta removida.');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <>
      <nav className="mobile-subnav" aria-label="Patrimônio e longo prazo" style={{ paddingBottom: 0 }}>
        <button type="button" className="chip active" aria-current="page">Liberdade</button>
        <button type="button" className="chip" onClick={() => navigate('patrimonio')}>Patrimônio</button>
      </nav>

      <div className="hrow" style={{ marginBottom: 0 }}>
        <div>
          <div className="row" style={{ gap: 8 }}>
            <h2 className="card-title" style={{ fontSize: 20 }}>Liberdade financeira</h2>
            <TipButton tipKey="pagina" />
          </div>
          <div className="muted">Para onde vai o dinheiro que você guarda e quanto falta para a sua meta.</div>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          id="btn-novo-aporte"
          onClick={() => {
            navigate('novo', `tipo=saida&grupo=${encodeURIComponent('Liberdade financeira')}`);
          }}
        >
          <Icon name="plus" size={15} />
          Novo aporte
        </button>
      </div>

      <section className="panel">
        <div className="hrow" style={{ alignItems: 'flex-start' }}>
          <div>
            <div className="row" style={{ gap: 6 }}>
              <span className="muted">Sua meta de liberdade financeira</span>
              <TipButton tipKey="meta" />
            </div>
            <div className="big-num" style={{ fontSize: 32, marginTop: 4 }}>
              {res.metaLiberdade > 0 ? formatBRLShort(res.metaLiberdade) : 'Defina sua meta'}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            id="btn-toggle-meta-lib"
            onClick={() => {
              setEditMetaLib((prev) => {
                if (!prev) setMetaLibVal(formatBRLInput(res.metaLiberdade));
                return !prev;
              });
            }}
          >
            {editMetaLib ? 'Cancelar' : 'Editar meta'}
          </button>
        </div>

        {editMetaLib ? (
          <form
            id="form-meta-lib"
            className="editor"
            onSubmit={handleSaveMetaLib}
            style={{ flexDirection: 'row', flexWrap: 'wrap' }}
          >
            <input
              id="input-meta-lib"
              type="text"
              inputMode="decimal"
              value={metaLibVal}
              onChange={(e) => setMetaLibVal(sanitizeMoneyInput(e.target.value))}
              onBlur={() => setMetaLibVal((v) => formatMoneyBlur(v, { allowZero: true }))}
              placeholder="Ex.: 1.500.000,00"
              style={{ flex: 1, minWidth: 160 }}
              required
            />
            <button
              type="submit"
              className={`btn btn-primary btn-sm${busyKey === 'meta-lib' ? ' is-busy' : ''}`}
              disabled={busyKey === 'meta-lib'}
            >
              Salvar meta
            </button>
          </form>
        ) : null}

        <div className="col" style={{ gap: 8 }}>
          <div className="row wrap" style={{ justifyContent: 'space-between', fontSize: 14 }}>
            <span>
              <strong className="num">{formatBRLShort(res.totalInvestidoHoje)}</strong>{' '}
              <span className="muted">
                investidos hoje{res.metaLiberdade > 0 ? ` · ${formatPct(res.percentualMeta)} da meta` : ''}
              </span>
            </span>
            {res.metaLiberdade > 0 ? (
              <span className="muted num">Faltam {formatBRLShort(res.faltaMeta)}</span>
            ) : null}
          </div>
          <div className="bar-track" style={{ height: 12 }}>
            <div className="bar-fill" style={{ width: `${progMeta.toFixed(1)}%`, background: 'var(--accent)' }} />
          </div>
        </div>

        <div className="tiles-grid">
          <div className="tile-box">
            <div className="row" style={{ gap: 6 }}>
              <span className="muted">Aportes em {mesCurto}</span>
              <TipButton tipKey="aportes" />
            </div>
            <strong className="num">
              {formatBRLShort(res.aportesMes)}{' '}
              <span className="muted" style={{ fontWeight: 400 }}>
                de {formatBRLShort(res.alvoMes)}
              </span>
            </strong>
          </div>
          <div className="tile-box">
            <div className="row" style={{ gap: 6 }}>
              <span className="muted">Total aportado</span>
              <TipButton tipKey="aportado" />
            </div>
            <strong className="num">{formatBRLShort(res.totalAportado)}</strong>
          </div>
          <div className="tile-box">
            <div className="row" style={{ gap: 6 }}>
              <span className="muted">Rendimento</span>
              <TipButton tipKey="rendimento" />
            </div>
            <strong className={`num ${res.rendimentoValor >= 0 ? 'val-accent' : 'val-warn'}`}>
              {res.rendimentoValor >= 0 ? '+ ' : '− '}
              {formatBRLShort(Math.abs(res.rendimentoValor))}{' '}
              <span className="muted" style={{ fontWeight: 400 }}>
                ({formatPct(res.rendimentoPct)})
              </span>
            </strong>
          </div>
        </div>
      </section>

      <div className="split">
        <section className="panel">
          <div className="hrow">
            <div className="row" style={{ gap: 8 }}>
              <h2>Reserva de emergência</h2>
              <TipButton tipKey="reserva" customText={reservaTipTexto} />
            </div>
            <span className="lockb">
              <Icon name="lock" size={13} /> Obrigatória
            </span>
          </div>
          <div>
            <span className="big-num" style={{ fontSize: 28 }}>{formatBRLShort(res.reserva.valorHoje)}</span>
            <span className="muted num"> de {formatBRLShort(res.reserva.ideal)}</span>
          </div>
          <div className="bar-track" style={{ height: 12 }}>
            <div className="bar-fill" style={{ width: `${res.reserva.pctIdeal.toFixed(1)}%`, background: 'var(--s-teal)' }} />
            <div className="bar-target" style={{ left: `${res.reserva.posMinPct.toFixed(1)}%` }} />
          </div>
          <div className="row num muted small" style={{ justifyContent: 'space-between' }}>
            <span>R$ 0</span>
            <span>Mínimo {formatBRLShort(res.reserva.minimo)}</span>
            <span>Ideal {formatBRLShort(res.reserva.ideal)}</span>
          </div>
          <p
            className={res.reserva.status === 'abaixo_minimo' ? 'val-warn' : 'val-accent'}
            style={{ margin: '4px 0 0', fontWeight: 600, fontSize: 14 }}
          >
            {res.reserva.mensagem}
          </p>
        </section>

        <section className="panel">
          <div className="hrow">
            <div className="row" style={{ gap: 8 }}>
              <h2>Onde está o dinheiro</h2>
              <TipButton tipKey="distribuicao" />
            </div>
          </div>
          <div
            className="stack"
            style={{ height: 16 }}
            role="img"
            aria-label={`Distribuição: ${res.categorias.map((c) => `${c.categoria} ${formatPct(c.percentualGrupo)}`).join(', ')}`}
          >
            {res.categorias.map((c) =>
              c.percentualGrupo > 0 ? (
                <span key={c.categoria} style={{ width: `${c.percentualGrupo.toFixed(2)}%`, background: c.cor }} />
              ) : null
            )}
          </div>
          <div className="list">
            {res.categorias.map((c) => (
              <div key={c.categoria} className="row-item" style={{ padding: '8px 0' }}>
                <div className="row grow" style={{ gap: 10 }}>
                  <span className="dot" style={{ background: c.cor }} />
                  <span>{c.categoria}</span>
                </div>
                <strong className="num">{formatPct(c.percentualGrupo)}</strong>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="hrow">
          <div className="row" style={{ gap: 8 }}>
            <h2>Investimentos</h2>
            <TipButton tipKey="tipos" />
          </div>
          <button
            type="button"
            className="btn btn-sm"
            id="btn-gerenciar-cats-lib"
            onClick={() => navigate('config', 'aba=categorias&grupo=Liberdade%20financeira')}
          >
            Gerenciar categorias
          </button>
        </div>

        <div className="scroll-x">
          <div style={{ minWidth: 640 }}>
            <div className="inv-grid inv-head">
              <span>Categoria</span>
              <span>Tipo</span>
              <span className="col-right">Aportado</span>
              <span className="col-right" style={{ display: 'inline-flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6 }}>
                Valor hoje <TipButton tipKey="valor_hoje" />
              </span>
              <span className="col-right">Rendimento</span>
              <span />
            </div>
            {res.categorias.map((c) => {
              const isEdit = editCatValor === c.categoria;
              const rendCls = c.rendimentoValor >= 0 ? 'val-accent' : 'val-warn';
              const isBusy = busyKey === `inv:${c.categoria}`;
              return (
                <div key={c.categoria} className="inv-row-wrap">
                  <div className="inv-grid inv-row">
                    <span className="row" style={{ gap: 10, fontWeight: 600 }}>
                      <span className="dot" style={{ background: c.cor }} />
                      {c.categoria}
                    </span>
                    <span>
                      <span className="badge">{c.tipoLabel}</span>
                    </span>
                    <span className="col-right num">{formatBRLShort(c.totalAportado)}</span>
                    <span className="col-right num" style={{ fontWeight: 700 }}>
                      {formatBRLShort(c.valorHoje)}
                      {c.semSnapshot ? (
                        <div className="muted" style={{ fontSize: 11, fontWeight: 400 }}>Sem atualização</div>
                      ) : null}
                    </span>
                    <span className={`col-right num ${rendCls}`}>
                      {c.rendimentoValor >= 0 ? '+ ' : '− '}
                      {formatBRLShort(Math.abs(c.rendimentoValor))}
                      {c.totalAportado > 0 ? (
                        <div className="muted" style={{ fontSize: 11.5 }}>({formatPct(c.rendimentoPct)})</div>
                      ) : null}
                    </span>
                    <span className="col-right">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          if (isEdit) {
                            setEditCatValor(null);
                          } else {
                            setEditCatValor(c.categoria);
                            setCatValInput(formatBRLInput(c.valorHoje));
                            setCatDataInput(todayISO());
                          }
                        }}
                      >
                        {isEdit ? 'Fechar' : 'Atualizar'}
                      </button>
                    </span>
                  </div>
                  {isEdit ? (
                    <form
                      className="editor"
                      onSubmit={(e) => handleSaveInv(e, c.categoria)}
                      style={{ flexDirection: 'row', flexWrap: 'wrap' }}
                    >
                      <input
                        type="text"
                        inputMode="decimal"
                        value={catValInput}
                        onChange={(e) => setCatValInput(sanitizeMoneyInput(e.target.value))}
                        onBlur={() => setCatValInput((v) => formatMoneyBlur(v, { allowZero: true }))}
                        placeholder="Valor hoje (R$)"
                        style={{ flex: 1, minWidth: 140 }}
                        required
                      />
                      <input
                        type="date"
                        value={catDataInput}
                        onChange={(e) => setCatDataInput(e.target.value)}
                        style={{ maxWidth: 170 }}
                        required
                      />
                      <button
                        type="submit"
                        className={`btn btn-primary btn-sm${isBusy ? ' is-busy' : ''}`}
                        disabled={isBusy}
                      >
                        Salvar valor
                      </button>
                    </form>
                  ) : null}
                </div>
              );
            })}
            <div className="inv-grid inv-row" style={{ borderTop: '2px solid var(--line)', fontWeight: 700 }}>
              <span>Total</span>
              <span />
              <span className="col-right num">{formatBRLShort(res.totalAportado)}</span>
              <span className="col-right num">{formatBRLShort(res.totalInvestidoHoje)}</span>
              <span className={`col-right num ${res.rendimentoValor >= 0 ? 'val-accent' : 'val-warn'}`}>
                {res.rendimentoValor >= 0 ? '+ ' : '− '}
                {formatBRLShort(Math.abs(res.rendimentoValor))}
              </span>
              <span />
            </div>
          </div>
        </div>
      </section>

      <div className="split">
        <section className="panel">
          <div className="hrow">
            <div className="row" style={{ gap: 8 }}>
              <h2>Metas</h2>
              <TipButton tipKey="metas" />
            </div>
            <div className="row">
              <span className="muted num">{res.metas.length} ativa(s)</span>
              <button
                type="button"
                className="btn btn-sm"
                id="btn-toggle-nova-meta"
                onClick={() => setShowNovaMeta((v) => !v)}
              >
                {showNovaMeta ? 'Fechar' : '+ Nova meta'}
              </button>
            </div>
          </div>

          {showNovaMeta ? (
            <form id="form-lib-nova-meta" className="editor" onSubmit={handleCriarMeta}>
              <div className="field">
                <label className="field-label" htmlFor="lib-meta-nome">Nome da meta</label>
                <input
                  id="lib-meta-nome"
                  type="text"
                  placeholder="Ex.: Entrada do apartamento"
                  value={novaMetaNome}
                  onChange={(e) => setNovaMetaNome(e.target.value)}
                  required
                />
              </div>
              <div className="egrid">
                <div className="field">
                  <label className="field-label" htmlFor="lib-meta-alvo">Valor-alvo (R$)</label>
                  <input
                    id="lib-meta-alvo"
                    type="text"
                    inputMode="decimal"
                    placeholder="Ex.: 50000"
                    value={novaMetaAlvo}
                    onChange={(e) => setNovaMetaAlvo(sanitizeMoneyInput(e.target.value))}
                    onBlur={() => setNovaMetaAlvo((v) => formatMoneyBlur(v))}
                    required
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="lib-meta-cat">Ligada a</label>
                  <select
                    id="lib-meta-cat"
                    value={novaMetaCat}
                    onChange={(e) => setNovaMetaCat(e.target.value)}
                  >
                    <option value="*">Grupo todo</option>
                    {res.categorias.map((c) => (
                      <option key={c.categoria} value={c.categoria}>{c.categoria}</option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                type="submit"
                className={`btn btn-primary btn-sm${busyKey === 'nova-meta' ? ' is-busy' : ''}`}
                disabled={busyKey === 'nova-meta'}
              >
                Criar meta
              </button>
            </form>
          ) : null}

          <div className="list">
            {res.metas.length === 0 ? (
              <div className="empty-state">Nenhuma meta ativa.</div>
            ) : (
              res.metas.map((m) => {
                const catLabel =
                  m.categoria === '*' ? 'Grupo todo' : m.categoria ? `Categoria: ${m.categoria}` : 'Valor manual';
                const isConfirm = confirmDelMetaId === m.id;
                const isBusy = busyKey === `del-meta:${m.id}`;
                return (
                  <div
                    key={m.id}
                    className="row-item"
                    style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
                  >
                    <div className="row wrap" style={{ justifyContent: 'space-between' }}>
                      <div>
                        <div className="row-title">{m.nome}</div>
                        <div className="row-sub">{catLabel}</div>
                      </div>
                      <div className="row-right">
                        <span className="num">
                          <strong>{formatBRLShort(m.valorAtual)}</strong>{' '}
                          <span className="muted">/ {formatBRLShort(m.valor_alvo)}</span>
                        </span>
                        {m.obrigatoria ? (
                          <span className="lockb" title="Obrigatória">
                            <Icon name="lock" size={13} />
                          </span>
                        ) : isConfirm ? (
                          <>
                            <button
                              type="button"
                              className={`btn btn-sm btn-danger-solid${isBusy ? ' is-busy' : ''}`}
                              disabled={isBusy}
                              onClick={() => handleDeleteMeta(m.id)}
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setConfirmDelMetaId(null)}
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm btn-icon btn-ghost btn-danger"
                            aria-label={`Excluir meta ${m.nome}`}
                            onClick={() => setConfirmDelMetaId(m.id)}
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="bar-track" style={{ height: 8 }}>
                      <div className="bar-fill" style={{ width: `${m.percentual.toFixed(1)}%`, background: m.cor }} />
                    </div>
                    <div className="row-sub num">
                      {m.alcancada ? 'Meta alcançada!' : `${formatPct(m.percentual)} · faltam ${formatBRLShort(m.restante)}`}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="panel">
          <div className="hrow">
            <h2>Últimos aportes</h2>
            <span className="muted">{res.ultimosAportes.length} registro(s)</span>
          </div>
          {res.ultimosAportes.length === 0 ? (
            <div className="empty-state">Nenhum aporte registrado no grupo Liberdade financeira ainda.</div>
          ) : (
            <div className="list">
              {res.ultimosAportes.map((a) => {
                const forma =
                  a.forma_pagamento === 'cartao' && a.cartao_id
                    ? cartaoById.get(a.cartao_id)?.nome || 'Cartão'
                    : resolveMetodoPagamento(a.forma_pagamento, snap.config.metodos_pagamento).nome;
                return (
                  <div key={a.id} className="row-item">
                    <div className="row-main">
                      <div className="row-title">{a.categoria || a.descricao}</div>
                      <div className="row-sub num">
                        {formatDataBR(a.data)} · {forma}
                      </div>
                    </div>
                    <strong className="num row-amount val-accent">{formatBRL(a.valor)}</strong>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
