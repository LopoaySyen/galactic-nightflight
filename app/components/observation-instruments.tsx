"use client";

import { memo, useEffect, useRef, useState, type CSSProperties, type ComponentProps } from "react";
import { FlightIcon } from "./flight-icon";
import { useObservationLanguage } from "./observation-language";

export function InstrumentRange({min, max, value, ...props}: ComponentProps<'input'>) {
  const progress = (Number(value)-Number(min))/(Number(max)-Number(min));
  const style = { '--progress': Math.max(0, Math.min(100,progress*100))+'%' } as CSSProperties;
  return <input {...props} min={min} max={max} value={value} style={style} type="range"/>;
}

export function CopyViewButton({link}: {link:()=>string}) {
  const {language}=useObservationLanguage();
  const en=language==='en';
  const [copied,setCopied]=useState(false);
  const [manual,setManual]=useState('');
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    if (!copied) return;
    const timer=setTimeout(()=>setCopied(false),2500);
    return ()=>clearTimeout(timer);
  },[copied]);
  useEffect(()=>{if(manual)input.current?.select();},[manual]);
  async function copy() {
    const url=link();
    try {
      await navigator.clipboard.writeText(url);
      setManual('');setCopied(true);
    } catch {
      setCopied(false);setManual(url);
      input.current?.select();
    }
  }
  return <div className="view-link">
    <button type="button" onClick={copy}>
      <FlightIcon name={copied?'check':'link'} size={16}/>
      <span aria-live="polite">{copied?(en?'Link copied':'链接已复制'):(en?'Copy view link':'复制视角链接')}</span>
    </button>
    {manual && <label>{en?'Copy this view link':'请手动复制视角链接'}
      <input ref={input} readOnly value={manual} onClick={event=>event.currentTarget.select()}/>
    </label>}
  </div>;
}

function signedDegrees(angle: number, precision=0) {
  const value = ((angle + 540) % 360) - 180;
  return (value<0?'−':'')+Math.abs(value).toFixed(precision);
}

/** Galactic longitude increases to the left. On Earth a compass instead
 * increases to the right, from north through east. */
export const AzimuthScale = memo(function AzimuthScale({ azimuth, compass }: { azimuth: number; compass: boolean }) {
  const { language } = useObservationLanguage();
  const en = language==='en';
  const label = compass ? (en?'Azimuth':'方位角') : (en?'Gal. lon.':'银经');
  const tick = (angle:number, precision=0) => compass
    ? ((Math.round((angle+360)*10**precision)/10**precision)%360).toFixed(precision)
    : signedDegrees(angle,precision);
  const center = Math.floor(azimuth / 2) * 2;
  return <div className="azimuth-scale" aria-label={label}>
    <output><small>{label}</small>{tick(azimuth,1)}°</output>
    <svg viewBox="0 0 400 37" width="400" height="37" aria-hidden="true">
      {Array.from({length:43},(_,i)=>{
        const degree = center+(i-21)*2;
        const x=200+(degree-azimuth)*(compass?5:-5);
        const numbered = degree%10===0;
        const cardinal = compass && degree%90===0 ? (en?'NESW':'北东南西')[(degree/90+4)%4] : null;
        return <g key={degree} transform={'translate('+x+',0)'}>
          <line y1="2" y2={numbered ? 12 : 7} stroke="currentColor" opacity={numbered ? '.86' : '.54'}/>
          {numbered && <text textAnchor="middle" y="28" fill="currentColor">{cardinal ?? tick(degree)+'°'}</text>}
        </g>;
      })}
    </svg>
    <i aria-hidden="true"/>
  </div>;
});

interface ClockProps {
  playing: boolean;
  backwards: boolean;
  onPlay: () => void;
  onReverse: () => void;
  onReset: () => void;
  time: string;
  power: number;
  onSpeed: (power: number) => void;
  follows: boolean;
  onFollow: (follow: boolean) => void;
  earth?: { utcMillis: number; speed: number; onSpeed: (speed: number) => void; onDetails: () => void; follow: boolean; onFollow: (v:boolean)=>void; local: boolean };
}

export function SkyClock({ playing, backwards, onPlay, onReverse, onReset, time, power, onSpeed, follows, onFollow, earth }: ClockProps) {
  const {language, locale, t} = useObservationLanguage();
  const en = language === 'en';
  const [open,setOpen] = useState(false);
  const root = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  useEffect(()=>{
    if (!open) return;
    const dismiss = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event:KeyboardEvent)=>{
      if (event.key==='Escape') {event.preventDefault(); close();}
    };
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('focusin',dismiss);
    document.addEventListener('keydown',escape);
    return ()=>{
      document.removeEventListener('pointerdown',dismiss);
      document.removeEventListener('focusin',dismiss);
      document.removeEventListener('keydown',escape);
    };
  },[open]);

  const earthRates = [[60,en?'1 min/s':'1 分钟/秒'],[3600,en?'1 hr/s':'1 小时/秒'],[86400,en?'1 day/s':'1 天/秒']] as const;
  const speed = earth ? earthRates.find(([rate])=>rate===earth.speed)?.[1]
    : Intl.NumberFormat(locale,{maximumFractionDigits:0}).format(10**power)+t(" 年/秒");
  const name = earth ? (en?'Earth time controls':'地球时间控制') : t('模拟时间控制');
  const reverse = backwards ? (en?'Switch to forward':'切换为正向') : (en?'Switch to reverse':'切换为反向');
  const reset = earth ? (en?'Solar observations':'太阳观测') : t('时间归零');
  return <section ref={root} className={earth?'time-console earth-time-console':'time-console'} aria-label={name} data-guide="time">
    <button type="button" className="time-play" onClick={onPlay} aria-pressed={playing} aria-label={playing?t('暂停'):t('播放')} title={playing?t('暂停'):t('播放')}>
      <FlightIcon name={playing?'pause':'play'} size={17}/>
    </button>
    <button type="button" className="time-reverse" aria-pressed={backwards} aria-label={reverse} title={reverse} onClick={onReverse}>
      <FlightIcon name="reverse" size={17}/>
    </button>
    <button type="button" ref={trigger} className="clock-setting" onClick={()=>setOpen(!open)} aria-expanded={open} aria-controls="time-settings">
      <span className="time-epoch">
        {earth ? <time dateTime={new Date(earth.utcMillis).toISOString()}>{new Date(earth.utcMillis).toISOString().slice(0,16).replace('T',' ')} UTC</time> : time}
      </span>
      <span className="clock-speed">{backwards && '−'}{speed}</span>
      <FlightIcon name={open?'down':'up'} size={14}/>
    </button>
    <button type="button" className="time-reset" onClick={earth ? earth.onDetails : onReset} aria-label={reset} title={reset}>
      <FlightIcon name={earth?'globe':'reset'} size={19}/>
    </button>
    <div className="clock-flyout" id="time-settings" hidden={!open}>
      <div className="flyout-heading">
        <strong>{t("时间流速")}</strong>
        <button type="button" aria-label={en?'Close time settings':'收起时间设置'} onClick={close}><FlightIcon name="close" size={17}/></button>
      </div>
      {earth ? <><div className="rate-buttons">
        {earthRates.map(([rate, label])=><button key={rate} type="button" onClick={()=>earth.onSpeed(rate)} aria-pressed={earth.speed===rate}>{label}</button>)}
      </div>
      {earth.local && <label className="observer-motion">
        <input type="checkbox" checked={earth.follow} onChange={e=>earth.onFollow(e.target.checked)}/>
        {en?'Keep local viewing direction':'保持当地的地平朝向'}
      </label>}
      </> : <>
        <div className="time-slider">
          <output>{speed}</output>
          <InstrumentRange min="0" max="5" step="0.01" value={power} onChange={e=>onSpeed(Number(e.target.value))} aria-label={t('时间流速')} aria-valuetext={speed}/>
        </div>
        <div className="rate-buttons">{[0,1,2,3,4,5].map(p=>
          <button key={p} type="button" aria-pressed={p===power} onClick={()=>onSpeed(p)}>{p<3?10**p:10**(p-3)+'k'}</button>)}
        </div>
        <label className="observer-motion"><input type="checkbox" checked={follows} onChange={e=>onFollow(e.target.checked)}/>{t('观察者随轨道')}</label>
      </>}
    </div>
  </section>;
}
