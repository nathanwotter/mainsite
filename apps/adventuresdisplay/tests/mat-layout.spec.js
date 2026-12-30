import { test, expect } from '@playwright/test';

test('centered mat opening contains photos, controls, overlays and scrollable pages', async ({ page }) => {
  // Explicitly synthetic data; this test never requests the household snapshot.
  await page.route('**/api/snapshot', route => route.fulfill({ json: {demo:true} }));
  await page.route('https://api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  const coarse = await page.evaluate(() => matchMedia('(any-pointer:coarse)').matches);
  const b = await page.locator('#board').boundingBox();
  if (!coarse) {
    expect(b).toEqual({x:0,y:0,width:1024,height:768});
    return;
  }
  expect(b).toEqual({x:21,y:34,width:982,height:700});
  const assertContained = async selector => {
    const box = await page.locator(selector).boundingBox();
    expect(box).not.toBeNull();
    expect(box.x).toBeGreaterThanOrEqual(b.x);
    expect(box.y).toBeGreaterThanOrEqual(b.y);
    expect(box.x+box.width).toBeLessThanOrEqual(b.x+b.width+1);
    expect(box.y+box.height).toBeLessThanOrEqual(b.y+b.height+1);
  };
  expect(await page.locator('#photo-a').boundingBox()).toEqual({x:13,y:26,width:998,height:716});
  expect(await page.locator('#photo-stage').boundingBox()).toEqual({x:0,y:0,width:1024,height:768});
  await expect(page.locator('#photo-a')).toHaveCSS('object-fit','cover');
  await expect.poll(()=>page.locator('#photo-a').evaluate(i=>i.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('#photo-empty')).toBeHidden();
  await page.screenshot({path:'test-results/mat-auto-full-bleed-pure.png'});
  await page.locator('#photo-stage').click();
  await expect(page.locator('#navigation')).toBeVisible();
  await assertContained('#navigation');
  await assertContained('#photo-controls');
  await page.getByRole('button',{name:'Ambient Photos',exact:true}).click();
  await assertContained('.time-block');
  await assertContained('.weather-overlay');
  await assertContained('#overlays');
  expect(await page.locator('#photo-stage').boundingBox()).toEqual({x:0,y:0,width:1024,height:768});
  await page.screenshot({path:'test-results/mat-auto-full-bleed-ambient.png'});
  await page.locator('#photo-stage').click();
  await page.getByRole('button',{name:'Today',exact:true}).click();
  await expect(page.locator('#today')).toBeVisible();
  await assertContained('#today');
  await expect(page.locator('#today')).toHaveCSS('overflow-y','auto');
  await page.locator('#today').click();
  await page.getByRole('button',{name:'Weekly Outlook',exact:true}).click();
  await expect(page.locator('#week')).toBeVisible();
  await assertContained('#week');
  await page.locator('#week').click();
  await page.getByRole('button',{name:'Display',exact:true}).click();
  await expect(page.locator('#preferences')).toBeVisible();
  await assertContained('#preferences .preferences');
  await expect(page.locator('#preferences .preferences')).toHaveCSS('overflow','auto');
  await page.getByRole('button',{name:'Close preferences',exact:true}).click();
  for (const height of [748,720]) {
    await page.setViewportSize({width:1024,height});
    expect(await page.locator('#board').boundingBox()).toEqual({x:21,y:34,width:982,height:height-68});
    expect(await page.locator('#photo-stage').count()).toBe(1);
  }
  await page.setViewportSize({width:844,height:390});
  expect(await page.locator('#board').boundingBox()).toEqual({x:0,y:0,width:844,height:390});
});

test('manually selected mat sizing works for nonstandard viewport and persists after reload',async({page})=>{
 await page.route('**/api/snapshot',r=>r.fulfill({json:{demo:false,photos:[{id:'fixture',src:'/photos/coast.jpg'}],events:[],meals:[],preferences:{matMode:'auto',liveWeather:false}}}));
 await page.route('https://api.open-meteo.com/**',r=>r.abort());
 await page.setViewportSize({width:1180,height:820});
 await page.goto('/');
 await expect(page.locator('#demo-status')).toBeHidden();
 await page.locator('#photo-stage').click();
 await page.getByRole('button',{name:'Display',exact:true}).click();
 await page.getByLabel('Physical frame opening').selectOption('framed'); await page.getByLabel('Photo layout').selectOption('cover');
 await page.getByRole('button',{name:'Save preferences'}).click();
 await expect(page.locator('html')).toHaveAttribute('data-mat-mode','framed');
 const box=await page.locator('#board').boundingBox();
 expect(Math.abs(box.x-1180*.0205)).toBeLessThan(1);
 expect(Math.abs(box.y-820*.0443)).toBeLessThan(1);
 const photo=await page.locator('#photo-stage').boundingBox();expect(photo).toEqual({x:0,y:0,width:1180,height:820});
 await expect(page.locator('.photo.active')).toHaveCSS('object-fit','cover'); const media=await page.locator('.photo.active').boundingBox(); expect(Math.abs(media.x-(box.x-8))).toBeLessThan(1); expect(Math.abs(media.y-(box.y-8))).toBeLessThan(1); expect(Math.abs(media.width-(box.width+16))).toBeLessThan(1); expect(Math.abs(media.height-(box.height+16))).toBeLessThan(1);
 await expect.poll(()=>page.locator('.photo.active').evaluate(i=>i.naturalWidth)).toBeGreaterThan(0);
 await expect(page.locator('#photo-empty')).toBeHidden();
 await page.locator('#photo-stage').click(); await page.getByRole('button',{name:'Ambient Photos',exact:true}).click();
 const weather=await page.locator('.weather-overlay').boundingBox(),clock=await page.locator('.time-block').boundingBox();
 expect(weather.x+weather.width).toBeLessThanOrEqual(box.x+box.width+1);expect(clock.x).toBeGreaterThanOrEqual(box.x);
 await page.screenshot({path:'test-results/mat-explicit-full-bleed-ambient.png'});
 await page.reload();
 await expect(page.locator('#demo-status')).toBeHidden();
 await expect(page.locator('html')).toHaveAttribute('data-mat-mode','framed');
 const snapshot=page.waitForResponse('**/api/snapshot'); await page.evaluate(()=>window.dispatchEvent(new Event('online'))); await snapshot;
 await expect(page.locator('html')).toHaveAttribute('data-mat-mode','framed'); await expect(page.locator('.photo.active')).toHaveCSS('object-fit','cover'); await page.locator('#photo-stage').click(); await page.getByRole('button',{name:'Display',exact:true}).click(); await page.getByLabel('Photo layout').selectOption('contain'); await page.getByRole('button',{name:'Save preferences'}).click(); await expect(page.locator('.photo.active')).toHaveCSS('object-fit','contain'); const fit=await page.locator('.photo.active').boundingBox(); expect(Math.abs(fit.x-box.x)).toBeLessThan(1); expect(Math.abs(fit.width-box.width)).toBeLessThan(1); await page.reload(); await expect(page.locator('.photo.active')).toHaveCSS('object-fit','contain');
});

test('mixed album retains every portrait edge and restores landscape bleed on each layer', async ({ page }) => {
  await page.emulateMedia({reducedMotion:'reduce'});
  const coarse = await page.evaluate(()=>matchMedia('(any-pointer:coarse)').matches);
  await page.addInitScript(({matMode})=>{
    localStorage.setItem('adventuresdisplay.preferences.v3', JSON.stringify({matMode, fit:'cover'}));
    localStorage.setItem('adventuresdisplay.photo-fit.v25', 'cover');
  },{matMode:coarse?'auto':'framed'});
  const photos = [
    {id:'fixture-portrait',src:'/fixture-portrait.svg'},
    {id:'fixture-landscape',src:'/fixture-landscape.svg'},
    {id:'fixture-portrait-2',src:'/fixture-portrait2.svg'}
  ];
  await page.route('**/api/snapshot', r=>r.fulfill({json:{demo:false,photos,events:[],meals:[],preferences:{shuffle:false,liveWeather:false,pure:true,ambient:false,videos:false,night:false}}}));
  await page.route('https://api.open-meteo.com/**', r=>r.abort());
  const image=(width,height)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'"><rect width="100%" height="100%" fill="#1188ff"/><rect width="100%" height="13%" fill="#ee2200"/><rect y="87%" width="100%" height="13%" fill="#22cc44"/></svg>';
  await page.route('**/fixture-portrait.svg',r=>r.fulfill({contentType:'image/svg+xml',body:image(600,900)}));
  await page.route('**/fixture-portrait2.svg',r=>r.fulfill({contentType:'image/svg+xml',body:image(900,1600)}));
  await page.route('**/fixture-landscape.svg',r=>r.fulfill({contentType:'image/svg+xml',body:image(1600,900)}));
  await page.goto('/');
  const active=page.locator('.photo.active');
  const bounds=await page.locator('#board').boundingBox();
  const near=(a,b)=>expect(Math.abs(a-b)).toBeLessThan(1);
  async function assertFit(src,portrait){
    await expect(active).toHaveAttribute('src',src);
    await expect(active).toHaveCSS('object-fit',portrait?'contain':'cover');
    await expect.poll(()=>active.evaluate(n=>[n.naturalWidth,n.naturalHeight].every(v=>v>0))).toBe(true);
    const box=await active.boundingBox(), bleed=portrait?0:8;
    near(box.x,bounds.x-bleed);near(box.y,bounds.y-bleed);
    near(box.width,bounds.width+2*bleed);near(box.height,bounds.height+2*bleed);
    await expect(page.locator('#photo-empty')).toBeHidden();
  }
  await assertFit(photos[0].src,true);
  await page.locator('#photo-stage').click();
  await page.getByRole('button',{name:'Next photo'}).click();
  await assertFit(photos[1].src,false);
  await page.getByRole('button',{name:'Next photo'}).click();
  await assertFit(photos[2].src,true);
  await page.setViewportSize({width:390,height:844});
  await expect(active).toHaveCSS('object-fit','cover'); // unframed behavior unchanged
  await page.setViewportSize({width:1024,height:768});
  await assertFit(photos[2].src,true);
  await page.reload();
  await assertFit(photos[0].src,true);
});