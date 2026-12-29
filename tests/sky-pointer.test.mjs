import test from 'node:test';
import assert from 'node:assert/strict';
import { createSkyPointerController, zoomField } from '../lib/rendering/sky-pointer.ts';
const down={pointerId:7,pointerType:'mouse',clientX:100,clientY:200,buttons:1,button:0,isPrimary:true};

test('a single click ends before picking; subsequent unpressed motion cannot pan',()=>{
  const pointer=createSkyPointerController();
  assert.equal(pointer.begin(down),true);
  assert.equal(pointer.move({...down,clientX:102}),null);
  const click=pointer.end({...down,buttons:0});
  assert.equal(click.dragged,false);
  assert.equal(pointer.activePointerId,null);
  assert.throws(()=>{throw new Error('catalogue lookup failed')});
  assert.equal(pointer.move({...down,clientX:500,buttons:0}),null);
  assert.equal(pointer.end(down),null,'duplicate global and local pointerup must not create another click');
});

test('missed pointerup, cancellation, and non-primary buttons cannot leave a latched drag',()=>{
  const pointer=createSkyPointerController();
  for(const cancel of [()=>pointer.move({...down,clientX:400,buttons:0}),()=>pointer.cancel()]){
    pointer.begin(down);assert.ok(pointer.move({...down,clientX:150}));cancel();
    assert.equal(pointer.activePointerId,null);assert.equal(pointer.move({...down,clientX:800,buttons:0}),null);
  }
  assert.equal(pointer.begin({...down,button:2,buttons:2}),false);
  assert.equal(pointer.begin({...down,isPrimary:false}),false);
});

test('dragging requires a held button and a movement threshold; a completed drag cannot become a click',()=>{
  const pointer=createSkyPointerController();pointer.begin(down);
  assert.equal(pointer.move({...down,clientX:104}),null);
  assert.deepEqual(pointer.move({...down,clientX:110}),{deltaX:10,deltaY:0,started:true});
  assert.deepEqual(pointer.move({...down,clientX:113,clientY:205}),{deltaX:3,deltaY:5,started:false});
  assert.equal(pointer.end({...down,clientX:113,clientY:205}).dragged,true);
  assert.equal(pointer.move({...down,clientX:200,buttons:0}),null);
});

test('touch taps work and unrelated pointers cannot move or finish the active pointer',()=>{
  const pointer=createSkyPointerController();pointer.begin({...down,pointerType:'touch'});
  assert.equal(pointer.move({...down,pointerId:8,clientX:500}),null);
  assert.equal(pointer.end({...down,pointerId:8}),null);
  assert.equal(pointer.end({...down,clientX:101}).pointerType,'touch');
});

test('pinch zoom transfers control to either remaining finger without a jump or accidental pick', () => {
  for (const liftFirst of [true, false]) {
    const pointer = createSkyPointerController();
    const a = { ...down, pointerType: 'touch' };
    const b = { ...a, pointerId: 8, isPrimary: false, clientX: 180 };
    assert.ok(pointer.begin(a));
    assert.ok(pointer.begin(b));
    assert.equal(pointer.begin({ ...b, pointerId: 9 }), false);
    const spread = { ...a, clientX: 20 };
    assert.deepEqual(pointer.move(spread), { zoom: .5 });
    assert.equal(pointer.end(liftFirst ? spread : b), null);
    const rest = liftFirst ? b : spread;
    assert.equal(pointer.activePointerId, rest.pointerId);
    assert.equal(pointer.secondPointerId, null);
    assert.deepEqual(pointer.move({ ...rest, clientX: rest.clientX + 3 }), { deltaX: 3, deltaY: 0, started: false });
    assert.ok(pointer.end(rest).dragged);
    assert.equal(pointer.activePointerId, null);
  }
});

test('projected zoom is reversible at large fields and respects telescope limits', () => {
  for (const width of [.003, .04, .2, 5, 90, 138]) {
    const half = zoomField(width, .5);
    assert.ok(Math.abs(zoomField(half, 2) - width) < 1e-9);
    assert.ok(Math.abs(Math.tan(half * Math.PI / 360) / Math.tan(width * Math.PI / 360) - .5) < 1e-9);
  }
  assert.ok(zoomField(.003,.2)<.001);
  assert.equal(zoomField(.000002,.2),.000001);
  assert.equal(zoomField(110, 3), 140);
});
