'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { FlightIcon } from './flight-icon';
import { useObservationLanguage } from './observation-language';

const storageKey = 'nightflight-saved-objects';

function readCollection() {
  try {
    const items = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(items)) return new Set<string>(items.filter(id => typeof id === 'string'));
  } catch { /* Storage can be disabled in private windows. */ }
  return new Set<string>();
}

type Collection = { photo:ReactNode; zoom:ReactNode; ids: Set<string>; temporary: boolean; toggle: (id: string) => void };
const SavedObjects = createContext<Collection | null>(null);
export const useSkyCollection = () => useContext(SavedObjects)!;

export function SkyCollection({ children, photo, zoom }: { children: ReactNode; photo:ReactNode; zoom:ReactNode }) {
  const [ids, setIds] = useState(readCollection);
  const [temporary, setTemporary] = useState(false);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) setIds(readCollection());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const toggle = (id: string) => {
    const next = new Set(ids);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setIds(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify([...next]));
      setTemporary(false);
    } catch { setTemporary(true); }
  };
  return <SavedObjects.Provider value={{ ids, temporary, toggle, photo, zoom }}>{children}</SavedObjects.Provider>;
}

export function ObjectHeading({ id, children, onClose, closeLabel, action, controls }: {
  id: string; children: ReactNode; onClose: () => void; closeLabel: string; action?:ReactNode; controls?:boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const { ids, toggle, photo, zoom } = useSkyCollection();
  const en = useObservationLanguage().language === 'en';
  const saved = ids.has(id);
  const label = saved ? (en ? 'Remove from favourites' : '取消收藏') : (en ? 'Add to favourites' : '收藏天体');
  return <>
    <button type="button" className="detail-height" aria-expanded={expanded}
      onClick={event => {
        event.currentTarget.parentElement?.scrollTo(0, 0);
        setExpanded(!expanded);
      }}>
      <FlightIcon name="down" size={16}/>
      {controls
        ? expanded ? (en?'Hide settings':'收起参数') : (en?'Adjust black hole':'调整黑洞参数')
        : expanded ? (en ? 'Show more sky' : '收起资料') : (en ? 'Expand details' : '展开资料')}
    </button>
    <div className="star-detail-heading">
      <div>{children}</div>
      {photo}
      <button className="save-object" type="button" onClick={() => toggle(id)}
        aria-pressed={saved} aria-label={label} title={label}><FlightIcon name="star" size={21}/></button>
      <button type="button" onClick={onClose} aria-label={closeLabel}><FlightIcon name="close" size={18}/></button>
    </div>
    <div className="detail-zoom" role="group" aria-label={en?'Field of view':'调整视场角'}>
      {zoom}
      {action}
    </div>
  </>;
}
