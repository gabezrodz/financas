import { attachSheetDragDismiss } from './modal.ts';
import type { StorageLike } from '../core/ports/storage-adapter.ts';

const DISMISS_KEY = 'financas_pwa_install_dismissed_v1';

export interface BeforeInstallPromptEventLike {
  preventDefault?: () => void;
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome?: 'accepted' | 'dismissed' }>;
}

export interface PwaWindowLike {
  innerWidth?: number;
  navigator?: { userAgent?: string; standalone?: boolean };
  matchMedia?: (q: string) => { matches: boolean };
  addEventListener?: (ev: string, fn: (e: unknown) => void) => void;
}

export interface PwaInstaller {
  isStandalone(): boolean;
  isIosSafari(): boolean;
  canPromptAndroid(): boolean;
  shouldShowTopBanner(): boolean;
  dismissBanner(): void;
  onChange(fn: () => void): () => void;
  triggerInstall(): Promise<'prompted' | 'ios-guide' | 'manual-guide'>;
}

export function createPwaInstaller({
  win = globalThis.window as unknown as PwaWindowLike | undefined,
  storage = globalThis.localStorage as StorageLike | undefined,
}: {
  win?: PwaWindowLike;
  storage?: StorageLike | null;
} = {}): PwaInstaller {
  let deferredPrompt: BeforeInstallPromptEventLike | null = null;
  const listeners = new Set<() => void>();

  function notify() {
    listeners.forEach((fn) => fn());
  }

  function isStandalone(): boolean {
    if (!win) return false;
    const byMedia = Boolean(win.matchMedia?.('(display-mode: standalone)')?.matches);
    const byIos = Boolean(win.navigator?.standalone);
    return byMedia || byIos;
  }

  function isIosSafari(): boolean {
    const ua = String(win?.navigator?.userAgent || '');
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
    return isIos && isSafari;
  }

  function isMobileViewport(): boolean {
    if (!win) return false;
    const ua = String(win.navigator?.userAgent || '');
    return (win.innerWidth || 0) < 900 || /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  }

  win?.addEventListener?.('beforeinstallprompt', (e) => {
    const ev = e as BeforeInstallPromptEventLike;
    ev.preventDefault?.();
    deferredPrompt = ev;
    notify();
  });

  win?.addEventListener?.('appinstalled', () => {
    deferredPrompt = null;
    notify();
  });

  return {
    isStandalone,
    isIosSafari,
    canPromptAndroid: () => Boolean(deferredPrompt),
    shouldShowTopBanner: () => {
      if (isStandalone()) return false;
      if (!isMobileViewport()) return false;
      return storage?.getItem?.(DISMISS_KEY) !== '1';
    },
    dismissBanner() {
      storage?.setItem?.(DISMISS_KEY, '1');
      notify();
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async triggerInstall() {
      if (deferredPrompt) {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          deferredPrompt = null;
          notify();
        }
        return 'prompted';
      }
      if (isIosSafari()) return 'ios-guide';
      return 'manual-guide';
    },
  };
}

export function openInstallGuideModal(mode: 'ios-guide' | 'manual-guide' = 'ios-guide'): void {
  document.getElementById('pwa-guide-modal')?.remove();
  const isIos = mode === 'ios-guide';

  const shareSvg = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/></svg>`;
  const plusSquareSvg = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>`;
  const menuSvg = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/></svg>`;

  const stepsHtml = isIos
    ? `
      <div class="row-item">
        <div class="row-main" style="display:flex;align-items:center;gap:12px;">
          <span class="badge badge-ok">1</span>
          <div>
            <div class="row-title">Toque em Compartilhar ${shareSvg}</div>
            <div class="row-sub">Fica na barra inferior do Safari (quadrado com seta para cima).</div>
          </div>
        </div>
      </div>
      <div class="row-item">
        <div class="row-main" style="display:flex;align-items:center;gap:12px;">
          <span class="badge badge-ok">2</span>
          <div>
            <div class="row-title">Escolha "Adicionar à Tela de Início" ${plusSquareSvg}</div>
            <div class="row-sub">Role a lista para baixo se não aparecer de primeira.</div>
          </div>
        </div>
      </div>
      <div class="row-item">
        <div class="row-main" style="display:flex;align-items:center;gap:12px;">
          <span class="badge badge-ok">3</span>
          <div>
            <div class="row-title">Toque em "Adicionar"</div>
            <div class="row-sub">O ícone do Finanças Pessoais aparecerá na sua tela inicial em tela cheia.</div>
          </div>
        </div>
      </div>
    `
    : `
      <div class="row-item">
        <div class="row-main" style="display:flex;align-items:center;gap:12px;">
          <span class="badge badge-ok">1</span>
          <div>
            <div class="row-title">Abra o menu do navegador ${menuSvg}</div>
            <div class="row-sub">No Android Chrome, toque nos três pontinhos no canto superior direito.</div>
          </div>
        </div>
      </div>
      <div class="row-item">
        <div class="row-main" style="display:flex;align-items:center;gap:12px;">
          <span class="badge badge-ok">2</span>
          <div>
            <div class="row-title">Toque em "Instalar app" ou "Adicionar à tela inicial" ${plusSquareSvg}</div>
            <div class="row-sub">Confirme em "Instalar" para abrir o app direto pelo ícone, sem barra de endereço.</div>
          </div>
        </div>
      </div>
    `;

  const backdrop = document.createElement('div');
  backdrop.id = 'pwa-guide-modal';
  backdrop.className = 'modal-backdrop sheet-backdrop';
  backdrop.innerHTML = `
    <div class="modal-panel sheet-panel" role="dialog" aria-modal="true" aria-labelledby="pwa-guide-title">
      <div class="sheet-handle" aria-hidden="true"></div>
      <div class="card-header" style="margin-bottom:0;">
        <h2 id="pwa-guide-title" class="card-title">${isIos ? 'Instalar no iPhone (Safari)' : 'Instalar app no celular'}</h2>
        <button type="button" class="btn btn-sm" id="pwa-guide-close" aria-label="Fechar">Fechar</button>
      </div>
      <div class="list">${stepsHtml}</div>
      <button type="button" class="btn btn-primary" id="pwa-guide-ok">Entendi</button>
    </div>
  `;
  const close = () => backdrop.remove();
  attachSheetDragDismiss(backdrop.querySelector('.sheet-panel'), close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  backdrop.querySelector('#pwa-guide-close')?.addEventListener('click', close);
  backdrop.querySelector('#pwa-guide-ok')?.addEventListener('click', close);
  document.body.appendChild(backdrop);
}
