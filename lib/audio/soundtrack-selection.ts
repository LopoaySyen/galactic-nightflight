import catalog from '../../public/music/catalog.json' with { type: 'json' };

export type SoundtrackZone = 'core' | 'disc' | 'solar' | 'outer';
export type Soundtrack = {
  id: string; title: string; titleEn: string; zone: SoundtrackZone;
  durationSeconds: number; src: string; byteLength: number; character: string; characterEn: string;
};
export const soundtracks = catalog as Soundtrack[];
export const streamUrl = (track: Soundtrack) => '/api' + track.src;
export const musicSettingsKey = 'nightflight-music-settings';
export const regionalThemes: Record<SoundtrackZone, Soundtrack> = {
  solar: soundtracks.find(track => track.zone === 'solar')!,
  disc: soundtracks.find(track => track.zone === 'disc')!,
  core: soundtracks.find(track => track.zone === 'core')!,
  outer: soundtracks.find(track => track.zone === 'outer')!,
};
export const openingTheme = regionalThemes.solar;
export const themePositionKey = 'nightflight-theme-position:' + openingTheme.id;
export const albumSeconds = soundtracks.reduce((sum, track) => sum + track.durationSeconds, 0);
export function featuredScores(zone: SoundtrackZone) {
  return [openingTheme, zone === 'solar' ? regionalThemes.outer : regionalThemes[zone]];
}
export const DEFAULT_MUSIC_VOLUME = .22;
export const CROSSFADE_SECONDS = 8;
export const MANUAL_FADE_SECONDS = .65;
export const MIN_SILENCE_SECONDS = 25;
export const MAX_SILENCE_SECONDS = 95;
export function randomSilenceSeconds(random: () => number = Math.random): number {
  return MIN_SILENCE_SECONDS + Math.floor(random() * (MAX_SILENCE_SECONDS - MIN_SILENCE_SECONDS + 1));
}
export const zoneNames = {
  solar: ['太阳邻域', 'Solar neighbourhood'], disc: ['银河旋臂', 'Spiral arms'],
  core: ['银心与内银河', 'Galactic heart'], outer: ['银河外围', 'Outer reaches'],
} as const;

type Position = { x: number; y: number; z: number };
/** Artistic regions in the same parsec coordinates as the observing scene.
 * Wider exit thresholds keep small movements at a boundary from changing music.
 */
export function soundtrackZone(position: Position, previous?: SoundtrackZone): SoundtrackZone {
  const radius = Math.hypot(position.x, position.y, position.z);
  const solarDistance = Math.hypot(position.x + 8277, position.y, position.z);
  if (solarDistance < (previous === 'solar' ? 1600 : 1200)) return 'solar';
  if (radius < (previous === 'core' ? 4800 : 4300)) return 'core';
  if (radius > (previous === 'outer' ? 11500 : 12500) || Math.abs(position.z) > (previous === 'outer' ? 1800 : 2200)) return 'outer';
  return 'disc';
}

// Regional playback draws without replacement. A failed load never counts
// as a play, and travelling away does not lose a region's listening history.
export class SoundtrackSequence {
  private heard = new Set<string>();
  private last: Soundtrack | null = null;
  private random: () => number;

  constructor(random: () => number = Math.random) { this.random = random; }

  markPlayed(track: Soundtrack) {
    const pool = soundtracks.filter(t=>t.zone === track.zone);
    if (pool.every(t => this.heard.has(t.id))) {
      for (const t of pool) this.heard.delete(t.id);
    }
    this.heard.add(track.id);
    this.last = track;
  }

  nextInAlbum() {
    const index = this.last ? soundtracks.indexOf(this.last) : -1;
    return soundtracks[(index + 1) % soundtracks.length];
  }

  onArrival(zone: SoundtrackZone) {
    const theme = regionalThemes[zone];
    return this.heard.has(theme.id) ? this.next(zone) : theme;
  }

  next(zone: SoundtrackZone): Soundtrack {
    const pool = soundtracks.filter(track => track.zone === zone && track.id !== this.last?.id);
    const unheard = pool.filter(track => !this.heard.has(track.id));
    const candidates = unheard.length ? unheard : pool;
    return candidates[Math.floor(this.random() * candidates.length)];
  }
}
