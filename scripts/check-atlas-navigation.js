/* eslint-disable-next-line @typescript-eslint/no-unused-expressions -- Playwright CLI evaluates this file as a function expression. */
async page => {
  // Run from the origin of the local observatory with playwright-cli run-code --filename.
  // Use a private context so testing never changes the observer's saved view.
  const origin = await page.evaluate(() => location.origin);
  const context = await page.context().browser().newContext({
    viewport: { width: 1132, height: 760 }, reducedMotion: 'reduce',
  });
  const p = await context.newPage();
  p.setDefaultTimeout(20000);
  const results = [], errors = [];
  p.on('pageerror', error => errors.push(error.message));
  const atlas = () => p.locator('.planetarium-rail button').nth(4).click();
  const ready = () => p.locator('.snapshot-button:visible:enabled').first().waitFor();
  const sample = async minimum => {
    await ready();
    // A changing FOV label alone is insufficient. Count painted pixels and
    // make sure neither compact-object canvas still covers the photograph.
    const handle = await p.waitForFunction(min => {
      if ([...document.querySelectorAll('.sky-compact-layer')].some(c =>
        getComputedStyle(c).visibility === 'visible')) return false;
      const photo = document.querySelector('.sky-photo-layer');
      const pixels = photo.getContext('2d').getImageData(0, 0, photo.width, photo.height).data;
      let area = 0;
      for (let i = 3; i < pixels.length; i += 4 * 17) if (pixels[i] > 10) area++;
      return area > min && { area, field: parseFloat(document.querySelector('.detail-zoom .zoom-reset').textContent) };
    }, minimum, { polling: 120 });
    const result = await handle.jsonValue();
    await handle.dispose();
    return result;
  };
  try {
    await p.goto(origin + '/observe?pos=-454.8,0,0&view=2.2,-3.9,82');
    await ready();
    const site = await p.locator('.site-indicator').innerText();
    for (let i = 0; i < 8; i++) {
      await atlas();
      await p.locator('.compact-list button').nth(i % 3).click();
      await p.locator('.compact-object-detail .black-hole-views').first().locator('button').nth(i % 2).click();
      await p.locator('.sky-compact-layer:visible').first().waitFor();
      await ready();
      await atlas();
      await p.locator('.cosmos-grid:not(.compact-list) button').nth(i).click();
      const card = p.locator('.deep-sky-detail');
      const name = await card.locator('.star-detail-heading > div > h2').innerText();
      const before = await sample(100);
      await card.locator('.star-centre').click();
      const after = await sample(before.area * 1.25);
      if (!(after.field < before.field)) throw Error(name + ' did not zoom');
      if (await p.locator('.site-indicator').innerText() !== site) throw Error(name + ' changed observer site');
      if (await p.evaluate(() => new URL(location.href).searchParams.has('lens'))) throw Error(name + ' retained lens URL');
      if (i === 2) {
        await p.waitForFunction(() => {
          const params = new URL(location.href).searchParams;
          const field = parseFloat(document.querySelector('.detail-zoom .zoom-reset').textContent);
          return params.get('atlas') === 'm51' && Math.abs(Number(params.get('view').split(',')[2]) - field) < .005;
        });
        await p.reload();
        await card.waitFor();
        const restored = await sample(before.area * 1.25);
        if (restored.field !== after.field || await card.locator('.star-detail-heading > div > h2').innerText() !== name)
          throw Error('Reload lost the selected object or its zoom');
      }
      results.push({ name, before, after });
      await p.keyboard.press('Escape');
    }
    if (errors.length) throw Error(errors.join('\n'));
    return results;
  } finally {
    await context.close();
  }
}
