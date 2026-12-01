/* Chart focus: move the existing chart card, preserving its live chart and data. */
(() => {
  const dialog=document.createElement('dialog');
  dialog.className='chart-focus-dialog';dialog.setAttribute('aria-label','Diagram i fokusläge');
  const close=document.createElement('button');close.type='button';close.className='chart-focus-close';close.textContent='Stäng fokusläge';
  dialog.append(close);document.body.append(dialog);
  let card=null,placeholder=null,trigger=null;
  const mapFor=target=>{
    if(!target)return null;
    if(target.querySelector('#seaIceMap'))return typeof seaIceLeafletMap==='undefined'?null:seaIceLeafletMap;
    if(target.querySelector('#snowMap'))return typeof snowMapLeaflet==='undefined'?null:snowMapLeaflet;
    if(target.querySelector('#lightningMap'))return typeof lightningMapLeaflet==='undefined'?null:lightningMapLeaflet;
    if(target.querySelector('#algaeMap'))return typeof algaeLeafletMap==='undefined'?null:algaeLeafletMap;
    return null;
  };
  const captureView=target=>{
    const map=mapFor(target);
    try{return map?{center:map.getCenter(),zoom:map.getZoom()}:null;}catch{return null;}
  };
  const resizeCard=(target,view)=>requestAnimationFrame(()=>{
    target?.querySelectorAll('canvas').forEach(c=>window.Chart?.getChart(c)?.resize());
    const map=mapFor(target);
    if(!map)return;
    map.invalidateSize({pan:true,animate:false});
    if(view)map.setView(view.center,view.zoom,{animate:false,reset:true});
  });
  const restore=()=>{
    if(!card)return;
    const old=card,view=captureView(old);
    placeholder.replaceWith(old);placeholder=null;card=null;
    dialog.classList.remove('map-focus-dialog');
    resizeCard(old,view);requestAnimationFrame(()=>trigger?.focus());
  };
  close.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',restore);
  dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
  document.querySelectorAll('.chart-card').forEach(c=>{
    const isMap=Boolean(c.querySelector('#seaIceMap,#snowMap,#lightningMap,#algaeMap'));
    if(!isMap&&(!c.querySelector('canvas')||c.querySelector('.seaice-map')))return;
    const button=c.querySelector(':scope > .chart-focus-button')||document.createElement('button');button.type='button';button.className='chart-focus-button';button.textContent='Fokusläge';
    button.setAttribute('aria-label','Fokusläge: '+(c.querySelector('h2')?.textContent||'diagram'));
    if(!button.parentElement)c.prepend(button);button.addEventListener('click',()=>{if(card)return;const view=captureView(c);card=c;trigger=button;placeholder=document.createElement('div');placeholder.style.minHeight=c.offsetHeight+'px';c.replaceWith(placeholder);dialog.classList.toggle('map-focus-dialog',isMap);dialog.append(c);dialog.showModal();resizeCard(c,view);});
  });
  if(window.Chart){Chart.defaults.font.family='Inter, system-ui, sans-serif';Chart.defaults.font.size=13;Chart.defaults.locale='sv-SE';}
})();
