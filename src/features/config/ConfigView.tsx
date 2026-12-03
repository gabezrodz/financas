import { useEffect, useState, type FormEvent } from 'react';
import {
  CORES_CARTOES_SUGERIDAS,
  GRUPOS,
  SUGESTAO_TIPO_INVESTIMENTO,
  SUGESTOES_CATEGORIAS_INVESTIMENTO,
  TIPO_INVESTIMENTO_LABELS,
  getDefaultPorcentagens,
  validatePorcentagens,
  type Cartao,
  type Categoria,
  type GrupoNome,
  type PorcentagensMap,
  type TipoInvestimento,
} from '../../core/schema.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { ConfirmDeleteBox } from '../../shared/components/ConfirmDeleteBox.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { SnapshotErrorState } from '../../shared/components/SnapshotErrorState.tsx';
import { handleMutationError, useSnapshot } from '../../shared/hooks/useSnapshot.ts';
import { useApp } from '../../app/AppProvider.tsx';

export const PORCENTAGENS_HEADER_TOOLTIP =
  'Essas margens iniciais são as recomendadas pelos estudiosos de finanças pessoais, mas você deve ajustar cada percentual de acordo com a sua realidade.';

export const TIPO_INVESTIMENTO_TOOLTIP =
  'Aqui você dá o nome específico de onde aplica (ex.: CDB, Tesouro Direto, Ações, FIIs, Previdência) e escolhe o tipo de investimento (Renda fixa, Renda variável, Aposentadoria ou Outros) usado nos gráficos e na tela Liberdade financeira. Você pode alterar o nome ou o tipo depois clicando na tag.';

export function nomeConfirmacaoBate(digitado: unknown, esperado: unknown): boolean {
  const alvo = String(esperado || '').trim().toLowerCase();
  if (!alvo) return false;
  return String(digitado || '').trim().toLowerCase() === alvo;
}

export const GRUPO_TOOLTIPS: Readonly<Record<GrupoNome, string>> = Object.freeze({
  'Custo fixo':
    'Aqui você deve ajustar de acordo com a sua realidade. Idealmente, valores entre 30% e 35% são ótimos, entre 40% e 50% são OK, de 50% a 70% já são alerta e acima de 70% é crítico.',
  'Liberdade financeira':
    'Dentro de liberdade financeira, os valores recomendados para você investir são: entre 20% e 25% são considerados ótimos, de 10% até 15% são considerados OK, e abaixo de 10% já é um valor crítico, pois você precisa pensar também no seu futuro.',
  Metas:
    'Todo mundo tem que ter metas, porém aqui você só deve preencher se tiver margem sobrando. Se a sua margem está apertada, diminua ou zere. Os valores das metas nunca devem superar 15%. Como metas podemos enquadrar viagens, aquisição de bens materiais, valores em dinheiro a serem guardados, etc.',
  Conforto:
    'O seu conforto também nunca deve superar 15% da sua margem, porque senão você tem chances de furar muito o seu orçamento. Como conforto, você deve listar coisas que facilitem a sua vida: por exemplo, se o Uber não é obrigatório e você escolhe usar, ele é um conforto; trocar de tênis sem estar precisando ou trocar de móveis também entra aqui.',
  Lazer:
    'O lazer fica estipulado entre 10% e 20%. Para alcançar 20%, você tem que diminuir os valores de Metas e Conforto. Não é recomendado fazer isso, mas se você quiser ter um pouco mais de lazer dependendo do momento da sua vida, você pode mexer nesse ponto. Aqui entra tudo aquilo que for de fato lazer para você.',
  Conhecimento:
    'É recomendado que seja pelo menos 5% da sua receita. Essa margem também pode ser alterada se você mexer nas demais, mas procure manter sempre pelo menos 5% em conhecimento. Aqui valem cursos, livros, formações e qualquer outra coisa que agregue valor para você.',
});

type AbaConfig = 'cartoes' | 'porcentagens' | 'categorias' | 'entradas';
const VALID_ABAS = new Set<string>(['cartoes', 'porcentagens', 'categorias', 'entradas']);

function SwatchPicker({
  value,
  onChange,
  customId,
}: {
  value: string;
  onChange: (hex: string) => void;
  customId?: string;
}) {
  const cur = String(value || '#EC7000').toLowerCase();
  const isPreset = CORES_CARTOES_SUGERIDAS.some((c) => c.hex.toLowerCase() === cur);
  return (
    <div className="swatches" role="group" aria-label="Escolher cor do cartão">
      {CORES_CARTOES_SUGERIDAS.map((cor) => (
        <button
          key={cor.hex}
          type="button"
          className="swatch"
          style={{ background: cor.hex }}
          aria-pressed={cur === cor.hex.toLowerCase()}
          aria-label={cor.nome}
          title={cor.nome}
          onClick={() => onChange(cor.hex)}
        />
      ))}
      <label
        className="swatch custom"
        title="Escolher outra cor"
        aria-label="Escolher cor personalizada"
        style={!isPreset ? { boxShadow: '0 0 0 2px var(--surface),0 0 0 4px var(--ink)' } : undefined}
      >
        <span>+</span>
        <input
          type="color"
          id={customId}
          value={value || '#EC7000'}
          aria-label="Cor personalizada"
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
}

export function ConfigView() {
  const {
    data,
    localAdapter,
    params,
    navigate,
    showToast,
    setAuthBanner,
    pwaInstaller,
    handleInstallApp,
    handleExitTestMode,
    handleReconnect,
  } = useApp();
  const { snap, error, retry } = useSnapshot();

  const requestedAba = params.get('aba') || '';
  const [aba, setAba] = useState<AbaConfig>(() =>
    VALID_ABAS.has(requestedAba) ? (requestedAba as AbaConfig) : 'cartoes'
  );
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 900 : false
  );

  // Cartões state
  const [novaCor, setNovaCor] = useState<string>(CORES_CARTOES_SUGERIDAS[2].hex);
  const [novoCardNome, setNovoCardNome] = useState('');
  const [novoCardFecha, setNovoCardFecha] = useState('');
  const [editCardId, setEditCardId] = useState<string | null>(null);
  const [editCardNome, setEditCardNome] = useState('');
  const [editCardFecha, setEditCardFecha] = useState('');
  const [editCardCor, setEditCardCor] = useState('#EC7000');
  const [confirmDelCardId, setConfirmDelCardId] = useState<string | null>(null);

  // Porcentagens state (strings permitem digitar vazio sem pular foco)
  const [pcts, setPcts] = useState<PorcentagensMap | null>(null);
  const [pctRawInputs, setPctRawInputs] = useState<Partial<Record<GrupoNome, string>>>({});

  // Categorias state
  const [editCat, setEditCat] = useState<{ tipo: 'entrada' | 'saida'; grupo: string; categoria: string } | null>(null);
  const [editCatNome, setEditCatNome] = useState('');
  const [editCatTipoInv, setEditCatTipoInv] = useState<TipoInvestimento>('outros');
  const [confirmDelCat, setConfirmDelCat] = useState(false);

  const [addCatGrupo, setAddCatGrupo] = useState<GrupoNome | null>(null);
  const [newCatNome, setNewCatNome] = useState('');
  const [newCatTipoInv, setNewCatTipoInv] = useState<TipoInvestimento>('renda_fixa');
  const [newEntradaNome, setNewEntradaNome] = useState('');

  // Reserva & Marcos
  const [resMin, setResMin] = useState('');
  const [resIdeal, setResIdeal] = useState('');
  const [marcosText, setMarcosText] = useState('');
  const [configSyncedFor, setConfigSyncedFor] = useState<string | null>(null);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const ready = Boolean(snap && pcts);

  useEffect(() => {
    if (VALID_ABAS.has(requestedAba)) {
      setAba(requestedAba as AbaConfig);
    }
    if (!ready) return;
    if (requestedAba === 'categorias' || requestedAba === 'entradas') {
      const targetEl = document.getElementById(requestedAba === 'entradas' ? 'sec-entradas' : 'sec-categorias');
      targetEl?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }
  }, [requestedAba, ready]);

  // Inicializa estado local a partir do config carregado
  useEffect(() => {
    if (!snap) return;
    const sig = JSON.stringify([
      snap.config.porcentagens,
      snap.config.reserva_minimo,
      snap.config.reserva_ideal,
      snap.config.marcos_patrimonio,
    ]);
    if (configSyncedFor === sig) return;
    setPcts({ ...snap.config.porcentagens });
    setPctRawInputs({});
    setResMin(String(snap.config.reserva_minimo));
    setResIdeal(String(snap.config.reserva_ideal));
    setMarcosText((snap.config.marcos_patrimonio || []).join(', '));
    setConfigSyncedFor(sig);
  }, [snap, configSyncedFor]);

  if (error && !snap) return <SnapshotErrorState error={error} onRetry={retry} onReconnect={handleReconnect} />;
  if (!snap || !pcts) return <SkeletonView />;

  const cartoes = snap.Cartoes;
  const categorias = snap.Categorias;
  const pctCheck = validatePorcentagens(pcts);
  const defaultPcts = getDefaultPorcentagens();
  const isDefaultPcts = GRUPOS.every((g) => Number(pcts[g.nome]) === defaultPcts[g.nome]);
  const catEntrada = categorias.filter((c) => c.tipo === 'entrada');

  function isCatEditing(c: Categoria): boolean {
    return Boolean(
      editCat &&
        editCat.tipo === c.tipo &&
        editCat.grupo === c.grupo &&
        editCat.categoria === c.categoria
    );
  }

  function openEditCard(c: Cartao) {
    if (editCardId === c.id) {
      setEditCardId(null);
      setConfirmDelCardId(null);
      return;
    }
    setEditCardId(c.id);
    setEditCardNome(c.nome);
    setEditCardFecha(c.dia_fechamento === '' ? '' : String(c.dia_fechamento));
    setEditCardCor(c.cor || '#EC7000');
    setConfirmDelCardId(null);
  }

  function openEditCat(c: Categoria) {
    if (isCatEditing(c)) {
      setEditCat(null);
      setConfirmDelCat(false);
      return;
    }
    setEditCat({ tipo: c.tipo, grupo: c.grupo, categoria: c.categoria });
    setEditCatNome(c.categoria);
    setEditCatTipoInv((c.tipo_investimento || 'outros') as TipoInvestimento);
    setConfirmDelCat(false);
    setAddCatGrupo(null);
  }

  async function handleAddCard(e: FormEvent) {
    e.preventDefault();
    try {
      await data.saveCartao({
        nome: novoCardNome.trim(),
        cor: novaCor,
        dia_fechamento: novoCardFecha.trim() ? Number(novoCardFecha.trim()) : '',
        ativo: true,
      });
      setNovoCardNome('');
      setNovoCardFecha('');
      showToast('Cartão salvo!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  async function handleSaveCard(e: FormEvent, card: Cartao) {
    e.preventDefault();
    try {
      await data.saveCartao({
        ...card,
        nome: editCardNome.trim(),
        cor: editCardCor || card.cor,
        dia_fechamento: editCardFecha.trim() ? Number(editCardFecha.trim()) : '',
      });
      setEditCardId(null);
      setConfirmDelCardId(null);
      showToast('Cartão atualizado!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  async function handleToggleCard(card: Cartao) {
    try {
      await data.saveCartao({ ...card, ativo: !card.ativo });
      showToast(card.ativo ? 'Cartão desativado.' : 'Cartão reativado.');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  async function handleDeleteCard(card: Cartao) {
    try {
      await data.deleteCartao(card.id);
      setEditCardId(null);
      setConfirmDelCardId(null);
      showToast(`Cartão "${card.nome}" excluído.`);
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  function updatePct(grupo: GrupoNome, nextVal: number) {
    const clamped = Math.max(0, Math.min(100, nextVal));
    setPcts((prev) => (prev ? { ...prev, [grupo]: clamped } : prev));
    setPctRawInputs((prev) => {
      const copy = { ...prev };
      delete copy[grupo];
      return copy;
    });
  }

  async function handleSavePcts() {
    const check = validatePorcentagens(pcts!);
    if (!check.valido) {
      showToast(check.erro || 'A soma deve fechar em 100%.');
      return;
    }
    try {
      await data.saveConfig({ porcentagens: { ...pcts! } });
      showToast('Porcentagens atualizadas!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  async function handleAddCatSaida(e: FormEvent, grupo: GrupoNome) {
    e.preventDefault();
    const isLib = grupo === 'Liberdade financeira';
    try {
      await data.saveCategoria({
        tipo: 'saida',
        grupo,
        categoria: newCatNome.trim(),
        tipo_investimento: isLib ? newCatTipoInv : '',
        ativa: true,
      });
      setAddCatGrupo(null);
      setNewCatNome('');
      showToast('Categoria criada!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  async function handleSaveCat(e: FormEvent, alvo: Categoria) {
    e.preventDefault();
    const oldKey = { tipo: alvo.tipo, grupo: alvo.grupo, categoria: alvo.categoria };
    const isLib = alvo.tipo === 'saida' && alvo.grupo === 'Liberdade financeira';
    try {
      await data.saveCategoria(
        {
          ...alvo,
          categoria: editCatNome.trim(),
          ...(isLib ? { tipo_investimento: editCatTipoInv } : {}),
        },
        oldKey
      );
      setEditCat(null);
      setConfirmDelCat(false);
      showToast(isLib ? 'Categoria atualizada!' : 'Nome atualizado!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  async function handleToggleCat(alvo: Categoria) {
    const key = { tipo: alvo.tipo, grupo: alvo.grupo, categoria: alvo.categoria };
    try {
      await data.saveCategoria({ ...alvo, ativa: !alvo.ativa }, key);
      setEditCat(null);
      showToast(alvo.ativa ? 'Item desativado.' : 'Item reativado.');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  async function handleDeleteCat(alvo: Categoria) {
    try {
      await data.deleteCategoria({ tipo: alvo.tipo, grupo: alvo.grupo, categoria: alvo.categoria });
      setEditCat(null);
      setConfirmDelCat(false);
      showToast(`"${alvo.categoria}" excluída.`);
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  async function handleMoveEntrada(idx: number, dir: -1 | 1) {
    const entradas = categorias.filter((c) => c.tipo === 'entrada');
    const saidas = categorias.filter((c) => c.tipo !== 'entrada');
    const alvoIdx = idx + dir;
    if (alvoIdx < 0 || alvoIdx >= entradas.length) return;
    const copy = entradas.slice();
    [copy[idx], copy[alvoIdx]] = [copy[alvoIdx], copy[idx]];
    try {
      await data.saveCategoriasAll([...copy, ...saidas]);
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  async function handleAddCatEntrada(e: FormEvent) {
    e.preventDefault();
    try {
      await data.saveCategoria({ tipo: 'entrada', grupo: '', categoria: newEntradaNome.trim(), ativa: true });
      setNewEntradaNome('');
      showToast('Subcategoria criada!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  async function handleSaveReserva(e: FormEvent) {
    e.preventDefault();
    try {
      await data.saveConfig({
        reserva_minimo: Number(resMin),
        reserva_ideal: Number(resIdeal),
      });
      showToast('Faixa da reserva atualizada!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  async function handleSaveMarcos(e: FormEvent) {
    e.preventDefault();
    const lista = marcosText
      .split(/[,\s;]+/)
      .map((s) => Number(s.replace(/\./g, '').trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => a - b);
    if (lista.length === 0) {
      showToast('Informe ao menos um valor numérico válido para os marcos.');
      return;
    }
    try {
      await data.saveConfig({ marcos_patrimonio: [...new Set(lista)] });
      showToast('Marcos de patrimônio salvos!');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  async function handleExportJson() {
    try {
      const all = await data.getAllSnapshot();
      const blob = new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `financas-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  function renderCatEditor(c: Categoria) {
    const isLib = c.tipo === 'saida' && c.grupo === 'Liberdade financeira';
    return (
      <form className="editor" onSubmit={(e) => handleSaveCat(e, c)}>
        <div className="row wrap">
          <input
            type="text"
            value={editCatNome}
            onChange={(e) => setEditCatNome(e.target.value)}
            required
            style={{ flex: '1 1 160px' }}
          />
          {isLib ? (
            <select
              aria-label="Tipo de investimento"
              value={editCatTipoInv}
              onChange={(e) => setEditCatTipoInv(e.target.value as TipoInvestimento)}
              style={{ width: 'auto', minWidth: 155 }}
            >
              <option value="renda_fixa">Renda fixa</option>
              <option value="renda_variavel">Renda variável</option>
              <option value="aposentadoria">Aposentadoria</option>
              <option value="outros">Outros</option>
            </select>
          ) : null}
          <button type="submit" className="btn btn-primary btn-sm">
            {isLib ? 'Salvar' : 'Renomear'}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void handleToggleCat(c)}>
            {c.ativa ? 'Desativar' : 'Reativar'}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => setConfirmDelCat(true)}
          >
            <Icon name="trash" size={14} />
            Excluir
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => {
              setEditCat(null);
              setConfirmDelCat(false);
            }}
          >
            Fechar
          </button>
        </div>
        {isLib ? (
          <p className="note">
            Você pode mudar o nome ou reclassificar o tipo de investimento (Renda fixa, Renda variável, Aposentadoria ou Outros) sempre que precisar.
          </p>
        ) : null}
        {confirmDelCat ? (
          <ConfirmDeleteBox
            title={`Excluir "${c.categoria}"?`}
            description="Ela sai da lista, mas lançamentos antigos continuam no histórico."
            expectedText={c.categoria}
            onConfirm={() => handleDeleteCat(c)}
            onCancel={() => setConfirmDelCat(false)}
          />
        ) : null}
      </form>
    );
  }

  const secCartoes = (
    <section className="panel">
      <div className="hrow">
        <h2>Cartões</h2>
        <span className="note">{cartoes.filter((c) => c.ativo).length} ativos</span>
      </div>
      <div className="list">
        {cartoes.length === 0 ? (
          <div className="empty-state">Nenhum cartão cadastrado ainda.</div>
        ) : (
          cartoes.map((c) => {
            const isEdit = editCardId === c.id;
            return (
              <div
                key={c.id}
                className="row-item"
                style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
              >
                <div className="row" style={{ justifyContent: 'space-between', gap: 10 }}>
                  <div className="row grow" style={{ gap: 12 }}>
                    <span className="cardmini" style={{ background: c.cor }} aria-hidden="true" />
                    <div className="col" style={{ gap: 1, minWidth: 0 }}>
                      <div className="row-title">
                        {c.nome} {!c.ativo ? <span className="badge">Desativado</span> : null}
                      </div>
                      <div className="row-sub">
                        {c.dia_fechamento ? `Fecha dia ${c.dia_fechamento}` : 'Sem dia de fechamento'}
                      </div>
                    </div>
                  </div>
                  <div className="row">
                    <button type="button" className="btn btn-sm" onClick={() => openEditCard(c)}>
                      {isEdit ? 'Fechar' : 'Editar'}
                    </button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => void handleToggleCard(c)}>
                      {c.ativo ? 'Desativar' : 'Reativar'}
                    </button>
                  </div>
                </div>
                {isEdit ? (
                  <form className="editor" onSubmit={(e) => handleSaveCard(e, c)}>
                    <div className="egrid">
                      <div className="field">
                        <label className="field-label">Nome</label>
                        <input
                          type="text"
                          value={editCardNome}
                          onChange={(e) => setEditCardNome(e.target.value)}
                          placeholder="Nome"
                          required
                        />
                      </div>
                      <div className="field">
                        <label className="field-label">Dia de fechamento</label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={31}
                          value={editCardFecha}
                          onChange={(e) => setEditCardFecha(e.target.value)}
                          placeholder="Opcional"
                        />
                      </div>
                    </div>
                    <div className="row wrap" style={{ gap: 12 }}>
                      <span className="cardmini" style={{ background: editCardCor }} />
                      <SwatchPicker value={editCardCor} onChange={setEditCardCor} customId="edit-card-cor-custom" />
                    </div>
                    <div className="row wrap">
                      <button type="submit" className="btn btn-primary btn-sm">Salvar cartão</button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => setConfirmDelCardId(c.id)}
                      >
                        <Icon name="trash" size={14} />
                        Excluir
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => openEditCard(c)}>
                        Cancelar
                      </button>
                    </div>
                    {confirmDelCardId === c.id ? (
                      <ConfirmDeleteBox
                        title={`Excluir cartão "${c.nome}"?`}
                        description="Ele sai da lista de cartões, mas lançamentos antigos continuam no histórico."
                        expectedText={c.nome}
                        onConfirm={() => handleDeleteCard(c)}
                        onCancel={() => setConfirmDelCardId(null)}
                      />
                    ) : null}
                  </form>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <form
        id="form-novo-cartao"
        onSubmit={handleAddCard}
        style={{ display: 'flex', flexDirection: 'column', gap: 12, borderTop: '1px solid var(--line)', paddingTop: 14 }}
      >
        <strong className="small mut">Adicionar cartão</strong>
        <div className="egrid">
          <div className="field">
            <label className="field-label" htmlFor="card-nome">Nome do cartão</label>
            <input
              id="card-nome"
              type="text"
              placeholder="Ex.: Inter, Itaú, Nubank"
              value={novoCardNome}
              onChange={(e) => setNovoCardNome(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="card-fecha">Dia de fechamento (opcional)</label>
            <input
              id="card-fecha"
              type="number"
              inputMode="numeric"
              min={1}
              max={31}
              placeholder="Ex.: 25"
              value={novoCardFecha}
              onChange={(e) => setNovoCardFecha(e.target.value)}
            />
          </div>
        </div>
        <div className="row wrap" style={{ gap: 12 }}>
          <span className="cardmini" id="new-card-prev" style={{ background: novaCor }} aria-hidden="true" />
          <SwatchPicker value={novaCor} onChange={setNovaCor} customId="card-cor-custom" />
        </div>
        <div>
          <button type="submit" className="btn btn-primary">Adicionar cartão</button>
        </div>
      </form>
    </section>
  );

  const pctDenom = Math.max(100, pctCheck.soma || 100);
  const secPorcentagens = (
    <section className="panel">
      <div className="hrow">
        <div className="row" style={{ gap: 8 }}>
          <h2>Porcentagem da renda por grupo</h2>
          <button
            type="button"
            className="info-hint"
            aria-label="Sobre as porcentagens-alvo"
            data-tooltip={PORCENTAGENS_HEADER_TOOLTIP}
          >
            ?
          </button>
        </div>
        <span id="pct-total-badge" className={`badge ${pctCheck.valido ? 'badge-ok' : 'badge-warn'} num`}>
          Total: {pctCheck.soma}%
        </span>
      </div>

      <div className="list">
        {GRUPOS.map((g) => {
          const displayed = pctRawInputs[g.nome] !== undefined ? pctRawInputs[g.nome]! : String(pcts[g.nome]);
          return (
            <div key={g.nome} className="row-item" style={{ padding: '10px 0' }}>
              <div className="row grow" style={{ gap: 8 }}>
                <span className="dot" style={{ background: g.cor }} />
                <span style={{ fontWeight: 500 }}>{g.nome}</span>
                <button
                  type="button"
                  className="info-hint"
                  aria-label={`Orientação para ${g.nome}`}
                  data-tooltip={GRUPO_TOOLTIPS[g.nome]}
                >
                  ?
                </button>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-icon"
                  aria-label={`Diminuir ${g.nome}`}
                  onClick={() => updatePct(g.nome, (Number(pcts[g.nome]) || 0) - 1)}
                >
                  −
                </button>
                <span className="pct-input-wrap" title="Clique para digitar a porcentagem">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100}
                    step={1}
                    className="pct-input num"
                    aria-label={`Porcentagem de ${g.nome}`}
                    value={displayed}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      if (raw === '') {
                        setPctRawInputs((prev) => ({ ...prev, [g.nome]: '' }));
                        setPcts((prev) => (prev ? { ...prev, [g.nome]: 0 } : prev));
                        return;
                      }
                      const parsed = parseInt(raw, 10);
                      if (!Number.isFinite(parsed)) return;
                      const clamped = Math.max(0, Math.min(100, parsed));
                      setPctRawInputs((prev) => ({ ...prev, [g.nome]: String(clamped) }));
                      setPcts((prev) => (prev ? { ...prev, [g.nome]: clamped } : prev));
                    }}
                    onBlur={() => {
                      setPctRawInputs((prev) => {
                        const copy = { ...prev };
                        delete copy[g.nome];
                        return copy;
                      });
                    }}
                  />
                  <span className="pct-suffix" aria-hidden="true">%</span>
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-icon"
                  aria-label={`Aumentar ${g.nome}`}
                  onClick={() => updatePct(g.nome, (Number(pcts[g.nome]) || 0) + 1)}
                >
                  +
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div id="pct-stack" className="stack" role="img" aria-label={`Distribuição das porcentagens: soma ${pctCheck.soma}%`}>
        {GRUPOS.map((g) => {
          const val = Math.max(0, Number(pcts[g.nome]) || 0);
          return val > 0 ? (
            <span key={g.nome} style={{ width: `${((val / pctDenom) * 100).toFixed(2)}%`, background: g.cor }} />
          ) : null;
        })}
      </div>

      <div id="pct-feedback">
        {pctCheck.valido ? (
          <p className="note">Tudo certo: a soma fecha em 100% da renda. Os alvos do dashboard usam esses valores.</p>
        ) : (
          <div className="alert late" role="alert">
            <span className="ai"><Icon name="alert" size={18} /></span>
            <span className="at">
              <strong>
                {pctCheck.soma > 100
                  ? `Atenção: a soma passou de 100% (${pctCheck.soma}%)`
                  : `Atenção: a soma está abaixo de 100% (${pctCheck.soma}%)`}
              </strong>
              <br />
              <span className="small">{pctCheck.erro}</span>
            </span>
          </div>
        )}
      </div>

      <div className="row wrap" style={{ justifyContent: 'space-between' }}>
        <button
          type="button"
          id="btn-reset-pct"
          className="btn btn-sm"
          hidden={isDefaultPcts}
          onClick={() => {
            setPcts(getDefaultPorcentagens());
            setPctRawInputs({});
            showToast('Porcentagens restauradas para o padrão (30/25/15/15/10/5%). Clique em Salvar para confirmar.');
          }}
        >
          <Icon name="reset" size={14} />
          Restaurar padrão
        </button>
        <button
          type="button"
          id="btn-salvar-pct"
          className="btn btn-primary"
          disabled={!pctCheck.valido}
          onClick={() => void handleSavePcts()}
        >
          Salvar porcentagens
        </button>
      </div>
    </section>
  );

  const secCategorias = (
    <section className="panel" id="sec-categorias">
      <div>
        <h2>Categorias de saída</h2>
        <p className="note">Clique em qualquer categoria para renomear, desativar ou excluir. O histórico antigo nunca é perdido.</p>
      </div>

      <div className="grows">
        {GRUPOS.map((g) => {
          const lista = categorias.filter((c) => c.tipo === 'saida' && c.grupo === g.nome);
          const editandoAqui = lista.find((c) => isCatEditing(c));
          const addingHere = addCatGrupo === g.nome;
          const isLib = g.nome === 'Liberdade financeira';

          return (
            <div key={g.nome}>
              <div className="col" style={{ gap: 2 }}>
                <div className="gname">
                  <span className="dot" style={{ background: g.cor }} />
                  <span>{g.nome}</span>
                  {isLib ? (
                    <button
                      type="button"
                      className="info-hint"
                      aria-label="Sobre tipos de investimento"
                      data-tooltip={TIPO_INVESTIMENTO_TOOLTIP}
                    >
                      ?
                    </button>
                  ) : null}
                </div>
                {isLib ? (
                  <span className="note">Aparecem na tela Liberdade financeira. Clique numa tag para editar nome ou tipo.</span>
                ) : null}
              </div>

              <div className="col" style={{ gap: 8, minWidth: 0 }}>
                <div className="chips">
                  {lista.map((c) => {
                    if (c.obrigatoria) {
                      return (
                        <span key={c.categoria} className="tag" title="Categoria obrigatória do sistema">
                          {c.categoria} <Icon name="lock" size={12} />
                        </span>
                      );
                    }
                    const tipoLbl = c.tipo_investimento
                      ? TIPO_INVESTIMENTO_LABELS[c.tipo_investimento as TipoInvestimento] || c.tipo_investimento
                      : '';
                    const showTipo = tipoLbl && tipoLbl.toLowerCase() !== c.categoria.trim().toLowerCase();
                    return (
                      <button
                        key={c.categoria}
                        type="button"
                        className={`tag${c.ativa ? '' : ' off'}`}
                        aria-expanded={isCatEditing(c)}
                        onClick={() => openEditCat(c)}
                      >
                        {c.categoria}{' '}
                        {showTipo ? <span className="small mut">· {tipoLbl}</span> : null}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className="tag add"
                    onClick={() => {
                      setAddCatGrupo(addingHere ? null : g.nome);
                      setNewCatNome('');
                      setNewCatTipoInv('renda_fixa');
                      setEditCat(null);
                    }}
                  >
                    + Adicionar
                  </button>
                </div>

                {editandoAqui ? renderCatEditor(editandoAqui) : null}

                {addingHere ? (
                  <form className="editor" onSubmit={(e) => handleAddCatSaida(e, g.nome)}>
                    {isLib ? (
                      <>
                        <div className="row" style={{ gap: 6 }}>
                          <span className="small mut">
                            Escolha onde você aplica (o tipo é preenchido automaticamente, e pode ser editado depois):
                          </span>
                          <button
                            type="button"
                            className="info-hint"
                            aria-label="Explicação sobre categoria e tipo de investimento"
                            data-tooltip={TIPO_INVESTIMENTO_TOOLTIP}
                          >
                            ?
                          </button>
                        </div>
                        <div className="chips">
                          {SUGESTOES_CATEGORIAS_INVESTIMENTO.map((sug) => (
                            <button
                              key={sug}
                              type="button"
                              className="chip"
                              onClick={() => {
                                setNewCatNome(sug);
                                const inferred = SUGESTAO_TIPO_INVESTIMENTO[sug];
                                if (inferred) setNewCatTipoInv(inferred);
                              }}
                            >
                              + {sug}
                            </button>
                          ))}
                        </div>
                      </>
                    ) : null}
                    <div className="row wrap">
                      <input
                        id="input-cat-saida"
                        type="text"
                        placeholder={isLib ? 'Ex.: CDB Nubank, Tesouro IPCA, ETFs...' : `Nova categoria em ${g.nome}`}
                        value={newCatNome}
                        onChange={(e) => setNewCatNome(e.target.value)}
                        required
                        style={{ flex: '1 1 160px' }}
                      />
                      {isLib ? (
                        <select
                          id="select-tipo-inv"
                          aria-label="Tipo de investimento"
                          value={newCatTipoInv}
                          onChange={(e) => setNewCatTipoInv(e.target.value as TipoInvestimento)}
                          style={{ width: 'auto', minWidth: 155 }}
                        >
                          <option value="renda_fixa">Renda fixa</option>
                          <option value="renda_variavel">Renda variável</option>
                          <option value="aposentadoria">Aposentadoria</option>
                          <option value="outros">Outros</option>
                        </select>
                      ) : null}
                      <button type="submit" className="btn btn-primary btn-sm">Criar</button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAddCatGrupo(null)}>
                        Cancelar
                      </button>
                    </div>
                  </form>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      <form
        id="form-faixa-reserva"
        onSubmit={handleSaveReserva}
        style={{ paddingTop: 14, borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8 }}
      >
        <div className="field-label">Faixa da Reserva de emergência (R$)</div>
        <div className="egrid">
          <div className="field">
            <label className="field-label" htmlFor="input-res-min">Mínimo (R$)</label>
            <input
              id="input-res-min"
              type="number"
              inputMode="numeric"
              min={1}
              step="any"
              value={resMin}
              onChange={(e) => setResMin(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="input-res-ideal">Ideal (R$)</label>
            <input
              id="input-res-ideal"
              type="number"
              inputMode="numeric"
              min={1}
              step="any"
              value={resIdeal}
              onChange={(e) => setResIdeal(e.target.value)}
              required
            />
          </div>
          <div>
            <button type="submit" className="btn btn-sm">Salvar faixa da reserva</button>
          </div>
        </div>
      </form>
    </section>
  );

  const entEditando = catEntrada.find((c) => isCatEditing(c));
  const secEntradas = (
    <section className="panel" id="sec-entradas">
      <div className="hrow">
        <div>
          <h2>Subcategorias de entrada</h2>
          <p className="note">Clique numa tag para renomear, desativar ou excluir, ou use as setas para reordenar.</p>
        </div>
      </div>
      <div className="list">
        {catEntrada.map((c, idx) => (
          <div key={c.categoria} className="row-item" style={{ padding: '8px 0' }}>
            <button
              type="button"
              className={`tag${c.ativa ? '' : ' off'}`}
              aria-expanded={isCatEditing(c)}
              onClick={() => openEditCat(c)}
            >
              {c.categoria} <Icon name="edit" size={12} />
            </button>
            <div className="row">
              <button
                type="button"
                className="btn btn-sm btn-icon btn-ghost"
                disabled={idx === 0}
                aria-label="Mover para cima"
                onClick={() => void handleMoveEntrada(idx, -1)}
              >
                <Icon name="up" size={14} />
              </button>
              <button
                type="button"
                className="btn btn-sm btn-icon btn-ghost"
                disabled={idx === catEntrada.length - 1}
                aria-label="Mover para baixo"
                onClick={() => void handleMoveEntrada(idx, 1)}
              >
                <Icon name="down" size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>
      {entEditando ? renderCatEditor(entEditando) : null}
      <form id="form-nova-cat-entrada" className="row wrap" onSubmit={handleAddCatEntrada}>
        <input
          id="input-cat-entrada"
          type="text"
          placeholder="Ex.: Pensão, Auxílio, Freelance"
          value={newEntradaNome}
          onChange={(e) => setNewEntradaNome(e.target.value)}
          required
          style={{ flex: '1 1 180px' }}
        />
        <button type="submit" className="btn btn-primary btn-sm">Criar</button>
      </form>
    </section>
  );

  const secDados = (
    <section className="panel">
      <div className="hrow">
        <h2>Conexão, marcos e aplicativo</h2>
        <span className="badge">{data.getMode() === 'sheets' ? 'Google Planilhas' : 'Modo de teste'}</span>
      </div>
      <p className="note">
        {data.getMode() === 'sheets'
          ? `Planilha privada conectada (ID: ${data.getSpreadsheetId() || 'carregando...'}).`
          : 'Os dados de exemplo estão salvos apenas neste aparelho. Ao conectar sua conta Google, os dados de teste são descartados e sua planilha privada é aberta.'}
      </p>
      <div className="chips">
        {pwaInstaller && !pwaInstaller.isStandalone() ? (
          <button type="button" className="btn btn-primary btn-sm" id="btn-install-app" onClick={() => void handleInstallApp()}>
            <Icon name="download" size={15} />
            Instalar app
          </button>
        ) : null}
        {data.getMode() === 'local' ? (
          <button
            type="button"
            className="btn btn-sm"
            id="btn-reset-demo"
            onClick={async () => {
              localAdapter.resetDemo();
              await data.refresh();
              setConfigSyncedFor(null);
              showToast('Dados de exemplo restaurados.');
            }}
          >
            <Icon name="reset" size={15} />
            Restaurar exemplo
          </button>
        ) : null}
        {data.getMode() === 'local' ? (
          <button type="button" className="btn btn-sm btn-danger" id="btn-exit-test" onClick={handleExitTestMode}>
            <Icon name="logout" size={15} />
            Sair do modo de teste
          </button>
        ) : null}
        <button type="button" className="btn btn-sm" id="btn-export-json" onClick={() => void handleExportJson()}>
          <Icon name="download" size={15} />
          Exportar backup JSON
        </button>
        <button type="button" className="btn btn-sm btn-ghost" id="btn-open-ajuda" onClick={() => navigate('ajuda')}>
          <Icon name="info" size={15} />
          Ajuda e primeiros passos
        </button>
      </div>
      <form
        id="form-marcos-patrimonio"
        onSubmit={handleSaveMarcos}
        style={{ paddingTop: 14, borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8 }}
      >
        <label className="field-label" htmlFor="input-marcos-pat">
          Marcos automáticos de patrimônio (valores separados por vírgula)
        </label>
        <div className="row wrap">
          <input
            id="input-marcos-pat"
            type="text"
            value={marcosText}
            onChange={(e) => setMarcosText(e.target.value)}
            placeholder="1000, 10000, 15000, 20000..."
            style={{ flex: '1 1 220px' }}
          />
          <button type="submit" className="btn btn-sm">Salvar marcos</button>
        </div>
      </form>
    </section>
  );

  const tabs: ReadonlyArray<[AbaConfig, string]> = [
    ['cartoes', 'Cartões'],
    ['porcentagens', 'Metas %'],
    ['categorias', 'Saídas'],
    ['entradas', 'Entradas'],
  ];

  if (isMobile) {
    return (
      <>
        <div className="seg full" role="tablist">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              className={`seg-btn${aba === id ? ' active' : ''}`}
              aria-selected={aba === id}
              onClick={() => setAba(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {aba === 'cartoes' ? secCartoes : null}
        {aba === 'porcentagens' ? secPorcentagens : null}
        {aba === 'categorias' ? secCategorias : null}
        {aba === 'entradas' ? secEntradas : null}
        {secDados}
      </>
    );
  }

  return (
    <>
      <div className="split">
        {secCartoes}
        {secPorcentagens}
      </div>
      {secCategorias}
      <div className="split">
        {secEntradas}
        {secDados}
      </div>
    </>
  );
}
