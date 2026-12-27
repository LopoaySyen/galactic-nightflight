import catalogue from '../public/music/catalog.json' with { type: 'json' };

// The asset binding can provide a fixed-length stream without exposing its
// length in headers. Keep that metadata alongside the local recordings.
const sizes = new Map(catalogue.map(track=>['/api'+track.src,track.byteLength]));
const singleRange = /^bytes=(\d*)-(\d*)$/i;

// Workers only preserve Content-Length on fixed-size streams. Node's
// standard Response instead uses the explicit header.
declare const FixedLengthStream: new (bytes:number) => ReadableWritablePair<Uint8Array, Uint8Array>;

export async function serveMusic(request:Request, assets:Fetcher) {
  const url=new URL(request.url);
  const length=sizes.get(url.pathname);
  url.pathname=url.pathname.slice('/api'.length);
  const upstream=new Request(url,request);
  // The dev binding interprets "-N" as "0-N" and "0-0" as the full
  // file. Use explicit suffix offsets and slice zero/end inversions here.
  const range=singleRange.exec(upstream.headers.get('Range') ?? '');
  const end=range?.[2] ? Number(range[2]) : Infinity;
  if (request.method==='HEAD' || request.headers.has('If-Range') ||
      (range && (end===0 || Number(range[1])>end))) {
    upstream.headers.delete('Range');
    upstream.headers.delete('If-Range');
  } else if (length && range && !range[1] && range[2]) {
    const first=Math.max(0,length-end);
    upstream.headers.set('Range','bytes='+first+'-'+(length-1));
  }
  return musicResponse(request, await assets.fetch(upstream));
}

// Some static asset bindings return a full MP3 for every Range request. Stream
// the requested span without materialising the rest of the track in JS.
export function musicResponse(request: Request, asset: Response): Response {
  if (asset.status !== 200 || (request.method !== 'GET' && request.method !== 'HEAD')) return asset;
  const length = Number(asset.headers.get('Content-Length')) || sizes.get(new URL(request.url).pathname);
  if (!length || asset.headers.has('Content-Encoding')) return asset;
  const headers = new Headers(asset.headers);
  headers.set('Accept-Ranges','bytes');
  headers.set('Content-Length',String(length));
  if (request.method === 'HEAD') return new Response(null,{headers});
  if (!asset.body) return asset;
  const range = singleRange.exec(request.headers.get('Range') ?? '');
  const ifRange = request.headers.get('If-Range');
  if (!range || (!range[1] && !range[2]) ||
      (ifRange && ifRange !== headers.get('ETag') && ifRange !== headers.get('Last-Modified'))) {
    return new Response(asset.body, {headers});
  }

  const first = range[1] ? Number(range[1]) : Math.max(0,length-Number(range[2]));
  const last = range[1] && range[2] ? Math.min(length-1,Number(range[2])) : length-1;
  if (first>last) {
    void asset.body.cancel();
    return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+length,'Accept-Ranges':'bytes'}});
  }
  headers.set('Content-Range','bytes '+first+'-'+last+'/'+length);
  headers.set('Content-Length',String(last-first+1));
  if (first===0 && last===length-1) return new Response(asset.body,{status:206,headers});

  let offset=0;
  const stream = asset.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk,controller) {
      const start = Math.max(0, first-offset);
      const end = Math.min(chunk.byteLength,last+1-offset);
      if (end>start) controller.enqueue(chunk.subarray(start,end));
      offset+=chunk.byteLength;
      if (offset>last) controller.terminate();
    }
  }));
  const body = typeof FixedLengthStream === 'undefined'
    ? stream : stream.pipeThrough(new FixedLengthStream(last-first+1));
  return new Response(body,{status:206,headers});
}
