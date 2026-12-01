import { SHEET_SCHEMAS, SHEET_NAMES } from '../schema.js';
import { calcularAbasFaltantes, migrarEstadoV1ParaV2 } from '../migrations.js';
import { parseValorBRL } from '../../features/lancamentos/lancamentos-domain.js';
import { APP_CONFIG } from '../../config.js';
import { createEmptyState } from './local-adapter.js';
import { AuthExpiredError } from '../auth.js';

export class GoogleApiError extends Error {
  constructor(message, { status = 0, details = '' } = {}) {
    super(message);
    this.name = 'GoogleApiError';
    this.status = status;
    this.details = details;
  }
}

function parseGoogleErrorText(raw, status) {
  let details = raw || `HTTP ${status}`;
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) details = parsed.error.message;
  } catch {
    // resposta não-JSON
  }
  if (status === 403 && /has not been used in project|is disabled/i.test(details)) {
    return {
      message: `Google Sheets API não está ativada no projeto do Google Cloud. Ative a Google Sheets API e recarregue. (${details})`,
      details,
    };
  }
  if (status === 403) {
    return {
      message: `Acesso negado pela Google API (403). Verifique se a Google Sheets API está ativada e se você marcou a permissão do Google Drive ao entrar. (${details})`,
      details,
    };
  }
  return { message: `Google API erro (${status}): ${details}`, details };
}

const NUMERIC_COLS = new Set([
  'valor', 'ordem', 'dia_fechamento', 'valor_estimado', 'dia_vencimento',
  'total_parcelas', 'parcela_inicial', 'valor_teto', 'valor_alvo', 'valor_atual',
  'saldo_inicial', 'saldo',
]);
const BOOL_COLS = new Set(['ativa', 'ativo', 'valor_variavel', 'obrigatoria', 'visto']);

function parseSheetNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const direct = Number(raw);
  if (Number.isFinite(direct)) return direct;
  try {
    return parseValorBRL(String(raw), { allowZero: true });
  } catch {
    return 0;
  }
}

export function rowToObject(sheetName, row = []) {
  const cols = SHEET_SCHEMAS[sheetName];
  if (!cols) throw new Error(`Aba desconhecida: ${sheetName}`);
  const obj = {};
  cols.forEach((col, i) => {
    const raw = row[i] ?? '';
    if (BOOL_COLS.has(col)) {
      obj[col] = raw === true || raw === 1 || String(raw).toLowerCase() === 'true' || raw === '1';
    } else if (NUMERIC_COLS.has(col)) {
      if (raw === '' || raw === null || raw === undefined) {
        obj[col] = col === 'total_parcelas' ? null : col === 'dia_fechamento' ? '' : 0;
      } else {
        obj[col] = parseSheetNumber(raw);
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
  let ensurePromise = null;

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
      const raw = res.text ? await res.text() : `HTTP ${res.status}`;
      const { message, details } = parseGoogleErrorText(raw, res.status);
      throw new GoogleApiError(message, { status: res.status, details });
    }
    return res.json();
  }

  async function ensureSpreadsheet() {
    if (spreadsheetId) return spreadsheetId;
    if (ensurePromise) return ensurePromise;

    ensurePromise = (async () => {
      const q = encodeURIComponent(
        `name = '${spreadsheetTitle.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`
      );
      const search = await apiFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`);
      if (search.files?.length > 0) {
        spreadsheetId = search.files[0].id;
        storage?.setItem(spreadsheetKey, spreadsheetId);
        return spreadsheetId;
      }

      const created = await apiFetch('https://sheets.googleapis.com/v4/spreadsheets', {
        method: 'POST',
        body: JSON.stringify({
          properties: { title: spreadsheetTitle, locale: 'pt_BR' },
          sheets: SHEET_NAMES.map((title) => ({ properties: { title } })),
        }),
      });
      const newId = created.spreadsheetId;

      const initial = createEmptyState();
      const data = SHEET_NAMES.map((name) => ({
        range: `${name}!A1`,
        values: [SHEET_SCHEMAS[name], ...initial[name].map((item) => objectToRow(name, item))],
      }));

      await apiFetch(`https://sheets.googleapis.com/v4/spreadsheets/${newId}/values:batchUpdate`, {
        method: 'POST',
        body: JSON.stringify({ valueInputOption: 'RAW', data }),
      });

      spreadsheetId = newId;
      storage?.setItem(spreadsheetKey, spreadsheetId);
      return spreadsheetId;
    })();

    try {
      return await ensurePromise;
    } finally {
      ensurePromise = null;
    }
  }

  async function ensureSchemaUpToDate(id) {
    const meta = await apiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=sheets.properties.title`
    );
    const existingTitles = (meta?.sheets || []).map((s) => s?.properties?.title).filter(Boolean);
    const missing = calcularAbasFaltantes(existingTitles);
    if (missing.length === 0) return [];

    await apiFetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        requests: missing.map((title) => ({ addSheet: { properties: { title } } })),
      }),
    });

    await apiFetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: missing.map((name) => ({ range: `${name}!A1`, values: [SHEET_SCHEMAS[name]] })),
      }),
    });
    return missing;
  }

  async function loadAll() {
    const id = await ensureSpreadsheet();
    const ranges = SHEET_NAMES.map((n) => `ranges=${encodeURIComponent(n)}`).join('&');
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${id}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`;
    let res;
    try {
      res = await apiFetch(url);
    } catch (err) {
      // Planilha v1 existente ainda sem as novas abas v2 -> migração aditiva automática
      if (err instanceof GoogleApiError && err.status === 400) {
        const added = await ensureSchemaUpToDate(id);
        if (added.length > 0) {
          res = await apiFetch(url);
        } else {
          throw err;
        }
      } else {
        throw err;
      }
    }
    const out = createEmptyState();
    const valueRanges = res.valueRanges || [];
    SHEET_NAMES.forEach((name, idx) => {
      const rows = valueRanges[idx]?.values || [];
      out[name] = rows.slice(1).filter((r) => r.some((cell) => cell !== '')).map((r) => rowToObject(name, r));
    });
    return migrarEstadoV1ParaV2(out).state;
  }

  async function saveSheet(sheetName, items) {
    const id = await ensureSpreadsheet();
    const header = SHEET_SCHEMAS[sheetName];
    const values = [header, ...(items || []).map((item) => objectToRow(sheetName, item))];

    // Grava primeiro via PUT; só limpa linhas excedentes depois para nunca zerar a aba em falha intermediária
    await apiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(`${sheetName}!A1`)}?valueInputOption=RAW`,
      {
        method: 'PUT',
        body: JSON.stringify({ values }),
      }
    );
    const clearRange = `${sheetName}!A${values.length + 1}:Z`;
    await apiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(clearRange)}:clear`,
      {
        method: 'POST',
        body: '{}',
      }
    );
  }

  return {
    mode: 'sheets',
    getSpreadsheetId: () => spreadsheetId,
    ensureSpreadsheet,
    ensureSchemaUpToDate,
    loadAll,
    saveSheet,
    async saveAll(state) {
      for (const name of SHEET_NAMES) {
        await saveSheet(name, state[name]);
      }
    },
  };
}
