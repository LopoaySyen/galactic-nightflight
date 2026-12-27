import test from 'node:test';
import assert from 'node:assert/strict';
import { musicResponse } from '../worker/music.ts';

const bytes = new Uint8Array(Array.from({length:47},(_,i)=>i));
function fullTrack() {
  const stream=new ReadableStream({start(controller){
    for (let i=0;i<bytes.length;i+=9) controller.enqueue(bytes.subarray(i,i+9));
    controller.close();
  }});
  return new Response(stream,{headers:{'Content-Type':'audio/mpeg','Content-Length':String(bytes.length),ETag:'"recording"'}});
}
function request(range,tag) {
  const headers=new Headers();
  if (range) headers.set('Range','bytes='+range);
  if (tag) headers.set('If-Range',tag);
  return new Request('https://test.local/music/track.mp3',{headers});
}

test('HTML audio can request the header, tail, middle or rest of a track across chunk boundaries',async()=>{
  for (const [range,first,end] of [['0-0',0,1],['-5',42,47],['8-36',8,37],['9-17',9,18],['0-',0,47],['20-',20,47],['44-100',44,47]]) {
    const result=musicResponse(request(range),fullTrack());
    assert.equal(result.status,206);
    assert.equal(result.headers.get('Content-Type'),'audio/mpeg');
    assert.equal(result.headers.get('Content-Range'),'bytes '+first+'-'+(end-1)+'/47');
    assert.equal(result.headers.get('Content-Length'),String(end-first));
    assert.deepEqual(new Uint8Array(await result.arrayBuffer()),bytes.subarray(first,end));
  }
});

test('preserves upstream ranges, retries changed files in full and signals invalid offsets',async()=>{
  const partial=musicResponse(request('0-20'),fullTrack());
  assert.equal(musicResponse(request('0-20'),partial),partial);
  await partial.arrayBuffer();
  const changed=musicResponse(request('9-','"old"'),fullTrack());
  assert.equal(changed.status,200);
  assert.deepEqual(new Uint8Array(await changed.arrayBuffer()),bytes);
  const rejected=musicResponse(request('47-'),fullTrack());
  assert.equal(rejected.status,416);
  assert.equal(rejected.headers.get('Content-Range'),'bytes */47');
  const normal=musicResponse(request(),fullTrack());
  assert.equal(normal.headers.get('Accept-Ranges'),'bytes');
  assert.deepEqual(new Uint8Array(await normal.arrayBuffer()),bytes);
});

test('a streamed asset without a length header can seek using recorded sizes',async()=>{
  const source=fullTrack();
  source.headers.delete('Content-Length');
  const req=new Request('https://local.test/api/music/14-first-light.mp3',{headers:{Range:'bytes=8-23'}});
  const result=musicResponse(req,source);
  assert.equal(result.status,206);
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()),bytes.subarray(8,24));
});
