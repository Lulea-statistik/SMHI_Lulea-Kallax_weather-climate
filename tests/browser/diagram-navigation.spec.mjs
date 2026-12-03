import {test,expect} from '@playwright/test';
test('compact header and chart navigation follow selected page',async({page})=>{
 await page.goto('/index.html#snow',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#globalLoading')).toHaveClass(/is-hidden/,{timeout:90000});
 const links=page.locator('#diagramLinks a');
 await expect(links).toHaveText(['Medelsnödjup under snötäcksäsongen','Genomsnittligt snödjup per månad inom snötäcksäsongen','Största snödjup under snötäcksäsongen','Snötäckessäsongens längd'],{timeout:60000});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(4);
 if(await page.evaluate(()=>innerWidth>1100)){
  const brand=await page.locator('.brand').boundingBox(),menu=await page.locator('#topicMenu').boundingBox();
  expect(menu.x).toBeGreaterThanOrEqual(brand.x+brand.width-2);
  const first=await page.locator('#topicMenu button').first().boundingBox();
  expect(Math.abs(first.x-512)).toBeLessThanOrEqual(3);
  await page.setViewportSize({width:1600,height:900});
  await expect.poll(async()=>Math.abs((await page.locator('#topicMenu button').first().boundingBox()).x-first.x)).toBeLessThanOrEqual(2);
  await page.setViewportSize({width:1440,height:900});
  expect(Math.abs(brand.y+brand.height/2-menu.y-menu.height/2)).toBeLessThanOrEqual(3);
 }
 const hash=new URL(page.url()).hash;
 await links.nth(2).click();
 await expect.poll(()=>page.evaluate(()=>{
  const r=document.getElementById('diagram-snowMaxAnnual').getBoundingClientRect(),nav=document.getElementById('diagramNav');
  const offset=getComputedStyle(nav).position==='sticky'?nav.offsetHeight:0;
  const target=scrollY+r.top+r.height/2-(offset+(innerHeight-offset)/2);
  const max=document.documentElement.scrollHeight-innerHeight;
  return Math.abs(scrollY-Math.max(0,Math.min(max,target)));
 })).toBeLessThanOrEqual(5);
 expect(new URL(page.url()).hash).toBe(hash);
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.locator('#tabs button[data-page="zerocross"]').click();
 await expect(links.first()).toHaveText('Dygn med nollgenomgång per år');
 await page.locator('#topicMenu button').filter({hasText:'Översikt'}).click();
 await expect(page.locator('#diagramNav')).toBeHidden();
});
