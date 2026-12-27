"use client";
import { useObservationLanguage } from './observation-language';

import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {observationTutorialSteps} from '@/lib/rendering/observation-tutorial';
export function ObservationTutorial({step,onStep,onClose}:{step:number;onStep:(step:number)=>void;onClose:()=>void}){
  const { t } = useObservationLanguage();
  const content=observationTutorialSteps[step],dialogRef=useRef<HTMLDivElement>(null);
  const [layout,setLayout]=useState<{target:{left:number;top:number;width:number;height:number}|null;left:number;top:number;width:number;maxHeight:number}|null>(null);
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement|null;dialogRef.current?.focus();
    return()=>{if(previous?.isConnected)previous.focus();};
  },[]);
  useLayoutEffect(()=>{
    const target=content.target?document.querySelector<HTMLElement>(content.target):null;
    const card=dialogRef.current;
    if(!card) return;
    card.scrollTop=0;
    const measure=()=>{
      const width=window.innerWidth,height=window.innerHeight;
      const rect=target?.getBoundingClientRect();
      const margin=16,gap=20;
      let cardWidth=Math.min(420,width-margin*2),maxHeight=height-margin*2;
      let left=(width-cardWidth)/2,top=(height-card.offsetHeight)/2;
      const visible=rect&&rect.width>0&&rect.height>0;
      if(visible){
        const right=width-rect.right-gap-margin, leftSpace=rect.left-gap-margin;
        const beside=Math.max(right,leftSpace);
        if(beside>=cardWidth || (beside>=240 && height<620)){
          cardWidth=Math.min(beside,cardWidth);
          left=right>=leftSpace?rect.right+gap:rect.left-gap-cardWidth;
          top=rect.top+rect.height/2-card.offsetHeight/2;
        } else {
          const above=rect.top-gap-margin,below=height-rect.bottom-gap-margin;
          maxHeight=Math.max(above,below);
          top=above>below?rect.top-gap-card.offsetHeight:rect.bottom+gap;
        }
      }
      setLayout({
        target:visible?{left:Math.max(4,rect.left-6),top:Math.max(4,rect.top-6),
          width:Math.min(width-8,rect.width+12),height:Math.min(height-8,rect.height+12)}:null,
        left,top:Math.max(margin,Math.min(height-card.offsetHeight-margin,top)),width:cardWidth,maxHeight,
      });
    };
    const reposition=()=>{
      // On short screens leave room below the control for the complete card.
      const alignTop = target?.closest('.planetarium-panel') && window.innerHeight < 700;
      target?.scrollIntoView({block:alignTop?'start':'nearest',behavior:'instant'});
      measure();
    };
    reposition();
    const observer=new ResizeObserver(measure);
    if(target)observer.observe(target);
    observer.observe(card);
    window.addEventListener('resize',reposition);
    window.addEventListener('scroll',measure,true);
    return()=>{
      observer.disconnect();
      window.removeEventListener('resize',reposition);
      window.removeEventListener('scroll',measure,true);
    };
  },[step,content.target]);
  return <div className="observation-tour-layer" onKeyDown={event=>{
    event.stopPropagation();
    if(event.key==='Escape'){event.preventDefault();onClose();}
    if(event.key==='Tab'){
      const controls=[...dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[]];
      const first=controls[0],last=controls.at(-1);
      if(event.shiftKey&&(document.activeElement===first||document.activeElement===dialogRef.current)){event.preventDefault();last?.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
    }
  }}>
    {layout?.target?<div className="observation-tour-highlight" style={layout.target}/>:<div className="observation-tour-dim"/>}
    <div ref={dialogRef} className="observation-tour-card" role="dialog" aria-modal="true" aria-labelledby="observation-tour-title" aria-describedby="observation-tour-body" tabIndex={-1}
      style={layout?{left:layout.left,top:layout.top,width:layout.width,maxHeight:layout.maxHeight}:{left:'50%',top:'50%',transform:'translate(-50%,-50%)'}}>
      <div className="observation-tour-heading"><span>{t("新手教程 · 第 ")}{step+1}{t(" 步，共 ")}{observationTutorialSteps.length}{t(" 步")}</span><button type="button" onClick={onClose}>{t("跳过引导")}</button></div>
      <progress max={observationTutorialSteps.length} value={step+1} aria-label={t("教程进度")}/>
      <h2 id="observation-tour-title">{t(content.title)}</h2><p id="observation-tour-body">{t(content.body)}</p>
      <div className="observation-tour-actions"><button type="button" onClick={()=>onStep(step-1)} disabled={step===0}>{t("上一步")}</button><button type="button" onClick={()=>step===observationTutorialSteps.length-1?onClose():onStep(step+1)}>{step===observationTutorialSteps.length-1?t('开始观星'):t('下一步')}</button></div>
    </div>
  </div>;
}
