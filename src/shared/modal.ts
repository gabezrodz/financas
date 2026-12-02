// Bottom sheet interativo no padrão Apple/iOS (1:1 pointer tracking, rubber-banding e projeção de momentum)

function projectMomentum(velocityPxPerSec: number, decelerationRate = 0.996): number {
  return ((velocityPxPerSec / 1000) * decelerationRate) / (1 - decelerationRate);
}

function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

export function attachSheetDragDismiss(panelEl: HTMLElement | null, onDismiss?: () => void): () => void {
  if (!panelEl) return () => {};
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  let dragging = false;
  let startY = 0;
  let currentY = 0;
  let samples: Array<{ y: number; t: number }> = [];

  const onDown = (e: PointerEvent) => {
    if (panelEl.scrollTop > 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest?.('input, textarea, select, button, a')) return;
    dragging = true;
    startY = e.clientY;
    currentY = 0;
    samples = [{ y: e.clientY, t: performance.now() }];
    panelEl.style.transition = 'none';
    panelEl.setPointerCapture?.(e.pointerId);
  };

  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    const rawDelta = e.clientY - startY;
    const h = Math.max(panelEl.offsetHeight || 320, 200);
    currentY = rawDelta >= 0 ? rawDelta : rubberband(rawDelta, h);
    panelEl.style.transform = `translateY(${Math.round(currentY)}px)`;
    const now = performance.now();
    samples.push({ y: e.clientY, t: now });
    if (samples.length > 5) samples.shift();
  };

  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    let velocity = 0;
    if (samples.length >= 2) {
      const first = samples[0];
      const last = samples[samples.length - 1];
      const dt = Math.max(1, last.t - first.t);
      velocity = ((last.y - first.y) / dt) * 1000;
    }
    const projected = currentY + projectMomentum(velocity);
    const threshold = Math.min(140, (panelEl.offsetHeight || 320) * 0.32);

    if (projected > threshold || currentY > threshold) {
      if (reduced) {
        onDismiss?.();
        return;
      }
      panelEl.style.transition = 'transform 220ms cubic-bezier(0.23, 1, 0.32, 1), opacity 200ms ease';
      panelEl.style.transform = `translateY(${panelEl.offsetHeight || 360}px)`;
      panelEl.style.opacity = '0';
      setTimeout(() => onDismiss?.(), 210);
    } else {
      panelEl.style.transition = reduced ? 'none' : 'transform 280ms cubic-bezier(0.23, 1, 0.32, 1)';
      panelEl.style.transform = 'translateY(0)';
    }
  };

  panelEl.addEventListener('pointerdown', onDown);
  panelEl.addEventListener('pointermove', onMove);
  panelEl.addEventListener('pointerup', onUp);
  panelEl.addEventListener('pointercancel', onUp);

  return () => {
    panelEl.removeEventListener('pointerdown', onDown);
    panelEl.removeEventListener('pointermove', onMove);
    panelEl.removeEventListener('pointerup', onUp);
    panelEl.removeEventListener('pointercancel', onUp);
  };
}
