import test from 'node:test';
import assert from 'node:assert/strict';
import { stationCamera, tourStops } from '../lib/rendering/sky-tour.ts';
import { projectDeepSkyImageSources } from '../lib/rendering/deep-sky-image-catalog.ts';

test('the itinerary places each photograph on the optical axis from different viewpoints', () => {
  const eyes = [{ x: -8277, y: 0, z: 0 }, { x: -4800, y: 200, z: 1400 },
    {x:-3244.0414759888235,y:0,z:0}, {x:24000,y:0,z:0}, {x:8277,y:0,z:0}, {x:-8277,y:0,z:-3000}];
  const ids = new Set();
  for (const [i, stop] of tourStops.entries()) {
    assert.ok(stop.note.zh && stop.note.en && stop.name.zh && stop.name.en);
    assert.ok(stop.image.imagePath && stop.image.sourcePage && stop.image.creditShort);
    ids.add(stop.id);
    for (const [width, height] of [[390, 844], [1440, 900], [844, 390]]) {
      for (const eye of eyes) {
        const view = stationCamera(i, eye, width / height);
        const [image] = projectDeepSkyImageSources([stop.image], eye, view, width, height);
        assert.ok(image, stop.id);
        assert.ok(Math.abs(image.canvasX - width / 2) < .01, stop.id);
        assert.ok(Math.abs(image.canvasY - height / 2) < .01, stop.id);
        const {imageRightCanvasX:rx,imageRightCanvasY:ry,imageDownCanvasX:dx,imageDownCanvasY:dy}=image;
        const w=Math.hypot(rx,ry), h=Math.hypot(dx,dy);
        const ratio=stop.image.majorPhysicalDiameterParsec / stop.image.minorPhysicalDiameterParsec;
        assert.ok(rx*dy-ry*dx>0, stop.id+' must not be mirrored');
        assert.ok(Math.abs(w/h-ratio)<1e-5, stop.id+' must retain its on-axis aspect ratio');
        assert.ok(Math.abs(rx*dx+ry*dy)<1e-5*w*h, stop.id+' must not shear');
        assert.ok(view.horizontalFieldOfViewDegrees >= .001 && view.horizontalFieldOfViewDegrees <= 120);
      }
    }
  }
  assert.equal(ids.size, 8);
});

test('the tour widens its horizontal field on landscape displays and handles the centre of a target', () => {
  const eye = { x: -8277, y: 0, z: 0 };
  assert.ok(stationCamera(0, eye, 2).horizontalFieldOfViewDegrees > stationCamera(0, eye, .5).horizontalFieldOfViewDegrees);
  const inside = stationCamera(0, tourStops[0].image.positionParsec, 1);
  assert.equal(inside.horizontalFieldOfViewDegrees, 120);
  assert.ok(Object.values(inside).every(Number.isFinite));
});

test('the Whirlpool companion is clear of the tour caption and bottom vignette', () => {
  const i = tourStops.findIndex(stop => stop.id === 'm51');
  const eye = { x: -8277, y: 0, z: 0 };
  for (const [width, height] of [[390, 844], [1440, 900], [844, 390]]) {
    const view = stationCamera(i, eye, width / height);
    const [image] = projectDeepSkyImageSources([tourStops[i].image], eye, view, width, height);
    // NGC 5195 is near (80%, 38%) in the source photo. The two axes below are half extents.
    const y = image.canvasY + .6 * image.imageRightCanvasY - .24 * image.imageDownCanvasY;
    assert.ok(y < height * .78, 'companion should be above the lower overlay');
    assert.ok(y > height / 2 + .18 * Math.min(width, height), 'retain detail in the pair');
  }
});
