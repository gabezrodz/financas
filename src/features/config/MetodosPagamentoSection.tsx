import { useState, type CSSProperties, type FormEvent } from 'react';
import {
  CORES_CARTOES_SUGERIDAS,
  METODO_PAGAMENTO_PADRAO_ID,
  slugifyMetodoId,
  type MetodoPagamento,
} from '../../core/schema.ts';
import type { DataService } from '../../core/data-service.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { ConfirmDeleteBox } from '../../shared/components/ConfirmDeleteBox.tsx';
import { handleMutationError } from '../../shared/hooks/useSnapshot.ts';
import { SwatchPicker } from './SwatchPicker.tsx';

export interface MetodosPagamentoSectionProps {
  data: DataService;
  metodos: readonly MetodoPagamento[];
  showToast: (msg: string, type?: 'info' | 'success' | 'error' | 'warning') => void;
  setAuthBanner: (msg: string | null) => void;
}

export function MetodosPagamentoSection({
  data,
  metodos,
  showToast,
  setAuthBanner,
}: MetodosPagamentoSectionProps) {
  const [novoNome, setNovoNome] = useState('');
  const [novaCor, setNovaCor] = useState<string>('#0A8EA0');
  const [editId, setEditId] = useState<string | null>(null);
  const [editNome, setEditNome] = useState('');
  const [editCor, setEditCor] = useState('#0A8EA0');
  const [confirmDelId, setConfirmDelId] = useState<string | null>(null);

  const ativos = metodos.filter((m) => m.ativo);
  const temPadraoAtivo = metodos.some((m) => m.id === METODO_PAGAMENTO_PADRAO_ID && m.ativo);
  const jaSeparado = metodos.some((m) => m.id === 'pix' && m.ativo) && metodos.some((m) => m.id === 'dinheiro' && m.ativo);

  function openEdit(m: MetodoPagamento) {
    if (editId === m.id) {
      setEditId(null);
      setConfirmDelId(null);
      return;
    }
    setEditId(m.id);
    setEditNome(m.nome);
    setEditCor(m.cor || '#0A8EA0');
    setConfirmDelId(null);
  }

  async function persist(next: MetodoPagamento[], toastMsg: string) {
    try {
      await data.saveConfig({ metodos_pagamento: next });
      showToast(toastMsg, 'success');
      return true;
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
      return false;
    }
  }

  async function handleSepararPixDinheiro() {
    const next = metodos.map((m) =>
      m.id === METODO_PAGAMENTO_PADRAO_ID ? { ...m, ativo: false } : { ...m }
    );
    const ensure = (id: string, nome: string, cor: string) => {
      const idx = next.findIndex((m) => m.id === id);
      if (idx >= 0) next[idx] = { ...next[idx], ativo: true };
      else next.push({ id, nome, cor, ativo: true });
    };
    ensure('pix', 'Pix', '#0A8EA0');
    ensure('dinheiro', 'Dinheiro', '#0B7A3E');
    await persist(next, 'Pix e Dinheiro separados! Lançamentos antigos mantêm Pix/dinheiro.');
  }

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const nome = novoNome.trim();
    if (!nome) return;
    if (metodos.some((m) => m.nome.trim().toLowerCase() === nome.toLowerCase())) {
      showToast(`Já existe um método chamado "${nome}".`, 'error');
      return;
    }
    const id = slugifyMetodoId(nome, metodos.map((m) => m.id));
    const ok = await persist([...metodos, { id, nome, cor: novaCor, ativo: true }], `Método "${nome}" adicionado!`);
    if (ok) {
      setNovoNome('');
      setNovaCor(CORES_CARTOES_SUGERIDAS[4].hex);
    }
  }

  async function handleSaveEdit(e: FormEvent, alvo: MetodoPagamento) {
    e.preventDefault();
    const nome = editNome.trim();
    if (!nome) return;
    if (metodos.some((m) => m.id !== alvo.id && m.nome.trim().toLowerCase() === nome.toLowerCase())) {
      showToast(`Já existe um método chamado "${nome}".`, 'error');
      return;
    }
    const next = metodos.map((m) => (m.id === alvo.id ? { ...m, nome, cor: editCor } : m));
    const ok = await persist(next, 'Método atualizado!');
    if (ok) {
      setEditId(null);
      setConfirmDelId(null);
    }
  }

  async function handleToggle(alvo: MetodoPagamento) {
    if (alvo.ativo && ativos.length <= 1) {
      showToast('Mantenha pelo menos um método ativo.', 'error');
      return;
    }
    const next = metodos.map((m) => (m.id === alvo.id ? { ...m, ativo: !m.ativo } : m));
    await persist(next, alvo.ativo ? `Método "${alvo.nome}" desativado.` : `Método "${alvo.nome}" reativado.`);
  }

  async function handleDelete(alvo: MetodoPagamento) {
    if (alvo.ativo && ativos.length <= 1) {
      showToast('Mantenha pelo menos um método ativo antes de excluir este.', 'error');
      return;
    }
    const next = metodos.filter((m) => m.id !== alvo.id);
    const ok = await persist(next, `Método "${alvo.nome}" excluído.`);
    if (ok) {
      setEditId(null);
      setConfirmDelId(null);
    }
  }

  return (
    <section className="panel" id="sec-metodos-pagamento">
      <div className="hrow">
        <div>
          <h2>Outros métodos de pagamento</h2>
          <p className="note">
            Formas fora do cartão de crédito. Lançamentos antigos mantêm o método original no histórico.
          </p>
        </div>
        <span className="note">{ativos.length} ativo(s)</span>
      </div>

      {temPadraoAtivo && !jaSeparado ? (
        <div className="lote-drawer" style={{ marginTop: 0 }}>
          <div className="row wrap" style={{ justifyContent: 'space-between', gap: 10 }}>
            <span className="small">
              Quer registrar <strong>Pix</strong> e <strong>Dinheiro</strong> separadamente?
            </span>
            <button
              type="button"
              className="btn btn-sm btn-accent-soft"
              id="btn-separar-pix-dinheiro"
              onClick={() => void handleSepararPixDinheiro()}
            >
              Separar Pix e Dinheiro
            </button>
          </div>
        </div>
      ) : null}

      <div className="list">
        {metodos.map((m) => {
          const isEdit = editId === m.id;
          return (
            <div
              key={m.id}
              className="row-item"
              style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
            >
              <div className="row" style={{ justifyContent: 'space-between', gap: 10 }}>
                <div className="row grow" style={{ gap: 10, minWidth: 0 }}>
                  <span
                    className="card-pill"
                    style={{ '--card-color': m.cor } as CSSProperties}
                  >
                    <Icon name="pix" size={11} />
                    {m.nome}
                  </span>
                  {!m.ativo ? <span className="badge">Desativado</span> : null}
                </div>
                <div className="row">
                  <button type="button" className="btn btn-sm" onClick={() => openEdit(m)}>
                    {isEdit ? 'Fechar' : 'Editar'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    disabled={m.ativo && ativos.length <= 1}
                    onClick={() => void handleToggle(m)}
                  >
                    {m.ativo ? 'Desativar' : 'Reativar'}
                  </button>
                </div>
              </div>

              {isEdit ? (
                <form className="editor" onSubmit={(e) => void handleSaveEdit(e, m)}>
                  <div className="field">
                    <label className="field-label" htmlFor={`edit-mp-nome-${m.id}`}>Nome do método</label>
                    <input
                      id={`edit-mp-nome-${m.id}`}
                      type="text"
                      value={editNome}
                      onChange={(e) => setEditNome(e.target.value)}
                      placeholder="Ex.: Pix, Dinheiro, Vale-refeição"
                      required
                    />
                  </div>
                  <div className="row wrap" style={{ gap: 12 }}>
                    <span className="card-pill" style={{ '--card-color': editCor } as CSSProperties}>
                      <Icon name="pix" size={11} />
                      {editNome.trim() || m.nome}
                    </span>
                    <SwatchPicker value={editCor} onChange={setEditCor} customId={`edit-mp-cor-${m.id}`} />
                  </div>
                  <div className="row wrap">
                    <button type="submit" className="btn btn-primary btn-sm">Salvar método</button>
                    {!(m.ativo && ativos.length <= 1) ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => setConfirmDelId(m.id)}
                      >
                        <Icon name="trash" size={14} />
                        Excluir
                      </button>
                    ) : null}
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => openEdit(m)}>
                      Cancelar
                    </button>
                  </div>
                  {confirmDelId === m.id ? (
                    <ConfirmDeleteBox
                      title={`Excluir método "${m.nome}"?`}
                      description="Ele sai das opções de novos lançamentos, mas lançamentos antigos continuam no histórico."
                      expectedText={m.nome}
                      onConfirm={() => handleDelete(m)}
                      onCancel={() => setConfirmDelId(null)}
                    />
                  ) : null}
                </form>
              ) : null}
            </div>
          );
        })}
      </div>

      <form
        id="form-novo-metodo"
        onSubmit={(e) => void handleAdd(e)}
        style={{ display: 'flex', flexDirection: 'column', gap: 12, borderTop: '1px solid var(--line)', paddingTop: 14 }}
      >
        <strong className="small mut">Adicionar método de pagamento</strong>
        <div className="field">
          <label className="field-label" htmlFor="mp-nome">Nome do método</label>
          <input
            id="mp-nome"
            type="text"
            placeholder="Ex.: Pix, Dinheiro, Débito, Vale-refeição"
            value={novoNome}
            onChange={(e) => setNovoNome(e.target.value)}
            required
          />
        </div>
        <div className="row wrap" style={{ gap: 12 }}>
          <span className="card-pill" style={{ '--card-color': novaCor } as CSSProperties}>
            <Icon name="pix" size={11} />
            {novoNome.trim() || 'Prévia'}
          </span>
          <SwatchPicker value={novaCor} onChange={setNovaCor} customId="mp-cor-custom" />
        </div>
        <div>
          <button type="submit" className="btn btn-primary">Adicionar método</button>
        </div>
      </form>
    </section>
  );
}
