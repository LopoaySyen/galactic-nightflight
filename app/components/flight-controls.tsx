"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  advanceFlight, distanceLabel, flightStart, FLIGHT_KEYS, FLIGHT_RATES, followRoute, nearestDestination,
  planRoute, relativeTo, sightDirection, strafeAround, trackCamera, type Destination, type FlightKey, type FlightPoint, type FlightRoute, type RouteKind,
} from '@/lib/rendering/space-flight';
import { vectorLength } from '@/lib/physics/vector';
import type { ViewCamera } from '@/lib/rendering/contracts';
import { useObservationLanguage } from './observation-language';
import { FlightIcon } from './flight-icon';

interface FlightInputs {
  point:FlightPoint;
  camera:ViewCamera;
  targets:Destination[];
  selected?:string|null;
  disabled:boolean;
  onBegin:()=>void;
  onMove:(point:FlightPoint,camera?:ViewCamera)=>void;
}

export function useSpaceFlight({point,camera,targets,selected,disabled,onBegin,onMove}:FlightInputs){
  const [active,setActive]=useState(false);
  const [targetId,setTargetId]=useState<string|null>(null);
  const [tracking,setTracking]=useState(false);
  const [routeKind,setRouteKind]=useState<RouteKind|null>(null);
  const [rateIndex,setRateIndex]=useState(2);
  const [pressed,setPressed]=useState<string[]>([]);
  const [blocked,setBlocked]=useState(false);
  const [speed,setSpeed]=useState(0);
  const current=useRef(point);
  const route=useRef<FlightRoute|null>(null);
  const held=useRef(new Map<string,FlightKey>());
  const rate=FLIGHT_RATES[rateIndex];
  const moving=routeKind!==null || pressed.length>0;

  const stop=useCallback(()=>{
    held.current.clear();
    setPressed(keys=>keys.length?[]:keys);
    route.current=null;
    setRouteKind(null);
  },[]);
  const end=useCallback(()=>{
    stop();
    setActive(false);setBlocked(false);setTargetId(null);setTracking(false);
  },[stop]);
  const interrupt=useCallback(()=>{
    if(route.current)stop();
  },[stop]);
  const steer=useCallback(()=>{interrupt();setTracking(false);},[interrupt]);
  const begin=(id=selected)=>{
    if(active)return;
    current.current=flightStart(point,camera,targets);
    onBegin();setActive(true);
    setTargetId(id??null);
    setBlocked(current.current!==point);
    if(current.current!==point)onMove(current.current);
  };
  const fly=(id:string,kind:RouteKind)=>{
    const target=targets.find(t=>t.id===id);
    if(!target)return;
    stop();begin(id);setTargetId(id);setBlocked(false);setTracking(false);
    route.current=planRoute(current.current,camera,target,kind,window.innerWidth/window.innerHeight);
    setRouteKind(route.current.kind);
  };
  const move=(seconds:number)=>{
    const keys=new Set(held.current.values());
    const direction=sightDirection(camera,keys);
    if(!direction){setSpeed(0);return;}
    const lock=tracking?targets.find(t=>t.id===targetId):undefined;
    const arc=lock&&keys.has('w')===keys.has('s') ? strafeAround(current.current,direction,lock,rate,seconds):undefined;
    const frame=arc??advanceFlight(current.current,direction,targets,rate,seconds);
    current.current=frame.point;
    const delta=lock&&relativeTo(frame.point,lock);
    onMove(frame.point,delta&&vectorLength(delta)>0?trackCamera(delta,camera):undefined);
    setBlocked(frame.blocked);setSpeed(frame.speed);
  };
  const down=(source:string,key:FlightKey)=>{
    if(held.current.has(source))return;
    interrupt();begin();
    held.current.set(source,key);setPressed([...held.current.values()]);
    // A quick tap between two display frames must still move the observer.
    if(held.current.size===1)move(1/35);
  };
  const up=useCallback((source:string)=>{
    if(held.current.delete(source))setPressed([...held.current.values()]);
  },[]);
  const adjust=(step:number)=>setRateIndex(index=>Math.max(0,Math.min(FLIGHT_RATES.length-1,index+step)));
  const tick=useEffectEvent((seconds:number)=>{
    if(disabled||document.hidden){stop();return;}
    const path=route.current;
    if(!path){move(seconds);return;}
    const elapsed=Math.min(.24,seconds*rate);
    const frame=followRoute(path,elapsed);
    if(seconds>0)setSpeed(frame.speed*elapsed/seconds);
    current.current=frame.point;
    route.current=frame.route;
    onMove(frame.point,frame.camera);
    if(!frame.route)setRouteKind(null);
  });
  useEffect(()=>{
    if(!moving)return;
    let last=performance.now(),frame=0;
    const step=(now:number)=>{
      tick(Math.max(0,Math.min(.1,(now-last)/1000)));last=now;
      frame=requestAnimationFrame(step);
    };
    frame=requestAnimationFrame(step);
    return ()=>cancelAnimationFrame(frame);
  },[moving]);

  const handleKey=useEffectEvent((e:KeyboardEvent)=>{
    if(e.defaultPrevented||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||disabled||
      (e.target as HTMLElement)?.closest('input,select,textarea,[contenteditable=true],[role=dialog],.music-panel'))return;
    const key=e.key.toLowerCase();
    if(FLIGHT_KEYS.some(k=>k===key)){
      e.preventDefault();
      if(!e.repeat)down(key,key as FlightKey);
    }else if(key==='f'&&!e.repeat){
      e.preventDefault();if(active)end();else begin();
    }else if(active && (key==='['||key===']')){
      e.preventDefault();if(!e.repeat)adjust(key==='['?-1:1);
    }else if(active && (key==='escape'||key===' ')){
      if(key===' ' && !moving && (e.target as HTMLElement)?.closest('button'))return;
      e.preventDefault();
      if(!e.repeat){if(moving||key===' ')stop();else end();}
    }
  });
  useEffect(()=>{
    const keydown=(e:KeyboardEvent)=>handleKey(e);
    const keyup=(e:KeyboardEvent)=>up(e.key.toLowerCase());
    const hidden=()=>{if(document.hidden)stop();};
    const release=(e:PointerEvent)=>up('pointer'+e.pointerId);
    window.addEventListener('keydown',keydown);
    window.addEventListener('keyup',keyup);
    window.addEventListener('blur',stop);
    window.addEventListener('pointerup',release,true);
    window.addEventListener('pointercancel',release,true);
    document.addEventListener('visibilitychange',hidden);
    return ()=>{
      window.removeEventListener('keydown',keydown);
      window.removeEventListener('keyup',keyup);
      window.removeEventListener('blur',stop);
      window.removeEventListener('pointerup',release,true);
      window.removeEventListener('pointercancel',release,true);
      document.removeEventListener('visibilitychange',hidden);
    };
  },[stop,up]);

  const nearest=nearestDestination(point,targets);
  const nearby=nearest.target && nearest.distance>0 && nearest.distance<Math.max(2,nearest.target.stop*6)
    ? nearest.target : undefined;
  const named=targets.find(t=>t.id===targetId);
  const closeEncounter=nearby && nearest.distance<nearby.stop*6;
  const target=routeKind||tracking ? named : closeEncounter ? nearby : named??nearby;
  const distance=target?vectorLength(relativeTo(point,target)):0;
  const centre=()=>{
    if(!target||!distance)return;
    stop();setTracking(!tracking);
    if(!tracking){
      setTargetId(target.id);
      onMove(point,trackCamera(relativeTo(point,target),camera));
    }
  };
  const pace=moving?speed:0;
  return {active,moving,routeKind,target,distance,rate,rateIndex,pace,blocked,pressed,
    begin,end,stop,interrupt,steer,tracking,down,up,adjust,fly,centre};
}

type Pilot=ReturnType<typeof useSpaceFlight>;

export function modelLabel(body:Destination,en:boolean){
  if(body.kind==='compact')return en?'Kerr model':'克尔模拟';
  if(body.kind==='star')return en?'Surface model':'光球示意';
  return en?'3D illustration':'三维示意';
}

export function FlyTo({id,fly}:{id:string;fly:Pilot['fly']}) {
  const en=useObservationLanguage().language==='en';
  return <div className="fly-to">
    <button type="button" onClick={()=>fly(id,'approach')}><FlightIcon name="flight" size={16}/>{en?'Fly closer':'飞近天体'}</button>
    <button type="button" onClick={()=>fly(id,'pass')}><FlightIcon name="pass" size={18}/>{en?'Fly past':'掠过天体'}</button>
  </div>;
}

export function FlightControls({pilot:p,onReturn,canReturn}:{pilot:Pilot;onReturn:()=>void;canReturn:boolean}) {
  const {language,t}=useObservationLanguage(),en=language==='en';
  const [folded,setFolded]=useState(false);
  const foldLabel=folded?(en?'Show movement controls':'展开方向键'):(en?'Hide movement controls':'收起方向键');
  const {target,distance}=p;
  const label=target ? (en?t(target.nameEn):target.name) : (en?'Free flight':'自由飞行');
  const close=target && distance<target.stop*6;
  const model=close ? modelLabel(target,en) : '';
  const touch=en?{w:'Fwd',s:'Back',a:'Left',d:'Right',q:'Down',e:'Up'}:
    {w:'前进',s:'后退',a:'左移',d:'右移',q:'下降',e:'上升'};
  const flightMode=p.routeKind==='pass'?(en?'Flyby':'飞掠'):p.routeKind==='approach'?(en?'Approach':'接近'):p.tracking?(en?'Locked':'跟随'):
    p.moving?(en?'Manual':'手动'):(en?'Holding':'悬停');
  const control=(key:FlightKey,text:string,icon:'up'|'down'|'left'|'right'|'flight'|'retreat')=>
    <button type="button" className={'thrust thrust-'+key} aria-label={text} title={text+' · '+key.toUpperCase()}
      aria-keyshortcuts={key} aria-pressed={p.pressed.includes(key)}
      onPointerDown={e=>{
        if(e.button!==0)return;
        e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);p.down('pointer'+e.pointerId,key);
      }} onLostPointerCapture={e=>p.up('pointer'+e.pointerId)}
      onClick={e=>{if(!e.detail){p.down('tap',key);p.up('tap');}}}
      onContextMenu={e=>e.preventDefault()}>
      <FlightIcon name={icon} size={17}/><kbd>{key.toUpperCase()}</kbd><span>{touch[key]}</span>
    </button>;
  return <section className="flight-deck" aria-label={en?'Flight controls':'飞行控制'}>
    <div className="flight-course">
      <span className="course-light" data-running={p.moving}/><span className="flight-mode">{flightMode}</span>
      <strong title={label}>{label}</strong>
      {target && <output className="flight-distance" title={distanceLabel(distance)}>{target.kind==='compact'&&distance/target.unit<10000
        ? <>{Number((distance/target.unit).toPrecision(4))} r<sub>g</sub> · {distanceLabel(distance)}</>
        : distanceLabel(distance)}</output>}
      {target && !p.routeKind && <>
        <button type="button" className="flight-lock" onClick={p.centre} disabled={!distance} aria-pressed={p.tracking}
          title={en?'Keep target centred and strafe to orbit':'锁定目标，左右平移可绕行'} aria-label={en?'Track target':'锁定目标'}><FlightIcon name="target" size={16}/>{p.tracking?(en?'Unlock':'解锁'):(en?'Lock':'锁定')}</button>
        {distance>target.stop*1.03&&<button type="button" onClick={()=>p.fly(target.id,'approach')}>{en?'Approach':'飞近'}</button>}
        <button type="button" onClick={()=>p.fly(target.id,'pass')} disabled={distance<=target.floor*1.001}>{en?'Fly past':'飞掠'}</button>
      </>}
      {p.routeKind && <button type="button" className="flight-brake" onClick={p.stop}><FlightIcon name="pause" size={14}/>{en?'Stop':'停下'}</button>}
      <button className="flight-fold" type="button" aria-label={foldLabel} title={foldLabel}
        aria-controls="flight-movement" aria-expanded={!folded} onClick={()=>{
          if(p.pressed.length)p.stop();
          setFolded(value=>!value);
        }}><FlightIcon name={folded?'up':'down'} size={16}/></button>
    </div>
    <div id="flight-movement" className="flight-bar" hidden={folded}>
      <div className="thrust-grid">
        {control('q',en?'Descend':'下降','down')}
        {control('w',en?'Forward along sight':'沿准星前进','flight')}
        {control('e',en?'Ascend':'上升','up')}
        {control('a',en?'Strafe left':'向左平移','left')}
        {control('s',en?'Back along sight':'沿准星后退','retreat')}
        {control('d',en?'Strafe right':'向右平移','right')}
      </div>
      <div className="flight-drive">
        <div>
          <button type="button" disabled={p.rateIndex===0} aria-label={en?'Slower':'降低飞行速度'} onClick={()=>p.adjust(-1)}><FlightIcon name="minus" size={15}/></button>
          <span>{p.rate}×</span>
          <button type="button" disabled={p.rateIndex===FLIGHT_RATES.length-1} aria-label={en?'Faster':'提高飞行速度'} onClick={()=>p.adjust(1)}><FlightIcon name="plus" size={15}/></button>
        </div>
        <output className="flight-pace">{p.blocked?(en?'Limit reached':'已到边界'):p.moving?distanceLabel(p.pace)+'/s':<>
          {model && <span className="flight-model">{model}</span>}
          <span>{en?'Auto speed':'自动调速'}</span>
        </>}</output>
      </div>
      <div className="flight-exit">
        {canReturn && <button type="button" aria-label={en?'Return to departure':'返回出发点'} title={en?'Return to departure':'返回出发点'} onClick={onReturn}><FlightIcon name="reset" size={17}/><span>{en?'Return':'返回'}</span></button>}
        <button type="button" aria-label={en?'Stay here':'停在此处'} title={en?'Stay here':'停在此处'} onClick={p.end}><FlightIcon name="close" size={16}/><span>{en?'Stay':'停留'}</span></button>
      </div>
    </div>
  </section>;
}
