'use strict';
(async()=>{
const el=id=>document.getElementById(id), fmt=(x,n=1)=>x==null?'Saknas':Number(x).toLocaleString('sv-SE',{maximumFractionDigits:n}), label=s=>s+'/'+String(s+1).slice(-2);
const map=L.map('map').setView([65.5,22.5],8);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'© OpenStreetMap contributors'}).addTo(map);
const focus=el('focus'),card=el('mapcard'),shade=el('shade');
function setFocus(on){const center=map.getCenter(),zoom=map.getZoom();card.classList.toggle('focus',on);shade.hidden=!on;focus.textContent=on?'Stäng fokusläge':'Fokusläge';focus.setAttribute('aria-expanded',String(on));requestAnimationFrame(()=>{map.invalidateSize({pan:false});map.setView(center,zoom,{animate:false});});}
focus.onclick=()=>setFocus(!card.classList.contains('focus'));shade.onclick=()=>setFocus(false);document.addEventListener('keydown',e=>{if(e.key==='Escape')setFocus(false);});
try{
 const load=async n=>{const r=await fetch('basis-data/'+n);if(!r.ok)throw Error(n+': HTTP '+r.status);return r.json();};
 const [data,seasons,geo,report]=await Promise.all(['observations.json','seasons.json','cells.geojson','overlap.json'].map(load));
 if(report.status!=='provisional_timeseries_complete'||data.observations.length!==report.observation_count||seasons.length!==report.season_count)throw Error('Ofullständig pilotdata');
 const names={CONC:'Iskoncentration',FAST:'Fastis',THICK:'Istjocklek'},units={CONC:'%',FAST:'%',THICK:'cm'};
 let rows=[],layers,charts=[];
 const polygons=geo.features.filter(f=>f.properties.kind==='provisional_cell'), overlaps=geo.features.filter(f=>f.properties.kind==='overlap');
 const boundary=L.geoJSON({type:'FeatureCollection',features:overlaps},{style:{color:'#c62525',weight:2,fill:false,interactive:false}}).addTo(map);
 const grid=L.geoJSON({type:'FeatureCollection',features:polygons});map.fitBounds(grid.getBounds(),{padding:[15,15]});
 const meta=new Map(report.cells.map(c=>[c.id,c]));
 const colors=['#e8f4fa','#b7dced','#79b6dc','#367fb5','#164775'];
 function color(v,key){if(v==null)return '#a2a4a8';const max=key==='THICK'?100:100;return colors[Math.min(4,Math.floor(Math.max(0,v)/max*5))];}
 function render(){const row=rows[Number(el('date').value)];if(!row)return;const key=el('variable').value,unit=units[key];el('dateText').textContent=row.date;el('prev').disabled=Number(el('date').value)===0;el('next').disabled=Number(el('date').value)===rows.length-1;
 if(layers)layers.remove();layers=L.geoJSON({type:'FeatureCollection',features:polygons},{style:f=>({color:'#536777',weight:1,fillColor:color(row.cells[f.properties.id]?.[key],key),fillOpacity:.78}),onEachFeature:(f,l)=>{const c=meta.get(f.properties.id),v=row.cells[f.properties.id]?.[key];l.bindPopup(names[key]+': '+fmt(v)+' '+(v==null?'':unit)+'<br>Cellcentrum: '+fmt(c.lat,3)+'°, '+fmt(c.lon,3)+'°<br>Överlapp: '+fmt(c.overlap_km2,2)+' km²');}}).addTo(map);boundary.bringToFront();
 el('legend').replaceChildren();['0–<20','20–<40','40–<60','60–<80',key==='THICK'?'≥80':'80–100','Saknas'].forEach((t,i)=>{const span=document.createElement('span'),sw=document.createElement('i');sw.className='swatch';sw.style.background=i===5?'#a2a4a8':colors[i];span.append(sw,t+(i===5?'':' '+unit));el('legend').append(span);});
 const a=row[key];el('mapSummary').textContent=names[key]+': '+fmt(a.mean_over_valid_area)+' '+unit+' • Giltig havsarea: '+fmt(a.valid_area_km2)+' km² ('+fmt(a.coverage_pct,2)+' %)'+(key==='THICK'?'':' • Skattad isbelagd yta: '+fmt(a.estimated_ice_km2_over_valid_area)+' km²');
 }
 const dataset=(label,data,color,yAxisID='y')=>({label,data,borderColor:color,backgroundColor:color,pointRadius:2,spanGaps:false,tension:0,yAxisID});
 function chart(id,labels,sets,scales){return new Chart(el(id),{type:'line',data:{labels,datasets:sets},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},scales}});}
 function selectSeason(){rows=data.observations.filter(r=>r.season===Number(el('season').value));el('date').max=rows.length-1;el('date').value=0;el('date').disabled=false;
 const s=seasons.find(x=>x.season===Number(el('season').value));el('seasonSummary').textContent=label(s.season)+' • '+s.observation_count+' observationer • '+s.first_date+' – '+s.last_date+' • Medianintervall '+fmt(s.median_gap_days)+' dygn';
 charts.forEach(c=>c.destroy());const dates=rows.map(r=>r.date);const pct={min:0,max:100,title:{display:true,text:'%'}};
 charts=[chart('iceChart',dates,[dataset('Iskoncentration (%)',rows.map(r=>r.CONC.mean_over_valid_area),'#245987'),dataset('Fastis (%)',rows.map(r=>r.FAST.mean_over_valid_area),'#c34b37')],{y:pct}),chart('thickChart',dates,[dataset('Istjocklek (cm)',rows.map(r=>r.THICK.mean_over_valid_area),'#245987'),dataset('Täckning (%)',rows.map(r=>r.THICK.coverage_pct),'#888','coverage')],{y:{min:0,title:{display:true,text:'cm'}},coverage:{min:0,max:100,position:'right',grid:{drawOnChartArea:false},title:{display:true,text:'%'}}})];render();}
 seasons.forEach(s=>{const o=document.createElement('option');o.value=s.season;o.textContent=label(s.season);el('season').append(o);});el('season').disabled=false;el('season').value=seasons[0].season;
 el('season').onchange=selectSeason;el('date').oninput=render;el('variable').onchange=render;el('prev').onclick=()=>{el('date').stepDown();render();};el('next').onclick=()=>{el('date').stepUp();render();};
 chart('peakChart',seasons.map(s=>label(s.season)),[dataset('Koncentration vid maximal observerad isarea (%)',seasons.map(s=>s.peak_observed_concentration?.mean_over_valid_area??null),'#245987'),dataset('Täckning vid samma datum (%)',seasons.map(s=>s.peak_observed_concentration?.coverage_pct??null),'#888')],{y:{min:0,max:100}});
 el('status').textContent=report.observation_count+' observationer • '+report.season_count+' issäsonger • '+report.cells.length+' överlappande celler • '+fmt(report.municipal_sea_km2,2)+' km² analyserad havsyta';selectSeason();
}catch(e){el('status').textContent='Pilotdata kunde inte läsas. Kör publiceringsflödet och kontrollera resultatet: '+e.message;console.error(e);}
})();