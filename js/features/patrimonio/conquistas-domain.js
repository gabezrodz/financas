import { MARCOS_PATRIMONIO_PADRAO } from '../../core/schema.js';
import { roundMoney } from '../lancamentos/lancamentos-domain.js';

function expandirMarcosAte(valor, marcosConfig) {
  const base = (Array.isArray(marcosConfig) && marcosConfig.length > 0 ? marcosConfig : MARCOS_PATRIMONIO_PADRAO)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  const lista = base.slice();
  const maxBase = lista[lista.length - 1] || 1_000_000;
  let nextM = Math.max(1_000_000, Math.ceil(maxBase / 1_000_000) * 1_000_000);
  if (nextM <= maxBase) nextM += 1_000_000;
  while (nextM <= valor + 1_000_000) {
    lista.push(nextM);
    nextM += 1_000_000;
  }
  return lista;
}

export function calcularProximoMarco(patrimonioTotal = 0, marcosConfig = MARCOS_PATRIMONIO_PADRAO) {
  const atual = roundMoney(Math.max(0, Number(patrimonioTotal) || 0));
  const lista = expandirMarcosAte(atual, marcosConfig);
  let anterior = 0;
  let proximo = lista[0] || 1000;
  for (const m of lista) {
    if (atual >= m) {
      anterior = m;
    } else {
      proximo = m;
      break;
    }
  }
  const span = Math.max(1, proximo - anterior);
  const progressoPct = Math.min(100, roundMoney(((atual - anterior) / span) * 100));
  return {
    anterior,
    proximo,
    progressoPct,
    falta: roundMoney(Math.max(0, proximo - atual)),
  };
}

export function avaliarConquistas({
  patrimonioTotal = 0,
  reservaValor = 0,
  reservaMinimo = 5000,
  reservaIdeal = 10000,
  metasComProgresso = [],
  conquistasExistentes = [],
  marcosConfig = MARCOS_PATRIMONIO_PADRAO,
  nowISO = new Date().toISOString(),
  makeId = (idx) => `cq-${Date.now().toString(36)}-${idx}`,
} = {}) {
  const existentes = conquistasExistentes || [];
  const chavesMarcoMeta = new Set(
    existentes
      .filter((c) => c.tipo === 'marco' || c.tipo === 'meta')
      .map((c) => `${c.tipo}|${c.ref}`)
  );
  const chavesReserva = new Set(
    existentes
      .filter((c) => c.tipo === 'reserva_minimo' || c.tipo === 'reserva_ideal')
      .map((c) => `${c.tipo}|${c.ref}|${Number(c.valor)}`)
  );
  const jaTemMarcos = existentes.some((c) => c.tipo === 'marco');

  const novas = [];
  let seq = 1;

  // 1. Marcos de patrimônio
  const pat = roundMoney(Math.max(0, Number(patrimonioTotal) || 0));
  const marcosAtingidos = expandirMarcosAte(pat, marcosConfig).filter(
    (m) => pat >= m && !chavesMarcoMeta.has(`marco|${m}`)
  );
  if (marcosAtingidos.length > 0) {
    const maior = marcosAtingidos[marcosAtingidos.length - 1];
    for (const m of marcosAtingidos) {
      // No primeiro uso (ou saltos múltiplos), só o maior marco fica visto=false para comemorar uma vez
      const comemorar = m === maior;
      novas.push({
        id: makeId(seq++),
        tipo: 'marco',
        ref: String(m),
        valor: m,
        atingido_em: nowISO,
        visto: !comemorar && (!jaTemMarcos || marcosAtingidos.length > 1),
      });
    }
  }

  // 2. Faixas da Reserva de emergência
  const resVal = roundMoney(Math.max(0, Number(reservaValor) || 0));
  if (reservaMinimo > 0 && resVal >= reservaMinimo && !chavesReserva.has(`reserva_minimo|minimo|${reservaMinimo}`)) {
    novas.push({
      id: makeId(seq++),
      tipo: 'reserva_minimo',
      ref: 'minimo',
      valor: reservaMinimo,
      atingido_em: nowISO,
      visto: false,
    });
  }
  if (reservaIdeal > 0 && resVal >= reservaIdeal && !chavesReserva.has(`reserva_ideal|ideal|${reservaIdeal}`)) {
    novas.push({
      id: makeId(seq++),
      tipo: 'reserva_ideal',
      ref: 'ideal',
      valor: reservaIdeal,
      atingido_em: nowISO,
      visto: false,
    });
  }

  // 3. Metas ativas alcançadas (exceto reserva obrigatória, já coberta acima)
  for (const m of metasComProgresso || []) {
    if (!m || m.ativa === false || m.obrigatoria) continue;
    const alvo = roundMoney(Number(m.valor_alvo) || 0);
    const atual = roundMoney(Number(m.valorAtual ?? m.valor_atual) || 0);
    if (alvo <= 0 || atual < alvo) continue;
    const ref = String(m.nome || m.id);
    if (chavesMarcoMeta.has(`meta|${ref}`)) continue;
    novas.push({
      id: makeId(seq++),
      tipo: 'meta',
      ref,
      valor: alvo,
      atingido_em: nowISO,
      visto: false,
    });
  }

  return novas;
}
