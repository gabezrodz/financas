import type { CSSProperties } from 'react';
import { GRUPOS } from '../../core/schema.ts';
import { ICON_NAMES } from '../../shared/icons.ts';
import { GoogleLogo, Icon } from '../../shared/components/Icon.tsx';

function TokenSwatch({ cssVar, label }: { cssVar: string; label: string }) {
  return (
    <div className="dsc">
      <div className="s" style={{ background: `var(${cssVar})` }} />
      <div className="t">
        <strong>{label}</strong>
        <code className="mut">{cssVar}</code>
      </div>
    </div>
  );
}

const SURFACE_TOKENS: ReadonlyArray<[string, string]> = [
  ['--page', 'Fundo da página'],
  ['--surface', 'Painel'],
  ['--sunken', 'Superfície rebaixada'],
  ['--line', 'Borda sutil'],
  ['--line-strong', 'Borda forte'],
  ['--ink', 'Tinta principal'],
  ['--ink-2', 'Tinta de apoio'],
];

const SEMANTIC_TOKENS: ReadonlyArray<[string, string]> = [
  ['--accent', 'Marca (ação primária)'],
  ['--accent-soft', 'Marca suave'],
  ['--pos', 'Positivo / entradas'],
  ['--neg', 'Alerta / atraso / erro'],
  ['--info', 'Informação'],
  ['--cel', 'Conquista / edição manual'],
];

const SERIES_TOKENS: ReadonlyArray<[string, string]> = [
  ['--s-blue', GRUPOS[0].nome],
  ['--s-teal', GRUPOS[1].nome],
  ['--s-violet', GRUPOS[2].nome],
  ['--s-amber', GRUPOS[3].nome],
  ['--s-magenta', GRUPOS[4].nome],
  ['--s-green', GRUPOS[5].nome],
  ['--pix', 'Pix e dinheiro'],
  ['--card', 'Cartão (somado)'],
  ['--meta', 'Barra de meta'],
];

const TYPE_SAMPLES: ReadonlyArray<[string, string, string, string]> = [
  ['big-num', '36px', 'R$ 1.500.000', 'Valor de destaque, Space Grotesk 600'],
  ['', '28px', 'Liberdade financeira', 'Título da página, Inter 600'],
  ['', '16px', 'Gastos por grupo × alvo', 'Título de painel, Inter 600'],
  ['', '14px', 'Registre entradas e saídas mês a mês.', 'Texto, Inter 400'],
  ['', '12px', 'Custo fixo, Aluguel, Pix', 'Apoio, Inter 400'],
];

const RADII: ReadonlyArray<[string, string]> = [
  ['sm', 'campos pequenos'],
  ['md', 'botões e campos'],
  ['lg', 'painéis'],
  ['full', 'chips e selos'],
];

export function DesignView() {
  return (
    <>
      <section className="panel">
        <div className="hrow">
          <div>
            <h2>Cores de superfície e semântica</h2>
            <p className="note">
              Alterne entre tema claro e escuro para validar os tokens ao vivo. Saídas normais usam{' '}
              <code>--ink</code>; <code>--neg</code> fica reservado para atrasos e estouros.
            </p>
          </div>
        </div>
        <div className="dsgrid">
          {SURFACE_TOKENS.map(([v, l]) => (
            <TokenSwatch key={v} cssVar={v} label={l} />
          ))}
          {SEMANTIC_TOKENS.map(([v, l]) => (
            <TokenSwatch key={v} cssVar={v} label={l} />
          ))}
        </div>
      </section>

      <section className="panel">
        <div>
          <h2>Cores de dados</h2>
          <p className="note">
            Validadas nos dois temas: separação para daltonismo ΔE ≥ 8, diferença visível ≥ 15 entre vizinhas e contraste ≥ 3:1 sobre o painel.
          </p>
        </div>
        <div className="dsgrid">
          {SERIES_TOKENS.map(([v, l]) => (
            <TokenSwatch key={v} cssVar={v} label={l} />
          ))}
        </div>
      </section>

      <div className="split">
        <section className="panel">
          <h2>Tipografia</h2>
          <div className="col" style={{ gap: 14 }}>
            {TYPE_SAMPLES.map(([cls, size, sample, desc]) => (
              <div key={size} className="col" style={{ gap: 2 }}>
                <span
                  className={cls}
                  style={{
                    fontSize: size,
                    fontWeight: cls ? 600 : size === '14px' || size === '12px' ? 400 : 600,
                  }}
                >
                  {sample}
                </span>
                <span className="small mut">
                  {size} · {desc}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <h2>Espaçamento e raios</h2>
          <div className="col" style={{ gap: 8 }}>
            {[1, 2, 3, 4, 5, 6, 8].map((n) => (
              <div key={n} className="row">
                <code style={{ width: 72 }}>--sp-{n}</code>
                <span style={{ height: 10, width: n * 4, background: 'var(--accent)', borderRadius: 3 }} />
                <span className="small mut">{n * 4}px</span>
              </div>
            ))}
          </div>
          <div className="row wrap" style={{ gap: 14, marginTop: 8 }}>
            {RADII.map(([r, desc]) => (
              <div key={r} className="col" style={{ alignItems: 'center', gap: 4 }}>
                <span
                  style={{
                    width: 48,
                    height: 48,
                    background: 'var(--sunken)',
                    border: '1px solid var(--line-strong)',
                    borderRadius: `var(--r-${r})`,
                  }}
                />
                <code>--r-{r}</code>
                <span className="small mut">{desc}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="panel">
        <h2>Botões</h2>
        <div className="chips">
          <button type="button" className="btn btn-primary">
            <Icon name="plus" size={16} />
            Primário
          </button>
          <button type="button" className="btn">Secundário</button>
          <button type="button" className="btn btn-ghost">Discreto</button>
          <button type="button" className="btn btn-danger">
            <Icon name="trash" size={16} />
            Excluir
          </button>
          <button type="button" className="btn btn-sm">Pequeno</button>
          <button type="button" className="btn btn-icon" aria-label="Editar">
            <Icon name="edit" size={16} />
          </button>
          <button type="button" className="gbtn">
            <GoogleLogo size={20} />
            Fazer login com o Google
          </button>
        </div>
        <p className="note">Um botão primário por área. Altura mínima de toque 44 px.</p>
      </section>

      <div className="split">
        <section className="panel">
          <h2>Campos e seleção</h2>
          <div className="fgrid">
            <div className="field">
              <label className="field-label" htmlFor="ds-i">Campo de texto</label>
              <input id="ds-i" placeholder="Ex.: pedido de sexta" />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ds-s">Lista</label>
              <select id="ds-s" defaultValue="Custo fixo">
                <option>Custo fixo</option>
                <option>Lazer</option>
              </select>
            </div>
          </div>
          <div className="seg" style={{ alignSelf: 'flex-start' }}>
            <button type="button" className="seg-btn active" aria-pressed="true">Saída</button>
            <button type="button" className="seg-btn" aria-pressed="false">Entrada</button>
          </div>
          <div className="chips">
            <button type="button" className="chip active" aria-pressed="true">iFood</button>
            <button type="button" className="chip" aria-pressed="false">Mercado</button>
            <button type="button" className="tag">
              Aluguel <Icon name="edit" size={12} />
            </button>
            <span className="tag off">Desativada</span>
          </div>
          <div className="row wrap">
            <button type="button" className="swatch" aria-pressed="true" style={{ background: '#820AD1' }} aria-label="Roxo" />
            <button type="button" className="swatch" aria-pressed="false" style={{ background: '#EC7000' }} aria-label="Laranja" />
            <span className="swatch custom">
              <span>+</span>
              <input type="color" defaultValue="#0E6655" aria-label="Outra cor" />
            </span>
            <span className="small mut">Cor livre</span>
          </div>
        </section>

        <section className="panel">
          <h2>Estados e dados</h2>
          <div className="row wrap" style={{ gap: 12 }}>
            <span className="st"><Icon name="clock" size={13} />previsto</span>
            <span className="st"><Icon name="wave" size={13} />estimado</span>
            <span className="st ok"><Icon name="check" size={13} />dentro</span>
            <span className="st bad"><Icon name="alert" size={13} />passou</span>
            <span className="badge">Mês atual</span>
            <span className="lockb"><Icon name="lock" size={12} />Obrigatória</span>
          </div>
          <div className="chart-legend" style={{ margin: 0 }}>
            <span><i className="swl" style={{ background: 'var(--s-magenta)' }} />Realizado</span>
            <span><i className="swl prev" style={{ '--c': 'var(--s-magenta)' } as CSSProperties} />Previsto</span>
            <span><i className="mark" style={{ position: 'static', display: 'inline-block', height: 12 }} />Alvo ou teto</span>
          </div>
          <div className="bar">
            <span style={{ width: '55%', background: 'var(--s-magenta)' }} />
            <span className="prev" style={{ width: '20%', '--c': 'var(--s-magenta)' } as CSSProperties} />
            <span className="mark" style={{ left: '70%' }} />
          </div>
          <p className="note">Barras horizontais para comparar partes de um todo e metas lado a lado.</p>
        </section>
      </div>

      <section className="panel">
        <h2>Avisos</h2>
        <div className="alerts">
          <div className="alert late"><span className="ai"><Icon name="alert" size={18} /></span><span className="at"><strong>Atraso:</strong> um previsto passou da data.</span></div>
          <div className="alert"><span className="ai"><Icon name="clock" size={18} /></span><span className="at"><strong>Informação:</strong> previsto para hoje ou sincronização.</span></div>
          <div className="alert ok"><span className="ai"><Icon name="check" size={18} /></span><span className="at"><strong>Sucesso:</strong> confirmado, tudo em dia.</span></div>
          <div className="alert cel"><span className="ai"><Icon name="trophy" size={18} /></span><span className="at"><strong>Conquista:</strong> marco ou meta alcançada.</span></div>
        </div>
      </section>

      <section className="panel">
        <h2>Ícones ({ICON_NAMES.length})</h2>
        <div className="dsgrid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(92px,1fr))' }}>
          {ICON_NAMES.map((k) => (
            <div
              key={k}
              className="col"
              style={{ alignItems: 'center', gap: 6, padding: 10, border: '1px solid var(--line)', borderRadius: 10 }}
            >
              <Icon name={k} size={22} />
              <code className="mut">{k}</code>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
