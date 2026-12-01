// Tooltip acessível com warm-up inteligente (emil-design-eng) e proteção contra toque preso (mobile-native)

export function initTooltips() {
  if (document.getElementById('app-tooltip')) return;

  const tip = document.createElement('div');
  tip.id = 'app-tooltip';
  tip.className = 'app-tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.appendChild(tip);

  let activeTarget = null;
  let showTimer = null;
  let lastClosedAt = 0;

  function positionTip(target) {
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

  function show(target, immediate = false) {
    const text = target?.getAttribute('data-tooltip');
    if (!text) return;
    clearTimeout(showTimer);
    activeTarget = target;

    const warm = Date.now() - lastClosedAt < 450;
    const delay = immediate || warm ? 0 : 240;
    showTimer = setTimeout(() => {
      if (activeTarget !== target) return;
      tip.textContent = text;
      positionTip(target);
      tip.classList.add('open');
    }, delay);
  }

  function hide() {
    clearTimeout(showTimer);
    if (activeTarget) lastClosedAt = Date.now();
    activeTarget = null;
    tip.classList.remove('open');
    tip.hidden = true;
  }

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const target = e.target.closest?.('[data-tooltip]');
    if (!target || target === activeTarget) return;
    show(target, false);
  });

  document.addEventListener('pointerout', (e) => {
    if (e.pointerType === 'touch') return;
    if (!activeTarget) return;
    const related = e.relatedTarget?.closest?.('[data-tooltip]');
    if (related !== activeTarget) hide();
  });

  document.addEventListener('focusin', (e) => {
    const target = e.target.closest?.('[data-tooltip]');
    if (target && target.matches(':focus-visible')) show(target, true);
  });

  document.addEventListener('focusout', () => hide());
  document.addEventListener('pointerdown', (e) => {
    const hint = e.target.closest?.('.info-hint[data-tooltip]');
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
  });
  window.addEventListener('scroll', hide, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
  });
}
