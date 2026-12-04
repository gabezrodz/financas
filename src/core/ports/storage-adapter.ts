import type { AppState, SheetName } from '../schema.ts';

export interface SheetRowWarning {
  sheet: SheetName;
  rowIndex: number;
  reason: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StorageAdapter {
  readonly mode: 'local' | 'sheets';
  loadAll(): Promise<AppState>;
  saveAll(state: AppState): Promise<void>;
  saveSheet?<K extends SheetName>(sheetName: K, rows: AppState[K]): Promise<void>;
  getSpreadsheetId?(): string | null;
  ensureSpreadsheet?(): Promise<string>;
  ensureSchemaUpToDate?(id: string): Promise<SheetName[]>;
  getQuarantinedWarnings?(): SheetRowWarning[];
  isSheetQuarantined?(sheetName: SheetName): boolean;
  resetDemo?(): AppState;
  clear?(): void;
}
