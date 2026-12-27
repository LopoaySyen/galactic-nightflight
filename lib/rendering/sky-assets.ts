/** Both a CDN-decoded stream and the raw .gz files of a static server work. */
export async function loadSkyBinary(path: string) {
  const response = await fetch(path, { cache: 'force-cache' });
  if (!response.ok || !response.body) throw new Error('Sky data unavailable: '+path);
  const data = await response.arrayBuffer();
  const bytes = new Uint8Array(data);
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return data;
  return new Response(new Response(data).body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
