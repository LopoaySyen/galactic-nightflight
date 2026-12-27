'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FlightIcon } from './flight-icon';
import { DEFAULT_MUSIC_VOLUME, musicSettingsKey, openingTheme, streamUrl, themePositionKey } from '@/lib/audio/soundtrack-selection';

const onClient = () => () => {};

export function HomeScore({ en }: { en: boolean }) {
  const ready = useSyncExternalStore(onClient, () => true, () => false);
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const continueTheme = (event: MouseEvent) => {
      const media = audio.current;
      if (!media || media.paused || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest('a');
      if (link?.pathname !== '/observe' || link.origin !== location.origin) return;
      try { sessionStorage.setItem(themePositionKey, String(media.currentTime)); } catch { /* Storage is optional. */ }
    };
    document.addEventListener('click', continueTheme);
    return () => document.removeEventListener('click', continueTheme);
  }, []);
  const toggle = async () => {
    const media = audio.current;
    if (!media) return;
    if (!media.paused) { media.pause(); return; }
    setError(false);
    if (media.error) media.load();
    media.volume = DEFAULT_MUSIC_VOLUME;
    try {
      const saved = JSON.parse(localStorage.getItem(musicSettingsKey) ?? 'null');
      if (typeof saved?.volume === 'number' && saved.volume > 0 && saved.volume <= 1) media.volume = saved.volume;
    } catch { /* The theme can also be previewed without storage. */ }
    try { await media.play(); }
    catch (reason) { if (!(reason instanceof Error && reason.name === 'AbortError')) setError(true); }
  };
  return <button className="nf-score" type="button" disabled={!ready} aria-pressed={playing} onClick={toggle}>
    <audio ref={audio} preload="none" src={streamUrl(openingTheme)} onPlaying={() => setPlaying(true)}
      onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => { setError(true); setPlaying(false); }}/>
    <span className="nf-score-button"><FlightIcon name={playing ? 'pause' : 'play'} size={16}/></span>
    <span><small>{error ? (en ? 'Retry playback' : '点击重试') : playing ? (en ? 'Pause theme' : '暂停主题曲') : (en ? 'Play theme' : '试听主题曲')}</small>
      {en ? openingTheme.titleEn : openingTheme.title}</span>
    <span className="nf-wave" aria-hidden="true">{[5,11,9,16,23,15,9,17,12,6,11,8,4].map((h,i) => <i key={i} style={{ height: h, animationDelay: `-${i*.17}s` }}/>)}</span>
  </button>;
}
