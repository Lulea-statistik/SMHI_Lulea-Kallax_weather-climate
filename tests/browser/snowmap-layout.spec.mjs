import {test,expect} from '@playwright/test';
test('snow map fills adjacent chart column on wide screens',async({page})=>{
  await page.goto('/index.html#snowmap?from=1990&to=2025&month=0&snowMapSource=grid&snowCoverageDenominator=all',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#snowMap')).toHaveClass(/leaflet-container/,{timeout:90000});
  await expect(page.locator('#globalLoading')).toHaveClass(/is-hidden/,{timeout:90000});
  await expect.poll(()=>page.evaluate(()=>{
    const card=document.querySelector('.snowmap-map-card').getBoundingClientRect();
    const stack=document.querySelector('.snowmap-chart-stack').getBoundingClientRect();
    const map=document.querySelector('#snowMap').getBoundingClientRect();
    return innerWidth>1049?Math.abs(card.bottom-stack.bottom)<=2&&map.height>=300:map.height>=520&&stack.top>=card.bottom;
  }),{timeout:15000}).toBe(true);
});
