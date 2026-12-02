import { useEffect, useState } from 'react';
import { apiActivity } from '../../core/api-activity.ts';

export function ApiActivityBar() {
  const [barActive, setBarActive] = useState(false);
  const [pillActive, setPillActive] = useState(false);

  useEffect(() => {
    let barShowTimer: ReturnType<typeof setTimeout> | null = null;
    let pillShowTimer: ReturnType<typeof setTimeout> | null = null;
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    let barVisibleAt = 0;

    const unsubscribe = apiActivity.subscribe(({ busy }) => {
      if (busy) {
        if (hideTimer) clearTimeout(hideTimer);
        if (!barShowTimer) {
          barShowTimer = setTimeout(() => {
            barShowTimer = null;
            barVisibleAt = Date.now();
            setBarActive(true);
          }, 80);
        }
        if (!pillShowTimer) {
          pillShowTimer = setTimeout(() => {
            pillShowTimer = null;
            setPillActive(true);
          }, 220);
        }
        return;
      }

      if (barShowTimer) clearTimeout(barShowTimer);
      if (pillShowTimer) clearTimeout(pillShowTimer);
      barShowTimer = null;
      pillShowTimer = null;

      const elapsed = barVisibleAt ? Date.now() - barVisibleAt : 999;
      const waitMs = Math.max(0, 240 - elapsed);
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        setBarActive(false);
        setPillActive(false);
        barVisibleAt = 0;
      }, waitMs);
    });

    return () => {
      unsubscribe();
      if (barShowTimer) clearTimeout(barShowTimer);
      if (pillShowTimer) clearTimeout(pillShowTimer);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, []);

  return (
    <>
      <div id="api-progress" className={`api-progress${barActive ? ' active' : ''}`} aria-hidden="true">
        <span className="api-progress-bar" />
      </div>
      <div
        id="api-sync-pill"
        className={`api-sync-pill${pillActive ? ' active' : ''}`}
        role="status"
        aria-live="polite"
        aria-hidden={!pillActive}
      >
        <span className="api-spinner" aria-hidden="true" />
        <span>Sincronizando…</span>
      </div>
    </>
  );
}
