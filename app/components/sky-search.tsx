"use client";
import { useObservationLanguage } from './observation-language';

import {useDeferredValue,useEffect,useMemo,useRef,useState} from 'react';
import {gaiaSampleShortcut,savedSkyObjects,searchSkyObjects,type SkySearchEntry} from '@/lib/rendering/sky-search';
import { useSkyCollection } from './sky-collection';
import type { PointSourceSample } from '@/lib/rendering/contracts';
import { FlightIcon } from './flight-icon';
export function SkySearch({index,gaia,gaiaRecord,loading,failed,onSelect,onClose}:{index:readonly SkySearchEntry[];gaia?: Float32Array;gaiaRecord?:(row:number)=>PointSourceSample|undefined;loading:boolean;failed:boolean;onSelect:(entry:SkySearchEntry, star?:PointSourceSample)=>void;onClose:()=>void}){
  const { t, language } = useObservationLanguage();
  const en = language === 'en';
  const { ids, temporary } = useSkyCollection();
  const [savedOnly, setSavedOnly] = useState(false);
  const [query,setQuery]=useState(''),[active,setActive]=useState(0);
  const deferredQuery=useDeferredValue(query);
  const scope = useMemo(() => savedOnly ? savedSkyObjects(index, ids, gaia) : index, [savedOnly,index,ids,gaia]);
  const results=useMemo(()=>savedOnly && !deferredQuery.trim() ? scope : searchSkyObjects(scope,deferredQuery,12,savedOnly ? undefined : gaia),[savedOnly,scope,deferredQuery,gaia]);
  const lookup=useRef<AbortController|null>(null);
  const [fetching, setFetching]=useState<'idle'|'loading'|'failed'>('idle');
  const resetLookup = () => {
    lookup.current?.abort();
    setFetching('idle');
  };
  useEffect(()=>()=>lookup.current?.abort(),[]);
  const choose = async (entry:SkySearchEntry) => {
    resetLookup();
    const row = /^gaia-dr3-bright-(\d+)$/.exec(entry.id)?.[1];
    if (!row) { onSelect(entry); return; }
    const local=gaiaRecord?.(Number(row));
    if (local) { onSelect(entry,local); return; }
    const controller = lookup.current = new AbortController();
    setFetching('loading');
    try {
      const response = await fetch('/api/gaia/v1/'+row,{signal:controller.signal});
      if (!response.ok) throw new Error('Gaia record unavailable');
      const star:PointSourceSample = await response.json();
      if (!controller.signal.aborted) onSelect(entry, star);
    } catch {
      if (!controller.signal.aborted) setFetching('failed');
    }
  };
  const status = fetching==='loading' ? (en ? 'Reading Gaia observation…' : '正在读取 Gaia 观测记录…')
    : fetching==='failed' ? (en ? 'Could not load this record. Select it to retry.' : '这条星表记录未能载入，点选可重试。')
    : savedOnly && !ids.size ? (en ? 'Use the star on an object’s details to save it here.' : '点亮天体资料右上角的星标，就能在这里找到它。')
    : loading ? t('星表载入中，已载入的天体可以先搜。')
    : failed ? t('部分星表未能载入；当前搜索已载入的数据。')
    : savedOnly && temporary ? (en ? 'Available until you leave this page.' : '浏览器无法保存收藏，仅在本次页面中可用。')
    : savedOnly && !query.trim() ? (en ? 'Saved in this browser · newest first' : '保存在此浏览器中，最近收藏的排在前面。')
    : gaiaSampleShortcut(query) && results[0]?.id.startsWith('gaia-dr3-bright-')
      ? (en ? 'Short numbers refer to rows in the local sample. For a source ID, enter Gaia DR3 and the full number.' : '短编号对应本地样本序号。查询官方编号时，请输入 Gaia DR3 和完整编号。')
    : query.trim() ? (results.length ? t('选择结果即可暂停时间、定位并查看资料。') : (en?'No matches':'没有匹配结果')) : t('常用天体');
  const current=Math.min(active,Math.max(0,results.length-1)),pending=query!==deferredQuery;
  const listRef=useRef<HTMLUListElement>(null),inputRef=useRef<HTMLInputElement>(null);
  useEffect(()=>{inputRef.current?.focus({preventScroll:true});},[]);
  useEffect(() => {
    const list = listRef.current, item = list?.children[current];
    if (!list || !item) return;
    const bounds = list.getBoundingClientRect(), row = item.getBoundingClientRect();
    if (row.top < bounds.top) list.scrollTop -= bounds.top - row.top;
    else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
  }, [current, deferredQuery]);
  return <section className="sky-search" role="search" aria-label={t("搜索恒星与深空天体")}>
    <div className="sky-search-heading"><div><span>{t("从名字，抵达星空")}</span><h2>{t("寻找天体")}</h2></div><button type="button" onClick={onClose} aria-label={t("关闭天体搜索")}><FlightIcon name="close" size={18}/></button></div>
    <label htmlFor="sky-search-input">{t("中文名、英文名或星表编号")}</label>
    <input ref={inputRef} id="sky-search-input" type="search" autoComplete="off" spellCheck={false} placeholder={t("天狼星、Sirius、依巴谷 32349…")}
      role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="sky-search-results" aria-activedescendant={results.length?`sky-result-${current}`:undefined}
      value={query} onChange={event=>{resetLookup();setQuery(event.target.value);setActive(0);}} onKeyDown={event=>{
        if(event.nativeEvent.isComposing)return;
        if(event.key==='ArrowDown'&&results.length){event.preventDefault();setActive(Math.min(current+1,results.length-1));}
        if(event.key==='ArrowUp'&&results.length){event.preventDefault();setActive(Math.max(0,current-1));}
        if(event.key==='Enter'){
          event.preventDefault();
          const target=pending ? searchSkyObjects(scope,query,1,savedOnly ? undefined : gaia)[0] : results[current];
          if(target)void choose(target);
        }
        if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onClose();}
      }}/>
    <div className="search-collection" role="group" aria-label={en ? 'Search in' : '搜索范围'}>
      {[false,true].map(favourites => <button type="button" key={String(favourites)} aria-pressed={savedOnly === favourites}
        onClick={() => { resetLookup();setSavedOnly(favourites); setActive(0); listRef.current?.scrollTo(0,0); }}>
        {favourites ? <><FlightIcon name="star" size={15}/>{en ? 'Favourites' : '我的收藏'} · {ids.size}</> : (en ? 'All objects' : '全部天体')}
      </button>)}
    </div>
    <p className="sky-search-status" role="status">{pending?t('正在匹配…'):status}</p>
    <ul id="sky-search-results" ref={listRef} role="listbox" aria-label={t("匹配的天体")} aria-busy={pending}>
      {results.map((entry,i)=><li key={`${entry.kind}-${entry.id}`} role="presentation"><button id={`sky-result-${i}`} type="button" role="option" tabIndex={-1} aria-selected={i===current}
        onMouseDown={event=>event.preventDefault()} onMouseEnter={()=>setActive(i)} onClick={()=>{if(!pending)void choose(entry);}}>
        <span className="sky-result-kind">{entry.kind==='star'?t('恒星'):t(entry.subtitle)}</span><span className="sky-result-name"><strong>{language==='en'&&entry.titleEn?entry.titleEn:t(entry.title)}</strong><small>{language==='en'&&entry.subtitleEn?entry.subtitleEn:t(entry.subtitle)}</small></span><span className="sky-result-action">{!savedOnly && ids.has(entry.id) && <FlightIcon name="star" size={14}/>}{t("定位")}</span>
      </button></li>)}
    </ul>
    {!results.length&&!pending&&!loading&&(!savedOnly||ids.size>0)&&<p className="sky-search-empty">{savedOnly ? (en ? 'No matching favourite. Try all objects.' : '收藏中没有匹配的天体，可以切换到全部天体搜索。') : t("没有找到这个天体。试试完整名称或星表编号；本网站目前只搜索已载入的目录。")}</p>}
    <details className="sky-search-help"><summary>{t("支持哪些编号？")}</summary><p>{t("依巴谷星表编号可以写成“依巴谷 32349”或“HIP 32349”；亨利·德雷珀星表编号可以写成“HD 48915”。这些字母是星表的简称，后面的数字用于识别恒星，不表示亮度或距离。")}</p><p>{language==='en'?'Nearby stars also support names such as Proxima Centauri and identifiers such as GJ 551. Official Gaia DR3 identifiers are searchable where supplied by SIMBAD. The remaining Gaia sample uses local row labels, such as Gaia sample 123. Nebulae, clusters and galaxies also support names and Messier numbers such as M42.':'近邻恒星还支持“比邻星”“Proxima Centauri”和“GJ 551”等写法。SIMBAD 已提供的官方 Gaia DR3 编号也可查询；其余 Gaia 样本仍使用“盖亚样本 123”等本地序号。星云、星团与星系支持名称和梅西耶编号，例如 M42。'}</p></details>
  </section>;
}
