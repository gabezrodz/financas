import { useEffect } from 'react';
import { initTooltips } from '../tooltip.ts';

export function TooltipPortal() {
  useEffect(() => {
    const cleanup = initTooltips();
    return cleanup;
  }, []);
  return null;
}
