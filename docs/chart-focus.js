/* Chart focus: move the existing chart card, preserving its live chart and data. */
(() => {
  const dialog=document.createElement('dialog');
  dialog.className='chart-focus-dialog';dialog.setAttribute('aria-label','Diagram i fokusläge');
  const close=document.createElement('button');close.type='button';close.className='chart-focus-close';close.textContent='Stäng fokusläge';
  dialog.append(close);document.body.append(dialog);
  let card=null,placeholder=null,trigger=null;
  const resizeCard=target=>requestAnimationFrame(()=>{target?.querySelectorAll('canvas').forEach(c=>Chart.getChart(c)?.resize());if(target?.querySelector('#seaIceMap')&&typeof seaIceLeafletMap!=='undefined'&&seaIceLeafletMap)seaIceLeafletMap.invalidateSize({pan:false});});
  const restore=()=>{if(!card)return;const old=card;placeholder.replaceWith(old);placeholder=null;card=null;dialog.classList.remove('seaice-focus-dialog');resizeCard(old);requestAnimationFrame(()=>trigger?.focus());};
  close.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',restore);
  dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
  document.querySelectorAll('.chart-card').forEach(c=>{
    const isSeaIce=Boolean(c.querySelector('#seaIceMap'));
    if(!isSeaIce&&(!c.querySelector('canvas')||c.querySelector('.seaice-map')))return;
    const button=document.createElement('button');button.type='button';button.className='chart-focus-button';button.textContent='Fokusläge';
    button.setAttribute('aria-label','Fokusläge: '+(c.querySelector('h2')?.textContent||'diagram'));
    c.prepend(button);button.addEventListener('click',()=>{if(card)return;card=c;trigger=button;placeholder=document.createElement('div');placeholder.style.minHeight=c.offsetHeight+'px';c.replaceWith(placeholder);dialog.classList.toggle('seaice-focus-dialog',isSeaIce);dialog.append(c);dialog.showModal();resizeCard(c);});
  });
  if(window.Chart){Chart.defaults.font.family='Inter, system-ui, sans-serif';Chart.defaults.font.size=13;Chart.defaults.locale='sv-SE';}
})();
