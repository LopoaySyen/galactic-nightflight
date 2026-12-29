import photoSources from '../../public/data/deep-sky-image-sources.json' with { type: 'json' };
import { deepSkyTargetsById, type DeepSkyHitArea } from './sky-object-catalog.ts';

type Layer = HTMLCanvasElement | null;

/** Draw immediately after a sky render. WebGL clears the drawing buffer once
 * the browser composites it. Keeping buffers alive between frames is unnecessary. */
export function captureSky(
  output: HTMLCanvasElement, layers: Layer[], photoLayer: Layer, view: HTMLCanvasElement,
  areas: DeepSkyHitArea[], title: string, info: string,volumeId?:string,
) {
  const { width, height } = view;
  output.width = width;
  output.height = height;
  const ctx = output.getContext('2d');
  if (!ctx) return false;
  ctx.fillStyle = '#010406';
  ctx.fillRect(0,0,width,height);
  for (const layer of layers) {
    if (!layer || layer.style.visibility === 'hidden') continue;
    ctx.globalCompositeOperation = layer === photoLayer ? 'screen' : 'source-over';
    ctx.drawImage(layer,0,0,width,height);
  }
  ctx.globalCompositeOperation = 'source-over';
  const unit = Math.max(.7, Math.min(width / 465, height / 650));
  const inset = 22 * unit;
  const maxWidth = width - 2 * inset;
  const split = width >= height * 1.3 && width >= 680;
  const creditWidth = split ? maxWidth * .49 : maxWidth;
  const lines: string[] = [];
  ctx.font = `${10 * unit}px Arial, sans-serif`;
  const addLine = (text: string) => {
    let line = '';
    for (const word of text.split(' ')) {
      if (line && ctx.measureText(line+' '+word).width > creditWidth) {
        lines.push(line);
        line = '';
      }
      line += (line ? ' ' : '') + word;
    }
    if (line) lines.push(line);
  };
  // Include each contributing photograph, even in a wide field or after a pan.
  const ids = new Set(areas.filter(area => area.shape === 'photo').map(area => area.id));
  if(volumeId)ids.add(volumeId);
  let cc = false;
  for (const id of ids) {
    const image = deepSkyTargetsById.get(id)?.image;
    if (!image) continue;
    const entry = photoSources.sources.find(source => source.sourcePage === image.sourcePage);
    const licensed = entry ? !!entry.licence : true;
    cc ||= licensed;
    addLine(entry?.credit ?? image.creditShort);
    addLine(`${image.sourcePage}${licensed ? ' · CC BY 4.0' : ''}`);
  }
  if (cc) addLine('Composite · https://creativecommons.org/licenses/by/4.0/');
  const base = height - inset;
  const creditsTop = base - lines.length * unit * 14;
  const infoY = !split && lines.length ? creditsTop - 6 * unit : base;
  const labelWidth = split && lines.length ? maxWidth * .47 : maxWidth;
  const shade = ctx.createLinearGradient(0,Math.min(creditsTop - 35 * unit,infoY - 92 * unit),0,height);
  shade.addColorStop(0,'rgba(2,6,16,0)');
  shade.addColorStop(1,'rgba(2,6,16,.96)');
  ctx.fillStyle = shade;
  ctx.fillRect(0,0,width,height);
  ctx.textAlign = split ? 'right' : 'left';
  ctx.fillStyle = '#9daec2';
  lines.forEach((line,index) => ctx.fillText(line,split ? width - inset : inset,creditsTop+(index+1)*14*unit,creditWidth));
  ctx.textAlign = 'left';
  ctx.font = `${13 * unit}px system-ui, sans-serif`;
  ctx.fillStyle = '#ead4ad';
  ctx.fillText(info,inset,infoY,labelWidth);
  ctx.font = `${26 * unit}px Georgia, "Songti SC", SimSun, serif`;
  ctx.fillStyle = '#fff5df';
  ctx.fillText(title,inset,infoY - 24*unit,labelWidth);
  return true;
}
