'use client';

import { useEffect, useRef, useState } from 'react';
import { FlightIcon } from './flight-icon';
import { useObservationLanguage } from './observation-language';
import { SoundtrackPlayer, initialMusic, type MusicState } from '@/lib/audio/soundtrack-player';
import { albumSeconds, featuredScores, musicSettingsKey, openingTheme, regionalThemes, soundtracks, themePositionKey, zoneNames, type SoundtrackZone } from '@/lib/audio/soundtrack-selection';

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
      const saved = JSON.parse(localStorage.getItem(musicSettingsKey) ?? 'null');
      if (saved && typeof saved.volume === 'number') music.setVolume(saved.volume);
      if (saved && typeof saved.muted === 'boolean') music.setMuted(saved.muted);
      if (saved?.enabled === false) music.pause();
      if (saved?.mode === 'spaced' || saved?.mode === 'album') music.setMode(saved.mode);
      const repeating = saved?.mode === 'repeat' && soundtracks.find(track => track.id === saved.repeatId);
      if (repeating) { music.setMode('repeat'); music.cue(repeating); }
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
    try { localStorage.setItem(musicSettingsKey, JSON.stringify({ volume: music.state.volume, muted: music.state.muted, enabled: music.state.enabled, mode: music.state.mode, repeatId: music.state.mode === 'repeat' ? music.state.track?.id : undefined })); } catch { /* Playback remains available. */ }
  };
  useEffect(() => {
    if (state.mode === 'repeat' && state.track) saveSettings();
  }, [state.mode, state.track]);
  const playing = state.status === 'playing' || state.status === 'loading';
  const displayed = state.track ?? (state.mode === 'album' ? openingTheme : regionalThemes[state.zone]);
  const trackTitle = state.status === 'silence' ? (en ? 'A moment for the stars' : '把这一刻留给星空') : (en ? displayed.titleEn : displayed.title);
  const modeText = state.mode === 'album' ? (en ? 'Album order' : '专辑顺序') : state.mode === 'repeat' ? (en ? 'Repeat one' : '单曲循环') :
    state.mode === 'continuous' ? (en ? 'Local' : '区域连播') : (en ? 'Quiet gaps' : '曲间留白');
  const subtitle = state.status === 'silence' ? (en ? 'A quiet pause · music will return naturally' : '片刻留白 · 音乐稍后自然归来')
    : state.status === 'waiting' ? (en ? 'Music is on · it will join you as you explore' : '配乐已开启 · 开始观星时轻轻进入')
    : state.status === 'paused' ? (en ? 'Paused' : '已暂停')
    : state.status === 'loading' ? (en ? 'Preparing the night…' : '正在准备音乐…')
    : state.track ? (en ? state.track.characterEn : state.track.character)
    : (en ? 'Orchestral and electronic score' : '电子与管弦配乐');
  return <section ref={root} className="observation-music" aria-label={en ? 'Stargazing music' : '星空配乐'} onKeyDown={event => {
    if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
  }}>
    <button ref={trigger} disabled={!ready} type="button" aria-label={en ? 'Night music' : '星空配乐'} className={`music-trigger${playing && !state.muted && state.volume > 0 ? ' is-playing' : ''}`} aria-expanded={open} aria-controls="nightflight-music-panel" onClick={() => setOpen(value => !value)}>
      <span className="music-signal" aria-hidden="true"><i/><i/><i/></span>
      <span>{en ? 'Night music' : '星空配乐'}</span>
    </button>
    {open && <div className="music-panel" id="nightflight-music-panel">
      <div className="music-primary">
        <div className="music-heading"><span>{en ? 'BEYOND DAYLIGHT' : '日光之外 · 原声专辑'}</span><button type="button" aria-label={en ? 'Close music panel' : '收起配乐面板'} onClick={() => { setOpen(false); trigger.current?.focus(); }}><FlightIcon name="close"/></button></div>
        <p className="music-region">{zoneNames[state.status === 'silence' ? state.zone : displayed.zone][en ? 1 : 0]} · {modeText}</p>
        <div className="music-now" aria-live="polite"><strong>{trackTitle}</strong><small>{subtitle}</small></div>
        {state.track && <label className="music-progress">
          <span>{clock(state.elapsed)}</span>
          <input type="range" min="0" step="1" max={Math.floor(state.track.durationSeconds)} value={state.elapsed}
            aria-label={en ? 'Playback position' : '播放进度'} aria-valuetext={clock(state.elapsed)}
            onChange={event => player.current?.seek(Number(event.target.value))}/>
          <span>{clock(state.track.durationSeconds)}</span>
        </label>}
        <div className="music-transport">
          <button className="music-play" type="button" aria-pressed={state.enabled} onClick={() => { if (state.enabled) player.current?.pause(); else void player.current?.play(); saveSettings(); }}><FlightIcon name={state.enabled ? 'pause' : 'play'} size={16}/>{state.enabled ? (en ? 'Pause music' : '暂停配乐') : (en ? 'Play music' : '播放配乐')}</button>
          <button type="button" disabled={state.status === 'loading'} onClick={() => { void player.current?.next(); saveSettings(); }} aria-label={en ? 'Next track' : '下一首'}>{state.status === 'silence' ? (en ? 'Play now' : '现在听一首') : (en ? 'Next' : '下一首')}<FlightIcon name="skip" size={16}/></button>
        </div>
      </div>
      <div className="music-volume"><button type="button" aria-pressed={state.muted} aria-label={state.muted ? (en ? 'Unmute music' : '取消配乐静音') : (en ? 'Mute music' : '配乐静音')} onClick={() => { player.current?.setMuted(!state.muted); saveSettings(); }}>{state.muted ? (en ? 'Muted' : '已静音') : (en ? 'Sound' : '音量')}</button><input type="range" min="0" max="100" step="1" value={Math.round(state.volume * 100)} aria-label={en ? 'Music volume' : '配乐音量'} aria-valuetext={`${Math.round(state.volume * 100)}%`} onChange={event => { player.current?.setVolume(Number(event.target.value) / 100); saveSettings(); }}/><output>{Math.round(state.volume * 100)}%</output></div>
      {state.error && <p role="alert" className="music-error">{en ? 'This piece could not play. Try Play or Next.' : '这首暂时未能播放，请点击播放配乐或下一首。'}</p>}
      <div className="music-modes" role="group" aria-label={en ? 'Play mode' : '播放模式'}>
        {(['continuous', 'album', 'repeat', 'spaced'] as const).map((mode, index) =>
          <button key={mode} type="button" aria-pressed={state.mode === mode}
            onClick={() => { player.current?.setMode(mode); saveSettings(); }}>
            {(en ? ['Local', 'Album', 'Repeat', 'Gaps'] : ['区域连播', '专辑顺序', '单曲循环', '曲间留白'])[index]}
          </button>)}
      </div>
      <p className="music-hint">{state.mode === 'album'
        ? (en ? 'Play all tracks in order, even when travelling.' : '依次播放整张专辑，移动位置时不切歌。')
        : state.mode === 'repeat' ? (en ? 'Keep this piece as you travel.' : '切换位置后，仍循环当前曲目。')
        : state.mode === 'continuous' ? (en ? 'Hear every local track before one repeats.' : '随位置选曲，听完本区三首再循环。')
        : (en ? 'Local selections with 25–95 seconds of stillness.' : '随所在区域选曲，两首之间安静 25 到 95 秒。')}</p>
      <div className="music-featured">
        {featuredScores(state.zone).map(track => <button type="button" key={track.id} aria-pressed={track.id === state.track?.id}
          onClick={() => { void player.current?.play(track); saveSettings(); }}>
          <small>{track === openingTheme ? (en ? 'Theme' : '主题曲') : track.zone === 'outer' ? (en ? 'Outer reaches' : '银河外围') : zoneNames[track.zone][en ? 1 : 0]}</small>
          {en ? track.titleEn : track.title}
        </button>)}
      </div>
      <details className="music-library" onToggle={event=>{
        if (!event.currentTarget.open) event.currentTarget.parentElement?.scrollTo({top:0});
      }}>
        <summary>
          {en ? `All ${soundtracks.length} tracks` : `全部 ${soundtracks.length} 首`}
          <small>{clock(albumSeconds)}</small>
          <span aria-hidden="true"><FlightIcon name="plus" size={16}/></span>
        </summary>
        <div className="music-track-list">
          {(Object.keys(zoneNames) as SoundtrackZone[]).map(zone =>
            <div key={zone} className="music-group">
              <h3>{zoneNames[zone][en ? 1 : 0]}</h3>
              {soundtracks.filter(track => track.zone === zone).map(track =>
                <button type="button" key={track.id} aria-pressed={state.track?.id === track.id}
                  onClick={() => { void player.current?.play(track); saveSettings(); }}>
                  <span><small>{track.id.slice(0, 2)}</small>{en ? track.titleEn : track.title}</span>
                  <span>{state.track?.id === track.id && playing && <span className="music-signal" aria-hidden="true"><i/><i/><i/></span>}
                    {clock(track.durationSeconds)}</span>
                </button>)}
            </div>)}
        </div>
        <p><a href="/music/CREDITS.md" target="_blank" rel="noreferrer">{en ? 'Music credits' : '配乐制作说明'}</a></p>
      </details>
    </div>}
  </section>;
}
