import {
  SHEET_SCHEMAS,
  SHEET_NAMES,
  SHEET_ROW_SCHEMAS,
  type AppState,
  type SheetName,
} from '../schema.ts';
import { calcularAbasFaltantes, migrarEstadoV1ParaV2 } from '../migrations.ts';
import { APP_CONFIG } from '../../config.ts';
import { createEmptyState } from './local-adapter.ts';
import { AuthExpiredError } from '../auth.ts';
import { apiActivity } from '../api-activity.ts';
import type { AuthProvider } from '../ports/auth-provider.ts';
import type { SheetRowWarning, StorageAdapter, StorageLike } from '../ports/storage-adapter.ts';

export class GoogleApiError extends Error {
  readonly status: number;
  readonly details: string;

  constructor(message: string, { status = 0, details = '' }: { status?: number; details?: string } = {}) {
    super(message);
    this.name = 'GoogleApiError';
    this.status = status;
    this.details = details;
  }
}

function parseGoogleErrorText(raw: string, status: number): { message: string; details: string } {
  let details = raw || `HTTP ${status}`;
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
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

export const SHEET_ALERT_TEXT =
  'ATENÇÃO: Não altere, exclua ou mova nenhum valor nesta planilha manualmente — isso pode quebrar o app. Faça todas as edições pelo aplicativo Minhas Finanças.';

export const SHEET_ALERT_STYLE = Object.freeze({
  backgroundColor: Object.freeze({ red: 0.992, green: 0.91, blue: 0.91 }), // #FDE8E8
  foregroundColor: Object.freeze({ red: 0.6, green: 0.106, blue: 0.106 }), // #991B1B (contraste ~6.7:1)
});

export function isAlertRow(row: readonly unknown[] = []): boolean {
  const first = String(row?.[0] ?? '').trim();
  return /^(?:⚠️\s*)?ATENÇÃO:/i.test(first);
}

export function isHeaderRow(sheetName: SheetName, row: readonly unknown[] = []): boolean {
  const cols: readonly string[] = SHEET_SCHEMAS[sheetName];
  if (!cols || !Array.isArray(row) || row.length === 0) return false;
  return String(row[0] ?? '').trim() === cols[0] && (cols.length === 1 || String(row[1] ?? '').trim() === cols[1]);
}

export function extractDataRows(sheetName: SheetName, rows: readonly unknown[][] = []): unknown[][] {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  let start = 0;
  if (isAlertRow(rows[start])) start += 1;
  if (start < rows.length && (isHeaderRow(sheetName, rows[start]) || start === 0)) start += 1;
  return rows
    .slice(start)
    .filter((r) => Array.isArray(r) && r.some((cell) => cell !== '' && cell !== null && cell !== undefined))
    .filter((r) => !isAlertRow(r) && !isHeaderRow(sheetName, r));
}

export function buildSheetValues<K extends SheetName>(sheetName: K, items: readonly AppState[K][number][] = []): unknown[][] {
  const header = SHEET_SCHEMAS[sheetName];
  if (!header) throw new Error(`Aba desconhecida: ${String(sheetName)}`);
  return [[SHEET_ALERT_TEXT], [...header], ...(items || []).map((item) => objectToRow(sheetName, item as Record<string, unknown>))];
}

export interface SheetMetaLike {
  sheetId?: number;
  title?: string;
  properties?: { sheetId?: number; title?: string };
}

export function buildAlertFormattingRequests(sheetsMeta: readonly SheetMetaLike[] = []): Record<string, unknown>[] {
  const requests: Record<string, unknown>[] = [];
  for (const sheet of sheetsMeta) {
    const props = sheet?.properties || sheet;
    const sheetId = props?.sheetId;
    const title = props?.title as SheetName | undefined;
    if (typeof sheetId !== 'number' || !title || !SHEET_SCHEMAS[title]) continue;
    const colSpan = Math.max(SHEET_SCHEMAS[title].length, 6);

    requests.push({
      unmergeCells: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 26 },
      },
    });
    requests.push({
      mergeCells: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: colSpan },
        mergeType: 'MERGE_ALL',
      },
    });
    requests.push({
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: colSpan },
        cell: {
          userEnteredFormat: {
            backgroundColor: SHEET_ALERT_STYLE.backgroundColor,
            verticalAlignment: 'MIDDLE',
            wrapStrategy: 'WRAP',
            textFormat: {
              foregroundColor: SHEET_ALERT_STYLE.foregroundColor,
              bold: true,
              fontSize: 10,
            },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,verticalAlignment,wrapStrategy,textFormat)',
      },
    });
    requests.push({
      repeatCell: {
        range: { sheetId, startRowIndex: 1, endRowIndex: 2, startColumnIndex: 0, endColumnIndex: SHEET_SCHEMAS[title].length },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.953, green: 0.961, blue: 0.949 },
            textFormat: { bold: true },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat.bold)',
      },
    });
    requests.push({
      updateDimensionProperties: {
        range: { sheetId, dimension: 'ROWS', startIndex: 0, endIndex: 1 },
        properties: { pixelSize: 38 },
        fields: 'pixelSize',
      },
    });
    requests.push({
      updateSheetProperties: {
        properties: { sheetId, gridProperties: { frozenRowCount: 2 } },
        fields: 'gridProperties.frozenRowCount',
      },
    });
  }
  return requests;
}

function parseSheetNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : Number.NaN;
  const str = String(raw ?? '').trim().replace(/^R\$\s*/i, '').replace(/\s+/g, '');
  if (!str) return Number.NaN;

  const neg = str.startsWith('-');
  const absStr = neg ? str.slice(1) : str;
  if (!absStr) return Number.NaN;

  // Rejeita formato misto americano "1,234.56"
  if (absStr.includes(',') && absStr.includes('.') && absStr.lastIndexOf('.') > absStr.lastIndexOf(',')) {
    return Number.NaN;
  }

  // Formato PT-BR com vírgula decimal ou separador de milhar "1.500" / "1.500,50"
  if (absStr.includes(',') || /^\d{1,3}(?:\.\d{3})+$/.test(absStr)) {
    const normalized = absStr.replace(/\./g, '').replace(',', '.');
    if (!/^\d+(?:\.\d+)?$/.test(normalized)) return Number.NaN;
    const num = Number(normalized);
    return Number.isFinite(num) ? (neg ? -num : num) : Number.NaN;
  }

  if (/^\d+(?:\.\d+)?$/.test(absStr)) {
    const num = Number(absStr);
    return Number.isFinite(num) ? (neg ? -num : num) : Number.NaN;
  }

  return Number.NaN;
}

function parseSheetBoolean(raw: unknown): unknown {
  if (typeof raw === 'boolean') return raw;
  if (raw === 1) return true;
  if (raw === 0) return false;
  const str = String(raw ?? '').trim().toLowerCase();
  if (str === 'true' || str === '1') return true;
  if (str === 'false' || str === '0' || str === '') return false;
  // Valor inválido (ex.: "sim", "INVALID") passa cru para o Zod acionar quarentena
  return raw;
}

export function rowToObject<K extends SheetName>(sheetName: K, row: readonly unknown[] = []): AppState[K][number] {
  const cols = SHEET_SCHEMAS[sheetName];
  if (!cols) throw new Error(`Aba desconhecida: ${String(sheetName)}`);
  const obj: Record<string, unknown> = {};
  cols.forEach((col, i) => {
    const raw = row[i] ?? '';
    if (BOOL_COLS.has(col)) {
      obj[col] = parseSheetBoolean(raw);
    } else if (NUMERIC_COLS.has(col) && !(sheetName === 'Config' && col === 'valor')) {
      if (raw === '' || raw === null || raw === undefined) {
        obj[col] = col === 'total_parcelas' ? null : col === 'dia_fechamento' ? '' : 0;
      } else {
        obj[col] = parseSheetNumber(raw);
      }
    } else {
      obj[col] = String(raw);
    }
  });
  return obj as AppState[K][number];
}

export function validateSheetRow<K extends SheetName>(
  sheetName: K,
  rawRow: readonly unknown[]
): { ok: true; data: AppState[K][number] } | { ok: false; reason: string } {
  const coerced = rowToObject(sheetName, rawRow);
  const schema = SHEET_ROW_SCHEMAS[sheetName];
  const parsed = schema.safeParse(coerced);
  if (parsed.success) {
    return { ok: true, data: parsed.data as AppState[K][number] };
  }
  const firstIssue = parsed.error.issues[0];
  const pathStr = firstIssue?.path?.length ? firstIssue.path.join('.') : 'linha';
  return {
    ok: false,
    reason: `${pathStr}: ${firstIssue?.message || 'valor inválido'}`,
  };
}

export function objectToRow(sheetName: SheetName, obj: Record<string, unknown> = {}): unknown[] {
  const cols = SHEET_SCHEMAS[sheetName];
  if (!cols) throw new Error(`Aba desconhecida: ${String(sheetName)}`);
  return cols.map((col) => {
    const val = obj[col];
    if (val === null || val === undefined) return '';
    if (typeof val === 'boolean') return val ? 'true' : 'false';
    return val;
  });
}

export interface FetchResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text?(): Promise<string>;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<FetchResponseLike>;

export interface CreateGoogleSheetsAdapterOptions {
  auth: Pick<AuthProvider, 'ensureToken' | 'refreshSilently'>;
  fetchImpl?: FetchLike;
  spreadsheetTitle?: string;
  storage?: StorageLike | null;
  spreadsheetKey?: string;
}

export function createGoogleSheetsAdapter({
  auth,
  fetchImpl = globalThis.fetch?.bind(globalThis) as unknown as FetchLike,
  spreadsheetTitle = APP_CONFIG.spreadsheetTitle,
  storage = globalThis.localStorage,
  spreadsheetKey = 'financas_spreadsheet_id',
}: CreateGoogleSheetsAdapterOptions): StorageAdapter {
  let spreadsheetId: string | null = storage?.getItem(spreadsheetKey) || null;
  let ensurePromise: Promise<string> | null = null;
  let quarantinedWarnings: SheetRowWarning[] = [];
  let quarantinedSheets = new Set<SheetName>();
  const lastRowCountBySheet = new Map<SheetName, number>();

  async function apiFetch<T = Record<string, unknown>>(
    url: string,
    options: RequestInit = {},
    retried = false
  ): Promise<T> {
    return apiActivity.track(async () => {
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
        if (!retried) return apiFetch<T>(url, options, true);
        throw new AuthExpiredError();
      }
      if (!res.ok) {
        const raw = res.text ? await res.text() : `HTTP ${res.status}`;
        const { message, details } = parseGoogleErrorText(raw, res.status);
        throw new GoogleApiError(message, { status: res.status, details });
      }
      return (await res.json()) as T;
    });
  }

  async function applyAlertFormatting(id: string, sheetsMeta: readonly SheetMetaLike[] = []): Promise<void> {
    const requests = buildAlertFormattingRequests(sheetsMeta);
    if (requests.length === 0) return;
    await apiFetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({ requests }),
    });
  }

  async function ensureSpreadsheet(): Promise<string> {
    if (spreadsheetId) return spreadsheetId;
    if (ensurePromise) return ensurePromise;

    ensurePromise = (async () => {
      const q = encodeURIComponent(
        `name = '${spreadsheetTitle.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`
      );
      const search = await apiFetch<{ files?: Array<{ id: string; name: string }> }>(
        `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`
      );
      if (search.files && search.files.length > 0) {
        spreadsheetId = search.files[0].id;
        storage?.setItem(spreadsheetKey, spreadsheetId);
        return spreadsheetId;
      }

      const created = await apiFetch<{ spreadsheetId: string; sheets?: SheetMetaLike[] }>(
        'https://sheets.googleapis.com/v4/spreadsheets',
        {
          method: 'POST',
          body: JSON.stringify({
            properties: { title: spreadsheetTitle, locale: 'pt_BR' },
            sheets: SHEET_NAMES.map((title) => ({ properties: { title } })),
          }),
        }
      );
      const newId = created.spreadsheetId;

      const initial = createEmptyState();
      const data = SHEET_NAMES.map((name) => ({
        range: `${name}!A1`,
        values: buildSheetValues(name, initial[name]),
      }));

      await apiFetch(`https://sheets.googleapis.com/v4/spreadsheets/${newId}/values:batchUpdate`, {
        method: 'POST',
        body: JSON.stringify({ valueInputOption: 'RAW', data }),
      });

      if (Array.isArray(created.sheets) && created.sheets.length > 0) {
        try {
          await applyAlertFormatting(newId, created.sheets);
        } catch {
          // Formatação visual é complementar; nunca bloqueia criação da planilha
        }
      }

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

  async function ensureSchemaUpToDate(id: string): Promise<SheetName[]> {
    const meta = await apiFetch<{ sheets?: SheetMetaLike[] }>(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=sheets.properties.title,sheets.properties.sheetId`
    );
    const existingTitles = (meta?.sheets || []).map((s) => s?.properties?.title || '').filter(Boolean);
    const missing = calcularAbasFaltantes(existingTitles);
    if (missing.length === 0) return [];

    const addRes = await apiFetch<{ replies?: Array<{ addSheet?: { properties?: SheetMetaLike } }> }>(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missing.map((title) => ({ addSheet: { properties: { title } } })),
        }),
      }
    );

    await apiFetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: missing.map((name) => ({ range: `${name}!A1`, values: buildSheetValues(name, []) })),
      }),
    });

    const addedSheets = (addRes?.replies || [])
      .map((r) => r?.addSheet?.properties)
      .filter((p): p is SheetMetaLike => Boolean(p));
    if (addedSheets.length > 0) {
      try {
        await applyAlertFormatting(id, addedSheets);
      } catch {
        // Formatação visual complementar
      }
    }
    return missing;
  }

  async function backfillAlertRows(id: string, tabsToUpgrade: readonly SheetName[], parsedState: AppState): Promise<void> {
    if (tabsToUpgrade.length === 0) return;
    await apiFetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: tabsToUpgrade.map((name) => ({
          range: `${name}!A1`,
          values: buildSheetValues(name, parsedState[name]),
        })),
      }),
    });
    const meta = await apiFetch<{ sheets?: SheetMetaLike[] }>(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=sheets.properties.title,sheets.properties.sheetId`
    );
    const targetSet = new Set<string>(tabsToUpgrade);
    const sheetsToFormat = (meta?.sheets || []).filter((s) => s?.properties?.title && targetSet.has(s.properties.title));
    await applyAlertFormatting(id, sheetsToFormat);
  }

  async function loadAll(retried404 = false): Promise<AppState> {
    const id = await ensureSpreadsheet();
    const ranges = SHEET_NAMES.map((n) => `ranges=${encodeURIComponent(n)}`).join('&');
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${id}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`;
    let res: { valueRanges?: Array<{ values?: unknown[][] }> };
    try {
      res = await apiFetch(url);
    } catch (err) {
      if (err instanceof GoogleApiError && err.status === 404 && !retried404) {
        spreadsheetId = null;
        ensurePromise = null;
        lastRowCountBySheet.clear();
        try {
          storage?.removeItem(spreadsheetKey);
        } catch {
          // ignora
        }
        return loadAll(true);
      }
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
    const tabsMissingAlert: SheetName[] = [];
    const nextWarnings: SheetRowWarning[] = [];
    const nextQuarantined = new Set<SheetName>();

    SHEET_NAMES.forEach((name, idx) => {
      const rows = valueRanges[idx]?.values || [];
      lastRowCountBySheet.set(name, rows.length);
      const dataRows = extractDataRows(name, rows);
      const validItems: unknown[] = [];
      const offset = isAlertRow(rows[0]) ? 3 : 2;
      dataRows.forEach((rawRow, rowIdx) => {
        const check = validateSheetRow(name, rawRow);
        if (check.ok) {
          validItems.push(check.data);
        } else {
          nextWarnings.push({ sheet: name, rowIndex: offset + rowIdx, reason: check.reason });
          nextQuarantined.add(name);
        }
      });
      (out as unknown as Record<string, unknown>)[name] = validItems;

      // Só faz backfill automático se a aba não tiver linhas em quarentena (nunca sobrescreve dado corrompido)
      if (valueRanges[idx] && rows.length > 0 && !isAlertRow(rows[0]) && !nextQuarantined.has(name)) {
        tabsMissingAlert.push(name);
      }
    });

    quarantinedWarnings = nextWarnings;
    quarantinedSheets = nextQuarantined;

    if (tabsMissingAlert.length > 0) {
      try {
        await backfillAlertRows(id, tabsMissingAlert, out);
      } catch {
        // Não bloqueia leitura caso o backfill/formatação falhe temporariamente
      }
    }
    return migrarEstadoV1ParaV2(out).state;
  }

  async function saveSheet<K extends SheetName>(sheetName: K, items: AppState[K]): Promise<void> {
    if (quarantinedSheets.has(sheetName)) {
      throw new Error(
        `A aba "${sheetName}" contém linhas inválidas editadas manualmente na planilha. Corrija-as no Google Sheets e recarregue antes de salvar para evitar perda de dados.`
      );
    }
    const id = await ensureSpreadsheet();
    const values = buildSheetValues(sheetName, items);
    const activeRowCount = values.length;
    const prevRowCount = lastRowCountBySheet.get(sheetName);

    // Se conhecemos o total de linhas anterior, preenchemos linhas excedentes com '' no MESMO PUT (1 requisição atômica)
    if (prevRowCount !== undefined) {
      const payloadValues = values.slice();
      if (prevRowCount > activeRowCount) {
        const emptyRow = SHEET_SCHEMAS[sheetName].map(() => '');
        for (let i = activeRowCount; i < prevRowCount; i += 1) {
          payloadValues.push(emptyRow);
        }
      }
      await apiFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(`${sheetName}!A1`)}?valueInputOption=RAW`,
        {
          method: 'PUT',
          body: JSON.stringify({ values: payloadValues }),
        }
      );
      lastRowCountBySheet.set(sheetName, activeRowCount);
      return;
    }

    await apiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(`${sheetName}!A1`)}?valueInputOption=RAW`,
      {
        method: 'PUT',
        body: JSON.stringify({ values }),
      }
    );
    const clearRange = `${sheetName}!A${activeRowCount + 1}:Z`;
    await apiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(clearRange)}:clear`,
      {
        method: 'POST',
        body: '{}',
      }
    );
    lastRowCountBySheet.set(sheetName, activeRowCount);
  }

  return {
    mode: 'sheets',
    getSpreadsheetId: () => spreadsheetId,
    getQuarantinedWarnings: () => quarantinedWarnings.slice(),
    isSheetQuarantined: (sheetName: SheetName) => quarantinedSheets.has(sheetName),
    ensureSpreadsheet,
    ensureSchemaUpToDate,
    loadAll,
    saveSheet,
    async saveAll(state: AppState) {
      for (const name of SHEET_NAMES) {
        await saveSheet(name, state[name]);
      }
    },
  };
}
