/* eslint-disable-next-line @typescript-eslint/no-unused-expressions -- Playwright CLI evaluates this file as a function expression. */
async page => {
  // playwright-cli run-code --filename=scripts/check-space-flight.js from a
  // local observatory. All keyboard, pointer, storage and camera tests use
  // independent browser contexts. No test needs a renderer debug hook.
  const origin = await page.evaluate(() => location.origin);
  const browser = page.context().browser();
  const errors = [], results = {};
  const logErrors = p => {
    p.setDefaultTimeout(18000);
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => {
      if (/ERROR: 0:|Kerr shader:|INVALID_OPERATION|WebGL: CONTEXT_LOST/.test(m.text())) errors.push(m.text().slice(0,200));
    });
  };
  const assert = (ok,message) => { if (!ok) throw Error(message); };
  const start = origin + '/observe?pos=-0.00012,0,0&view=0,0,48&atmosphere=space';
  const ready = p => p.locator('.snapshot-button:visible:enabled').first().waitFor();
  const lens = p => p.locator('.sky-compact-layer:visible').first().waitFor();
  const distance = p => p.locator('.flight-distance').evaluate(e => parseFloat(e.textContent));
  const saved = p => p.evaluate(() => {
    const params=new URL(location.href).searchParams;
    return {view:params.get('view').split(',').map(Number),pos:params.get('pos').split(',').map(Number),
      anchor:params.get('anchor'),lens:params.get('lens'),offset:params.get('offset')?.split(',').map(Number)};
  });
  const waitForStop = async p => {
    await p.waitForFunction(() => !document.querySelector('.course-light[data-running=true]'));
    // A stopped pose is coalesced into history, including the local offset.
    await p.waitForTimeout(320);
  };
  const pressUntil = async (p,key,condition) => {
    await p.keyboard.down(key);
    try { await p.waitForFunction(condition); } finally { await p.keyboard.up(key); }
    await waitForStop(p);
  };
  const discArea = async p => {
    await lens(p);
    // Measure the rendered image, not the FOV label or the visibility of a
    // potentially empty canvas. The crop avoids HUD controls and panels.
    const png=await p.screenshot({clip:{x:208,y:146,width:608,height:352}});
    return p.evaluate(async base64=>{
      const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
      const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
      const ctx=new OffscreenCanvas(bitmap.width,bitmap.height).getContext('2d');
      ctx.drawImage(bitmap,0,0);
      const pixels=ctx.getImageData(0,0,bitmap.width,bitmap.height).data;
      let warm=0;
      for(let i=0;i<pixels.length;i+=4){
        const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
        if (r>52 && r>1.15*g && g>b*1.03)warm++;
      }
      return warm;
    },png.toString('base64'));
  };
  const viewport={width:1024,height:720};
  const context=await browser.newContext({viewport,reducedMotion:'reduce'});
  try {
    const p=await context.newPage();
    logErrors(p);
    await p.goto(start);await ready(p);
    assert(!(await saved(p)).lens,'ordinary navigation entered the close-up');
    const far=await discArea(p);
    await pressUntil(p,'w',()=>parseFloat(document.querySelector('.flight-distance')?.textContent)<300);
    const near=await discArea(p);
    const pose=await saved(p);
    assert(near>2*far && far>100,'the disc must grow during a real approach: '+[far,near]);
    assert(pose.anchor==='sgr-a-star' && pose.view[2]===48 && !pose.lens,'manual flight changed the optics');
    await pressUntil(p,'s',()=>parseFloat(document.querySelector('.flight-distance').textContent)>680);
    const receded=await discArea(p);
    assert(receded<near*.6 && (await saved(p)).view[2]===48,'reverse flight failed to shrink the image');
    results.manual={far,near,receded};
    const lock=p.locator('.flight-lock');
    const fold=p.locator('.flight-fold');
    await fold.click();
    assert(!await p.locator('.flight-bar').isVisible() && await lock.isVisible(),'folding hid the navigation controls');
    await fold.click();
    await lock.click();
    const radius=await distance(p);
    await p.keyboard.down('e');
    await p.waitForTimeout(610);
    await p.keyboard.up('e');await waitForStop(p);
    const raised=await saved(p);
    assert(Math.abs(raised.pos[2])>1e-6 && Math.abs(radius-await distance(p))<1,'tracking lost the orbital radius');
    await p.mouse.move(400,312);await p.mouse.down();await p.mouse.move(531,283,{steps:4});await p.mouse.up();
    assert(await lock.getAttribute('aria-pressed')==='false','drag did not release tracking');
    await lock.click();
    await p.locator('.flight-course').getByRole('button',{name:'飞掠'}).click();
    await p.waitForFunction(()=>parseFloat(document.querySelector('.flight-distance').textContent)<213);
    await p.waitForFunction(()=>parseFloat(document.querySelector('.flight-distance').textContent)>310);
    await p.keyboard.press('Space');await waitForStop(p);
    const pass=await saved(p);
    assert(pass.view[0]!==raised.view[0] && !pass.lens,'flyby never turned back toward target');
    await p.reload();await lens(p);await ready(p);
    const reloaded=await saved(p);
    assert(reloaded.offset.every((x,i)=>x===pass.offset[i]),'local position did not survive reload');
    results.flyby=pass.view;
    await p.goto(origin+'/observe?lens=cygnus-x1&tilt=15&style=art');
    await lens(p);await ready(p);
    await p.locator('.compact-object-detail .begin-flight').click();
    await waitForStop(p);await lens(p);
    const detached=await saved(p);
    assert(detached.anchor==='cygnus-x1'&&!detached.lens,'close-up retained the old camera');
    await p.keyboard.down('a');await p.waitForTimeout(240);await p.keyboard.up('a');await waitForStop(p);
    const drifted=await saved(p);
    assert(drifted.offset.some((x,i)=>x!==detached.offset[i]),'microscopic motion was rounded away');
    await p.reload();await lens(p);
    const restored=await saved(p);
    assert(restored.offset.every((x,i)=>x===drifted.offset[i]),'X-1 lost sub-parsec precision');
    results.precision=restored.anchor;
    await p.locator('.planetarium-rail button').nth(4).click();
    await p.locator('.cosmos-grid:not(.compact-list) button').nth(1).click();
    await ready(p);
    const field=()=>p.locator('.detail-zoom .zoom-reset').evaluate(e=>parseFloat(e.textContent));
    const before=await field();
    await p.locator('.deep-sky-detail .star-centre').click();
    results.zoom=[before,await field()];
    assert(results.zoom[1]<before,'an atlas target could not zoom after flight');
    const sample=async (minimum=0)=>(await p.waitForFunction(minimum=>{
      const photo=document.querySelector('.sky-photo-layer');
      const ctx=photo.getContext('2d'),data=ctx.getImageData(0,0,photo.width,photo.height).data;
      let signal=0;
      for(let i=3;i<data.length;i+=28)if(data[i]>24)signal++;
      return signal>minimum && signal;
    },minimum)).jsonValue();
    // Stay in M87 after leaving the close-up. The Helix now subtends a few
    // hundredths of an arcsecond. The zoom must still affect real pixels.
    await p.goto(origin+'/observe?lens=m87-star&tilt=20&style=art');
    await lens(p);await ready(p);
    await p.locator('.compact-object-detail .begin-flight').click();
    await waitForStop(p);
    assert((await saved(p)).anchor==='m87-star','lost the M87 position');
    await p.locator('.planetarium-rail button').nth(4).click();
    await p.locator('.cosmos-grid:not(.compact-list) button').nth(1).click();
    await ready(p);
    const wide=await sample(),angle=await field();
    await p.locator('.deep-sky-detail .star-centre').click();
    await waitForStop(p);
    const narrow=await sample(wide),next=await field();
    results.m87={wide,narrow,angle,next};
    assert(wide>0 && narrow>wide*1.3 && next<angle && angle<.001,'bad M87 zoom '+JSON.stringify(results.m87));
    await p.goto(origin+'/observe?pos=-8649.124520033596,-206.93985291473763,-150.4024915591732&view=-150.92139870109676,-19.45465086166667,85&atmosphere=space');
    await ready(p);
    const initial=await sample();
    await p.keyboard.down('w');await p.waitForTimeout(455);await p.keyboard.up('w');await waitForStop(p);
    const inside=await sample();
    assert(inside>0 && initial>0 && inside!==initial,'volume did not respond to real translation');
    results.nebula=[initial,inside];
    await p.locator('.flight-exit button').first().click();
    await p.waitForFunction(()=>!document.querySelector('.flight-deck'));
    assert(Math.abs((await saved(p)).pos[0]+8649.12452)<.001,'failed to return to the departure site');
    // Start from coordinates, without selecting a star or an atlas entry.
    await p.goto(origin+'/observe?pos=-8276.097069852927,-0.9369778606415303,-0.04378358856113743&view=-46.06014412205519,-1.9271464067762836,30&atmosphere=space');
    await p.locator('.sky-neighbourhood:visible').waitFor();
    await p.mouse.click(viewport.width/2,viewport.height/2);
    const star=p.locator('.star-detail');
    const proximity=await star.locator('.current-photometry dd').first().innerText();
    assert(proximity.includes('AU') && parseFloat(proximity)>0,'close stellar distance rounded away');
    await star.locator('.fly-to button').last().click();
    await p.locator('.course-light[data-running=true]').waitFor();
    await p.keyboard.press('Space');await waitForStop(p);
    await p.locator('.flight-exit button').first().click();
    await p.locator('.planetarium-rail button').nth(4).click();
    await p.locator('.surface-list button').filter({hasText:'天狼星'}).click();
    await star.locator('.fly-to button').first().click();
    assert((await p.locator('.flight-course strong').innerText()).includes('天狼星'),'star atlas selected the wrong target');
    await p.keyboard.press('Space');
    results.star=proximity;
  } finally { await context.close(); }
  if(errors.length)throw Error(errors.join('\n'));
  return results;
}
