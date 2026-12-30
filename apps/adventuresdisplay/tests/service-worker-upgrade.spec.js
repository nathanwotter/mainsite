
import {test,expect} from '@playwright/test';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';

test.use({serviceWorkers:'allow'});
test('online v25 client reloads into v26, activates waiting worker and preserves auth',async({page,context})=>{
 const root = new URL('../public/',import.meta.url);
 const old = "self.addEventListener('install',e=>e.waitUntil(caches.open('adventuresdisplay-demo-v25').then(c=>c.put('/old-shell',new Response('old')))));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>{if(e.request.method==='GET')e.respondWith(fetch(e.request));});";
 let version=25;
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  res.setHeader('Cache-Control','no-store');
  try{
   if(path==='/sw.js'&&version===25){res.setHeader('Content-Type','text/javascript');res.end(old);return;}
   if(path==='/api/snapshot'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({demo:false,offlineKey:'a'.repeat(64),offlineLeaseUntil:Date.now()+3600000,photos:[],events:[],meals:[],preferences:{liveWeather:false}}));return;}
   if(path.startsWith('/api/')){res.writeHead(404);res.end();return;}
   if(path==='/'&&version===25){res.setHeader('Content-Type','text/html');res.end('<script>navigator.serviceWorker.register("/sw.js");localStorage.setItem("fixture-auth","keep");</script><h1>Legacy kiosk-25 fixture</h1>');return;}
   const name=path==='/'?'index.html':path.slice(1);
   const types={js:'text/javascript',html:'text/html',css:'text/css',jpg:'image/jpeg',png:'image/png',mp4:'video/mp4',webmanifest:'application/manifest+json'};
   const body=await readFile(new URL(name,root));
   res.setHeader('Content-Type',types[name.split('.').pop()]||'application/octet-stream');res.end(body);
  }catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 try {
  await context.route('https://api.open-meteo.com/**',r=>r.abort());
  await context.addCookies([{name:'fixture_session',value:'keep',url:origin,httpOnly:true}]);
  await page.goto(origin);
  await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
  await page.evaluate(async()=>{const c=await caches.open('adventuresdisplay-household-'+'a'.repeat(64));await c.put('/fixture-private-marker',new Response('keep'));});
  version=26;
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-display-version','kiosk-26');
  await expect.poll(()=>page.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting)).toBe(true);
  await page.locator('#photo-stage').click();
  await page.getByRole('button',{name:'Display',exact:true}).click();
  await expect(page.locator('#player-info')).toContainText('kiosk-26');
  await page.locator('#playback-diagnostics').locator('..').locator('summary').click();
  await expect(page.locator('#playback-diagnostics')).toContainText('update waiting');
  await Promise.all([page.waitForNavigation({waitUntil:'load'}),page.getByRole('button',{name:'Reload display',exact:true}).first().click()]);
  await expect.poll(()=>page.evaluate(async()=>{const registration=await navigator.serviceWorker.getRegistration();return !!registration.active&&!registration.waiting;})).toBe(true);
  await expect(page.locator('html')).toHaveAttribute('data-display-version','kiosk-26');
  await expect.poll(()=>page.evaluate(async()=>!(await caches.keys()).includes('adventuresdisplay-demo-v25'))).toBe(true);
  expect(await page.evaluate(()=>localStorage.getItem('fixture-auth'))).toBe('keep');
  expect((await context.cookies(origin)).find(c=>c.name==='fixture_session').value).toBe('keep');
  expect(await page.evaluate(async()=>(await caches.keys()).includes('adventuresdisplay-household-'+'a'.repeat(64)))).toBe(true);
  await page.locator('#photo-stage').click(); await page.getByRole('button',{name:'Display',exact:true}).click(); await page.locator('#playback-diagnostics').locator('..').locator('summary').click(); await expect(page.locator('#playback-diagnostics')).toContainText('Service worker: kiosk-26');
 }finally{await new Promise(r=>server.close(r));}
});
