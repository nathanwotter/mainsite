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
  await assertContained('#photo-a');
  await assertContained('#photo-stage');
  await page.locator('#photo-stage').click();
  await expect(page.locator('#navigation')).toBeVisible();
  await assertContained('#navigation');
  await assertContained('#photo-controls');
  await page.getByRole('button',{name:'Ambient Photos',exact:true}).click();
  await assertContained('.time-block');
  await assertContained('.weather-overlay');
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
