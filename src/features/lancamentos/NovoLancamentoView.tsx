import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  GRUPOS,
  resolveMetodoPagamento,
  type FormaPagamento,
  type GrupoNome,
  type ModalidadeRecorrente,
  type StatusLancamento,
  type TipoLancamento,
} from '../../core/schema.ts';
import { parseValorBRL } from './lancamentos-domain.ts';
import { calcularResumoMes } from '../dashboard/dashboard-domain.ts';
import { simularImpactoTetos } from '../orcamento/orcamento-domain.ts';
import { notificarAlertasTeto } from '../orcamento/orcamento-alerts.ts';
import { ajustarDataParaMes, descreverPeriodoParcelas } from '../recorrentes/recorrentes-domain.ts';
import {
  currentMesISO,
  formatBRL,
  formatBRLInput,
  formatDataCompletaBR,
  formatMesLabel,
  todayISO,
} from '../../shared/format.ts';
import {
  formatMoneyBlur,
  sanitizeIntInput,
  sanitizeMoneyInput,
  validateDateField,
  validateIntRangeField,
  validateMoneyField,
} from '../../shared/validation.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { SaveSuccessPopup } from '../../shared/components/SaveSuccessPopup.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { SnapshotErrorState } from '../../shared/components/SnapshotErrorState.tsx';
import { handleMutationError, useSnapshot } from '../../shared/hooks/useSnapshot.ts';
import { usePresence } from '../../shared/hooks/usePresence.ts';
import { useApp } from '../../app/AppProvider.tsx';
import { NovoLancamentoPreview } from './NovoLancamentoPreview.tsx';
import { ValorSomador, calcularTotalSomador } from './ValorSomador.tsx';

interface NovoFormState {
  id: string;
  tipo: TipoLancamento;
  status: StatusLancamento;
  valor: string;
  data: string;
  descricao: string;
  forma_pagamento: FormaPagamento;
  cartao_id: string;
  grupo: GrupoNome;
  categoria: string;
  conta_id: string;
  recorrencia_id: string;
  parcela: string;
  repetir: boolean;
  modalidade: ModalidadeRecorrente;
  total_parcelas: string;
  primeira_parcela: boolean;
  parcela_inicial: string;
  valor_variavel: boolean;
  createdRecId: string;
}

interface PopupData {
  titulo: string;
  descricao: string;
  valor: number;
  tipo: TipoLancamento;
  dataISO: string;
  detalhe: string[];
  secondaryLabel: string;
  secondaryRoute: string;
}

export function NovoLancamentoView() {
  const { data, mes, params, navigate, showToast, setAuthBanner, handleReconnect } = useApp();
  const { snap, error, retry } = useSnapshot();
  const valorInputRef = useRef<HTMLInputElement | null>(null);
  const dataInputRef = useRef<HTMLInputElement | null>(null);
  const parcelasInputRef = useRef<HTMLInputElement | null>(null);

  const editId = params.get('edit');
  const editRecId = params.get('editRec');
  const paramTipo = params.get('tipo');
  const paramStatus = params.get('status');
  const paramMes = params.get('mes');
  const paramGrupo = params.get('grupo');
  const paramRepetir = params.get('repetir');
  const paramModalidade = params.get('modalidade');

  const [form, setForm] = useState<NovoFormState | null>(null);
  const [initKey, setInitKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [popup, setPopup] = useState<PopupData | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState<{ valor?: boolean; data?: boolean; parcelas?: boolean }>({});
  const [autoAdjustedDateNote, setAutoAdjustedDateNote] = useState<string | null>(null);
  const [somarModo, setSomarModo] = useState(false);
  const [somarParcelas, setSomarParcelas] = useState<number[]>([]);
  const [somarInput, setSomarInput] = useState('');
  const repetirPresence = usePresence(Boolean(form?.repetir), 220);
  const parcelaAtualPresence = usePresence(
    Boolean(form?.repetir && form?.modalidade === 'temporaria' && !form?.primeira_parcela),
    200
  );

  const editItem = useMemo(
    () => (snap && editId ? snap.Lancamentos.find((l) => l.id === editId) || null : null),
    [editId, snap]
  );

  const editRec = useMemo(
    () => (snap && editRecId ? snap.Recorrentes.find((r) => r.id === editRecId) || null : null),
    [editRecId, snap]
  );

  const metodosDisponiveis = useMemo(
    () => (snap ? snap.config.metodos_pagamento.filter((m) => m.ativo) : []),
    [snap]
  );
  const metodoPadraoId = metodosDisponiveis[0]?.id || 'pix_dinheiro';

  const cartoesDisponiveis = useMemo(() => {
    if (!snap) return [];
    const ativos = snap.Cartoes.filter((c) => c.ativo !== false);
    const refCardId = editItem?.cartao_id || editRec?.cartao_id;
    if (refCardId && !ativos.some((c) => c.id === refCardId)) {
      const inativo = snap.Cartoes.find((c) => c.id === refCardId);
      if (inativo) return [...ativos, inativo];
    }
    return ativos;
  }, [editItem, editRec, snap]);

  useEffect(() => {
    if (!snap) return;
    const key = `${editId || ''}|${editRecId || ''}|${paramTipo || ''}|${paramStatus || ''}|${paramMes || ''}|${paramGrupo || ''}|${paramRepetir || ''}|${paramModalidade || ''}`;
    if (initKey === key) return;

    if (editRec) {
      setForm({
        id: editRec.id,
        tipo: editRec.tipo,
        status: 'previsto',
        valor: formatBRLInput(editRec.valor_estimado),
        data: editRec.data_inicio,
        descricao: editRec.descricao,
        forma_pagamento: (editRec.forma_pagamento || 'pix_dinheiro') as FormaPagamento,
        cartao_id: editRec.cartao_id || cartoesDisponiveis[0]?.id || '',
        grupo: (editRec.grupo || GRUPOS[0].nome) as GrupoNome,
        categoria: editRec.categoria || '',
        conta_id: '',
        recorrencia_id: editRec.id,
        parcela: '',
        repetir: true,
        modalidade: editRec.modalidade,
        total_parcelas: String(editRec.total_parcelas || 10),
        primeira_parcela: (editRec.parcela_inicial || 1) <= 1,
        parcela_inicial: String(Math.max(2, editRec.parcela_inicial || 2)),
        valor_variavel: Boolean(editRec.valor_variavel),
        createdRecId: editRec.id,
      });
    } else if (editItem) {
      setForm({
        id: editItem.id,
        tipo: editItem.tipo,
        status: editItem.status === 'dispensado' ? 'previsto' : editItem.status,
        valor: formatBRLInput(editItem.valor),
        data: editItem.data,
        descricao: editItem.descricao,
        forma_pagamento: (editItem.forma_pagamento || 'pix_dinheiro') as FormaPagamento,
        cartao_id: editItem.cartao_id || cartoesDisponiveis[0]?.id || '',
        grupo: (editItem.grupo || GRUPOS[0].nome) as GrupoNome,
        categoria: editItem.categoria || '',
        conta_id: editItem.conta_id || '',
        recorrencia_id: editItem.recorrencia_id || '',
        parcela: editItem.parcela || '',
        repetir: false,
        modalidade: 'temporaria',
        total_parcelas: '10',
        primeira_parcela: true,
        parcela_inicial: '2',
        valor_variavel: false,
        createdRecId: '',
      });
    } else {
      const validGrupo = GRUPOS.some((g) => g.nome === paramGrupo)
        ? (paramGrupo as GrupoNome)
        : GRUPOS[0].nome;
      setForm({
        id: '',
        tipo: paramTipo === 'entrada' ? 'entrada' : 'saida',
        status: paramStatus === 'previsto' ? 'previsto' : 'realizado',
        valor: '',
        data: paramMes ? `${paramMes}-05` : todayISO(),
        descricao: '',
        forma_pagamento: cartoesDisponiveis.length > 0 ? 'cartao' : metodoPadraoId,
        cartao_id: cartoesDisponiveis[0]?.id || '',
        grupo: validGrupo,
        categoria: '',
        conta_id: '',
        recorrencia_id: '',
        parcela: '',
        repetir: paramRepetir === '1' || paramRepetir === 'true',
        modalidade: paramModalidade === 'permanente' ? 'permanente' : 'temporaria',
        total_parcelas: '10',
        primeira_parcela: true,
        parcela_inicial: '2',
        valor_variavel: false,
        createdRecId: '',
      });
    }
    setInitKey(key);
    setSubmitted(false);
    setTouched({});
    setAutoAdjustedDateNote(null);
    setSomarModo(false);
    setSomarParcelas([]);
    setSomarInput('');
  }, [cartoesDisponiveis, editId, editItem, editRec, editRecId, initKey, paramGrupo, paramMes, paramModalidade, paramRepetir, paramStatus, paramTipo, snap]);

  const resumoMes = useMemo(() => {
    if (!snap) return null;
    return calcularResumoMes(mes, {
      lancamentos: snap.Lancamentos,
      recorrentes: snap.Recorrentes,
      cartoes: snap.Cartoes,
      porcentagens: snap.config.porcentagens,
    });
  }, [mes, snap]);

  const categoriasAtivas = useMemo(
    () => (snap ? snap.Categorias.filter((c) => c.ativa !== false) : []),
    [snap]
  );
  const contasAtivas = useMemo(
    () => (snap ? snap.Contas.filter((c) => c.ativa !== false) : []),
    [snap]
  );

  const catList = useMemo(() => {
    if (!form) return [];
    const base =
      form.tipo === 'entrada'
        ? categoriasAtivas.filter((c) => c.tipo === 'entrada').map((c) => ({ nome: c.categoria, ativa: true }))
        : categoriasAtivas
            .filter((c) => c.tipo === 'saida' && c.grupo === form.grupo)
            .map((c) => ({ nome: c.categoria, ativa: true }));

    const refEdit = editItem || editRec;
    if (
      refEdit &&
      refEdit.categoria &&
      refEdit.tipo === form.tipo &&
      (form.tipo === 'entrada' || refEdit.grupo === form.grupo) &&
      !base.some((c) => c.nome === refEdit.categoria)
    ) {
      base.push({ nome: refEdit.categoria, ativa: false });
    }
    return base;
  }, [categoriasAtivas, editItem, editRec, form]);

  const effectiveCategoria = form
    ? catList.length > 0 && !catList.some((c) => c.nome === form.categoria)
      ? catList[0].nome
      : form.categoria
    : '';

  const somadorAtivo = Boolean(somarModo && !editRec && !form?.repetir);
  const somadorStats = useMemo(
    () => (somadorAtivo ? calcularTotalSomador(somarParcelas, somarInput) : null),
    [somadorAtivo, somarInput, somarParcelas]
  );

  const effectiveValorStr = useMemo(() => {
    if (!form) return '';
    if (somadorAtivo && somadorStats) {
      return somadorStats.total > 0 ? formatBRLInput(somadorStats.total) : '';
    }
    return form.valor;
  }, [form, somadorAtivo, somadorStats]);

  const valorNum = useMemo(() => {
    if (!form) return 0;
    if (somadorAtivo && somadorStats) return somadorStats.total;
    try {
      return parseValorBRL(form.valor);
    } catch {
      return 0;
    }
  }, [form, somadorAtivo, somadorStats]);

  const mesLancamento = String(form?.data || '').slice(0, 7) || mes;
  const impactosTeto = useMemo(() => {
    if (!snap || !form || form.tipo !== 'saida') return [];
    return simularImpactoTetos({
      mes: mesLancamento,
      grupo: form.grupo,
      categoria: effectiveCategoria,
      valor: valorNum,
      excluirId: editItem?.id,
      lancamentos: snap.Lancamentos,
      tetos: snap.Orcamento,
    });
  }, [editItem?.id, effectiveCategoria, form, mesLancamento, snap, valorNum]);

  if (error && !snap) return <SnapshotErrorState error={error} onRetry={retry} onReconnect={handleReconnect} />;
  if (!snap || !form || !resumoMes) return <SkeletonView />;

  const isSaida = form.tipo === 'saida';

  const grupoResumo = resumoMes.porGrupo.find((g) => g.nome === form.grupo) || resumoMes.porGrupo[0];
  const antes = grupoResumo ? grupoResumo.total : 0;
  const depois = antes + (isSaida ? valorNum : 0);
  const alvo = grupoResumo ? grupoResumo.alvo : 0;
  const escala = Math.max(alvo, depois, 1);
  const cardSel = cartoesDisponiveis.find((c) => c.id === form.cartao_id);
  const formaTxt =
    form.forma_pagamento === 'cartao'
      ? cardSel?.nome || 'Cartão'
      : resolveMetodoPagamento(form.forma_pagamento, snap.config.metodos_pagamento).nome;
  const metodosOpcoes = metodosDisponiveis.slice();
  if (
    form.forma_pagamento &&
    form.forma_pagamento !== 'cartao' &&
    !metodosOpcoes.some((m) => m.id === form.forma_pagamento)
  ) {
    metodosOpcoes.push(resolveMetodoPagamento(form.forma_pagamento, snap.config.metodos_pagamento));
  }
  const nParc = parseInt(form.total_parcelas, 10) || 0;
  const isTempRec = Boolean((form.repetir || editRec) && form.modalidade === 'temporaria');
  const effectiveParcelaInicial =
    form.primeira_parcela || nParc < 2
      ? 1
      : Math.min(Math.max(2, parseInt(form.parcela_inicial, 10) || 2), nParc);
  const parcelasRestantesFrente = Math.max(0, nParc - effectiveParcelaInicial);
  const parcelasRestantesIncluindoAtual = Math.max(0, nParc - effectiveParcelaInicial + 1);
  const opcoesParcelaAtual =
    nParc >= 2 ? Array.from({ length: Math.min(nParc, 120) - 1 }, (_, i) => i + 2) : [];
  const periodoParcelas = isTempRec && nParc >= 2
    ? descreverPeriodoParcelas({
        dataISO: form.data,
        parcelaInicial: effectiveParcelaInicial,
        totalParcelas: nParc,
      })
    : null;
  const mesHoje = currentMesISO();
  const isPastMonthOngoing =
    isTempRec &&
    !form.primeira_parcela &&
    /^\d{4}-\d{2}-\d{2}$/.test(form.data) &&
    form.data.slice(0, 7) < mesHoje;

  const valorError = validateMoneyField(effectiveValorStr, {
    label: form.repetir && form.modalidade === 'temporaria' ? 'valor da parcela' : 'valor',
  });
  const dataError = validateDateField(form.data);
  const cartaoError =
    isSaida && form.forma_pagamento === 'cartao' && !form.cartao_id
      ? 'Selecione um cartão para este lançamento.'
      : null;
  const parcelasError =
    !editItem && form.repetir && form.modalidade === 'temporaria'
      ? validateIntRangeField(form.total_parcelas, { min: 2, max: 120, label: 'Total de parcelas' })
      : null;

  const showValorError = Boolean((submitted || touched.valor) && valorError);
  const showDataError = Boolean((submitted || touched.data) && dataError);
  const showCartaoError = Boolean(submitted && cartaoError);
  const showParcelasError = Boolean((submitted || touched.parcelas) && parcelasError);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving || !form) return;
    setSubmitted(true);

    if (valorError || dataError || cartaoError || parcelasError) {
      if (valorError) valorInputRef.current?.focus();
      else if (dataError) dataInputRef.current?.focus();
      else if (parcelasError) parcelasInputRef.current?.focus();
      return;
    }

    setSaving(true);
    const antesLancamentos = snap!.Lancamentos;
    try {
      const valor = parseValorBRL(effectiveValorStr);
      if (editRec) {
        const dia = Number(form.data.slice(8, 10)) || editRec.dia_vencimento || 1;
        await data.saveRecorrente(
          {
            ...editRec,
            descricao: form.descricao.trim() || effectiveCategoria || 'Recorrente',
            tipo: form.tipo,
            valor_estimado: valor,
            valor_variavel: form.modalidade === 'permanente' ? form.valor_variavel : false,
            forma_pagamento: (form.tipo === 'saida' ? form.forma_pagamento : '') as FormaPagamento | '',
            cartao_id: form.tipo === 'saida' && form.forma_pagamento === 'cartao' ? form.cartao_id : '',
            grupo: (form.tipo === 'saida' ? form.grupo : '') as GrupoNome | '',
            categoria: effectiveCategoria,
            dia_vencimento: dia,
            modalidade: form.modalidade,
            total_parcelas: form.modalidade === 'temporaria' ? Number(form.total_parcelas) : null,
            parcela_inicial: form.modalidade === 'temporaria' ? effectiveParcelaInicial : 1,
            data_inicio: form.data,
          },
          { mesCorte: mes }
        );
        await data.gerarPrevistos(mes);
        const mesInicioNovo = form.data.slice(0, 7);
        if (mesInicioNovo && mesInicioNovo !== mes) {
          await data.gerarPrevistos(mesInicioNovo);
        }
        showToast('Recorrente atualizada (histórico realizado preservado).', 'success');
        navigate('recorrentes');
        return;
      }

      if (form.repetir && !editItem) {
        const dia = Number(form.data.slice(8, 10)) || 1;
        const recPayload = {
          id: form.createdRecId || undefined,
          descricao: form.descricao || effectiveCategoria || 'Recorrente',
          tipo: form.tipo,
          valor_estimado: valor,
          valor_variavel: form.modalidade === 'permanente' ? form.valor_variavel : false,
          forma_pagamento: (form.tipo === 'saida' ? form.forma_pagamento : '') as FormaPagamento | '',
          cartao_id: form.tipo === 'saida' && form.forma_pagamento === 'cartao' ? form.cartao_id : '',
          grupo: (form.tipo === 'saida' ? form.grupo : '') as GrupoNome | '',
          categoria: effectiveCategoria,
          dia_vencimento: dia,
          modalidade: form.modalidade,
          total_parcelas: form.modalidade === 'temporaria' ? Number(form.total_parcelas) : null,
          parcela_inicial: form.modalidade === 'temporaria' ? effectiveParcelaInicial : 1,
          data_inicio: form.data,
          ativa: true,
        };
        const rec = await data.saveRecorrente(recPayload);
        if (!form.createdRecId) {
          setForm((prev) => (prev ? { ...prev, createdRecId: rec.id } : prev));
        }

        const labelParcelaAtual =
          rec.modalidade === 'temporaria' ? `${rec.parcela_inicial}/${rec.total_parcelas}` : '';

        await data.saveLancamento({
          data: form.data,
          tipo: form.tipo,
          valor,
          descricao: rec.descricao,
          forma_pagamento: rec.forma_pagamento,
          cartao_id: rec.cartao_id,
          grupo: rec.grupo,
          categoria: rec.categoria,
          status: form.status,
          recorrencia_id: rec.id,
          parcela: labelParcelaAtual,
          conta_id: form.conta_id,
        });

        const savedMod =
          rec.modalidade === 'temporaria' ? `Parcela ${labelParcelaAtual}` : 'Recorrente mensal';

        if (form.tipo === 'saida') {
          await notificarAlertasTeto({
            data,
            meses: form.data.slice(0, 7),
            antesLancamentos,
            showToast,
          });
        }

        setForm((prev) => (prev ? { ...prev, id: '', valor: '', descricao: '', createdRecId: '' } : prev));
        setSubmitted(false);
        setTouched({});
        setPopup({
          titulo: 'Recorrente salva!',
          descricao: rec.descricao,
          valor,
          tipo: form.tipo,
          dataISO: form.data,
          detalhe: [form.tipo === 'saida' ? rec.grupo : 'Entrada', rec.categoria, savedMod].filter(Boolean),
          secondaryLabel: 'Ver recorrentes',
          secondaryRoute: 'recorrentes',
        });
        return;
      }

      const savedDesc = form.descricao || effectiveCategoria || 'Sem descrição';
      const savedData = form.data;
      const savedTipo = form.tipo;
      const savedGrupo = form.tipo === 'saida' ? form.grupo : '';
      const savedCat = effectiveCategoria;
      const savedStatus = form.status;

      await data.saveLancamento({
        id: form.id || undefined,
        data: savedData,
        tipo: savedTipo,
        valor,
        descricao: savedDesc,
        forma_pagamento: (savedTipo === 'saida' ? form.forma_pagamento : '') as FormaPagamento | '',
        cartao_id: savedTipo === 'saida' && form.forma_pagamento === 'cartao' ? form.cartao_id : '',
        grupo: savedGrupo as GrupoNome | '',
        categoria: savedCat,
        status: savedStatus,
        recorrencia_id: form.recorrencia_id || '',
        parcela: form.parcela || '',
        conta_id: form.conta_id,
      });

      if (savedTipo === 'saida') {
        await notificarAlertasTeto({
          data,
          meses: savedData.slice(0, 7),
          antesLancamentos,
          showToast,
        });
      }

      if (editItem) {
        showToast('Lançamento atualizado!', 'success');
        navigate('lancamentos');
        return;
      }

      setForm((prev) => (prev ? { ...prev, id: '', valor: '', descricao: '', createdRecId: '' } : prev));
      setSubmitted(false);
      setTouched({});
      setSomarModo(false);
      setSomarParcelas([]);
      setSomarInput('');
      setPopup({
        titulo: 'Lançamento salvo!',
        descricao: savedDesc,
        valor,
        tipo: savedTipo,
        dataISO: savedData,
        detalhe: [
          savedTipo === 'saida' ? savedGrupo : 'Entrada',
          savedCat,
          savedStatus === 'previsto' ? 'Previsto' : 'Realizado',
        ].filter(Boolean),
        secondaryLabel: 'Ver lançamentos',
        secondaryRoute: 'lancamentos',
      });
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="grid-form">
        <form id="form-lancamento" className="panel" style={{ gap: 14 }} onSubmit={handleSubmit} noValidate>
          <div className="hrow">
            <h2>{editRec ? 'Editar recorrente' : editItem ? 'Editar lançamento' : 'Novo lançamento'}</h2>
            {editItem || editRec ? (
              <button
                type="button"
                className="btn btn-sm"
                id="btn-cancel-edit"
                onClick={() => navigate(editRec ? 'recorrentes' : 'lancamentos')}
              >
                Cancelar
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                id="btn-reset-novo"
                data-tooltip="Limpar todos os campos do formulário"
                onClick={() => {
                  setForm({
                    id: '',
                    tipo: 'saida',
                    status: 'realizado',
                    valor: '',
                    data: todayISO(),
                    descricao: '',
                    forma_pagamento: cartoesDisponiveis.length > 0 ? 'cartao' : metodoPadraoId,
                    cartao_id: cartoesDisponiveis[0]?.id || '',
                    grupo: GRUPOS[0].nome,
                    categoria: '',
                    conta_id: '',
                    recorrencia_id: '',
                    parcela: '',
                    repetir: false,
                    modalidade: 'temporaria',
                    total_parcelas: '10',
                    primeira_parcela: true,
                    parcela_inicial: '2',
                    valor_variavel: false,
                    createdRecId: '',
                  });
                  setSubmitted(false);
                  setTouched({});
                  setAutoAdjustedDateNote(null);
                  setSomarModo(false);
                  setSomarParcelas([]);
                  setSomarInput('');
                  showToast('Formulário limpo.');
                }}
              >
                <Icon name="reset" size={14} />
                Limpar
              </button>
            )}
          </div>

          <div className={editRec ? undefined : 'grid-2'} style={{ gap: 10 }}>
            <div className="field">
              <span className="field-label">Tipo</span>
              <div className="seg full">
                <button
                  type="button"
                  className={`seg-btn${isSaida ? ' active' : ''}`}
                  aria-pressed={isSaida}
                  onClick={() => setForm({ ...form, tipo: 'saida', categoria: '' })}
                >
                  Saída
                </button>
                <button
                  type="button"
                  className={`seg-btn${!isSaida ? ' active' : ''}`}
                  aria-pressed={!isSaida}
                  onClick={() => setForm({ ...form, tipo: 'entrada', categoria: '' })}
                >
                  Entrada
                </button>
              </div>
            </div>
            {!editRec ? (
              <div className="field">
                <span className="field-label">Status</span>
                <div className="seg full">
                  <button
                    type="button"
                    className={`seg-btn${form.status === 'realizado' ? ' active' : ''}`}
                    aria-pressed={form.status === 'realizado'}
                    onClick={() => setForm({ ...form, status: 'realizado' })}
                  >
                    Realizado
                  </button>
                  <button
                    type="button"
                    className={`seg-btn${form.status === 'previsto' ? ' active' : ''}`}
                    aria-pressed={form.status === 'previsto'}
                    onClick={() => setForm({ ...form, status: 'previsto' })}
                  >
                    Previsto
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <div className="field">
              <label className="field-label" htmlFor="nl-valor">
                {form.repetir && form.modalidade === 'temporaria' ? 'Valor da parcela (R$)' : 'Valor (R$)'}
              </label>
              <div
                className={`big-input${showValorError ? ' is-invalid' : ''}`}
                style={{ color: isSaida ? 'var(--ink)' : 'var(--pos)' }}
              >
                <span>R$</span>
                <input
                  ref={valorInputRef}
                  id="nl-valor"
                  className="num"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0,00"
                  value={effectiveValorStr}
                  readOnly={somadorAtivo}
                  aria-invalid={showValorError || undefined}
                  aria-describedby={showValorError ? 'nl-valor-err' : undefined}
                  onChange={(e) => {
                    if (somadorAtivo) return;
                    setForm({ ...form, valor: sanitizeMoneyInput(e.target.value) });
                  }}
                  onBlur={() => {
                    if (somadorAtivo) return;
                    setTouched((prev) => ({ ...prev, valor: true }));
                    setForm((prev) => (prev ? { ...prev, valor: formatMoneyBlur(prev.valor) } : prev));
                  }}
                  required
                />
              </div>
              {showValorError ? (
                <span id="nl-valor-err" className="field-error" role="alert">
                  <Icon name="alert" size={13} />
                  {valorError}
                </span>
              ) : null}
              {!editRec && !form.repetir ? (
                <label className="somador-toggle" htmlFor="nl-somar-toggle">
                  <span className="switch">
                    <input
                      id="nl-somar-toggle"
                      type="checkbox"
                      role="switch"
                      className="switch-input"
                      checked={somarModo}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        if (checked) {
                          const iniciais: number[] = [];
                          if (form.valor.trim()) {
                            try {
                              const parsed = parseValorBRL(form.valor);
                              if (parsed > 0) iniciais.push(parsed);
                            } catch {
                              // ignora valor parcial inválido
                            }
                          }
                          setSomarParcelas(iniciais);
                          setSomarInput('');
                          setSomarModo(true);
                        } else {
                          const totalFinal = calcularTotalSomador(somarParcelas, somarInput).total;
                          setForm((prev) =>
                            prev ? { ...prev, valor: totalFinal > 0 ? formatBRLInput(totalFinal) : prev.valor } : prev
                          );
                          setSomarModo(false);
                          setSomarParcelas([]);
                          setSomarInput('');
                        }
                      }}
                    />
                    <span className="switch-track" aria-hidden="true">
                      <span className="switch-thumb" />
                    </span>
                  </span>
                  <span className="small">Somar itens (ex.: corridas do dia)</span>
                </label>
              ) : null}
              {somadorAtivo ? (
                <ValorSomador
                  inputId="nl-somador-input"
                  parcelas={somarParcelas}
                  pendingInput={somarInput}
                  onPendingInputChange={setSomarInput}
                  onAddParcela={(val) => {
                    const next = [...somarParcelas, val];
                    setSomarParcelas(next);
                    setSomarInput('');
                    const total = calcularTotalSomador(next, '').total;
                    setForm((prev) => (prev ? { ...prev, valor: total > 0 ? formatBRLInput(total) : '' } : prev));
                  }}
                  onRemoveParcela={(idx) => {
                    const next = somarParcelas.filter((_, i) => i !== idx);
                    setSomarParcelas(next);
                    const total = calcularTotalSomador(next, somarInput).total;
                    setForm((prev) => (prev ? { ...prev, valor: total > 0 ? formatBRLInput(total) : '' } : prev));
                  }}
                  onClearAll={() => {
                    setSomarParcelas([]);
                    setSomarInput('');
                    setForm((prev) => (prev ? { ...prev, valor: '' } : prev));
                  }}
                />
              ) : null}
            </div>
            <div className="field">
              <label className="field-label" htmlFor="nl-data">
                {isTempRec && !form.primeira_parcela && nParc >= 2
                  ? `Data desta parcela (${effectiveParcelaInicial}/${nParc})`
                  : isTempRec
                    ? 'Data da 1ª parcela'
                    : editRec || form.repetir
                      ? 'Data do 1º lançamento'
                      : `Data ${isSaida && form.forma_pagamento === 'cartao' ? '(data da compra)' : ''}`}
              </label>
              <input
                ref={dataInputRef}
                id="nl-data"
                type="date"
                value={form.data}
                aria-invalid={showDataError || undefined}
                aria-describedby={showDataError ? 'nl-data-err' : undefined}
                onChange={(e) => {
                  setAutoAdjustedDateNote(null);
                  setForm({ ...form, data: e.target.value });
                }}
                onBlur={() => setTouched((prev) => ({ ...prev, data: true }))}
                required
                style={{ height: 56 }}
              />
              {showDataError ? (
                <span id="nl-data-err" className="field-error" role="alert">
                  <Icon name="alert" size={13} />
                  {dataError}
                </span>
              ) : isPastMonthOngoing ? (
                <div className="muted small" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2 }}>
                  <span className="val-warn">
                    A parcela {effectiveParcelaInicial}/{nParc} será lançada em {formatMesLabel(form.data.slice(0, 7), true)}, e não em {formatMesLabel(mesHoje, true)}.
                  </span>
                  <div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      id="btn-usar-mes-atual"
                      onClick={() => {
                        const ajustada = ajustarDataParaMes(form.data, mesHoje);
                        setForm({ ...form, data: ajustada });
                        setAutoAdjustedDateNote(
                          `Data ajustada para ${formatDataCompletaBR(ajustada)} (${formatMesLabel(mesHoje, true)}).`
                        );
                      }}
                    >
                      Usar {formatMesLabel(mesHoje, true)}
                    </button>
                  </div>
                </div>
              ) : autoAdjustedDateNote ? (
                <span id="nl-data-note" className="muted small">
                  {autoAdjustedDateNote}
                </span>
              ) : null}
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="nl-desc">Descrição</label>
            <input
              id="nl-desc"
              type="text"
              maxLength={120}
              placeholder="Ex.: Mercado, iFood, Salário"
              value={form.descricao}
              onChange={(e) => setForm({ ...form, descricao: e.target.value })}
              enterKeyHint="done"
            />
          </div>

          {isSaida ? (
            <>
              <div className="field">
                <span className="field-label">Forma de pagamento</span>
                <div className="chips">
                  <button
                    type="button"
                    className={`chip${form.forma_pagamento === 'cartao' ? ' active' : ''}`}
                    onClick={() => setForm({ ...form, forma_pagamento: 'cartao' })}
                  >
                    Cartão
                  </button>
                  {metodosOpcoes.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`chip${form.forma_pagamento === m.id ? ' active' : ''}`}
                      onClick={() => setForm({ ...form, forma_pagamento: m.id })}
                    >
                      <span className="dot" style={{ background: m.cor }} aria-hidden="true" />
                      {m.nome}
                    </button>
                  ))}
                </div>
              </div>

              {form.forma_pagamento === 'cartao' ? (
                <div className="field">
                  <span className="field-label">Cartão</span>
                  {cartoesDisponiveis.length === 0 ? (
                    <div className="muted">
                      Nenhum cartão cadastrado.{' '}
                      <button type="button" className="btn btn-sm" onClick={() => navigate('config', 'aba=cartoes')}>
                        Cadastrar em Configurações
                      </button>
                    </div>
                  ) : (
                    <div className="chips">
                      {cartoesDisponiveis.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`chip${form.cartao_id === c.id ? ' ring' : ''}`}
                          onClick={() => setForm({ ...form, cartao_id: c.id })}
                        >
                          <span className="dot" style={{ background: c.cor }} />
                          {c.nome}
                          {c.ativo === false ? ' (desativado)' : ''}
                        </button>
                      ))}
                    </div>
                  )}
                  {showCartaoError ? (
                    <span className="field-error" role="alert">
                      <Icon name="alert" size={13} />
                      {cartaoError}
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className="field">
                <span className="field-label">Grupo</span>
                <div className="chips">
                  {GRUPOS.map((g) => (
                    <button
                      key={g.nome}
                      type="button"
                      className={`chip${form.grupo === g.nome ? ' ring' : ''}`}
                      onClick={() => setForm({ ...form, grupo: g.nome, categoria: '' })}
                    >
                      <span className="dot" style={{ background: g.cor }} />
                      {g.nome}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : null}

          <div className="field">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="field-label">{isSaida ? 'Categoria' : 'Subcategoria de entrada'}</span>
              <button
                type="button"
                className="btn btn-sm"
                id="go-cfg-cats-always"
                data-tooltip="Criar, renomear ou desativar categorias em Configurações"
                onClick={() => navigate('config', form.tipo === 'entrada' ? 'aba=entradas' : 'aba=categorias')}
              >
                <Icon name="gear" size={14} />
                Gerenciar
              </button>
            </div>
            {catList.length === 0 ? (
              <div className="muted">
                Nenhuma categoria cadastrada neste grupo. Clique em &quot;Gerenciar&quot; acima para criar.
              </div>
            ) : (
              <div className="chips">
                {catList.map((c) => (
                  <button
                    key={c.nome}
                    type="button"
                    className={`chip${effectiveCategoria === c.nome ? ' active' : ''}`}
                    onClick={() => setForm({ ...form, categoria: c.nome })}
                  >
                    {c.nome}
                    {c.ativa ? '' : ' (desativada)'}
                  </button>
                ))}
              </div>
            )}
          </div>

          {!editRec && contasAtivas.length > 0 ? (
            <div className="field">
              <label className="field-label" htmlFor="nl-conta">Conta (opcional)</label>
              <select
                id="nl-conta"
                value={form.conta_id}
                onChange={(e) => setForm({ ...form, conta_id: e.target.value })}
              >
                <option value="">Sem conta vinculada</option>
                {contasAtivas.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </select>
            </div>
          ) : null}

          {!editItem ? (
            <div className="recurrence-box" data-active={form.repetir ? 'true' : 'false'}>
              {editRec ? (
                <div className="recurrence-head" style={{ cursor: 'default' }}>
                  <span className="recurrence-head-main">
                    <span className="recurrence-icon" aria-hidden="true">
                      <Icon name="repeat" size={16} />
                    </span>
                    <span>
                      <span className="recurrence-title">Configuração da recorrência</span>
                      <span className="recurrence-sub">
                        Alterações atualizam lançamentos previstos sem mexer nos já pagos
                      </span>
                    </span>
                  </span>
                </div>
              ) : (
                <label className="recurrence-head" htmlFor="nl-repetir">
                  <span className="recurrence-head-main">
                    <span className="recurrence-icon" aria-hidden="true">
                      <Icon name="repeat" size={16} />
                    </span>
                    <span>
                      <span className="recurrence-title">Repetir todo mês</span>
                      <span className="recurrence-sub">
                        {form.repetir
                          ? form.modalidade === 'temporaria'
                            ? 'Gera as próximas parcelas automaticamente'
                            : 'Cria recorrência fixa e lança este mês'
                          : 'Ative para assinaturas, contas fixas ou parcelas'}
                      </span>
                    </span>
                  </span>
                  <span className="switch">
                    <input
                      id="nl-repetir"
                      type="checkbox"
                      role="switch"
                      className="switch-input"
                      checked={form.repetir}
                      onChange={(e) => {
                        const nextRep = e.target.checked;
                        if (nextRep && somarModo) {
                          const totalFinal = calcularTotalSomador(somarParcelas, somarInput).total;
                          setSomarModo(false);
                          setSomarParcelas([]);
                          setSomarInput('');
                          setForm({
                            ...form,
                            repetir: true,
                            valor: totalFinal > 0 ? formatBRLInput(totalFinal) : form.valor,
                          });
                          return;
                        }
                        setForm({ ...form, repetir: nextRep });
                      }}
                    />
                    <span className="switch-track" aria-hidden="true">
                      <span className="switch-thumb" />
                    </span>
                  </span>
                </label>
              )}

              <div
                className="recurrence-collapse"
                data-open={repetirPresence.visible ? 'true' : 'false'}
                aria-hidden={!repetirPresence.visible}
              >
                <div className="recurrence-collapse-inner">
                  {repetirPresence.mounted ? (
                    <div className="recurrence-body">
                      <div className="seg full" role="group" aria-label="Modalidade da recorrência">
                        <button
                          type="button"
                          className={`seg-btn${form.modalidade === 'permanente' ? ' active' : ''}`}
                          aria-pressed={form.modalidade === 'permanente'}
                          onClick={() => setForm({ ...form, modalidade: 'permanente' })}
                        >
                          Permanente
                        </button>
                        <button
                          type="button"
                          className={`seg-btn${form.modalidade === 'temporaria' ? ' active' : ''}`}
                          aria-pressed={form.modalidade === 'temporaria'}
                          onClick={() => setForm({ ...form, modalidade: 'temporaria' })}
                        >
                          Temporária (parcelas)
                        </button>
                      </div>
                      {form.modalidade === 'temporaria' ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <div className="field">
                            <label className="field-label" htmlFor="nl-parcelas">Total de parcelas</label>
                            <input
                              ref={parcelasInputRef}
                              id="nl-parcelas"
                              type="text"
                              inputMode="numeric"
                              autoComplete="off"
                              value={form.total_parcelas}
                              aria-invalid={showParcelasError || undefined}
                              aria-describedby={showParcelasError ? 'nl-parcelas-err' : undefined}
                              onChange={(e) => {
                                const nextTotalStr = sanitizeIntInput(e.target.value, 3);
                                const nextTotal = parseInt(nextTotalStr, 10) || 0;
                                const atualNum = parseInt(form.parcela_inicial, 10) || 2;
                                const nextInicial =
                                  nextTotal >= 2 && atualNum > nextTotal ? String(nextTotal) : form.parcela_inicial;
                                setForm({
                                  ...form,
                                  total_parcelas: nextTotalStr,
                                  parcela_inicial: nextInicial,
                                });
                              }}
                              onBlur={() => setTouched((prev) => ({ ...prev, parcelas: true }))}
                            />
                            {showParcelasError ? (
                              <span id="nl-parcelas-err" className="field-error" role="alert">
                                <Icon name="alert" size={13} />
                                {parcelasError}
                              </span>
                            ) : null}
                          </div>

                          <label
                            className="option-tile"
                            htmlFor="nl-primeira-parcela"
                            data-checked={form.primeira_parcela ? 'true' : 'false'}
                          >
                            <span>
                              <span className="option-tile-title">É a primeira parcela?</span>
                              <span className="option-tile-desc">
                                {form.primeira_parcela
                                  ? 'Sim — começa da 1ª e lança as demais nos meses seguintes'
                                  : 'Não — informe em qual parcela você está (sem retroativos)'}
                              </span>
                            </span>
                            <span className="switch">
                              <input
                                id="nl-primeira-parcela"
                                type="checkbox"
                                role="switch"
                                className="switch-input"
                                checked={form.primeira_parcela}
                                onChange={(e) => {
                                  const isFirst = e.target.checked;
                                  const nextParcela = isFirst
                                    ? '2'
                                    : String(
                                        Math.min(
                                          Math.max(2, parseInt(form.parcela_inicial, 10) || 2),
                                          Math.max(2, nParc)
                                        )
                                      );
                                  let nextData = form.data;
                                  if (!isFirst && /^\d{4}-\d{2}-\d{2}$/.test(form.data) && form.data.slice(0, 7) < mesHoje) {
                                    const mesAntigo = form.data.slice(0, 7);
                                    nextData = ajustarDataParaMes(form.data, mesHoje);
                                    setAutoAdjustedDateNote(
                                      `Data ajustada para ${formatDataCompletaBR(nextData)} — lançada neste mês, sem retroativos em ${formatMesLabel(mesAntigo, true)}.`
                                    );
                                  } else {
                                    setAutoAdjustedDateNote(null);
                                  }
                                  setForm({
                                    ...form,
                                    data: nextData,
                                    primeira_parcela: isFirst,
                                    parcela_inicial: nextParcela,
                                  });
                                }}
                              />
                              <span className="switch-track" aria-hidden="true">
                                <span className="switch-thumb" />
                              </span>
                            </span>
                          </label>

                          <div
                            className="recurrence-collapse"
                            data-open={parcelaAtualPresence.visible ? 'true' : 'false'}
                            aria-hidden={!parcelaAtualPresence.visible}
                          >
                            <div className="recurrence-collapse-inner">
                              {parcelaAtualPresence.mounted ? (
                                <div className="field" style={{ paddingTop: 2 }}>
                                  <label className="field-label" htmlFor="nl-parcela-atual">
                                    Em qual parcela você está?
                                  </label>
                                  <select
                                    id="nl-parcela-atual"
                                    value={String(effectiveParcelaInicial)}
                                    disabled={opcoesParcelaAtual.length === 0}
                                    onChange={(e) => setForm({ ...form, parcela_inicial: e.target.value })}
                                  >
                                    {opcoesParcelaAtual.map((num) => (
                                      <option key={num} value={String(num)}>
                                        Parcela {num} de {nParc}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              ) : null}
                            </div>
                          </div>

                          {!showParcelasError ? (
                            <span id="nl-parc-summary" className="muted">
                              {nParc >= 2 && valorNum > 0 && periodoParcelas
                                ? form.primeira_parcela
                                  ? `${nParc} parcelas de ${formatBRL(valorNum)} (${formatMesLabel(periodoParcelas.mesAtual, true)} a ${formatMesLabel(periodoParcelas.mesFinal, true)}) · total ${formatBRL(valorNum * nParc)}`
                                  : parcelasRestantesFrente > 0
                                    ? `Lança ${effectiveParcelaInicial}/${nParc} em ${formatDataCompletaBR(form.data)} + ${parcelasRestantesFrente} restante(s) (${formatMesLabel(periodoParcelas.mesProxima!, true)} a ${formatMesLabel(periodoParcelas.mesFinal, true)}) · sem retroativos · restante ${formatBRL(valorNum * parcelasRestantesIncluindoAtual)}`
                                    : `Lança a última parcela (${effectiveParcelaInicial}/${nParc}) em ${formatDataCompletaBR(form.data)} · nenhuma parcela futura restante`
                                : 'Informe valor da parcela e quantidade.'}
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <label
                          className="option-tile"
                          htmlFor="nl-variavel"
                          data-checked={form.valor_variavel ? 'true' : 'false'}
                        >
                          <span>
                            <span className="option-tile-title">Valor variável</span>
                            <span className="option-tile-desc">
                              Ex.: água, luz ou fatura — você confirma o valor real depois
                            </span>
                          </span>
                          <span className="switch">
                            <input
                              id="nl-variavel"
                              type="checkbox"
                              role="switch"
                              className="switch-input"
                              checked={form.valor_variavel}
                              onChange={(e) => setForm({ ...form, valor_variavel: e.target.checked })}
                            />
                            <span className="switch-track" aria-hidden="true">
                              <span className="switch-thumb" />
                            </span>
                          </span>
                        </label>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          <button
            type="submit"
            className={`btn btn-primary submit-cta${saving ? ' is-busy' : ''}`}
            disabled={saving}
            aria-busy={saving || undefined}
            style={{ width: '100%' }}
          >
            {editItem || editRec
              ? 'Salvar alterações'
              : form.repetir
                ? 'Salvar recorrente e lançamento do mês'
                : 'Salvar lançamento'}
          </button>
        </form>

        <NovoLancamentoPreview
          isSaida={isSaida}
          valorNum={valorNum}
          descricao={form.descricao}
          grupo={form.grupo}
          categoria={effectiveCategoria}
          formaTxt={formaTxt}
          status={form.status}
          grupoResumo={grupoResumo}
          depois={depois}
          alvo={alvo}
          escala={escala}
          impactosTeto={impactosTeto}
        />
      </div>

      <SaveSuccessPopup
        open={Boolean(popup)}
        title={popup?.titulo}
        descricao={popup?.descricao}
        valor={popup?.valor}
        tipo={popup?.tipo}
        dataISO={popup?.dataISO}
        detalhe={popup?.detalhe}
        secondaryLabel={popup?.secondaryLabel}
        continueLabel="Adicionar outro"
        onSecondary={() => {
          const dest = popup?.secondaryRoute || 'lancamentos';
          setPopup(null);
          navigate(dest);
        }}
        onClose={() => {
          setPopup(null);
          setTimeout(() => valorInputRef.current?.focus(), 0);
        }}
      />
    </>
  );
}
