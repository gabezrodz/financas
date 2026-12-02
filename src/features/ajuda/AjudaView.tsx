import { useEffect, useState } from 'react';
import { GRUPOS } from '../../core/schema.ts';
import type { IconName } from '../../shared/icons.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { useApp } from '../../app/AppProvider.tsx';
import {
  AJUDA_FAQS,
  GRUPO_RESUMOS,
  calcularProgressoPrimeirosPassos,
} from './ajuda-domain.ts';

type PrimeirosPassosResumo = ReturnType<typeof calcularProgressoPrimeirosPassos>;

export { AJUDA_FAQS, calcularProgressoPrimeirosPassos } from './ajuda-domain.ts';

const GUIA_TELAS: ReadonlyArray<{ id: string; icon: IconName; nome: string; desc: string }> = Object.freeze([
  { id: 'dashboard', icon: 'home', nome: 'Dashboard', desc: 'Resumo do mês, avisos do dia, barras por grupo × alvo, forma de pagamento e visão anual.' },
  { id: 'graficos', icon: 'chart', nome: 'Gráficos', desc: 'Gráficos clicáveis para ver para onde foi o dinheiro, Meta × real, alocação e soma de categorias.' },
  { id: 'lancamentos', icon: 'list', nome: 'Lançamentos', desc: 'Extrato filtrável do mês, confirmação de previstos e a aba de Vários lançamentos em massa.' },
  { id: 'recorrentes', icon: 'repeat', nome: 'Recorrentes', desc: 'Contas fixas permanentes e compras parceladas projetadas nos próximos meses.' },
  { id: 'orcamento', icon: 'target', nome: 'Orçamento', desc: 'Tetos mensais por grupo ou categoria com alerta visual quando estiver perto de estourar.' },
  { id: 'liberdade', icon: 'trend', nome: 'Liberdade financeira', desc: 'Meta de patrimônio investido, Reserva de emergência obrigatória, rendimentos e metas.' },
  { id: 'patrimonio', icon: 'wallet', nome: 'Patrimônio', desc: 'Saldos manuais das suas contas, evolução histórica e conquistas de marcos patrimoniais.' },
  { id: 'config', icon: 'gear', nome: 'Configurações', desc: 'Cartões, porcentagens-alvo, categorias, marcos de patrimônio, backup JSON e instalação.' },
]);

export function AjudaView() {
  const { data, navigate, pwaInstaller, handleInstallApp, snapshotVersion } = useApp();
  const [progresso, setProgresso] = useState<PrimeirosPassosResumo | null>(null);
  const [openFaq, setOpenFaq] = useState<string | null>('privacidade');

  useEffect(() => {
    let active = true;
    data.getAllSnapshot().then((snap) => {
      if (!active) return;
      setProgresso(calcularProgressoPrimeirosPassos(snap));
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [data, snapshotVersion]);

  if (!progresso) return <SkeletonView />;

  return (
    <>
      <section className="panel">
        <div className="hrow">
          <div>
            <h2>Comece por aqui — Primeiros passos</h2>
            <p className="note">Siga este roteiro rápido de 5 minutos para deixar seu controle financeiro rodando redondo.</p>
          </div>
          <span className={`badge ${progresso.concluidos === progresso.total ? 'badge-ok' : ''} num`}>
            {progresso.concluidos} de {progresso.total} concluídos ({progresso.percentual}%)
          </span>
        </div>

        <div className="bar-track" style={{ height: 10 }}>
          <div className="bar-fill" style={{ width: `${progresso.percentual}%`, background: 'var(--accent)' }} />
        </div>

        <div className="list">
          {progresso.passos.map((p) => (
            <div key={p.id} className="row-item" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <div className="row grow" style={{ alignItems: 'flex-start', gap: 12 }}>
                <span
                  className="ln"
                  style={p.feito ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : undefined}
                >
                  {p.feito ? <Icon name="check" size={14} /> : p.titulo.slice(0, 1)}
                </span>
                <div className="col" style={{ gap: 2, minWidth: 0 }}>
                  <div className="row-title" style={p.feito ? { color: 'var(--ink-2)' } : undefined}>
                    {p.titulo}{' '}
                    {p.feito ? (
                      <span className="st ok">
                        <Icon name="check" size={12} />
                        concluído
                      </span>
                    ) : null}
                  </div>
                  <p className="note">{p.descricao}</p>
                </div>
              </div>
              <div className="row wrap" style={{ marginLeft: 'auto' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${p.feito ? '' : 'btn-primary'}`}
                  onClick={() => navigate(p.route, p.query)}
                >
                  {p.cta}
                </button>
                {p.cta2 && p.route2 ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => navigate(p.route2!, p.query2 || '')}
                  >
                    {p.cta2}
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="hrow">
          <div>
            <h2>Como funciona a divisão dos 6 grupos</h2>
            <p className="note">
              Toda saída entra em um destes 6 grupos fixos. Você pode ajustar as porcentagens-alvo em Configurações para a sua realidade.
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => navigate('config', 'aba=porcentagens')}>
            Ajustar porcentagens
          </button>
        </div>

        <div className="tiles-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))' }}>
          {GRUPOS.map((g) => (
            <div
              key={g.nome}
              className="tile-box"
              style={{ background: 'var(--sunken)', border: '1px solid var(--line)', padding: 14 }}
            >
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="row" style={{ gap: 8, fontWeight: 600 }}>
                  <span className="dot" style={{ background: g.cor }} />
                  <span>{g.nome}</span>
                </span>
                <span className="badge num">{g.porcentagemInicial}% padrão</span>
              </div>
              <p className="note" style={{ marginTop: 4 }}>{GRUPO_RESUMOS[g.nome] || ''}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="split">
        <section className="panel">
          <div>
            <h2>O que cada tela faz</h2>
            <p className="note">Toque em qualquer item para ir direto para a tela.</p>
          </div>
          <div className="list">
            {GUIA_TELAS.map((t) => (
              <button
                key={t.id}
                type="button"
                className="chart-click-row"
                onClick={() => navigate(t.id, '')}
              >
                <div className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
                  <span className="ln" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                    <Icon name={t.icon} size={15} />
                  </span>
                  <div className="col grow" style={{ gap: 2 }}>
                    <strong>{t.nome}</strong>
                    <span className="note">{t.desc}</span>
                  </div>
                  <span className="muted" style={{ alignSelf: 'center' }}>
                    <Icon name="right" size={15} />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="hrow">
            <div>
              <h2>Dúvidas frequentes</h2>
              <p className="note">Clique em uma pergunta para ver a resposta.</p>
            </div>
            {pwaInstaller && !pwaInstaller.isStandalone() ? (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                id="ajuda-install-btn"
                onClick={() => handleInstallApp()}
              >
                <Icon name="download" size={15} />
                Instalar no celular
              </button>
            ) : null}
          </div>
          <div className="list">
            {AJUDA_FAQS.map((f) => {
              const aberto = openFaq === f.id;
              return (
                <div key={f.id} className="expand-row">
                  <button
                    type="button"
                    className="expand-btn"
                    data-faq={f.id}
                    aria-expanded={aberto}
                    onClick={() => setOpenFaq(aberto ? null : f.id)}
                  >
                    <span className="expand-top" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', gap: 12 }}>
                      <span className="expand-name" style={{ flex: 1, minWidth: 0, lineHeight: 1.4 }}>
                        {f.pergunta}
                      </span>
                      <span style={{ paddingTop: 2, flexShrink: 0 }}>
                        <Icon name="down" size={16} className="chev" />
                      </span>
                    </span>
                  </button>
                  {aberto ? (
                    <div className="expand-det">
                      <p style={{ margin: 0, lineHeight: 1.5 }}>{f.resposta}</p>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </>
  );
}
