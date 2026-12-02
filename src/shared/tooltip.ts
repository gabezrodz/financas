// Tooltip acessível com warm-up inteligente (emil-design-eng) e proteção contra toque preso (mobile-native)

export function initTooltips(): () => void {
  if (document.getElementById('app-tooltip')) return () => {};

  const tip = document.createElement('div');
  tip.id = 'app-tooltip';
  tip.className = 'app-tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.appendChild(tip);

  let activeTarget: HTMLElement | null = null;
  let showTimer: ReturnType<typeof setTimeout> | null = null;
  let hideTimer: ReturnType<typeof setTimeout> | null = null;
  let lastClosedAt = 0;

  function positionTip(target: HTMLElement) {
    const rect = target.getBoundingClientRect();
    tip.hidden = false;
    const tipRect = tip.getBoundingClientRect();
    const margin = 8;

    let top = rect.top - tipRect.height - 8;
    if (top < margin) {
      top = rect.bottom + 8;
    }
    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - tipRect.width - margin));

    tip.style.top = `${Math.round(top)}px`;
    tip.style.left = `${Math.round(left)}px`;
  }

  function show(target: HTMLElement, immediate = false) {
    const text = target?.getAttribute('data-tooltip');
    if (!text) return;
    if (showTimer) clearTimeout(showTimer);
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    activeTarget = target;

    const warm = Date.now() - lastClosedAt < 450;
    const delay = immediate || warm ? 0 : 800;
    showTimer = setTimeout(() => {
      if (activeTarget !== target) return;
      tip.textContent = text;
      positionTip(target);
      requestAnimationFrame(() => {
        if (activeTarget === target) tip.classList.add('open');
      });
    }, delay);
  }

  function hide() {
    if (showTimer) clearTimeout(showTimer);
    showTimer = null;
    if (activeTarget) lastClosedAt = Date.now();
    activeTarget = null;
    tip.classList.remove('open');
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      hideTimer = null;
      if (!activeTarget) tip.hidden = true;
    }, 160);
  }

  const onPointerOver = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const target = (e.target as HTMLElement | null)?.closest?.('[data-tooltip]') as HTMLElement | null;
    if (!target || target === activeTarget) return;
    show(target, false);
  };

  const onPointerOut = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (!activeTarget) return;
    const related = (e.relatedTarget as HTMLElement | null)?.closest?.('[data-tooltip]') as HTMLElement | null;
    if (related !== activeTarget) hide();
  };

  const onFocusIn = (e: FocusEvent) => {
    const target = (e.target as HTMLElement | null)?.closest?.('[data-tooltip]') as HTMLElement | null;
    if (target && target.matches(':focus-visible')) show(target, true);
  };

  const onFocusOut = () => hide();

  const onPointerDown = (e: PointerEvent) => {
    const hint = (e.target as HTMLElement | null)?.closest?.('.info-hint[data-tooltip]') as HTMLElement | null;
    if (hint) {
      e.preventDefault();
      if (activeTarget === hint && !tip.hidden) {
        hide();
      } else {
        show(hint, true);
      }
      return;
    }
    hide();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') hide();
  };

  document.addEventListener('pointerover', onPointerOver);
  document.addEventListener('pointerout', onPointerOut);
  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('focusout', onFocusOut);
  document.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('scroll', hide, true);
  document.addEventListener('keydown', onKeyDown);

  return () => {
    hide();
    document.removeEventListener('pointerover', onPointerOver);
    document.removeEventListener('pointerout', onPointerOut);
    document.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('focusout', onFocusOut);
    document.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('scroll', hide, true);
    document.removeEventListener('keydown', onKeyDown);
    tip.remove();
  };
}
