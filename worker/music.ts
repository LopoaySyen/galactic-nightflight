import catalogue from '../public/music/catalog.json' with { type: 'json' };

// The asset binding can provide a fixed-length stream without exposing its
// length in headers. Keep that metadata alongside the local recordings.
const sizes = new Map(catalogue.map(track=>['/api'+track.src,track.byteLength]));

// Some static asset bindings return a full MP3 for every Range request. Stream
// the requested span without materialising the rest of the track in JS.
export function musicResponse(request: Request, asset: Response): Response {
  if (asset.status !== 200 || !asset.body || request.method !== 'GET') return asset;
  const length = Number(asset.headers.get('Content-Length')) || sizes.get(new URL(request.url).pathname);
  if (!length || asset.headers.has('Content-Encoding')) return asset;
  const headers = new Headers(asset.headers);
  headers.set('Accept-Ranges','bytes');
  const range = /^bytes=(\d*)-(\d*)$/i.exec(request.headers.get('Range') ?? '');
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
  return new Response(stream,{status:206,headers});
}
