import { GRUPOS } from '../../core/schema.js';
import { ICON_NAMES, GOOGLE_LOGO_SVG, icon } from '../../shared/icons.js';
import { escapeHtml } from '../../shared/format.js';

function renderTokenSwatch(cssVar, label) {
  return `
    <div class="dsc">
      <div class="s" style="background:var(${cssVar});"></div>
      <div class="t">
        <strong>${escapeHtml(label)}</strong>
        <code class="mut">${escapeHtml(cssVar)}</code>
      </div>
    </div>
  `;
}

export async function renderDesignView(root) {
  const surfaceTokens = [
    ['--page', 'Fundo da página'],
    ['--surface', 'Painel'],
    ['--sunken', 'Superfície rebaixada'],
    ['--line', 'Borda sutil'],
    ['--line-strong', 'Borda forte'],
    ['--ink', 'Tinta principal'],
    ['--ink-2', 'Tinta de apoio'],
  ];

  const semanticTokens = [
    ['--accent', 'Marca (ação primária)'],
    ['--accent-soft', 'Marca suave'],
    ['--pos', 'Positivo / entradas'],
    ['--neg', 'Alerta / atraso / erro'],
    ['--info', 'Informação'],
    ['--cel', 'Conquista / edição manual'],
  ];

  const seriesTokens = [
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

  const typeSamples = [
    ['big-num', '36px', 'R$ 1.500.000', 'Valor de destaque, Space Grotesk 600'],
    ['', '28px', 'Liberdade financeira', 'Título da página, Inter 600'],
    ['', '16px', 'Gastos por grupo × alvo', 'Título de painel, Inter 600'],
    ['', '14px', 'Registre entradas e saídas mês a mês.', 'Texto, Inter 400'],
    ['', '12px', 'Custo fixo, Aluguel, Pix', 'Apoio, Inter 400'],
  ];

  root.innerHTML = `
    <section class="panel">
      <div class="hrow">
        <div>
          <h2>Cores de superfície e semântica</h2>
          <p class="note">Alterne entre tema claro e escuro para validar os tokens ao vivo. Saídas normais usam <code>--ink</code>; <code>--neg</code> fica reservado para atrasos e estouros.</p>
        </div>
      </div>
      <div class="dsgrid">
        ${surfaceTokens.map(([v, l]) => renderTokenSwatch(v, l)).join('')}
        ${semanticTokens.map(([v, l]) => renderTokenSwatch(v, l)).join('')}
      </div>
    </section>

    <section class="panel">
      <div>
        <h2>Cores de dados</h2>
        <p class="note">Validadas nos dois temas: separação para daltonismo &Delta;E &ge; 8, diferença visível &ge; 15 entre vizinhas e contraste &ge; 3:1 sobre o painel.</p>
      </div>
      <div class="dsgrid">
        ${seriesTokens.map(([v, l]) => renderTokenSwatch(v, l)).join('')}
      </div>
    </section>

    <div class="split">
      <section class="panel">
        <h2>Tipografia</h2>
        <div class="col" style="gap:14px;">
          ${typeSamples.map(([cls, size, sample, desc]) => `
            <div class="col" style="gap:2px;">
              <span class="${cls}" style="font-size:${size};font-weight:${cls ? 600 : (size === '14px' || size === '12px' ? 400 : 600)};">${sample}</span>
              <span class="small mut">${size} · ${desc}</span>
            </div>
          `).join('')}
        </div>
      </section>

      <section class="panel">
        <h2>Espaçamento e raios</h2>
        <div class="col" style="gap:8px;">
          ${[1, 2, 3, 4, 5, 6, 8].map((n) => `
            <div class="row">
              <code style="width:72px;">--sp-${n}</code>
              <span style="height:10px;width:${n * 4}px;background:var(--accent);border-radius:3px;"></span>
              <span class="small mut">${n * 4}px</span>
            </div>
          `).join('')}
        </div>
        <div class="row wrap" style="gap:14px;margin-top:8px;">
          ${[['sm', 'campos pequenos'], ['md', 'botões e campos'], ['lg', 'painéis'], ['full', 'chips e selos']].map(([r, desc]) => `
            <div class="col" style="align-items:center;gap:4px;">
              <span style="width:48px;height:48px;background:var(--sunken);border:1px solid var(--line-strong);border-radius:var(--r-${r});"></span>
              <code>--r-${r}</code>
              <span class="small mut">${desc}</span>
            </div>
          `).join('')}
        </div>
      </section>
    </div>

    <section class="panel">
      <h2>Botões</h2>
      <div class="chips">
        <button type="button" class="btn btn-primary">${icon('plus', 16)}Primário</button>
        <button type="button" class="btn">Secundário</button>
        <button type="button" class="btn btn-ghost">Discreto</button>
        <button type="button" class="btn btn-danger">${icon('trash', 16)}Excluir</button>
        <button type="button" class="btn btn-sm">Pequeno</button>
        <button type="button" class="btn btn-icon" aria-label="Editar">${icon('edit', 16)}</button>
        <button type="button" class="gbtn">${GOOGLE_LOGO_SVG}Fazer login com o Google</button>
      </div>
      <p class="note">Um botão primário por área. Altura mínima de toque 44 px.</p>
    </section>

    <div class="split">
      <section class="panel">
        <h2>Campos e seleção</h2>
        <div class="fgrid">
          <div class="field">
            <label class="field-label" for="ds-i">Campo de texto</label>
            <input id="ds-i" placeholder="Ex.: pedido de sexta">
          </div>
          <div class="field">
            <label class="field-label" for="ds-s">Lista</label>
            <select id="ds-s"><option>Custo fixo</option><option>Lazer</option></select>
          </div>
        </div>
        <div class="seg" style="align-self:flex-start;">
          <button type="button" class="seg-btn active" aria-pressed="true">Saída</button>
          <button type="button" class="seg-btn" aria-pressed="false">Entrada</button>
        </div>
        <div class="chips">
          <button type="button" class="chip active" aria-pressed="true">iFood</button>
          <button type="button" class="chip" aria-pressed="false">Mercado</button>
          <button type="button" class="tag">Aluguel ${icon('edit', 12)}</button>
          <span class="tag off">Desativada</span>
        </div>
        <div class="row wrap">
          <button type="button" class="swatch" aria-pressed="true" style="background:#820AD1;" aria-label="Roxo"></button>
          <button type="button" class="swatch" aria-pressed="false" style="background:#EC7000;" aria-label="Laranja"></button>
          <span class="swatch custom"><span>+</span><input type="color" value="#0E6655" aria-label="Outra cor"></span>
          <span class="small mut">Cor livre</span>
        </div>
      </section>

      <section class="panel">
        <h2>Estados e dados</h2>
        <div class="row wrap" style="gap:12px;">
          <span class="st">${icon('clock', 13)}previsto</span>
          <span class="st">${icon('wave', 13)}estimado</span>
          <span class="st ok">${icon('check', 13)}dentro</span>
          <span class="st bad">${icon('alert', 13)}passou</span>
          <span class="badge">Mês atual</span>
          <span class="lockb">${icon('lock', 12)}Obrigatória</span>
        </div>
        <div class="chart-legend" style="margin:0;">
          <span><i class="swl" style="background:var(--s-magenta);"></i>Realizado</span>
          <span><i class="swl prev" style="--c:var(--s-magenta);"></i>Previsto</span>
          <span><i class="mark" style="position:static;display:inline-block;height:12px;"></i>Alvo ou teto</span>
        </div>
        <div class="bar">
          <span style="width:55%;background:var(--s-magenta);"></span>
          <span class="prev" style="width:20%;--c:var(--s-magenta);"></span>
          <span class="mark" style="left:70%;"></span>
        </div>
        <p class="note">Barras para comparar, rosca clicável para partes de um todo com até 6 fatias.</p>
      </section>
    </div>

    <section class="panel">
      <h2>Avisos</h2>
      <div class="alerts">
        <div class="alert late"><span class="ai">${icon('alert', 18)}</span><span class="at"><strong>Atraso:</strong> um previsto passou da data.</span></div>
        <div class="alert"><span class="ai">${icon('clock', 18)}</span><span class="at"><strong>Informação:</strong> previsto para hoje ou sincronização.</span></div>
        <div class="alert ok"><span class="ai">${icon('check', 18)}</span><span class="at"><strong>Sucesso:</strong> confirmado, tudo em dia.</span></div>
        <div class="alert cel"><span class="ai">${icon('trophy', 18)}</span><span class="at"><strong>Conquista:</strong> marco ou meta alcançada.</span></div>
      </div>
    </section>

    <section class="panel">
      <h2>Ícones (${ICON_NAMES.length})</h2>
      <div class="dsgrid" style="grid-template-columns:repeat(auto-fill,minmax(92px,1fr));">
        ${ICON_NAMES.map((k) => `
          <div class="col" style="align-items:center;gap:6px;padding:10px;border:1px solid var(--line);border-radius:10px;">
            ${icon(k, 22)}
            <code class="mut">${escapeHtml(k)}</code>
          </div>
        `).join('')}
      </div>
    </section>
  `;
}
