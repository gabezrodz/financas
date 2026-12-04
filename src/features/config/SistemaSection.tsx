import type { FormEvent } from 'react';
import type { PwaInstaller } from '../../shared/pwa-install.ts';
import { Icon } from '../../shared/components/Icon.tsx';

export interface SistemaSectionProps {
  mode: 'local' | 'sheets';
  spreadsheetId: string | null;
  pwaInstaller: PwaInstaller | null;
  marcosText: string;
  onMarcosTextChange: (val: string) => void;
  onSaveMarcos: (e: FormEvent) => void;
  onInstallApp: () => void;
  onResetDemo: () => void;
  onExitTestMode: () => void;
  onExportJson: () => void;
  onOpenAjuda: () => void;
}

export function SistemaSection({
  mode,
  spreadsheetId,
  pwaInstaller,
  marcosText,
  onMarcosTextChange,
  onSaveMarcos,
  onInstallApp,
  onResetDemo,
  onExitTestMode,
  onExportJson,
  onOpenAjuda,
}: SistemaSectionProps) {
  return (
    <section className="panel">
      <div className="hrow">
        <h2>Conexão, marcos e aplicativo</h2>
        <span className="badge">{mode === 'sheets' ? 'Google Planilhas' : 'Modo de teste'}</span>
      </div>
      <p className="note">
        {mode === 'sheets'
          ? `Planilha privada conectada (ID: ${spreadsheetId || 'carregando...'}).`
          : 'Os dados de exemplo estão salvos apenas neste aparelho. Ao conectar sua conta Google, os dados de teste são descartados e sua planilha privada é aberta.'}
      </p>
      <div className="chips">
        {pwaInstaller && !pwaInstaller.isStandalone() ? (
          <button type="button" className="btn btn-primary btn-sm" id="btn-install-app" onClick={onInstallApp}>
            <Icon name="download" size={15} />
            Instalar app
          </button>
        ) : null}
        {mode === 'local' ? (
          <button type="button" className="btn btn-sm" id="btn-reset-demo" onClick={onResetDemo}>
            <Icon name="reset" size={15} />
            Restaurar exemplo
          </button>
        ) : null}
        {mode === 'local' ? (
          <button type="button" className="btn btn-sm btn-danger" id="btn-exit-test" onClick={onExitTestMode}>
            <Icon name="logout" size={15} />
            Sair do modo de teste
          </button>
        ) : null}
        <button type="button" className="btn btn-sm" id="btn-export-json" onClick={onExportJson}>
          <Icon name="download" size={15} />
          Exportar backup JSON
        </button>
        <button type="button" className="btn btn-sm btn-ghost" id="btn-open-ajuda" onClick={onOpenAjuda}>
          <Icon name="info" size={15} />
          Ajuda e primeiros passos
        </button>
      </div>
      <form
        id="form-marcos-patrimonio"
        onSubmit={onSaveMarcos}
        style={{ paddingTop: 14, borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8 }}
      >
        <label className="field-label" htmlFor="input-marcos-pat">
          Marcos automáticos de patrimônio (valores separados por vírgula)
        </label>
        <div className="row wrap">
          <input
            id="input-marcos-pat"
            type="text"
            value={marcosText}
            onChange={(e) => onMarcosTextChange(e.target.value)}
            placeholder="1000, 10000, 15000, 20000..."
            style={{ flex: '1 1 220px' }}
          />
          <button type="submit" className="btn btn-sm">Salvar marcos</button>
        </div>
      </form>
      <div
        className="small mut num"
        style={{ paddingTop: 10, borderTop: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
      >
        <span>Minhas Finanças</span>
        <span>Versão v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0'}</span>
      </div>
    </section>
  );
}
