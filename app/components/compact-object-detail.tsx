import { ObjectHeading } from './sky-collection';
import { FlightIcon } from './flight-icon';
import { CopyViewButton, InstrumentRange } from './observation-instruments';
import type { CompactObject } from '@/lib/rendering/compact-object-catalog';
import { sideTilt, overheadTilt, type LensStyle } from '@/lib/rendering/compact-camera';
import type { Vector3 } from '@/lib/physics/vector';
import {distanceLabel} from '@/lib/rendering/space-flight';
import {useMemo,useEffect} from 'react';
import {kerrDiscProfile,gravitationalSeconds} from '@/lib/physics/kerr';
import { useObservationLanguage } from './observation-language';

interface CompactObjectDetailProps {
  flight:React.ReactNode;
  object:CompactObject; observer:Vector3; offset?:Vector3;
  onClose:()=>void; onCentre:()=>void; onVisit:(tilt:number,fit?:boolean)=>void;
  onExit:()=>void; onZoom:()=>void; onPreview:(value:boolean)=>void;
  tilt?:number; link:()=>string; software:boolean; grid:boolean; onGrid:()=>void;
  accretionLog:number; onAccretionChange:(value:number)=>void;
  style:LensStyle; onStyleChange:(style:LensStyle)=>void;
  skyExposure:number; onSkyExposureChange:(value:number)=>void;
  exposure:number; onExposureChange:(value:number)=>void; onAuto:()=>void;
  onSpinChange:(value:number)=>void; flowing:boolean; onFlowChange:(value:boolean)=>void;
  flowSpeed:number; onFlowSpeedChange:(value:number)=>void;
}
export function CompactObjectDetail({object,observer,offset,onClose,onCentre,onVisit,onExit,onZoom,onPreview,flight,
  tilt,link,software,grid,onGrid,accretionLog,onAccretionChange,style,onStyleChange,skyExposure,onSkyExposureChange,
  exposure,onExposureChange,onAuto,onSpinChange,flowing,onFlowChange,flowSpeed,onFlowSpeedChange}:CompactObjectDetailProps) {
  const {language}=useObservationLanguage(), en=language==='en';
  const active=tilt!==undefined;
  // Unmounting a captured slider can prevent lostpointercapture from firing.
  useEffect(()=>()=>onPreview(false),[onPreview]);
  const physical=style==='total'||style==='visible';
  const slider=(title:string,min:number,max:number,step:number,value:number,label:string,change:(v:number)=>void,trace=false)=>
    <label className="lens-slider">
      <span>{title}<output>{label}</output></span>
      <InstrumentRange min={min} max={max} step={step} value={value} aria-label={title}
        onPointerDown={trace?e=>{e.currentTarget.setPointerCapture(e.pointerId);onPreview(true);}:undefined}
        onLostPointerCapture={trace?()=>onPreview(false):undefined}
        onChange={e=>change(Number(e.target.value))}/>
    </label>;
  const distance=offset?Math.hypot(offset.x,offset.y,offset.z):
    Math.hypot(object.positionParsec.x-observer.x,object.positionParsec.y-observer.y,object.positionParsec.z-observer.z);
  const profile=useMemo(()=>kerrDiscProfile(object.massSolar,object.spin,10**accretionLog),[object.massSolar,object.spin,accretionLog]);
  const period=2*Math.PI*(10**1.5+object.spin)*gravitationalSeconds(object.massSolar);
  const periodLabel=period<60?`${period.toPrecision(3)} ${en?'s':'秒'}`:period<86400?`${(period/3600).toPrecision(3)} ${en?'h':'小时'}`:`${(period/86400).toPrecision(3)} ${en?'days':'天'}`;
  return <aside id="lens-panel" className={'star-detail compact-object-detail'+(active?' in-orbit':'')} aria-label={en?'Black hole details':'黑洞资料'}>
    <div className="lens-scroll">
      <ObjectHeading controls={active} key={object.id} id={object.id} onClose={onClose} closeLabel={en?'Close black hole details':'关闭黑洞资料'}>
        <span>{active?(en?'KERR · CLOSE-UP':'克尔黑洞 · 近景模拟'):(en?'BLACK HOLE':'黑洞 · 目录天体')}</span>
        <h2>{en?object.nameEn:object.name}</h2>
      </ObjectHeading>
      <div className="black-hole-views lens-presets">
        <button type="button" onClick={()=>onVisit(sideTilt,true)} aria-pressed={active?tilt===sideTilt:undefined}>
          <FlightIcon name="level"/>{active?(en?'Side':'侧看'):(en?'Close-up':'进入引力近景')}</button>
        <button type="button" onClick={()=>onVisit(overheadTilt,true)} aria-pressed={active?tilt===overheadTilt:undefined}>
          <FlightIcon name="orbit"/>{active?(en?'Above':'俯看'):(en?'Above disc':'俯看吸积盘')}</button>
        {active&&<button type="button" onClick={onZoom}><FlightIcon name="target"/>{en?'Shadow':'阴影特写'}</button>}
      </div>
      {flight}
      {active ? <>
        <div className="lens-controls">
          <div className="black-hole-views lens-style" role="group" aria-label={en?'Appearance':'画面风格'}>
            <button type="button" aria-pressed={style==='art'} onClick={()=>onStyleChange('art')}>{en?'Illustration':'艺术呈现'}</button>
            <button type="button" aria-pressed={physical} onClick={()=>onStyleChange(physical?style:'total')}>{en?'Radiation':'物理辐射'}</button>
            <button type="button" aria-pressed={style==='lens'} onClick={()=>onStyleChange('lens')}>{en?'Lens only':'仅看透镜'}</button>
          </div>
          {physical && <div className="black-hole-views lens-bands">
            <button type="button" aria-pressed={style==='total'} onClick={()=>onStyleChange('total')}>{en?'Total emission':'总辐射'}</button>
            <button type="button" aria-pressed={style==='visible'} onClick={()=>onStyleChange('visible')}>{en?'Visible light':'可见光'}</button>
          </div>}
          {slider(en?'Above disc plane':'距盘面仰角',1,89,1,tilt,tilt.toFixed(0)+'°',v=>onVisit(v),true)}
          {slider(en?'Black hole spin':'黑洞自旋',-.95,.95,.01,object.spin,object.spin.toFixed(2),onSpinChange,true)}
          {style==='lens' && <div className="lens-motion">
            <button type="button" aria-pressed={grid} onClick={onGrid}>
              <FlightIcon name="grid" size={15}/>{en?'Source grid · 10°':'背景经纬网 · 10°'}
              {grid&&<FlightIcon name="check" size={14}/>}
            </button>
          </div>}
          {software && <p className="lens-caption">{en?'Software tracing · static preview':'兼容模式 · 静态光线追踪'}</p>}
          {style==='art' && !software && <div className="lens-motion">
            <button type="button" aria-pressed={flowing} onClick={()=>onFlowChange(!flowing)}>
              <FlightIcon name={flowing?'pause':'play'} size={15}/>{flowing?(en?'Pause flow':'暂停流动'):(en?'Play flow':'盘面流动')}</button>
            <select aria-label={en?'Disc motion speed':'盘面流动速度'} value={flowSpeed} onChange={e=>onFlowSpeedChange(Number(e.target.value))}>
              {[.25,.5,1,1.5,2,3,4].map(speed=><option key={speed} value={speed}>{speed}×</option>)}
            </select>
          </div>}
          <p className="lens-caption">{style==='lens' && !grid && object.id==='m87-star'?(en?'Host-galaxy starlight is unavailable here. Turn on the grid to see the deflection.':'这里缺少 M87 宿主星系的背景星表。打开经纬网可以查看引力偏折。'):style==='lens' && grid?(en?'The light paths bend an angular grid behind the black hole.':'经纬网位于黑洞后方。网线的弯曲显示光路如何偏折。'):style==='lens'?(en?'The disc is hidden. Background starlight bends around the shadow.':'已隐藏吸积盘，可观察背景星光在阴影边缘如何弯曲。'):
            style==='art'?(en?'Simulated thin disc with illustrative colour and motion.':'模拟薄吸积盘。色彩与流纹用于演示，光线按克尔模型计算。'):
            style==='total'?(en?'All wavelengths, coloured by temperature.':'汇总所有波长的辐射，用温度表示颜色。'):
            (en?'Thermal emission in three visible bands.':'按三个可见光波段计算热辐射。')}</p>
          <details className="lens-light">
            <summary>{en?'Exposure & accretion':'曝光与吸积'}</summary>
            {style!=='lens'&&<>
              {slider(en?'Disc exposure':'盘面曝光',-40,20,.1,exposure,exposure.toFixed(1)+' EV',onExposureChange)}
              {slider(en?'Luminosity / Eddington':'吸积光度占爱丁顿极限',-6,-1,.1,accretionLog,(100*10**accretionLog).toPrecision(2)+'%',onAccretionChange)}
              <button type="button" onClick={onAuto}>{en?'Meter the disc':'重新测光'}</button>
            </>}
            {!physical&&slider(en?'Background stars':'背景星光',-4,5,.1,skyExposure,skyExposure.toFixed(1)+' EV',onSkyExposureChange)}
          </details>
        </div>
      </> : <>
        <p>{en?object.descriptionEn:object.description}</p>
        <dl><div><dt>{en?'Adopted mass':'采用的质量'}</dt><dd>{object.massSolar.toLocaleString(en?'en-US':'zh-CN')}{en?' Suns':' 个太阳质量'}</dd></div>
          <div><dt>{en?'Distance':'距当前观察者'}</dt><dd>{distance<.01?distanceLabel(distance):distance.toLocaleString(en?'en-US':'zh-CN',{maximumFractionDigits:2})+' pc'}</dd></div></dl>
        <button type="button" className="star-centre" onClick={onCentre}>{en?'Centre direction':'定位黑洞方向'}</button>
      </>}
      <details className="black-hole-model"><summary>{en?'Physical model and observations':'物理模型与观测资料'}</summary>
      {active&&<p className="object-unit-note">{en?'Distance':'当前距离'} {distanceLabel(distance)} · {object.massSolar.toLocaleString()} M☉</p>}
      <p className="object-unit-note">{en?'Kerr · inner radius':'克尔时空 · 盘内缘'} {profile.inner.toFixed(2)} GM/c² · {en?'peak temperature':'最高盘温'} {Math.round(profile.peak).toLocaleString()} K</p>
      <p className="object-unit-note">{en?'Orbital period at 10 GM/c²':'10 GM/c² 处的理论公转周期为 '}{periodLabel}{en?'. At 1×, the display takes 30 seconds per orbit there.':'。演示速度 1× 时，此处每 30 秒转一圈。'}</p>
      <p className="object-unit-note">{object.motion==='galactic-origin'?(en?'Sagittarius A* defines the origin of this Galactic reference frame.':'人马座 A* 定义本项目的银河中心原点，因此在该坐标系中保持原位。'):object.motion==='galactic-orbit'?(en?'Space motion is propagated in the Galactic potential; the short binary orbit is not resolved.':'根据空间速度和银河引力势推进位置；尚未解析短周期双星轨道。'):(en?'Travels with its host galaxy using a radial-motion approximation.':'采用宿主星系径向运动近似，随 M87 星系移动。')}</p>
      <p className="object-unit-note">{en?'Kerr null geodesics include frame dragging. A zero-torque relativistic thin disc supplies thermal emission. Flow filaments are artistic tracers, not a magnetohydrodynamic simulation. Default spins are illustrative, not precise measurements.':'克尔光线追踪包含自旋引起的时空拖曳。无内缘力矩的相对论薄盘提供热辐射。流纹用于呈现轨道运动，尚未模拟磁流体湍流。正自旋与盘面同向，负自旋与盘面反向。自旋、吸积光度和盘面朝向均为演示参数。'}</p>
      <a href="/data/black-hole-physics.md" target="_blank" rel="noreferrer">{en?'Equations, numerical accuracy and model limits ↗':'方程、数值精度与适用范围 ↗'}</a>
      {object.imagePath&&<figure><img src={object.imagePath} alt={en?'Event Horizon Telescope radio image':'事件视界望远镜射电观测图'} style={{width:'100%',borderRadius:12}}/><figcaption>{object.imageCredit}<br/>{en?'Radio reconstruction; not an optical photograph.':'射电观测重建图，不是可见光照片。'}</figcaption></figure>}
      <a href={object.sourceUrl} target="_blank" rel="noreferrer">{en?'Observations and source':'观测资料与来源 ↗'}</a>
      </details>
    </div>
    {active && (
      <div className="lens-actions">
        <button type="button" onClick={onExit}><FlightIcon name="left" size={16}/>{en?'Leave':'退出近景'}</button>
        <CopyViewButton link={link}/>
      </div>
    )}
  </aside>;
}
