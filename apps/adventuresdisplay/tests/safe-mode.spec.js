import {test,expect} from '@playwright/test';

async function legacy(page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator,'userAgent',{get:()=> 'Mozilla/5.0 (iPad; CPU OS 15_8 like Mac OS X) AppleWebKit/605.1.15 Version/15.6 Mobile/15E148 Safari/604.1'});
    Object.defineProperty(navigator,'platform',{get:()=> 'iPad'});
    Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5});
    localStorage.setItem('adventuresdisplay.video-player.v1','compatibility');
  });
  await page.clock.install({time:new Date('2026-12-29T15:00:00Z')});
  await page.route('https://api.open-meteo.com/**',r=>r.abort());
}
function household(photos) { return {demo:false,photos,events:[],meals:[],preferences:{shuffle:false,interval:10,liveWeather:false,videos:true}}; }
test('legacy iPad skips inaccessible stills and videos after migration and keeps controls',async({page})=>{
  await legacy(page);
  let videoRequests=0,badRequests=0;
  await page.route('**/videos/**',r=>{videoRequests++;return r.abort();});
  await page.route('**/photos/broken.jpg',r=>{badRequests++;return r.fulfill({status:404,body:''});});
  await page.route('**/photos/lake.jpg',r=>r.fulfill({status:404,body:''}));
  await page.route('**/api/snapshot',r=>r.fulfill({json:household([{id:'bad',src:'/photos/broken.jpg'},{id:'video',type:'video',src:'/videos/coast-demo.mp4'},{id:'good',src:'/photos/coast.jpg'}])}));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-safe-frame','true');
  await expect(page.locator('#photo-empty')).toBeVisible();
  await page.clock.fastForward(12500);
  await expect.poll(()=>page.locator('.photo.active').evaluate(i=>i.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('#photo-empty')).toBeHidden();
  await page.clock.fastForward(40000);
  expect(badRequests).toBe(1);expect(videoRequests).toBe(0);
  await page.locator('#photo-stage').click();
  await expect(page.locator('#navigation')).toBeVisible();
});
test('a page startup failure exposes recovery and does not auto-reload in a loop',async({page})=>{
  await legacy(page);
  await page.route('**/app.js?*',r=>r.abort());
  await page.goto('/');
  await page.clock.runFor(40000);
  await expect(page.locator('#frame-recovery')).toBeVisible();
  await expect(page.locator('#frame-retry')).toBeVisible();
  const reloaded=page.waitForEvent('load');
  await page.clock.runFor(15000);
  await reloaded;
  const firstAttempt=await page.evaluate(()=>Number(localStorage.getItem('adventuresdisplay.recovery-at.v23'))||0);
  expect(firstAttempt).toBeGreaterThan(0);
  let furtherLoads=0;page.on('load',()=>furtherLoads++);
  await page.clock.runFor(60000);
  await expect(page.locator('#frame-recovery')).toBeVisible();
  expect(furtherLoads).toBe(0);
  expect(await page.evaluate(()=>Number(localStorage.getItem('adventuresdisplay.recovery-at.v23'))||0)).toBe(firstAttempt);
});
test('normal long suspension does not reset the running frame',async({page})=>{
  await legacy(page);
  await page.route('**/api/snapshot',r=>r.fulfill({json:{demo:true}}));
  await page.goto('/');
  await page.evaluate(()=>window.__pageMarker=123);
  await page.clock.fastForward(90000);
  expect(await page.evaluate(()=>window.__pageMarker)).toBe(123);
  await expect(page.locator('#frame-recovery')).toBeHidden();
});
