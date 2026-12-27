import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { featuredScores, soundtracks, SoundtrackSequence, soundtrackZone, DEFAULT_MUSIC_VOLUME, randomSilenceSeconds, MIN_SILENCE_SECONDS, MAX_SILENCE_SECONDS } from '../lib/audio/soundtrack-selection.ts';
import { SoundtrackPlayer } from '../lib/audio/soundtrack-player.ts';

const solar = { x: -8277, y: 0, z: 0 };
const core = { x: -1000, y: 0, z: 300 };

test('the new electronic and orchestral album has four local suites', () => {
  assert.equal(soundtracks.length, 12);
  assert.equal(new Set(soundtracks.map(track => track.id)).size, soundtracks.length);
  for (const zone of ['core', 'disc', 'solar', 'outer']) assert.ok(soundtracks.filter(t => t.zone === zone).length >= 3);
  const files = readdirSync(new URL('../public/music', import.meta.url)).filter(name=>name.endsWith('.mp3'));
  assert.deepEqual(files.sort(), soundtracks.map(t=>t.src.slice(7)).sort());
  assert.equal(soundtracks.reduce((sum,t)=>sum+t.durationSeconds,0),1695);
  for (const track of soundtracks) {
    assert.ok(track.durationSeconds > 120);
    assert.ok(track.character && track.characterEn && track.title && track.titleEn);
    const file = new URL('../public' + track.src, import.meta.url);
    assert.equal(statSync(file).size,track.byteLength);
    assert.ok(track.byteLength > 2_000_000);
    assert.equal(readFileSync(file).subarray(0, 3).toString(), 'ID3');
  }
});

test('the theme stays in place and the second shortcut follows the local score', () => {
  for (const [zone, id] of Object.entries({ solar: '10-far-shore', outer: '10-far-shore', core: '07-well-of-light', disc: '04-arm-to-arm' })) {
    const [theme, regional] = featuredScores(zone);
    assert.equal(theme.id, '01-beyond-daylight');
    assert.equal(regional.id, id);
    assert.equal(regional.zone, zone === 'solar' ? 'outer' : zone);
  }
});

test('solar atmosphere is local in 3D, and region boundaries have hysteresis', () => {
  assert.equal(soundtrackZone(solar), 'solar');
  assert.equal(soundtrackZone({ x: 8277, y: 0, z: 0 }), 'disc');
  assert.equal(soundtrackZone({ ...solar, z: 3000 }), 'outer');
  assert.equal(soundtrackZone(core), 'core');
  assert.equal(soundtrackZone({ x: -3500, y: 0, z: 0 }), 'core');
  assert.equal(soundtrackZone({ x: -16000, y: 0, z: 0 }), 'outer');
  assert.equal(soundtrackZone({ x: -4500, y: 0, z: 0 }, 'core'), 'core');
  assert.equal(soundtrackZone({ x: -4500, y: 0, z: 0 }, 'disc'), 'disc');
  assert.equal(soundtrackZone({ x: -8277, y: 1400, z: 0 }, 'solar'), 'solar');
  assert.equal(soundtrackZone({ x: -8277, y: 1400, z: 0 }, 'disc'), 'disc');
});

test('local playback exhausts each suite without adjacent duplicates', () => {
  for (const zone of ['core', 'disc', 'solar', 'outer']) {
    const sequence = new SoundtrackSequence(() => 0);
    const ids = [];
    for (let i = 0; i < 9; i++) {
      const track = sequence.next(zone);
      assert.equal(track.zone, zone);
      ids.push(track.id); sequence.markPlayed(track);
    }
    for (let i=0;i<9;i+=3) assert.equal(new Set(ids.slice(i,i+3)).size, 3);
    for (let i=1;i<9;i++) assert.notEqual(ids[i],ids[i-1]);
  }
});

test('different random values can select every local piece', () => {
  for (const zone of ['core', 'disc', 'solar', 'outer']) {
    const selected = new Set();
    for (let i = 0; i < 100; i++) selected.add(new SoundtrackSequence(() => i / 100).next(zone).id);
    assert.equal(selected.size, soundtracks.filter(track => track.zone === zone).length);
  }
  assert.equal(randomSilenceSeconds(() => 0), MIN_SILENCE_SECONDS);
  assert.equal(randomSilenceSeconds(() => .999999), MAX_SILENCE_SECONDS);
  assert.notEqual(randomSilenceSeconds(() => .1), randomSilenceSeconds(() => .8));
});

function harness(random = () => 0) {
  const audios = [], gains = [], events = [];
  let pending = null;
  const context = {
    currentTime: 0, state: 'running', destination: {}, closed: false,
    resume: async () => {}, close: async () => { context.closed = true; },
    createGain: () => {
      const param = { value: 1, ramps: [], setTargetAtTime(v) { this.value = v; }, cancelAndHoldAtTime() {}, linearRampToValueAtTime(v, time) { this.ramps.push([v, time]); } };
      const node = { gain: param, connect() {}, disconnect() {} }; gains.push(node); return node;
    },
    createMediaElementSource: () => ({ connect() {}, disconnect() {} }),
  };
  const makeAudio = () => {
    const delay = pending; pending = null;
    const audio = { paused: true, ended: false, duration: 140, currentTime: 0, src: '',
      seekable: { length: 1, end() { return 144; } },
      ontimeupdate: null, onended: null, onerror: null,
      play() { this.paused = false; return delay ?? Promise.resolve(); },
      pause() { this.paused = true; }, removeAttribute() { this.src = ''; }, load() {} };
    audios.push(audio); return audio;
  };
  const player = new SoundtrackPlayer(state => events.push(state), makeAudio, () => context, random);
  return { player, audios, gains, events, context, delayNext(promise) { pending = promise; } };
}
const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

test('music is enabled by default and starts automatically when the browser permits it', async () => {
  const h = harness();
  assert.equal(h.audios.length, 0);
  assert.equal(h.player.state.enabled, true);
  assert.equal(h.player.state.volume, DEFAULT_MUSIC_VOLUME);
  h.player.startAutomatically(); await settle();
  assert.equal(h.player.state.status, 'playing');
  assert.equal(h.audios[0].src,'/api'+h.player.state.track.src);
  assert.equal(h.gains[0].gain.value, DEFAULT_MUSIC_VOLUME);
  h.player.setVolume(.23); h.player.setMuted(true);
  assert.equal(h.gains[0].gain.value, 0);
  assert.equal(h.player.state.volume, .23);
  h.player.setMuted(false); assert.equal(h.gains[0].gain.value, .23);
  h.player.dispose(); assert.equal(h.context.closed, true);
});

test('blocked autoplay waits for an ordinary gesture and cannot override a user turning music off', async () => {
  for (const disable of [false, true]) {
    const h = harness(); let unlock;
    h.context.state = 'suspended';
    h.context.resume = () => new Promise(done => { unlock = () => { h.context.state = 'running'; done(); }; });
    h.player.startAutomatically();
    assert.equal(h.player.state.status, 'waiting');
    assert.equal(h.player.state.enabled, true);
    assert.equal(h.audios.length, 0);
    if (disable) h.player.pause();
    h.context.resume = async () => { h.context.state = 'running'; };
    h.player.resumeAfterGesture(); unlock(); await settle();
    assert.equal(h.player.state.status, disable ? 'paused' : 'playing');
    assert.equal(h.audios.length, disable ? 0 : 1);
    h.player.dispose();
  }
});

test('a media autoplay rejection is a waiting state, not an error or an off switch', async () => {
  const h = harness();
  const error = new Error('gesture required'); error.name = 'NotAllowedError';
  h.delayNext(Promise.reject(error)); await h.player.play();
  assert.equal(h.player.state.status, 'waiting');
  assert.equal(h.player.state.error, false); assert.equal(h.player.state.enabled, true);
  h.player.resumeAfterGesture(); await settle();
  assert.equal(h.player.state.status, 'playing'); h.player.dispose();
});

test('changing regions waits for a stable destination, then crossfades without a hard cut', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness(); await h.player.play();
  h.player.updatePosition(core); t.mock.timers.tick(2000); h.player.updatePosition(solar);
  t.mock.timers.tick(4000); assert.equal(h.player.state.zone, 'solar');
  h.player.updatePosition(core); t.mock.timers.tick(3500); await settle();
  assert.equal(h.player.state.track.zone, 'core');
  assert.equal(h.audios[0].paused, false);
  assert.deepEqual(h.gains[1].gain.ramps.at(-1), [0, 8]);
  assert.deepEqual(h.gains[2].gain.ramps.at(-1), [1, 8]);
  t.mock.timers.tick(8100); assert.equal(h.audios[0].paused, true);
  h.player.dispose();
});

test('natural endings leave silence, movement cannot cut it short, and the next draw uses the new location', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness(); h.player.setMode('spaced'); await h.player.play();
  h.audios[0].ended = true; h.audios[0].onended();
  assert.equal(h.player.state.status, 'silence');
  assert.equal(h.player.state.enabled, true);
  assert.ok(h.audios.every(audio => audio.paused));
  h.player.updatePosition(core); t.mock.timers.tick(3500); await settle();
  assert.equal(h.player.state.zone, 'core'); assert.equal(h.player.state.status, 'silence');
  t.mock.timers.tick(MIN_SILENCE_SECONDS * 1000 - 3501); await settle();
  assert.equal(h.audios.length, 1);
  t.mock.timers.tick(1); await settle();
  assert.equal(h.player.state.status, 'playing'); assert.equal(h.player.state.track.zone, 'core');
  h.player.dispose();
});

test('turning music off during silence cancels its wakeup; Next explicitly skips a gap', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness(); h.player.setMode('spaced'); await h.player.play(); h.audios[0].onended();
  await h.player.next(); assert.equal(h.player.state.status, 'playing');
  h.audios.at(-1).onended(); h.player.pause();
  t.mock.timers.tick(MAX_SILENCE_SECONDS * 1000 + 1000); await settle();
  assert.equal(h.player.state.enabled, false); assert.equal(h.audios.length, 2);
  assert.ok(h.audios.every(audio => audio.paused)); h.player.dispose();
});

test('rapid next clicks cannot accumulate audible tracks and pause stops every voice', async () => {
  const h = harness(); await h.player.play();
  for (let i = 0; i < 6; i++) {
    await h.player.next();
    assert.ok(h.audios.filter(audio => !audio.paused).length <= 2);
  }
  h.player.pause();
  assert.ok(h.audios.every(audio => audio.paused));
  h.player.dispose();
});

test('a late play promise cannot resurrect playback after pause or disposal', async () => {
  for (const action of ['pause', 'dispose']) {
    const h = harness(); let resolve;
    h.delayNext(new Promise(done => { resolve = done; }));
    const start = h.player.play(); h.player[action](); resolve(); await start;
    assert.ok(h.audios.every(audio => audio.paused));
    assert.notEqual(h.player.state.status, 'playing');
    if (action !== 'dispose') h.player.dispose();
  }
});

test('a failed next piece keeps the current piece, and a failed start is retryable', async () => {
  const h = harness();
  h.delayNext(Promise.reject(new Error('blocked'))); await h.player.play();
  assert.equal(h.player.state.status, 'error');
  await h.player.play(); const first = h.player.state.track.id;
  h.delayNext(Promise.reject(new Error('network'))); await h.player.next();
  assert.equal(h.player.state.status, 'playing');
  assert.equal(h.player.state.track.id, first);
  assert.equal(h.player.state.error, true);
  await h.player.next(); assert.notEqual(h.player.state.track.id, first);
  h.player.dispose();
});

test('seeking and pause preserve a handpicked piece from a different part of the galaxy', async () => {
  const h = harness();
  await h.player.play();
  assert.equal(h.player.state.track.id, '01-beyond-daylight');
  const interlude = soundtracks.find(track => track.id === '10-far-shore');
  await h.player.play(interlude);
  const audio = h.audios.at(-1);
  h.player.seek(57);
  assert.equal(audio.currentTime, 57);
  h.player.pause();
  h.player.seek(-1);
  assert.equal(audio.currentTime, 0);
  h.player.seek(24);
  await h.player.play();
  assert.equal(h.audios.length, 2);
  assert.equal(h.player.state.elapsed, 24);
  assert.equal(h.player.state.track, interlude);
  audio.currentTime = 26.9;
  audio.ontimeupdate();
  assert.equal(h.player.state.elapsed, 26);
  h.player.dispose();
});

test('repeat suppresses automatic region switching, continuous advances without a gap', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const h = harness();
  await h.player.play();
  h.player.setMode('repeat');
  h.player.updatePosition(core);
  t.mock.timers.tick(3600); await settle();
  assert.equal(h.player.state.zone,'core');
  assert.equal(h.audios.length,1);
  assert.equal(h.audios[0].loop,true);
  h.player.setMode('continuous');
  assert.equal(h.audios[0].loop,false);
  h.audios[0].onended(); await settle();
  assert.equal(h.player.state.track.zone,'core');
  assert.equal(h.player.state.elapsed,0);
  h.player.setMode('spaced');
  h.audios[1].onended();
  h.player.setMode('continuous'); await settle();
  assert.equal(h.player.state.status,'playing');
  t.mock.timers.tick(100000); await settle();
  assert.equal(h.audios.length,3);
  h.player.dispose();
});

test('browsers without cancelAndHoldAtTime still crossfade and release the previous voice',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const h=harness();
  await h.player.play();
  const gain=h.gains[1].gain;
  gain.cancelAndHoldAtTime=undefined;
  gain.cancelScheduledValues=()=>{};
  gain.setValueAtTime=v=>{gain.value=v;};
  await h.player.next();
  assert.equal(h.player.state.error,false);
  assert.deepEqual(gain.ramps.at(-1),[0,.65]);
  t.mock.timers.tick(750);
  assert.equal(h.audios[0].paused,true);
  h.player.dispose();
});

test('restored repeat choices stay silent while paused and resume the selected piece', async () => {
  const h = harness();
  const piece = soundtracks.at(-1);
  h.player.pause();
  h.player.setMode('repeat');
  h.player.cue(piece);
  h.player.startAutomatically();
  h.player.resumeAfterGesture();
  assert.equal(h.audios.length, 0);
  h.player.seek(11);
  await h.player.play();
  assert.equal(h.player.state.track, piece);
  assert.equal(h.audios[0].currentTime, 11);
  assert.equal(h.audios[0].loop, true);
  h.player.dispose();
});

test('the theme continues at the homepage position even if autoplay first needs a gesture', async () => {
  const h = harness();
  const theme = soundtracks.at(-2);
  h.player.cue(theme, 48.3);
  const error = new Error('blocked');
  error.name = 'NotAllowedError';
  h.delayNext(Promise.reject(error));
  await h.player.play();
  h.player.resumeAfterGesture();
  await settle();
  assert.equal(h.player.state.status, 'playing');
  assert.equal(h.audios.at(-1).currentTime, 48.3);
  assert.equal(h.player.state.elapsed, 48);
  await h.player.next();
  assert.equal(h.player.state.elapsed, 0);
  h.player.dispose();
});

test('a non-seekable stream restores the theme in a local player and releases it after playback', async t => {
  const h = harness();
  const theme = soundtracks.at(-2);
  const request = t.mock.method(globalThis, 'fetch', async () => new Response('mp3'));
  const revoke = t.mock.method(URL, 'revokeObjectURL');
  h.player.cue(theme, 55);
  const playing = h.player.play();
  const audio = h.audios[0];
  audio.seekable.end = () => 0;
  audio.currentTime = 0;
  await playing;
  assert.equal(request.mock.callCount(),1);
  assert.equal(request.mock.calls[0].arguments[0],theme.src);
  assert.match(audio.src,/^blob:/);
  assert.equal(audio.currentTime,55);
  await h.player.seek(82);
  assert.equal(audio.currentTime,82);
  assert.equal(request.mock.callCount(),1);
  const source = audio.src;
  h.player.dispose();
  assert.equal(revoke.mock.calls[0].arguments[0],source);
});

test('scrubbing a stream without byte ranges buffers once, honours the last position and stays paused', async t => {
  const h = harness();
  let finish;
  const request = t.mock.method(globalThis, 'fetch', () => new Promise(resolve => { finish=resolve; }));
  await h.player.play();
  const audio=h.audios[0];
  audio.seekable.length = 0;
  const loading=h.player.seek(33);
  await h.player.seek(72);
  h.player.pause();
  finish(new Response('mp3'));
  await loading;
  assert.equal(request.mock.callCount(),1);
  assert.equal(h.player.state.status,'paused');
  assert.equal(h.player.state.elapsed,72);
  assert.equal(audio.paused,true);
  assert.equal(audio.currentTime,72);
  h.player.dispose();
});

test('switching songs cancels a pending local buffer and a failed seek keeps the stream available', async t => {
  const h = harness();
  let signal;
  const request = t.mock.method(globalThis, 'fetch', async () => new Response('', {status:503}));
  await h.player.play();
  const audio=h.audios[0];
  audio.seekable.end=()=>0;
  audio.currentTime=4.5;
  await h.player.seek(28);
  assert.equal(h.player.state.elapsed,4);
  assert.equal(h.player.state.status,'playing');
  assert.equal(h.player.state.error,true);
  request.mock.mockImplementation((_,options) => new Promise((resolve,reject) => {
    signal=options.signal; signal.onabort=()=>reject(signal.reason);
  }));
  const loading=h.player.seek(31);
  await h.player.next();
  h.player.pause();
  await loading;
  assert.equal(signal.aborted,true);
  assert.equal(h.player.state.error,false);
  assert.equal(h.player.state.status,'paused');
  h.player.dispose();
});

test('a direct arrival starts the local theme without briefly playing the solar theme', async () => {
  for (const [position, id] of [[solar,'01-beyond-daylight'],[core,'07-well-of-light'],[{x:-6200,y:0,z:0},'04-arm-to-arm'],[{x:-17000,y:0,z:0},'10-far-shore']]) {
    const h=harness();
    h.player.updatePosition(position);
    h.player.startAutomatically(); await settle();
    assert.equal(h.player.state.track.id,id);
    assert.equal(h.audios.length,1);
    assert.equal(h.player.state.zone,h.player.state.track.zone);
    h.player.dispose();
  }
});

test('a pause during the region delay keeps the arrival but cancels the crossfade', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const h=harness(); await h.player.play();
  h.player.updatePosition(core); t.mock.timers.tick(400); h.player.pause();
  t.mock.timers.tick(4000);await settle();
  assert.equal(h.player.state.zone,'core');
  assert.equal(h.player.state.status,'paused');
  assert.equal(h.audios.length,1);
  await h.player.next();
  assert.equal(h.player.state.track.zone,'core');
  h.player.dispose();
});

test('travel introduces the local theme and lets an existing transition finish on a rapid second hop', async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const h=harness(()=>.95);
  await h.player.play();
  h.player.updatePosition(core);
  t.mock.timers.tick(3500); await settle();
  assert.equal(h.player.state.track,soundtracks[6]);
  h.player.updatePosition({x:-16000,y:0,z:0});
  t.mock.timers.tick(5000); await settle();
  assert.equal(h.player.state.track,soundtracks[6]);
  assert.equal(h.audios[0].paused,false);
  h.context.currentTime=8;
  t.mock.timers.tick(3000); await settle();
  assert.equal(h.audios[0].paused,true);
  assert.equal(h.player.state.track,soundtracks[9]);
  h.player.dispose();
});

test('manual selection is prompt and an arrival does not replace a local piece chosen by hand', async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const h=harness();
  await h.player.play();
  h.player.updatePosition(core);
  await h.player.play(soundtracks[7]);
  assert.deepEqual(h.gains[2].gain.ramps.at(-1),[1,.65]);
  t.mock.timers.tick(750);
  assert.equal(h.audios[0].paused,true);
  t.mock.timers.tick(3000); await settle();
  assert.equal(h.player.state.track,soundtracks[7]);
  assert.equal(h.player.state.zone,'core');
  h.player.pause();
  await h.player.next();
  assert.deepEqual(h.gains.at(-1).gain.ramps.at(-1),[1,.65]);
  assert.equal(h.audios.filter(audio=>!audio.paused).length,1);
  h.player.dispose();
});

test('album order wraps across every region without a mid-flight interruption', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const h = harness();
  assert.equal(h.player.state.mode, 'continuous');
  h.player.setMode('album');
  h.player.updatePosition(core);
  await h.player.play();
  h.player.updatePosition(solar);
  t.mock.timers.tick(4000);
  await settle();
  for (const track of soundtracks) {
    assert.equal(h.player.state.track,track);
    h.audios.at(-1).onended();
    await settle();
  }
  assert.equal(h.player.state.track,soundtracks[0]);
  await h.player.next();
  assert.equal(h.player.state.track,soundtracks[1]);
  h.player.dispose();
});
