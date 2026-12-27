'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { FlightIcon } from './flight-icon';
import { useObservationLanguage } from './observation-language';

function subscribe(update: () => void) {
  document.addEventListener('fullscreenchange', update);
  return () => document.removeEventListener('fullscreenchange', update);
}

export function FullscreenButton() {
  const { language } = useObservationLanguage();
  const mode = useSyncExternalStore(subscribe, () => document.fullscreenEnabled
    ? document.fullscreenElement ? 'full' : 'window' : 'off', () => 'off');
  const [blocked, setBlocked] = useState(false);
  useEffect(() => () => {
    if (document.fullscreenElement?.classList.contains('planetarium-shell')) {
      void document.exitFullscreen().catch(() => {});
    }
  }, []);
  if (mode === 'off' || blocked) return null;
  const full = mode === 'full';
  return <button type="button" className="fullscreen-toggle" aria-pressed={full} onClick={async event => {
    try {
      if (full) await document.exitFullscreen();
      else await event.currentTarget.closest<HTMLElement>('.planetarium-shell')?.requestFullscreen();
    } catch { setBlocked(true); }
  }}>
    <FlightIcon name={full ? 'collapse' : 'expand'} size={16}/>
    {language === 'en' ? (full ? 'Exit full screen' : 'Full screen') : (full ? '退出全屏' : '全屏')}
  </button>;
}
