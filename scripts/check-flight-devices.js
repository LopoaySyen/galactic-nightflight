/* eslint-disable-next-line @typescript-eslint/no-unused-expressions -- Playwright CLI evaluates this file as a function expression. */
async page => {
  const browser=page.context().browser(),origin=await page.evaluate(()=>location.origin);
  const start=origin+'/observe?pos=-0.00012,0,0&view=0,0,48&atmosphere=space';
  const results={},errors=[];
  const touch=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  try{
    const p=await touch.newPage();
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(15000);
    await p.goto(start);await p.locator('.flight-trigger').tap();
    await p.locator('.sky-compact-layer:visible').first().waitFor();
    const cdp=await touch.newCDPSession(p);
    const input=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
    const w=await p.locator('.thrust-w').boundingBox();
    const thrust={id:0,x:w.x+w.width/2,y:w.y+w.height/2};
    const range=()=>p.locator('.flight-distance').evaluate(e=>parseFloat(e.textContent));
    const before=await range();
    await input('touchStart',[thrust]);
    await p.waitForFunction(()=>document.querySelector('.thrust-w').getAttribute('aria-pressed')==='true');
    await input('touchStart',[thrust,{id:1,x:130,y:308}]);
    for(let k=1;k<=6;k++)await input('touchMove',[thrust,{id:1,x:130+15*k,y:308+5*k}]);
    await input('touchEnd',[{id:1,x:220,y:338}]);
    await p.waitForTimeout(180);
    if(await p.locator('.thrust-w').getAttribute('aria-pressed')!=='true')throw Error('steering cancelled thrust');
    await input('touchEnd',[]);
    await p.waitForTimeout(470);
    const after=await range();
    const [view,pos]=await p.evaluate(()=>{
      const q=new URL(location.href).searchParams;
      return ['view','pos'].map(key=>q.get(key).split(',').map(Number));
    });
    if(!(after<before && Math.abs(view[0])>2 && view[2]===48 && Math.abs(pos[1])>1e-7 && Math.abs(pos[2])>1e-7))throw Error('two-finger flight: '+[after,before,view,pos]);
    if(await p.locator('.thrust-w').getAttribute('aria-pressed')!=='false')throw Error('stuck control');
    results.steering={before,after,view};
    for(const [width,height] of [[320,640],[390,844],[844,390],[768,1024],[1280,720]]){
      await p.setViewportSize({width,height});
      await p.waitForTimeout(100);
      const clipped=await p.locator('.flight-deck button:visible').evaluateAll(buttons=>buttons.filter(b=>{
        const a=b.getBoundingClientRect(),centre=document.elementFromPoint(a.x+a.width/2,a.y+a.height/2);
        return a.x<0||a.right>innerWidth||a.y<0||a.bottom>innerHeight||!b.contains(centre);
      }).map(b=>b.outerHTML.slice(0,70)));
      if(clipped.length)throw Error(width+' covered buttons '+JSON.stringify(clipped));
    }
    results.layouts=5;
  }finally{await touch.close();}
  const software=await browser.newContext({viewport:{width:880,height:650},reducedMotion:'reduce'});
  try{
    // Emulate the absence of float render targets only on the Kerr canvas.
    // The normal fallback still downloads and runs the shipped C++ kernel.
    await software.addInitScript(()=>{
      const get=WebGL2RenderingContext.prototype.getExtension;
      WebGL2RenderingContext.prototype.getExtension=function(name){
        if(this.canvas.classList?.contains('sky-compact-layer') && name==='EXT_color_buffer_float')return null;
        return get.call(this,name);
      };
    });
    const p=await software.newPage();
    p.setDefaultTimeout(25000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(start);
    const layer=p.locator('.software-lens:visible');
    await layer.waitFor();
    await p.locator('.snapshot-button:enabled').first().waitFor();
    const sample=()=>layer.evaluate(c=>{
      const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let disk=0,clear=0;
      for(let i=0;i<pixels.length;i+=4){
        if(pixels[i+3]===0)clear++;
        else if(pixels[i]>50 && pixels[i]>pixels[i+1]*1.1)disk++;
      }
      return {disk,clear,width:c.width};
    });
    const before=await sample();
    await p.keyboard.down('w');
    await p.waitForFunction(width=>document.querySelector('.software-lens').width<width,before.width);
    const moving=await sample();
    await p.keyboard.up('w');
    await p.locator('.snapshot-button:enabled').first().waitFor();
    const after=await sample();
    if(!(before.disk>20&&before.clear>100&&moving.disk>0&&after.disk>before.disk&&after.width===before.width))
      throw Error('WASM moving preview '+JSON.stringify([before,moving,after]));
    results.software={before,moving,after};
  } finally {await software.close();}
  if(errors.length)throw Error(errors.join('\n'));
  return results;
}
