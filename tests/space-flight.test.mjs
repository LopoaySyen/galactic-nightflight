import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parseObservedBrightStarCatalog } from '../lib/rendering/observed-star-catalog.ts';
import { includeNearbyStars } from '../lib/rendering/nearby-star-catalog.ts';
import { addVector, crossProduct, dotProduct, normalizeVector, scaleVector, subtractVector, vectorLength } from '../lib/physics/vector.ts';
import { compactObjects, compactObjectAtTime } from '../lib/rendering/compact-object-catalog.ts';
import { compactCamera } from '../lib/rendering/compact-camera.ts';
import { nearestResolvedCompact } from '../lib/rendering/compact-object-gpu.ts';
import { discFrame, discCamera, fromDisc, toDisc } from '../lib/rendering/disc-frame.ts';
import { createCameraBasis } from '../lib/rendering/projection.ts';
import { observationLink, readObservationLink } from '../lib/rendering/observation-link.ts';
import { advanceFlight, aimCamera, flightDestinations, flightStart, followRoute, FLIGHT_LIMIT_PC,
  planRoute, relativeTo, sightDirection, SOLAR_RADIUS_PC, strafeAround, trackCamera, panSpaceCamera } from '../lib/rendering/space-flight.ts';
import { stellarDisc, stellarHit, resolvedStar } from '../lib/rendering/stellar-neighbourhood.ts';
import { deepSkyImageSources, projectDeepSkyImageSources } from '../lib/rendering/deep-sky-image-catalog.ts';
import { buildVolume, inVolumeFrame, volumeFrame, volumeWeight, VOLUME_STRIDE } from '../lib/rendering/deep-sky-volume.ts';
import { createSkyPointerController } from '../lib/rendering/sky-pointer.ts';

const eye={x:-3244,y:530,z:100},home={x:-8277,y:0,z:0};
const camera={azimuthDegrees:65,elevationDegrees:-38,horizontalFieldOfViewDegrees:88};
const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
const same=(a,b,tol=1e-9)=>near(vectorLength(subtractVector(a,b)),0,tol);
const catalogue=parseObservedBrightStarCatalog(readFileSync(new URL('../public/data/yale-bright-stars.csv',import.meta.url),'utf8'));
const stars=new Map(includeNearbyStars(catalogue).map(s=>[s.id,s]));
const list=flightDestinations(compactObjects,0,stars);
const forward=createCameraBasis(camera).forward;

test('motion follows all three camera axes without flattening, diagonal boosts or zoom dependence',()=>{
  const {right,up}=createCameraBasis(camera);
  for(const [key,axis] of [['w',forward],['d',right],['e',up],['s',scaleVector(forward,-1)],['a',scaleVector(right,-1)],['q',scaleVector(up,-1)]]){
    const direction=sightDirection({...camera,horizontalFieldOfViewDegrees:.02},new Set([key]));
    same(direction,axis);
    const end=advanceFlight({position:eye},direction,list,1,.04);
    same(normalizeVector(subtractVector(end.point.position,eye)),axis);
  }
  assert.equal(sightDirection(camera,new Set(['s','w'])),null);
  near(vectorLength(sightDirection(camera,new Set(['d','w','q']))),1);
  same(createCameraBasis(aimCamera(scaleVector(forward,-7),13)).forward,forward);
});

test('a thrust touch can be held while a second finger pans and releases independently',()=>{
  const pointer=createSkyPointerController();
  const event={isPrimary:false,pointerType:'touch',pointerId:22,buttons:1,button:0,clientX:150,clientY:70};
  assert.equal(pointer.begin(event),false);
  assert.equal(pointer.begin(event,true),true);
  assert.equal(pointer.move({...event,clientX:176}).deltaX,26);
  pointer.end({...event,pointerId:21});
  assert.equal(pointer.activePointerId,22);
  assert.equal(pointer.end(event).dragged,true);
});

test('locked lateral flight circles a target without radial drift or a camera flip at either pole',()=>{
  for(const target of list.filter(t=>t.kind==='compact')){
    const offset={x:-target.stop,y:0,z:0};
    let point={position:addVector(target.centre,offset),local:{id:target.id,offset}};
    let previous=aimCamera(offset,37),past=false;
    for(let step=0;step<160;step++){
      const {up}=createCameraBasis(previous);
      point=strafeAround(point,up,target,1,.05).point;
      const next=relativeTo(point,target),camera=trackCamera(next,previous);
      if(next.x>0)past=true;
      near(vectorLength(next)/target.unit,260,1e-8);
      assert.ok(dotProduct(up,createCameraBasis(camera).up)>.998);
      previous=camera;
    }
    assert.ok(past);
    const view=readObservationLink(new URLSearchParams('pos=-8277,0,0&view=0,0,65&atmosphere=space'));
    const panned=panSpaceCamera(previous,12,-6);
    const link=new URL(observationLink('https://example.org/observe','zh',{...view,...point,camera:panned}));
    assert.deepEqual(readObservationLink(link.searchParams).camera,panned);
    near(dotProduct(createCameraBasis(panned).up,createCameraBasis(panned).forward),0);
  }
});

test('accelerated travel stops at the inner simulation limit, allows retreat and cannot cross the outer boundary',()=>{
  for(const t of list.filter(t=>t.floor>0)){
    const offset={x:-t.stop,y:0,z:0},point={position:addVector(t.centre,offset),local:{id:t.id,offset}};
    const atLimit=advanceFlight(point,{x:1,y:0,z:0},list,10,.5);
    assert.ok(atLimit.blocked,t.id);
    near(vectorLength(relativeTo(atLimit.point,t))/t.unit,t.floor/t.unit,t.kind==='star'?.0004:1e-8);
    const away=advanceFlight(atLimit.point,{x:-1,y:0,z:0},list,1,.04);
    assert.ok(!away.blocked && vectorLength(relativeTo(away.point,t))>t.floor);
  }
  const edge=advanceFlight({position:{x:FLIGHT_LIMIT_PC-1,y:0,z:0}},{x:1,y:0,z:0},list,1,.01);
  assert.ok(edge.blocked);
  near(vectorLength(edge.point.position),FLIGHT_LIMIT_PC);
});

test('a flight from a black hole map pin begins at the exterior limit with a usable sightline',()=>{
  for(const target of list.filter(t=>t.kind==='compact')){
    const start=flightStart({position:target.centre},camera,list);
    const delta=relativeTo(start,target);
    near(vectorLength(delta)/target.floor,1);
    near(dotProduct(normalizeVector(delta),forward),-1);
    const back=advanceFlight(start,scaleVector(forward,-1),list,1,.04);
    assert.ok(!back.blocked && vectorLength(relativeTo(back.point,target))>target.floor);
  }
});

test('a magnified atlas view grows continuously on approach and retains screen roll',()=>{
  const target=list.find(t=>t.id==='m42');
  const view=aimCamera(subtractVector(home,target.centre),2);
  view.upDirection=createCameraBasis(view).right;
  for(const kind of ['approach','pass']){
    let route=planRoute({position:home},view,target,kind,1.6),last=0;
    const initial=followRoute(route,0);
    same(createCameraBasis(initial.camera).up,view.upDirection);
    for(let i=0;i<2000&&route && (kind==='approach'||route.current<=0);i++){
      const {point,camera:next}=followRoute(route,0);
      const size=target.unit/vectorLength(relativeTo(point,target))/Math.tan(next.horizontalFieldOfViewDegrees*Math.PI/360);
      assert.ok(size>=last-1e-10);
      last=size;
      route=followRoute(route,.035).route;
    }
    assert.ok(last>.3);
  }
});

test('approach and flyby follow physical coordinates, with an actual near and far side for every routed object',()=>{
  assert.equal(list.length,15);
  assert.equal(list.find(t=>t.id==='molten-ring'),undefined);
  for(const target of list){
    const position=target.id==='sun'?eye:home;
    for(const kind of ['approach','pass']){
      let route=planRoute({position},camera,target,kind,1.6);
      const reference=route;
      let min=Infinity,initial=0,final=0,steps=0,started=false;
      let frame=followRoute(route,0);
      same(frame.point.position,position,1e-7);
      while(route&&steps++<3000){
        frame=followRoute(route,.06);
        route=frame.route;
        const offset=relativeTo(frame.point,target);
        const d=vectorLength(offset);
        if(!started){started=true;initial=d;}
        min=Math.min(min,d);final=d;
        assert.ok(d>=target.floor-1e-12&&Number.isFinite(frame.speed),target.id);
        near(dotProduct(normalizeVector(offset),createCameraBasis(frame.camera).forward),-1,1e-7);
        if(target.kind==='compact'&&d<.1){
          const resolved=nearestResolvedCompact(compactObjects,frame.point.position,frame.camera,1440,900,frame.point.local);
          if(d<target.stop*5)assert.equal(resolved?.id,target.id);
        }
      }
      assert.ok(!route,`route stalled: ${target.id}`);
      // The rounded global coordinate near Proxima has a spacing of about
      // 1.8e-12 pc. Check the endpoint in parsecs rather than fractions of it.
      const rounding=4*Number.EPSILON*Math.max(vectorLength(target.centre),target.stop);
      if(kind==='approach')near(final,target.stop,rounding);
      else{
        assert.ok(min<initial&&min<final);
        near(min/reference.scale,1,.001);
        near(final,20*target.stop,rounding+80*Number.EPSILON*target.stop);
      }
    }
  }
});

test('approaching Carina cannot stretch the off-screen Andromeda photo across the view',()=>{
  const target=list.find(t=>t.id==='carina');
  const point={position:{x:-3244,y:0,z:0}};
  const bearing=aimCamera(relativeTo(point,target),1);
  const route=planRoute(point,bearing,target,'approach',1060/725);
  const frame=followRoute({...route,current:route.end},0);
  for(const enlarged of [true,false]){
    const images=projectDeepSkyImageSources(deepSkyImageSources,frame.point.position,frame.camera,1060,725,enlarged);
    assert.deepEqual(images.map(o=>o.id),['carina-image']);
  }
  // A legitimate partial image still crosses the edge when its centre is just outside.
  const m31=deepSkyImageSources.find(o=>o.id==='m31-image');
  const side={azimuthDegrees:121.174,elevationDegrees:-42,horizontalFieldOfViewDegrees:40};
  const [image]=projectDeepSkyImageSources([m31],home,side,900,900);
  assert.ok(image.canvasY<0);
});

test('a low altitude flyby never asks acosh for an impossible impact parameter',()=>{
  const target=list[0],start={position:{x:target.floor*1.02,y:0,z:0}};
  const frame=followRoute(planRoute(start,camera,target,'pass',.5),.08);
  assert.ok(vectorLength(relativeTo(frame.point,target))>=target.floor);
  assert.ok(Number.isFinite(frame.camera.azimuthDegrees));
});

test('world and close-up poses agree, including Y, for each moving lens and existing disc-relative links',()=>{
  for(const base of compactObjects){
    const object=compactObjectAtTime(base,28000);
    const frame=discFrame(object);
    same(crossProduct(frame.x,frame.y),frame.z);
    same(fromDisc(frame,toDisc(frame,eye)),eye);
    same(createCameraBasis(discCamera(object,discCamera(object,camera,true),false)).forward,forward);
    for(const tilt of [3,51,84]){
      const view=compactCamera(object,tilt,.49);
      same(view.position,addVector(object.positionParsec,view.offset),1e-15);
      same(createCameraBasis(view.camera).forward,scaleVector(normalizeVector(view.offset),-1));
    }
  }
});

test('ordinary links preserve sub-parsec location after motion and do not trigger close-up mode',()=>{
  const year=3100;
  const live=compactObjects.map(o=>compactObjectAtTime(o,year));
  for(const object of live){
    const view=compactCamera(object,17,1.25);
    const local={id:object.id,offset:view.offset};
    const frame=advanceFlight({position:view.position,local},forward,flightDestinations(live,year),.0625,.001);
    const saved=readObservationLink(new URLSearchParams('pos=-8277,0,0&view=0,0,70'));
    const link=new URL(observationLink('https://example.org/observe?lens=old','zh',
      {...saved,...frame.point,camera,year,atmosphere:'space'}));
    assert.ok(!link.searchParams.has('lens'));
    const parsed=readObservationLink(link.searchParams);
    assert.deepEqual(parsed.local,frame.point.local);
    assert.deepEqual(parsed.camera,camera);
    assert.deepEqual(parsed.position,frame.point.position);
    assert.equal(nearestResolvedCompact(live,parsed.position,view.camera,1280,800,parsed.local)?.id,object.id);
    link.searchParams.set('pos','-8277,0,0');
    assert.equal(readObservationLink(link.searchParams).local,undefined);
  }
});

test('the disc may still cross the viewport after its centre leaves, but never covers a view facing away',()=>{
  const target=list[0],position={x:-target.floor,y:0,z:0};
  const side={azimuthDegrees:95,elevationDegrees:0,horizontalFieldOfViewDegrees:100};
  assert.equal(nearestResolvedCompact(compactObjects,position,side,1280,800)?.id,target.id);
  assert.equal(nearestResolvedCompact(compactObjects,position,{...side,azimuthDegrees:180},1280,800),undefined);
});

test('the Sun is resolved and selectable at its angular radius, without a fabricated direction at the origin',()=>{
  const facing={azimuthDegrees:0,elevationDegrees:0,horizontalFieldOfViewDegrees:90};
  assert.equal(stellarDisc(null,facing,1400,900),undefined);
  const disc=stellarDisc({x:SOLAR_RADIUS_PC*8,y:0,z:0},facing,1400,900);
  near(disc.sine,1/8);
  assert.equal(stellarHit(disc,facing,.56,.5,1.6),true);
  assert.equal(stellarHit(disc,facing,.58,.5,1.6),false);
  assert.equal(stellarDisc({x:-SOLAR_RADIUS_PC*8,y:0,z:0},facing,1400,900),undefined);
});

test('a telescope can distinguish the edge of a star smaller than one float angular step',()=>{
  const tiny={axis:forward,sine:2e-9};
  const instrument={...camera,horizontalFieldOfViewDegrees:.000001};
  assert.ok(stellarHit(tiny,instrument,.6,.5,1));
  assert.ok(!stellarHit(tiny,instrument,.65,.5,1));
});

test('named stellar surfaces follow the actual catalogue at multiple epochs without a selection',()=>{
  const facing={azimuthDegrees:0,elevationDegrees:0,horizontalFieldOfViewDegrees:48};
  for(const year of [-8300,0,5100]){
    const targets=flightDestinations(compactObjects,year,stars);
    for(const star of targets.filter(t=>t.kind==='star')){
      const position=addVector(star.centre,{x:-star.stop,y:0,z:0});
      const resolved=resolvedStar(targets,position,facing,1080,710);
      assert.equal(resolved?.id,star.id);
      near(resolved.sine,1/8,.00001);
      assert.ok(stellarHit(resolved,facing,.5,.5,1080/710));
      assert.equal(resolvedStar(targets,addVector(star.centre,{x:-1,y:0,z:0}),facing,1080,710),undefined);
    }
  }
});

test('nearby photographs resolve into fixed three-dimensional parcels, preserving image orientation and empty regions',()=>{
  const pixels={width:14,height:11,data:new Uint8ClampedArray(14*11*4).fill(175)};
  for(let i=0;i<pixels.width*pixels.height;i+=9)pixels.data[4*i]=255;
  for(const source of deepSkyImageSources){
    const centre=source.positionParsec;
    assert.equal(volumeWeight(source,home),0);
    if(source.redshift){assert.equal(volumeWeight(source,centre),0);continue;}
    const frame=volumeFrame(source);
    near(dotProduct(frame.forward,frame.up),0,1e-6);
    near(inVolumeFrame(frame,frame.right)[0],1,1e-6);
    near(volumeWeight(source,centre),1);
    near(volumeWeight(source,addVector(centre,scaleVector(frame.up,6.5*frame.radius))),.5,1e-7);
    const {vertices}=buildVolume(source,pixels);
    assert.deepEqual(vertices,buildVolume(source,pixels).vertices);
    assert.equal(buildVolume(source,{...pixels,data:new Uint8ClampedArray(pixels.data.length)}).vertices.length,0);
    const spike={width:17,height:17,data:new Uint8ClampedArray(17*17*4)};
    spike.data.fill(255,4*144,4*145);
    assert.ok(buildVolume(source,spike).diffuse[4*144]===0,'a point source must not form a streak in the gas');
    const z=[];
    for(let j=0;j<vertices.length;j+=VOLUME_STRIDE)z.push(vertices[j+2]);
    assert.ok(Math.max(...z)-Math.min(...z)>.05);
  }
});
