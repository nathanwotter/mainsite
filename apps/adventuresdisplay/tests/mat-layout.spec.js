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
