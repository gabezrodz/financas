import { SHEET_SCHEMAS, SHEET_NAMES } from '../domain/schema.js';
import { APP_CONFIG } from '../config.js';
import { createEmptyState } from './local-adapter.js';
import { AuthExpiredError } from './auth.js';

const NUMERIC_COLS = new Set([
  'valor', 'ordem', 'dia_fechamento', 'valor_estimado', 'dia_vencimento',
  'total_parcelas', 'parcela_inicial', 'valor_teto', 'valor_alvo', 'valor_atual',
  'saldo_inicial', 'saldo',
]);
const BOOL_COLS = new Set(['ativa', 'ativo', 'valor_variavel']);

export function rowToObject(sheetName, row = []) {
  const cols = SHEET_SCHEMAS[sheetName];
  if (!cols) throw new Error(`Aba desconhecida: ${sheetName}`);
  const obj = {};
  cols.forEach((col, i) => {
    const raw = row[i] ?? '';
    if (BOOL_COLS.has(col)) {
      obj[col] = raw === true || String(raw).toLowerCase() === 'true' || raw === '1';
    } else if (NUMERIC_COLS.has(col)) {
      if (raw === '' || raw === null || raw === undefined) {
        obj[col] = col === 'total_parcelas' ? null : col === 'dia_fechamento' ? '' : 0;
      } else {
        obj[col] = Number(raw);
      }
    } else {
      obj[col] = String(raw);
    }
  });
  return obj;
}

export function objectToRow(sheetName, obj = {}) {
  const cols = SHEET_SCHEMAS[sheetName];
  if (!cols) throw new Error(`Aba desconhecida: ${sheetName}`);
  return cols.map((col) => {
    const val = obj[col];
    if (val === null || val === undefined) return '';
    if (typeof val === 'boolean') return val ? 'true' : 'false';
    return val;
  });
}

export function createGoogleSheetsAdapter({
  auth,
  fetchImpl = globalThis.fetch?.bind(globalThis),
  spreadsheetTitle = APP_CONFIG.spreadsheetTitle,
  storage = globalThis.localStorage,
  spreadsheetKey = 'financas_spreadsheet_id',
} = {}) {
  let spreadsheetId = storage?.getItem(spreadsheetKey) || null;

  async function apiFetch(url, options = {}, retried = false) {
    const token = retried ? await auth.refreshSilently() : await auth.ensureToken();
    const res = await fetchImpl(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    if (res.status === 401) {
      if (!retried) return apiFetch(url, options, true);
      throw new AuthExpiredError();
    }
    if (!res.ok) {
      const msg = res.text ? await res.text() : `HTTP ${res.status}`;
      throw new Error(`Google API erro (${res.status}): ${msg}`);
    }
    return res.json();
  }

  async function ensureSpreadsheet() {
    if (spreadsheetId) return spreadsheetId;

    const q = encodeURIComponent(
      `name = '${spreadsheetTitle.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`
    );
    const search = await apiFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`);
    if (search.files?.length > 0) {
      spreadsheetId = search.files[0].id;
      storage?.setItem(spreadsheetKey, spreadsheetId);
      return spreadsheetId;
    }

    // Cria planilha padrão com as 9 abas exatas
    const created = await apiFetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: spreadsheetTitle, locale: 'pt_BR' },
        sheets: SHEET_NAMES.map((title) => ({ properties: { title } })),
      }),
    });
    spreadsheetId = created.spreadsheetId;
    storage?.setItem(spreadsheetKey, spreadsheetId);

    const initial = createEmptyState();
    const data = SHEET_NAMES.map((name) => ({
      range: `${name}!A1`,
      values: [SHEET_SCHEMAS[name], ...initial[name].map((item) => objectToRow(name, item))],
    }));

    await apiFetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({ valueInputOption: 'RAW', data }),
    });

    return spreadsheetId;
  }

  async function loadAll() {
    const id = await ensureSpreadsheet();
    const ranges = SHEET_NAMES.map((n) => `ranges=${encodeURIComponent(`${n}!A1:Z5000`)}`).join('&');
    const res = await apiFetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values:batchGet?${ranges}`);
    const out = createEmptyState();
    const valueRanges = res.valueRanges || [];
    SHEET_NAMES.forEach((name, idx) => {
      const rows = valueRanges[idx]?.values || [];
      // Pula linha 0 (cabeçalho)
      out[name] = rows.slice(1).filter((r) => r.some((cell) => cell !== '')).map((r) => rowToObject(name, r));
    });
    return out;
  }

  async function saveSheet(sheetName, items) {
    const id = await ensureSpreadsheet();
    const header = SHEET_SCHEMAS[sheetName];
    const values = [header, ...(items || []).map((item) => objectToRow(sheetName, item))];

    await apiFetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(`${sheetName}!A1:Z5000`)}:clear`, {
      method: 'POST',
      body: '{}',
    });
    await apiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(`${sheetName}!A1`)}?valueInputOption=RAW`,
      {
        method: 'PUT',
        body: JSON.stringify({ values }),
      }
    );
  }

  return {
    mode: 'sheets',
    getSpreadsheetId: () => spreadsheetId,
    ensureSpreadsheet,
    loadAll,
    saveSheet,
    async saveAll(state) {
      for (const name of SHEET_NAMES) {
        await saveSheet(name, state[name]);
      }
    },
  };
}
