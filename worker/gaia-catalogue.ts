import { openGaiaBrightStarCatalog } from '../lib/rendering/gaia-bright-star-catalog.ts';

interface AssetSource { fetch(request: Request): Promise<Response> }

// Isolate-local, immutable for the lifetime of this build. Concurrent cold
// requests share the same asset read. Never retain the request or its stream.
async function loadCatalogue(origin: string, assets: AssetSource) {
  const response = await assets.fetch(new Request(new URL('/data/gaia-dr3-bright-6d.bin', origin)));
  if (!response.ok) throw new Error('Gaia asset unavailable');
  const table = openGaiaBrightStarCatalog(await response.arrayBuffer());
  return { row: table.row, index: table.magnitudes() };
}

let catalogue: ReturnType<typeof loadCatalogue> | undefined;
export async function serveGaiaCatalogue(request: Request, assets: AssetSource) {
  const url = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const match = /^\/api\/gaia\/v1\/(magnitudes\.bin|[1-9]\d*)$/.exec(url.pathname);
  if (!match) return new Response(null, { status: 404 });
  catalogue ??= loadCatalogue(url.origin, assets);
  const data = await catalogue.catch((error) => {
    console.warn(error.message);
    catalogue = undefined; // Allow the next request to retry an unavailable asset.
    return null;
  });
  if (!data) return new Response(null, { status: 503 });
  const headers = { 'Cache-Control': 'public, max-age=86400, s-maxage=604800' };
  const head = request.method === 'HEAD';
  if (match[1] === 'magnitudes.bin') {
    return new Response(head ? null : data.index, {headers: {
      ...headers, 'Content-Type':'application/octet-stream', 'Content-Length': String(data.index.byteLength)
    }});
  }
  const star = data.row(Number(match[1]));
  if (!star) return new Response(null, { status: 404 });
  return new Response(head ? null : JSON.stringify(star), { headers: {...headers,'Content-Type':'application/json'} });
}
