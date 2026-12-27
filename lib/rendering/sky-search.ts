import type {PointSourceSample} from './contracts.ts';
import {starName,starAliases} from './star-identities.ts';
import {deepSkyTargets} from './sky-object-catalog.ts';
import {translateObservation} from '../i18n/observation.ts';
import {compactObjects} from './compact-object-catalog.ts';
export interface SkySearchEntry {id:string;kind:'star'|'deep-sky'|'compact';title:string;subtitle:string;titleEn?:string;subtitleEn?:string;terms:string[];priority:number}
const normalize=(value:string)=>value.normalize('NFKC').toLocaleLowerCase('en').replace(/[\s\-_·]+/g,'');

// A short row number is a shortcut only. Never interpret a Gaia DR3
// designation as an anonymous row number in the bundled bright sample.
export function gaiaSampleShortcut(query:string) {
  return /^(?:gaia|盖亚)#?([1-9]\d{0,4})$/.exec(normalize(query))?.[1];
}

function gaiaEntry(localSample:string, magnitude:number):SkySearchEntry {
  return {id:'gaia-dr3-bright-'+localSample,kind:'star',title:`盖亚样本 ${localSample}`,titleEn:`Gaia sample ${localSample}`,
        subtitle:'实测恒星 · 本地样本序号',subtitleEn:'Local sample identifier',
        terms:[`盖亚样本${localSample}`,`gaiasample${localSample}`],priority:100+magnitude};
}

/** Index only catalogue-backed objects, never procedural stars or pixels inside photos. */
export function buildSkySearchIndex(stars:readonly PointSourceSample[]):SkySearchEntry[]{
  const seen=new Set<string>();
  const entries:SkySearchEntry[]=[];
  for(const source of stars){
    const data=source.observedData;
    if(source.role!=='observed-bright-star'||!data||seen.has(source.id))continue;
    seen.add(source.id);
    if(data.catalog==='solar-reference'){
      entries.push({id:source.id,kind:'star',title:'太阳',titleEn:'Sun',subtitle:'Sun · 太阳系的恒星',subtitleEn:'Sol · Our Solar System’s star',
        terms:starAliases(source.id,source.displayName).map(normalize),priority:-26.74});continue;
    }
    const hip=data.catalogueIdentifier,hd=data.henryDraperIdentifier;
    const localSample=data.catalog==='gaia-dr3'?source.id.replace('gaia-dr3-bright-',''):undefined;
    // The anonymous Gaia rows already have canonical, numeric labels. Avoid
    // normalising hundreds of thousands of identical prefixes at startup.
    if(localSample && !source.displayName && !hip && !hd) {
      entries.push(gaiaEntry(localSample,data.referenceApparentMagnitude));
      continue;
    }
    const title=source.displayName?starName(source.displayName,'zh',source.id):hip?`依巴谷 ${hip}`:hd?`亨利·德雷珀 ${hd}`:`盖亚样本 ${localSample}`;
    const terms=[title,...starAliases(source.id,source.displayName)];
    if(hip)terms.push(`HIP ${hip}`,`依巴谷 ${hip}`,hip);
    if(hd)terms.push(`HD ${hd}`,`亨利德雷珀 ${hd}`,hd);
    // Gaia source IDs are absent in this bundle; do not pretend local row numbers are official IDs.
    if(localSample)terms.push(`盖亚样本 ${localSample}`,`Gaia sample ${localSample}`);
    entries.push({id:source.id,kind:'star',title,titleEn:source.displayName??(hip?`HIP ${hip}`:hd?`HD ${hd}`:`Gaia sample ${localSample}`),
      subtitleEn:hip?`HIP ${hip}`:hd?`HD ${hd}`:data.catalog==='nearby-simbad'?'SIMBAD · Nearby star':'Local sample identifier',
      subtitle:[source.displayName&&source.displayName!==title?source.displayName:'实测恒星',hip?`依巴谷 ${hip}`:hd?`亨利·德雷珀 ${hd}`:data.catalog==='nearby-simbad'?'SIMBAD · 近邻恒星':'本地样本序号'].filter(Boolean).join(' · '),
      terms:[...new Set(terms.filter(Boolean).map(normalize))],priority:source.displayName?data.referenceApparentMagnitude:100+data.referenceApparentMagnitude});
  }
  for (const target of deepSkyTargets) {
    const titleEn = target.nameEn ?? translateObservation(target.name, 'en');
    entries.push({id:target.id, kind:'deep-sky', title:target.name, titleEn, subtitle:target.kind,
      terms:[...new Set([target.name,titleEn,...target.aliases].map(normalize))], priority:20});
  }
  for(const object of compactObjects)entries.push({id:object.id,kind:'compact',title:object.name,titleEn:object.nameEn,subtitle:'黑洞',subtitleEn:'Black hole',
    terms:[object.name,object.nameEn,'黑洞','black hole',...object.aliases].map(normalize),priority:18});
  return entries;
}
/** Resolve favourites from the live catalogue, newest first, even during a partial load. */
export function savedSkyObjects(index: readonly SkySearchEntry[], ids: ReadonlySet<string>, gaia?: Float32Array) {
  if (!ids.size) return [];
  const found = new Map<string, SkySearchEntry>();
  for (const entry of index) {
    if (ids.has(entry.id)) found.set(entry.id, entry);
    if (found.size === ids.size) break;
  }
  return [...ids].reverse().flatMap(id => {
    const local = /^gaia-dr3-bright-(\d+)$/.exec(id)?.[1];
    if (local && gaia && Number.isFinite(gaia[Number(local)-1])) return gaiaEntry(local,gaia[Number(local)-1]);
    return found.get(id) ?? [];
  });
}

export function searchSkyObjects(index:readonly SkySearchEntry[],query:string,limit=12,gaia?:Float32Array):SkySearchEntry[]{
  if (limit <= 0) return [];
  const shortcut=gaiaSampleShortcut(query);
  if (shortcut) {
    const local=index.find(entry=>entry.id==='gaia-dr3-bright-'+shortcut);
    if (local) return [local];
    const magnitude=gaia?.[Number(shortcut)-1];
    if (magnitude!==undefined && Number.isFinite(magnitude)) return [gaiaEntry(shortcut,magnitude)];
  }
  const needle=normalize(query);
  type Match = {entry:SkySearchEntry;rank:number};
  const matches: Match[]=[];
  const compare = (a: Match,b: Match) => a.rank-b.rank || a.entry.priority-b.entry.priority || a.entry.title.localeCompare(b.entry.title,'zh-CN');
  const offer = (entry: SkySearchEntry, rank: number) => {
    const candidate = {entry,rank};
    if (matches.length === limit && compare(matches[limit-1], candidate) <= 0) return;
    const at = matches.findIndex(match => compare(candidate, match) < 0);
    if (at === -1) matches.push(candidate);
    else matches.splice(at, 0, candidate);
    if (matches.length > limit) matches.pop();
  }
  for(const entry of index){
    const rank=!needle?0:entry.terms.some(term=>term===needle)?0:entry.terms.some(term=>term.startsWith(needle))?1:entry.terms.some(term=>term.includes(needle))?2:Infinity;
    if(Number.isFinite(rank)) offer(entry,rank);
  }

  // The Gaia extension has only two canonical search terms per row. Match
  // their invariant prefixes once, then materialise only competitive rows.
  if (gaia) {
    const digits = /\d+$/.exec(needle)?.[0] ?? '';
    const prefix = needle.slice(0,needle.length-digits.length);
    const names = ['盖亚样本','gaiasample'];
    const possible = names.some(name => digits ? name.endsWith(prefix) : name.includes(prefix));
    const starts = names.some(name => digits ? name===prefix : name.startsWith(prefix));
    if (possible) for (let i=0;i<gaia.length;i++) {
      const magnitude = gaia[i];
      if (!Number.isFinite(magnitude)) continue;
      const last = matches.length===limit ? matches[limit-1] : null;
      const bestRank = !needle ? 0 : starts ? digits ? 0 : 1 : 2;
      if (last && (last.rank<bestRank || (last.rank===bestRank && last.entry.priority<100+magnitude))) continue;
      const row = String(i+1);
      if (digits && !(prefix ? row.startsWith(digits) : row.includes(digits))) continue;
      const rank = !needle ? 0 : starts ? digits===row ? 0 : 1 : 2;
      if (!last || last.rank>rank || (last.rank===rank && last.entry.priority>=100+magnitude)) {
        offer(gaiaEntry(row,magnitude),rank);
      }
    }
  }
  return matches.map(item=>item.entry);
}
