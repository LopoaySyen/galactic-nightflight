import { CROSSFADE_SECONDS, MANUAL_FADE_SECONDS, DEFAULT_MUSIC_VOLUME, regionalThemes, streamUrl, SoundtrackSequence, soundtrackZone, randomSilenceSeconds, type Soundtrack, type SoundtrackZone } from './soundtrack-selection.ts';

export type PlayMode = 'spaced' | 'continuous' | 'album' | 'repeat';
export type MusicState = {
  status: 'waiting' | 'loading' | 'playing' | 'silence' | 'paused' | 'error';
  enabled: boolean;
  track: Soundtrack | null; zone: SoundtrackZone; volume: number; muted: boolean;
  error: boolean;
  mode: PlayMode;
  elapsed: number;
};
export const initialMusic: MusicState = { status: 'waiting', enabled: true, track: null, zone: 'solar', volume: DEFAULT_MUSIC_VOLUME, muted: false, error: false, mode: 'continuous', elapsed: 0 };
type Position = { x: number; y: number; z: number };
type Voice = {
  audio: HTMLAudioElement; gain: GainNode; source: MediaElementAudioSourceNode; track: Soundtrack;
  localUrl?: string;
  buffering?: { controller: AbortController; seconds: number };
};

function needsLocalFile(voice: Voice, seconds: number) {
  const ranges = voice.audio.seekable;
  return !voice.localUrl && seconds > 0 && (!ranges.length || ranges.end(ranges.length - 1) < seconds);
}

/** Stream compressed files; only the incoming and outgoing pieces play together. */
export class SoundtrackPlayer {
  state: MusicState = initialMusic;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private active: Voice | null = null;
  private incoming: Voice | null = null;
  private voices = new Set<Voice>();
  private cleanupTimers = new Set<ReturnType<typeof setTimeout>>();
  private regionTimer: ReturnType<typeof setTimeout> | null = null;
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  private regionCandidate: SoundtrackZone | null = null;
  private fadeEnd = 0;
  private position: Position = { x: -8277, y: 0, z: 0 };
  private sequence: SoundtrackSequence;
  private firstPlay = true;
  private pendingTrack?: Soundtrack;
  private request = 0;
  private wantsPlayback = true;
  private disposed = false;
  private notify: (state: MusicState) => void;
  private makeAudio: () => HTMLAudioElement;
  private makeContext: () => AudioContext;
  private random: () => number;

  constructor(notify: (state: MusicState) => void, makeAudio = () => new Audio(), makeContext = () => new AudioContext(), random = Math.random) {
    this.notify = notify; this.makeAudio = makeAudio; this.makeContext = makeContext;
    this.random = random;
    this.sequence = new SoundtrackSequence(random);
  }
  private ensureContext() {
    if (!this.context) {
      this.context = this.makeContext(); this.master = this.context.createGain();
      this.master.gain.value = this.state.muted ? 0 : this.state.volume;
      this.master.connect(this.context.destination);
    }
    return this.context;
  }
  /** Try on mount. Suspended autoplay remains enabled, awaiting a normal gesture. */
  startAutomatically() {
    if (this.disposed || !this.state.enabled || this.state.status !== 'waiting') return;
    const ticket = ++this.request;
    try {
      const context = this.ensureContext();
      void context.resume().then(() => {
        if (ticket === this.request && this.wantsPlayback && !this.disposed && context.state === 'running') void this.play();
      }).catch(() => { /* A later trusted gesture retries in the same context. */ });
    } catch { this.wantsPlayback = false; this.emit({ status: 'error', enabled: false, error: true }); }
  }
  resumeAfterGesture() {
    if (this.state.enabled && this.state.status === 'waiting' && !this.disposed) void this.play();
  }
  private emit(update: Partial<MusicState>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...update };
    this.notify(this.state);
  }
  setVolume(value: number) {
    const volume = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : DEFAULT_MUSIC_VOLUME;
    this.emit({ volume }); this.applyVolume();
  }
  setMuted(muted: boolean) { this.emit({ muted }); this.applyVolume(); }
  setMode(mode: PlayMode) {
    this.emit({ mode });
    if (this.active) this.active.audio.loop = mode === 'repeat';
    if (mode !== 'spaced' && this.state.status === 'silence') void this.next();
  }
  /** Restore a selection without opening an audio context or bypassing pause. */
  cue(track: Soundtrack, seconds = 0) {
    if (!this.firstPlay || this.incoming) return;
    this.sequence.markPlayed(track);
    this.emit({ track, elapsed: Number.isFinite(seconds) && seconds > 0 && seconds < track.durationSeconds ? seconds : 0 });
  }
  async seek(seconds: number) {
    if (!this.state.track || !Number.isFinite(seconds)) return;
    const elapsed = Math.max(0, Math.min(this.state.track.durationSeconds, seconds));
    this.emit({ elapsed });
    const voice = this.active;
    if (!voice) return;
    if (voice.buffering && !voice.localUrl) { voice.buffering.seconds = elapsed; return; }
    const ticket = this.request;
    if (!needsLocalFile(voice, elapsed)) { voice.audio.currentTime = elapsed; return; }
    if (!voice.audio.paused) this.emit({ status: 'loading' });
    try {
      await this.loadForSeek(voice, elapsed);
      if (voice === this.active && this.state.status === 'loading') this.emit({ status: 'playing', error: false });
    } catch {
      if (voice !== this.active || ticket !== this.request || this.disposed) return;
      const paused = voice.audio.paused;
      if (paused && this.wantsPlayback) this.pause();
      this.emit({ status: paused ? 'paused' : 'playing', enabled: !paused, elapsed: Math.floor(voice.audio.currentTime), error: true });
    }
  }
  // Some static hosts ignore Range. Chromium then exposes only [0,0] and
  // silently rewinds on seek. Keep streaming until a seek actually needs a file.
  private async loadForSeek(voice: Voice, seconds: number) {
    const pending = { controller: new AbortController(), seconds };
    voice.buffering = pending;
    try {
      const response = await fetch(voice.track.src, { signal: pending.controller.signal });
      if (!response.ok) throw new Error('Cannot buffer music');
      const file = await response.blob();
      if (pending.controller.signal.aborted || (voice !== this.active && voice !== this.incoming)) return;
      const playing = !voice.audio.paused;
      voice.localUrl = URL.createObjectURL(file);
      voice.audio.src = voice.localUrl;
      voice.audio.currentTime = pending.seconds;
      if (playing) await voice.audio.play();
    } finally {
      voice.buffering = undefined;
    }
  }
  private applyVolume() {
    if (this.master && this.context) this.master.gain.setTargetAtTime(this.state.muted ? 0 : this.state.volume, this.context.currentTime, .12);
  }
  private release(voice: Voice) {
    voice.buffering?.controller.abort();
    voice.audio.ontimeupdate = null; voice.audio.onended = null; voice.audio.onerror = null;
    voice.audio.pause(); voice.audio.removeAttribute('src'); voice.audio.load();
    if (voice.localUrl) URL.revokeObjectURL(voice.localUrl);
    voice.source.disconnect(); voice.gain.disconnect(); this.voices.delete(voice);
  }
  private retire(voice: Voice, seconds: number) {
    const timer = setTimeout(() => { this.release(voice); this.cleanupTimers.delete(timer); }, seconds * 1000 + 100);
    this.cleanupTimers.add(timer);
  }
  private fade(voice: Voice, target: number, seconds: number) {
    if (!this.context) return;
    const now = this.context.currentTime;
    const volume = voice.gain.gain;
    if (volume.cancelAndHoldAtTime) volume.cancelAndHoldAtTime(now);
    else {
      const current = volume.value;
      volume.cancelScheduledValues(now);
      volume.setValueAtTime(current, now);
    }
    volume.linearRampToValueAtTime(target, now + seconds);
  }
  private clearSilence() {
    if (this.silenceTimer !== null) clearTimeout(this.silenceTimer);
    this.silenceTimer = null;
  }
  private beginSilence(voice: Voice) {
    if (voice !== this.active || !this.wantsPlayback || this.incoming || this.disposed) return;
    this.cleanupTimers.forEach(clearTimeout); this.cleanupTimers.clear();
    for (const current of this.voices) this.release(current);
    this.active = null;
    this.clearSilence();
    this.emit({ status: 'silence', track: null, elapsed: 0 });
    if (this.state.mode !== 'spaced') { void this.next(); return; }
    this.silenceTimer = setTimeout(() => {
      this.silenceTimer = null;
      if (this.wantsPlayback && !this.disposed) void this.next();
    }, randomSilenceSeconds(this.random) * 1000);
  }
  updatePosition(position: Position) {
    this.position = { ...position };
    const starting = this.firstPlay && this.state.status === 'waiting' && !this.incoming;
    const next = soundtrackZone(position, starting ? undefined : this.state.zone);
    if (next === this.state.zone) {
      if (this.regionTimer) clearTimeout(this.regionTimer);
      this.regionTimer = null; this.regionCandidate = null; return;
    }
    if (starting || !this.wantsPlayback) {
      if (this.regionTimer) clearTimeout(this.regionTimer);
      this.regionTimer = null; this.regionCandidate = null;
      this.emit({ zone: next }); return;
    }
    if (next === this.regionCandidate) return;
    if (this.regionTimer) clearTimeout(this.regionTimer);
    this.regionCandidate = next;
    // A second short hop should not chop off a still-audible outgoing track.
    const remaining = this.context ? this.fadeEnd - this.context.currentTime : 0;
    this.regionTimer = setTimeout(() => {
      this.regionTimer = null; this.regionCandidate = null;
      const zone = soundtrackZone(this.position, this.state.zone);
      if (zone === this.state.zone) return;
      this.emit({ zone });
      if (!this.wantsPlayback || this.state.mode === 'repeat' || this.state.mode === 'album') return;
      if ((this.pendingTrack ?? this.state.track)?.zone === zone) return;
      if (this.state.status === 'playing' || this.state.status === 'loading')
        void this.play(this.sequence.onArrival(zone), CROSSFADE_SECONDS);
    }, Math.max(3500, remaining * 1000));
  }
  async play(track?: Soundtrack, transitionSeconds = MANUAL_FADE_SECONDS) {
    if (this.disposed) return;
    this.wantsPlayback = true;
    this.clearSilence();
    this.emit({ enabled: true });
    const ticket = ++this.request;
    if (this.incoming) { this.release(this.incoming); this.incoming = null; }
    this.cleanupTimers.forEach(clearTimeout); this.cleanupTimers.clear();
    for (const voice of this.voices) if (voice !== this.active) this.release(voice);
    try {
      this.ensureContext();
      // Called directly from the user's click, preserving mobile audio activation.
      const resumed = this.context!.resume();
      const resume = this.state.status === 'paused' ? this.active?.track : undefined;
      const cued = this.firstPlay ? this.state.track : null;
      const selected = track ?? this.pendingTrack ?? resume ?? cued ??
        (this.state.mode === 'album' ? this.sequence.nextInAlbum()
          : this.firstPlay ? regionalThemes[this.state.zone] : this.sequence.next(this.state.zone));
      this.pendingTrack = selected;
      if (this.active?.track.id === selected.id) {
        await Promise.all([resumed, this.active.audio.play()]);
        if (ticket !== this.request || !this.wantsPlayback) return;
        this.pendingTrack = undefined;
        this.fade(this.active, 1, 1.5); this.emit({ status: 'playing', error: false }); return;
      }
      const audio = this.makeAudio(); audio.preload = 'auto'; audio.src = streamUrl(selected);
      const startAt = selected.id === cued?.id ? this.state.elapsed : 0;
      if (startAt > 0) audio.currentTime = startAt;
      const source = this.context!.createMediaElementSource(audio);
      const gain = this.context!.createGain(); gain.gain.value = 0;
      source.connect(gain); gain.connect(this.master!);
      const voice: Voice = { audio, source, gain, track: selected };
      this.voices.add(voice); this.incoming = voice;
      this.emit({ status: this.active && !this.active.audio.paused ? 'playing' : 'loading', error: false });
      await Promise.all([resumed, audio.play()]);
      if (ticket === this.request && needsLocalFile(voice, startAt)) await this.loadForSeek(voice, startAt);
      if (ticket !== this.request || !this.wantsPlayback || this.disposed) {
        if (this.voices.has(voice)) this.release(voice); return;
      }
      const previous = this.active;
      this.active = voice; this.incoming = null; this.pendingTrack = undefined; this.firstPlay = false;
      audio.loop = this.state.mode === 'repeat';
      const audible = previous && !previous.audio.paused && !previous.audio.ended;
      this.fade(voice, 1, audible ? transitionSeconds : startAt > 0 ? .45 : track ? MANUAL_FADE_SECONDS : 2);
      if (audible) {
        this.fadeEnd = this.context!.currentTime + transitionSeconds;
        this.fade(previous, 0, transitionSeconds);
        this.retire(previous, transitionSeconds);
      } else if (previous) this.release(previous);
      this.sequence.markPlayed(selected);
      audio.ontimeupdate = () => {
        const elapsed = Math.floor(audio.currentTime);
        if (voice === this.active && !voice.buffering && this.state.elapsed !== elapsed) this.emit({ elapsed });
      };
      audio.onended = () => this.beginSilence(voice);
      audio.onerror = () => {
        if (this.active !== voice) return;
        this.pause(); this.release(voice); this.active = null;
        this.emit({ status: 'error', track: null, elapsed: 0, error: true });
      };
      this.emit({ status: 'playing', track: selected, elapsed: Math.floor(startAt), error: false });
    } catch (error) {
      if (ticket !== this.request || this.disposed) return;
      if (this.incoming) { this.release(this.incoming); this.incoming = null; }
      const stillPlaying = this.active && !this.active.audio.paused && !this.active.audio.ended;
      if (!stillPlaying && error instanceof Error && error.name === 'NotAllowedError') {
        this.emit({ status: 'waiting', enabled: true, error: false }); return;
      }
      this.pendingTrack = undefined;
      if (!stillPlaying) this.wantsPlayback = false;
      this.emit({ status: stillPlaying ? 'playing' : 'error', enabled: !!stillPlaying, error: true });
    }
  }
  next() {
    return this.play(this.state.mode === 'album' ? this.sequence.nextInAlbum() : this.sequence.next(this.state.zone));
  }
  pause() {
    this.wantsPlayback = false; this.pendingTrack = undefined; ++this.request;
    this.fadeEnd = 0;
    this.clearSilence();
    if (this.regionTimer) clearTimeout(this.regionTimer);
    this.regionTimer = null; this.regionCandidate = null;
    if (this.incoming) { this.release(this.incoming); this.incoming = null; }
    this.cleanupTimers.forEach(clearTimeout); this.cleanupTimers.clear();
    for (const voice of this.voices) {
      if (voice !== this.active) this.release(voice);
      else voice.audio.pause();
    }
    // Pausing during the arrival delay cancels the crossfade. Retain the
    // location so the next selection still belongs to this region.
    this.emit({ status: 'paused', enabled: false, zone: soundtrackZone(this.position, this.state.zone) });
  }
  dispose() {
    this.pause(); this.disposed = true;
    for (const voice of this.voices) this.release(voice);
    this.active = null; void this.context?.close();
  }
}
