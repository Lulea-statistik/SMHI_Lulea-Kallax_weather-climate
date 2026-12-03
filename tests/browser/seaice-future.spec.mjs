import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const original=JSON.parse(readFileSync(new URL('../../docs/harmonized-seaice-profile.json',import.meta.url),'utf8'));
const latest=Math.max(...original.rows.filter(r=>r.mode==='all_values'&&r.source==='Copernicus'&&Number.isFinite(r.value)).map(r=>r.y));
const label=y=>y+'/'+String(y+1).slice(-2);
const period=y=>label(y-29)+'–'+label(y);
function futureProfile(){
  const data=structuredClone(original), y=latest+1;
  for(const mode of ['all_values','exclude_suspect']){
    const d=new Date(Date.UTC(y,7,1));
    d.setUTCDate(d.getUTCDate()+(8-d.getUTCDay())%7);
    while(d<new Date(Date.UTC(y+1,7,1))){
      const date=d.toISOString().slice(0,10), month=d.getUTCMonth()+1;
      const th=new Date(d);th.setUTCDate(th.getUTCDate()+3);
      const week=Math.ceil(((th-Date.UTC(th.getUTCFullYear(),0,1))/86400000+1)/7);
      const value=month===11?42:null;
      data.rows.push({y,mode,week,month,date,value,observed:value===null?null:date,source:value===null?null:'Copernicus'});
      d.setUTCDate(d.getUTCDate()+7);
    }
  }
  data.meta.copernicus_seasons++;
  return data;
}
async function mainPage(page){
  await page.goto('/index.html#seaice',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#page-seaice')).toBeVisible({timeout:60000});
  await expect(page.locator('#globalLoading')).toHaveClass(/is-hidden/,{timeout:90000});
  await expect.poll(()=>page.evaluate(()=>!!window.Chart?.getChart('iceClimateMain')&&!!window.Chart?.getChart('iceTrendMain')),{timeout:60000}).toBe(true);
}
async function checkWindow(page,y){
  await expect(page.locator('#iceClimateStart')).toHaveAttribute('max',String(y-29));
  await expect(page.locator('#iceClimateStart')).toHaveValue(String(y-29));
  await expect(page.locator('#iceClimateLabel')).toHaveText(period(y));
  await expect(page.locator('#iceTrendHeading')).toHaveText('Istäcke i Luleå Kommun 1960-'+(y+1));
  const result=await page.evaluate(()=>{
    const p=window.Chart.getChart('iceClimateMain'),t=window.Chart.getChart('iceTrendMain');
    return {last:t.data.labels.at(-1),blue:p.data.datasets.find(d=>d.borderColor==='#2563eb').label,
      months:p.scales.xMonths.ticks.map(t=>t.label).filter(Boolean)};
  });
  expect(result.last).toBe(label(y));
  expect(result.blue).toBe(label(y)+' (senaste år)');
  expect(result.months).toContain('Jan');
  expect(result.months).toContain('Nov');
}
test('published Copernicus data determines current climate window',async({page})=>{
  await mainPage(page);
  await checkWindow(page,latest);
});
test('synthetic future season extends trend and slider without publishing fixtures',async({page})=>{
  const data=futureProfile(), y=latest+1;
  await page.route('**/harmonized-seaice-profile.json',route=>route.fulfill({json:data}));
  await mainPage(page);
  await checkWindow(page,y);
  await page.locator('#iceTrendWindow').selectOption('1,2,3');
  const getLast=()=>page.evaluate(()=>window.Chart.getChart('iceTrendMain').data.datasets.find(d=>d.label==='Copernicus').data.at(-1));
  expect(await getLast()).toBeNull();
  await page.locator('#iceTrendWindow').selectOption('11');
  expect(await getLast()).toBe(42);
  const blue=await page.evaluate(()=>window.Chart.getChart('iceClimateMain').data.datasets.find(d=>d.borderColor==='#2563eb').data);
  expect(blue).toContain(42);
  expect(blue).toContain(null);
  await page.locator('#iceClimateStart').evaluate(el=>{el.value=String(Number(el.max)-1);el.dispatchEvent(new Event('input',{bubbles:true}));});
  await expect(page.locator('#iceClimateLabel')).toHaveText(period(latest));
  await expect.poll(()=>page.evaluate(()=>window.Chart.getChart('iceClimateMain').data.datasets.find(d=>d.borderColor==='#2563eb').label)).toBe(label(latest)+' (senaste år)');
  await expect(page.locator('#iceTrendHeading')).toHaveText('Istäcke i Luleå Kommun 1960-'+(y+1));
});
test('historical profile offers future climate windows',async({page})=>{
  const y=latest+1;
  await page.route('**/harmonized-seaice-profile.json',route=>route.fulfill({json:futureProfile()}));
  await page.goto('/historical-seaice.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#harmPeriod2')).toHaveValue(String(y-29),{timeout:60000});
  await expect(page.locator('#harmPeriod option').last()).toHaveText(period(y));
  await expect(page.locator('#harmPeriod2 option').last()).toHaveText(period(y));
  await expect.poll(()=>page.evaluate(()=>!!window.Chart?.getChart('harmProfile')),{timeout:60000}).toBe(true);
});

test('sea ice trend text matches plotted regression and filters',async({page})=>{
 await mainPage(page);
 const rates=page.locator('#iceTrendRates');
 for(const source of ['combined','BASIS','Copernicus']){
  await page.locator('#iceTrendSource').selectOption(source);
  await page.locator('#iceTrendWindow').selectOption('1,2,3');
  const expected=await page.evaluate(()=>{
   const c=window.Chart.getChart('iceTrendMain');
   return c.data.datasets.filter(d=>d.label.startsWith('Linjär trend – ')).map(d=>{
    const p=d.data.map((v,i)=>[i,v]).filter(([,v])=>Number.isFinite(v));
    const rate=(p.at(-1)[1]-p[0][1])/(p.at(-1)[0]-p[0][0])*10;
    const abs=Math.round(Math.abs(rate)*100)/100;
    return {name:d.label.slice('Linjär trend – '.length),value:(abs===0?'':rate<0?'−':'+')+abs.toLocaleString('sv-SE',{minimumFractionDigits:2,maximumFractionDigits:2})};
   });
  });
  expect(expected.length).toBeGreaterThan(0);
  for(const e of expected)await expect(rates).toContainText(e.name+': Från');
  for(const e of expected)await expect(rates).toContainText(e.value+' procentenheter per 10 år');
 }
 const before=await rates.innerText();
 await page.locator('#iceTrendLine').uncheck();
 await expect(rates).toHaveText(before.replace(/\s+/g,' '));
 await page.locator('#iceTrendWindow').selectOption('2,3');
 await expect(rates).not.toHaveText(before.replace(/\s+/g,' '));
});
