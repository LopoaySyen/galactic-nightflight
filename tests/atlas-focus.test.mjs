import test from 'node:test';
import assert from 'node:assert/strict';
import { frameAtlasTarget } from '../lib/rendering/atlas-focus.ts';
import { deepSkyTargets } from '../lib/rendering/sky-object-catalog.ts';
import { minFieldDegrees, projectDirectionPerspective } from '../lib/rendering/projection.ts';
import { compactObjects } from '../lib/rendering/compact-object-catalog.ts';
import { compactCamera, lensDistanceGM, lensLink, readLensLink } from '../lib/rendering/compact-camera.ts';
import { nearestResolvedCompact } from '../lib/rendering/compact-object-gpu.ts';
import { SCHWARZSCHILD_PARSEC_PER_SOLAR_MASS } from '../lib/physics/gravitational-lensing.ts';
import { STAR_STRIDE, writeStarVertex } from '../lib/rendering/stellar-buffer.ts';
import { packLensStars, LENS_COLS, LENS_ROWS } from '../lib/rendering/lens-stars.ts';

const up = {x:0,y:0,z:1};
const origin = {x:0,y:0,z:0};
const wide = {azimuthDegrees:2.2,elevationDegrees:-3.9,horizontalFieldOfViewDegrees:82};

test('every atlas photograph fits the shorter viewport axis and repeated zoom actually magnifies it', () => {
  const images = deepSkyTargets.filter(source => source.image);
  assert.ok(images.length >= 8);
  for (const source of images) {
    for (const eye of [{x:-454.8,y:0,z:0}, {x:24000,y:0,z:0}, {x:-8277,y:0,z:0}, {x:0,y:0,z:8800},compactObjects[2].positionParsec]) {
      const p = source.positionParsec;
      const d = {x:p.x-eye.x,y:p.y-eye.y,z:p.z-eye.z};
      for (const [w,h] of [[1920,1080],[390,844]]) {
        const fit = frameAtlasTarget(source,eye,wide,up,true,-18,w/h);
        const centre = projectDirectionPerspective(d,fit.camera,w,h);
        assert.ok(centre.visible && Math.hypot(centre.canvasX-w/2,centre.canvasY-h/2)<1e-5, source.id);
        const distance = Math.hypot(d.x,d.y,d.z);
        const size = Math.max(source.image.majorPhysicalDiameterParsec,source.image.minorPhysicalDiameterParsec);
        const coverage = angle => size*w/(2*distance*Math.tan(angle*Math.PI/360)*Math.min(w,h));
        const first = fit.camera.horizontalFieldOfViewDegrees;
        assert.equal(fit.atLimit,false,source.id+' must leave zoom headroom');
        if (first < 120) assert.ok(Math.abs(coverage(first)-.58)<1e-6,source.id);
        let last = fit;
        for (let i=0;i<50 && !last.atLimit;i++) {
          const next = frameAtlasTarget(source,eye,last.camera,up,false,-18,w/h,true);
          assert.ok(next.camera.horizontalFieldOfViewDegrees < last.camera.horizontalFieldOfViewDegrees,source.id);
          last = next;
        }
        assert.equal(last.camera.horizontalFieldOfViewDegrees,minFieldDegrees);
      }
    }
  }
});

test('atlas handles daylight, occulted directions, other galaxies and coincident targets', () => {
  const target = deepSkyTargets[0];
  const daylight = frameAtlasTarget(target,origin,wide,up,true,40,1);
  assert.ok(daylight.switchToSpace);
  assert.equal(frameAtlasTarget(target,target.positionParsec,wide,up,false,-18,1),null);
  const below = {...target,positionParsec:{x:0,y:0,z:-500}};
  assert.ok(frameAtlasTarget(below,origin,wide,up,true,-18,1).switchToSpace);
  const galaxy=deepSkyTargets.find(t=>t.galaxy && !t.image);
  const fit=frameAtlasTarget(galaxy,origin,wide,up,false,-18,1);
  assert.ok(fit.camera.horizontalFieldOfViewDegrees > .03);
});

test('every lens resolves with its precise relative offset and shares the viewing geometry and time separately', () => {
  for (const object of compactObjects) for(const tilt of [1,8,84,89]) {
    const {camera,position,offset}=compactCamera(object,tilt,.46);
    const unit=SCHWARZSCHILD_PARSEC_PER_SOLAR_MASS*object.massSolar/2;
    assert.ok(Math.abs(Math.hypot(offset.x,offset.y,offset.z)/unit-lensDistanceGM)<1e-8);
    assert.equal(nearestResolvedCompact(compactObjects,position,camera,390,844)?.id,object.id);
    const look={id:object.id,tilt,spin:-.88,style:'lens',accretion:-3.5,sky:1.3,grid:true,exposure:-17.1,camera,year:-4500};
    const url=new URL(lensLink('https://example.org/observe?view=2,-4,82&year=80',look));
    assert.equal(url.searchParams.get('year'),'80');
    assert.deepEqual(readLensLink(url.searchParams,object),look);
  }
  const fallback=readLensLink(new URLSearchParams('look=0,0,0&spin=1&style=bogus&tilt=-40'),compactObjects[0]);
  assert.equal(fallback.camera,undefined);
  assert.equal(fallback.spin,compactObjects[0].spin);
  assert.equal(fallback.style,'art');
});

test('a lens cell follows proper motion, keeps the brightest signal and excludes foreground light',()=>{
  const data=new Float32Array(4*STAR_STRIDE);
  const star=(i,x,mag,colour)=>writeStarVertex(data,i,i,{x,y:0,z:0},origin,undefined,mag,colour);
  star(0,10,6,[.1,.5,1]);
  star(1,10,3,[1,.1,.1]);
  star(2,1,-10,[.1,1,.1]);
  star(3,-10,14,[.1,.1,1]);
  const field={sources:[data],origin,epoch:0};
  const index=(LENS_COLS*LENS_ROWS/2+LENS_COLS/2)*4;
  const dest=packLensStars(field,origin,0,2,'camera',0,true);
  assert.ok((dest[index+3]&255)>0);
  assert.ok((dest[index+2]>>8)>(dest[index+2]&255));
  assert.equal(dest[index-LENS_COLS*2+3],0);
  data[4]=15;
  data[STAR_STRIDE+4]=30;
  assert.equal(packLensStars(field,origin,50000,2,'camera',0,true,dest)[index+3],0);
});

test('an off-screen Sgr A* never replaces the Helix photograph after returning to the central 0.1 pc', () => {
  const observer={x:.1,y:0,z:0};
  const helix=deepSkyTargets.find(target=>target.id==='helix');
  const {camera}=frameAtlasTarget(helix,observer,wide,up,false,0,1112/826);
  // When the camera faces the hole the shadow is large enough to resolve.
  const aligned={...camera,azimuthDegrees:180,elevationDegrees:0};
  assert.equal(nearestResolvedCompact(compactObjects,observer,aligned,1112,826)?.id,'sgr-a-star');
  // The outer disc crosses the screen edge even before the shadow enters it.
  assert.ok(nearestResolvedCompact(compactObjects,observer,{...aligned,azimuthDegrees:180.03},1112,826));
  for (const factor of [1,.62,.4,.1]) {
    const zoom={...camera,horizontalFieldOfViewDegrees:camera.horizontalFieldOfViewDegrees*factor};
    assert.equal(nearestResolvedCompact(compactObjects,observer,zoom,1112,826),undefined);
  }
});
