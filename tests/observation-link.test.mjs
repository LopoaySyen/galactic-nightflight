import test from 'node:test';
import assert from 'node:assert/strict';
import {observationLink,readObservationLink} from '../lib/rendering/observation-link.ts';

const query='pos=-3244.0414759888235,0,0&view=-5.8,5.7,86';
const base='https://example.org/observe';
const view=readObservationLink(new URLSearchParams(query));

test('a link opens the inner disc without inheriting other navigation parameters',()=>{
  assert.equal(view.camera.azimuthDegrees,-5.8);
  assert.equal(view.camera.elevationDegrees,5.7);
  assert.equal(view.camera.horizontalFieldOfViewDegrees,86);
  assert.equal(view.position.x,-3244.0414759888235);
  assert.equal(view.mode,'camera');
  assert.equal(view.grade,'immersive');
  assert.equal(view.year,0);
  const url=observationLink(base+'?tour=m31&lang=en#info','zh',view);
  assert.equal(url,base+'?'+query);
});

test('a shared view preserves the paused epoch, atmosphere, optics and enabled layers',()=>{
  const changed={
    ...view,year:-821020.75,epoch:{x:-8277,y:0,z:0},velocity:{x:21,y:195.66,z:-7.1},
    mode:'dark-adapted',grade:'observational',atmosphere:'earth-hazy',exposure:-.7,
    inclination:-19,sunAltitude:-23,sunAzimuth:103,model:false,twinkle:false,locked:true,
    grid:true,plane:true,labels:true,images:false,galaxies:false,enlarge:true,orbit:false,
  };
  const url=new URL(observationLink(base,'en',changed));
  assert.equal(url.searchParams.get('lang'),'en');
  assert.deepEqual(readObservationLink(url.searchParams),changed);
});

test('incomplete coordinates and invalid lenses open the normal start screen',()=>{
  for(const invalid of ['','pos=0,0,0','pos=,2,3&view=0,0,12','pos=NaN,0,0&view=0,0,86',
    'pos=0,0,0&view=0,0,0','pos=0,0,0&view=0,91,82','pos=0,0,0&view=0,0,Infinity']){
    assert.equal(readObservationLink(new URLSearchParams(invalid)),null);
  }
  const extra=readObservationLink(new URLSearchParams(query+'&year=3000000&mode=x&exposure=800'));
  assert.deepEqual(extra,view);
});

test('telephoto views of small objects survive copying and reloading',()=>{
  for (const width of [.001,.00252,.009,.03]) {
    const far={...view,position:{x:24000,y:0,z:0},camera:{...view.camera,horizontalFieldOfViewDegrees:width}};
    const url=new URL(observationLink(base,'zh',far));
    assert.deepEqual(readObservationLink(url.searchParams),far);
  }
});

test('an atlas link preserves precise framing without replaying a lens or tour',()=>{
  const zoomed={...view,camera:{...view.camera,horizontalFieldOfViewDegrees:.0031}};
  const url=new URL(observationLink(base+'?lens=sgr-a-star&tour=m42&atlas=carina&tilt=3','en',zoomed,'helix'));
  assert.equal(url.searchParams.get('atlas'),'helix');
  assert.deepEqual(readObservationLink(url.searchParams),zoomed);
  for(const key of ['lens','tour','tilt'])assert.equal(url.searchParams.has(key),false);
  assert.equal(new URL(observationLink(url.href,'zh',view)).searchParams.has('atlas'),false);
});
