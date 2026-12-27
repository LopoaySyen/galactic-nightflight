'use client';

import { useEffect, useRef, useState } from 'react';
import { useObservationLanguage } from './observation-language';
import { SoundtrackPlayer, initialMusic, type MusicState } from '@/lib/audio/soundtrack-player';
import { featuredScores, openingTheme, soundtracks, themePositionKey, zoneNames, type SoundtrackZone } from '@/lib/audio/soundtrack-selection';

const STORAGE_KEY = 'nightflight-music-settings';
const clock = (seconds: number) => {
  const time = Math.floor(seconds);
  return `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`;
};

export function ObservationMusic({ position, ready }: { ready: boolean; position: { x: number; y: number; z: number } }) {
  const { language } = useObservationLanguage();
  const en = language === 'en';
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<MusicState>(initialMusic);
  const player = useRef<SoundtrackPlayer | null>(null);
  const root = useRef<HTMLElement | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const livePosition = useRef(position);
  const themeTime = useRef<number | null>(null);
  // A shared view supplies its position on entry. Start the first piece
  // there, before applying the normal travel delay to subsequent moves.
  useEffect(() => { livePosition.current = position; player.current?.updatePosition(position); }, [position]);
  useEffect(() => {
    if (!ready) return;
    const music = new SoundtrackPlayer(setState);
    player.current = music;
    try {
      themeTime.current ??= Number(sessionStorage.getItem(themePositionKey));
      sessionStorage.removeItem(themePositionKey);
    } catch { /* Storage is optional. */ }
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      if (saved && typeof saved.volume === 'number') music.setVolume(saved.volume);
      if (saved && typeof saved.muted === 'boolean') music.setMuted(saved.muted);
      if (saved?.enabled === false) music.pause();
      if (saved?.mode === 'repeat' || saved?.mode === 'continuous') music.setMode(saved.mode);
      const repeating = saved?.mode === 'repeat' && soundtracks.find(track => track.id === saved?.repeatId);
      if (repeating) music.cue(repeating);
    } catch { /* Private browsing may disable preference storage. */ }
    if (!music.state.track && themeTime.current && music.state.enabled) music.cue(openingTheme, themeTime.current);
    music.updatePosition(livePosition.current);
    music.startAutomatically();
    const wake = () => music.resumeAfterGesture();
    document.addEventListener('pointerup', wake, { passive: true });
    document.addEventListener('keydown', wake);
    return () => {
      document.removeEventListener('pointerup', wake);
      document.removeEventListener('keydown', wake);
      music.dispose(); player.current = null;
    };
  }, [ready]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const saveSettings = () => {
    const music = player.current;
    if (!music) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ volume: music.state.volume, muted: music.state.muted, enabled: music.state.enabled, mode: music.state.mode, repeatId: music.state.mode === 'repeat' ? music.state.track?.id : undefined })); } catch { /* Playback remains available. */ }
  };
  useEffect(() => {
    if (state.mode === 'repeat' && state.track) saveSettings();
  }, [state.mode, state.track]);
  const playing = state.status === 'playing' || state.status === 'loading';
  const trackTitle = state.status === 'silence' ? (en ? 'A moment for the stars' : '把这一刻留给星空') : state.track ? (en ? state.track.titleEn : state.track.title) : (en ? 'A little music for the night' : '让音乐轻轻浸入夜空');
  const modeText = state.mode === 'repeat' ? (en ? 'Repeat one' : '单曲循环') :
    state.mode === 'continuous' ? (en ? 'Continuous' : '连续播放') : (en ? 'Quiet gaps' : '曲间留白');
  const subtitle = state.status === 'silence' ? (en ? 'A quiet pause · music will return naturally' : '片刻留白 · 音乐稍后自然归来')
    : state.status === 'waiting' ? (en ? 'Music is on · it will join you as you explore' : '配乐已开启 · 开始观星时轻轻进入')
    : state.status === 'paused' ? (en ? 'Paused' : '已暂停')
    : state.status === 'loading' ? (en ? 'Preparing the night…' : '正在准备音乐…')
    : state.track ? (en ? zoneNames[state.track.zone][1] : state.track.character)
    : (en ? 'Piano and strings' : '钢琴与弦乐');
  return <section ref={root} className="observation-music" aria-label={en ? 'Stargazing music' : '星空配乐'} onKeyDown={event => {
    if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
  }}>
    <button ref={trigger} disabled={!ready} type="button" aria-label={en ? 'Night music' : '星空配乐'} className={`music-trigger${playing && !state.muted && state.volume > 0 ? ' is-playing' : ''}`} aria-expanded={open} aria-controls="nightflight-music-panel" onClick={() => setOpen(value => !value)}>
      <span className="music-signal" aria-hidden="true"><i/><i/><i/></span>
      <span>{en ? 'Night music' : '星空配乐'}</span>
    </button>
    {open && <div className="music-panel" id="nightflight-music-panel">
      <div className="music-heading"><span>{en ? 'NIGHTFLIGHT  /  MUSIC' : '银河夜航 · 星空配乐'}</span><button type="button" aria-label={en ? 'Close music panel' : '收起配乐面板'} onClick={() => { setOpen(false); trigger.current?.focus(); }}>×</button></div>
      <p className="music-region">{zoneNames[state.zone][en ? 1 : 0]} · {modeText}</p>
      <div className="music-now" aria-live="polite"><strong>{trackTitle}</strong><small>{subtitle}</small></div>
      {state.track && <label className="music-progress">
        <span>{clock(state.elapsed)}</span>
        <input type="range" min="0" step="1" max={Math.floor(state.track.durationSeconds)} value={state.elapsed}
          aria-label={en ? 'Playback position' : '播放进度'} aria-valuetext={clock(state.elapsed)}
          onChange={event => player.current?.seek(Number(event.target.value))}/>
        <span>{clock(state.track.durationSeconds)}</span>
      </label>}
      <div className="music-transport">
        <button className="music-play" type="button" aria-pressed={state.enabled} onClick={() => { if (state.enabled) player.current?.pause(); else void player.current?.play(); saveSettings(); }}>{state.enabled ? (en ? 'Pause music' : '暂停配乐') : (en ? 'Play music' : '播放配乐')}</button>
        <button type="button" disabled={state.status === 'loading'} onClick={() => { void player.current?.next(); saveSettings(); }} aria-label={en ? 'Another piece for this location' : '换一首适合此处的配乐'}>{state.status === 'silence' ? (en ? 'Play now' : '现在听一首') : (en ? 'Next' : '换一首')} <span aria-hidden="true">↝</span></button>
      </div>
      <div className="music-volume"><button type="button" aria-pressed={state.muted} aria-label={state.muted ? (en ? 'Unmute music' : '取消配乐静音') : (en ? 'Mute music' : '配乐静音')} onClick={() => { player.current?.setMuted(!state.muted); saveSettings(); }}>{state.muted ? (en ? 'Muted' : '已静音') : (en ? 'Sound' : '音量')}</button><input type="range" min="0" max="100" step="1" value={Math.round(state.volume * 100)} aria-label={en ? 'Music volume' : '配乐音量'} aria-valuetext={`${Math.round(state.volume * 100)}%`} onChange={event => { player.current?.setVolume(Number(event.target.value) / 100); saveSettings(); }}/><output>{Math.round(state.volume * 100)}%</output></div>
      {state.error && <p role="alert" className="music-error">{en ? 'This piece could not play. Try Play or Next.' : '这首暂时未能播放，请点击播放配乐或换一首。'}</p>}
      <div className="music-modes" role="group" aria-label={en ? 'Play mode' : '播放模式'}>
        {(['spaced', 'continuous', 'repeat'] as const).map((mode, index) =>
          <button key={mode} type="button" aria-pressed={state.mode === mode}
            onClick={() => { player.current?.setMode(mode); saveSettings(); }}>
            {(en ? ['Quiet gaps', 'Continuous', 'Repeat one'] : ['曲间留白', '连续播放', '单曲循环'])[index]}
          </button>)}
      </div>
      <p className="music-hint">{state.mode === 'repeat' ? (en ? 'Keep this piece as you travel.' : '切换位置后，仍循环当前曲目。')
        : state.mode === 'continuous' ? (en ? 'Play the next local piece without a break.' : '根据所在区域连续选曲，中间不留白。')
        : (en ? 'Local selections with 25–95 seconds of stillness.' : '随所在区域选曲，两首之间安静 25 到 95 秒。')}</p>
      <div className="music-featured">
        {featuredScores(state.zone).map(track => <button type="button" key={track.id} aria-pressed={track.id === state.track?.id}
          onClick={() => { void player.current?.play(track); saveSettings(); }}>
          <small>{track.zone === 'solar' ? (en ? 'Theme' : '主题曲') : track.zone === 'outer' ? (en ? 'Interlude' : '间奏') : zoneNames[track.zone][en ? 1 : 0]}</small>
          {en ? track.titleEn : track.title}
        </button>)}
      </div>
      <details className="music-library"><summary>{en ? `All ${soundtracks.length} pieces` : `全部 ${soundtracks.length} 首`}<span aria-hidden="true">＋</span></summary>
        <div className="music-track-list">{(Object.keys(zoneNames) as SoundtrackZone[]).map(zone => <div key={zone} className="music-group"><h3>{zoneNames[zone][en ? 1 : 0]}</h3>{soundtracks.filter(track => track.zone === zone).map(track => <button type="button" key={track.id} aria-pressed={state.track?.id === track.id} onClick={() => { void player.current?.play(track); saveSettings(); }}><span><small>{track.id.slice(0, 2)}</small>{en ? track.titleEn : track.title}</span><span aria-hidden="true">{state.track?.id === track.id && playing ? '♫' : '▷'}</span></button>)}</div>)}</div>
        <p><a href="/music/CREDITS.md" target="_blank" rel="noreferrer">{en ? 'Music and instrument credits' : '音乐与音色来源'}</a></p>
      </details>
    </div>}
  </section>;
}
