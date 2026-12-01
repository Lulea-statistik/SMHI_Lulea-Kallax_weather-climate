"use strict";
(()=>{
const $=id=>document.getElementById(id),season=y=>y+"/"+String(+y+1).slice(-2),fmt=v=>v==null?"saknas":Number(v).toLocaleString("sv-SE",{maximumFractionDigits:1});
let map,overlay,manifest,request=0,play=null,baseLayers;
const stop=()=>{clearInterval(play);play=null;$("pilotPlay").textContent="Spela upp"};
async function loadSeason(){
 stop();const token=++request;if(overlay){map.removeLayer(overlay);overlay=null}manifest=null;$("pilotPlay").disabled=true;$("pilotSlider").disabled=true;$("pilotDate").disabled=true;$("pilotStatus").textContent="Läser issäsong…";
 try{const y=$("pilotSeason").value,r=await fetch("copernicus-maps/"+y+"/manifest.json");if(!r.ok)throw Error("Kartmanifest saknas");const m=await r.json();if(token!==request)return;if(m.display_crs!=="EPSG:3857"||!m.dates.length)throw Error("Ogiltigt kartmanifest");manifest=m;$("pilotDate").replaceChildren(...m.dates.map((r,i)=>new Option(r.date,i)));$("pilotSlider").max=m.dates.length-1;$("pilotSlider").value=0;$("pilotDate").value=0;$("pilotPlay").disabled=false;$("pilotSlider").disabled=false;$("pilotDate").disabled=false;map.fitBounds(m.leaflet_bounds);show(0)}catch(e){if(token===request)$("pilotStatus").textContent=e.message}
}
function show(i){
 if(!manifest)return;const token=++request,m=manifest,r=m.dates[i],kind=$("pilotKind").value;if(!r)return;
 $("pilotDate").value=i;$("pilotSlider").value=i;
 if(overlay){map.removeLayer(overlay);overlay=null}
 $("pilotStatus").textContent="Läser "+r.date+"…";
 const layer=L.imageOverlay("copernicus-maps/"+m.season_start+"/"+r.date+"-"+kind+".png",m.leaflet_bounds,{opacity:+$("pilotOpacity").value/100,interactive:false});
 overlay=layer;layer.on("load",()=>{if(token!==request)return;$("pilotStatus").textContent=r.date+" · Isutbredning "+fmt(r.presence_pct)+" % · Tjocklekstäckning "+fmt(r.thickness_coverage_pct)+(r.thickness_coverage_pct==null?"":" %")+(r.quality_flags?" · Kvalitetsflaggor: "+r.quality_flags:"")});
 layer.on("error",()=>{if(token!==request)return;map.removeLayer(layer);overlay=null;$("pilotStatus").textContent="Kartbild saknas för "+r.date;stop()});layer.addTo(map);
 $("pilotLegendStart").textContent=kind==="concentration"?"0 %":"0 cm";$("pilotLegendEnd").textContent=kind==="concentration"?"100 %":"≥70 cm";$("pilotLegendNote").textContent=kind==="thickness"?"Mörkblått omfattar även vatten under 10 % iskoncentration; pilotens färger skiljer inte 0 cm från den kategorin.":"";
}
async function initMap(){
 try{if(typeof L==="undefined")throw Error("Kartbiblioteket kunde inte laddas");map=L.map("icePilotMap",{crs:L.CRS.EPSG3857}).setView([65.5,22.4],9);
 baseLayers={osm:L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{attribution:"© OpenStreetMap contributors"}),photo:L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",{attribution:"Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community"})};baseLayers.osm.addTo(map);
 $("pilotBase").onchange=()=>{for(const l of Object.values(baseLayers))map.removeLayer(l);baseLayers[$("pilotBase").value].addTo(map)};
 new ResizeObserver(()=>map.invalidateSize()).observe($("icePilotMap"));
 const r=await fetch("copernicus-maps/index.json");if(!r.ok)throw Error("Pilotkartorna är ännu inte publicerade");const d=await r.json();$("pilotSeason").replaceChildren(...d.seasons.map(y=>new Option(season(y),y)));$("pilotSeason").value="2025";
 $("pilotSeason").onchange=loadSeason;$("pilotKind").onchange=()=>show(+$("pilotDate").value);$("pilotDate").onchange=()=>{stop();show(+$("pilotDate").value)};$("pilotSlider").oninput=()=>{stop();show(+$("pilotSlider").value)};$("pilotOpacity").oninput=()=>overlay?.setOpacity(+$("pilotOpacity").value/100);
 $("pilotPlay").onclick=()=>{if(play){stop();return}if(!manifest)return;$("pilotPlay").textContent="Pausa";play=setInterval(()=>{if(!manifest){stop();return}const i=+$("pilotDate").value+1;if(i>=manifest.dates.length){stop();return}show(i)},800)};
 await loadSeason();
 }catch(e){$("pilotStatus").textContent=e.message}
}
let profile,chart;
function percentile(a,p){const v=a.slice().sort((x,y)=>x-y),i=(v.length-1)*p;return v[Math.floor(i)]+(v[Math.ceil(i)]-v[Math.floor(i)])*(i%1)}
function renderProfile(){
 if(!profile)return;
 const start=+$("profilePeriod").value,metric=$("profileMetric").value,res=$("profileResolution").value,minimum=+$("profileMin").value,mode=$("mode").value,selected=+$("profileSeason").value;
 const all=profile.rows.filter(r=>r.mode===mode),keys=res==="week"?[44,45,46,47,48,49,50,51,52,...Array.from({length:22},(_,i)=>i+1)]:[11,12,1,2,3,4,5];
 const values=(y)=>keys.map(k=>{const rows=all.filter(r=>r.y===y&&r[res]===k);if(res==="week")return rows[0]?.[metric]??null;
 if(!rows.length||rows.some(r=>r.extent==null||(metric!=="extent"&&r.extent>0&&r[metric]==null)))return null;const a=rows.map(r=>r[metric]).filter(Number.isFinite);return a.length?(metric==="max"?Math.max(...a):a.reduce((s,v)=>s+v,0)/a.length):null});
 const ys=Array.from({length:30},(_,i)=>start+i),matrix=ys.map(values),n=keys.map((k,i)=>matrix.filter(r=>Number.isFinite(r[i])).length),q=p=>keys.map((k,i)=>{const a=matrix.map(r=>r[i]).filter(Number.isFinite);return a.length>=minimum?percentile(a,p):null});
 const second=$("profilePeriod2").value;const matrix2=second===""?null:Array.from({length:30},(_,i)=>values(+second+i));const n2=matrix2?keys.map((k,i)=>matrix2.filter(r=>Number.isFinite(r[i])).length):null;const q2=p=>keys.map((k,i)=>{const a=matrix2.map(r=>r[i]).filter(Number.isFinite);return a.length>=minimum?percentile(a,p):null});
 const rank=ys.map(y=>{const a=all.filter(r=>r.y===y&&[1,2,3].includes(r.month));if(!a.length||a.some(r=>r.extent==null||(metric!=="extent"&&r.extent>0&&r[metric]==null)))return null;const v=a.map(r=>r[metric]).filter(Number.isFinite);return v.length?{y,v:metric==="max"?Math.max(...v):v.reduce((s,x)=>s+x,0)/v.length}:null}).filter(Boolean).sort((a,b)=>b.v-a.v||a.y-b.y);
 const ds=(label,data,opts={})=>({label,data,borderWidth:2,pointRadius:2,spanGaps:false,...opts});
 const sets=[ds("P10",q(.1),{borderColor:"#bfc3c7",pointRadius:0}),ds("P90",q(.9),{borderColor:"#bfc3c7",backgroundColor:"rgba(170,175,180,.2)",fill:"-1",pointRadius:0}),ds("P25",q(.25),{borderColor:"#8e969c",pointRadius:0}),ds("P75",q(.75),{borderColor:"#8e969c",backgroundColor:"rgba(110,120,130,.3)",fill:"-1",pointRadius:0}),ds("Median",q(.5),{borderColor:"#626970"}),ds(season(selected),values(selected),{borderColor:"#24658b",borderWidth:3})];
 if(matrix2){sets.push(ds("P10 – period 2",q2(.1),{borderColor:"#c58a72",pointRadius:0,borderDash:[3,3]}),ds("P90 – period 2",q2(.9),{borderColor:"#c58a72",backgroundColor:"rgba(198,100,65,.09)",fill:"-1",pointRadius:0,borderDash:[3,3]}),ds("Median – period 2",q2(.5),{borderColor:"#b34e42",borderWidth:3}));}
 if(rank.length)sets.push(ds((metric==="extent"?"Störst isutbredning":"Tjockast")+" januari–mars: "+season(rank[0].y),values(rank[0].y),{borderColor:"#30834c",borderDash:[6,4]}));
 if(chart)chart.destroy();chart=new Chart($("iceClimateProfile"),{type:"line",data:{labels:keys.map(k=>res==="week"?"v. "+k:({11:"Nov",12:"Dec",1:"Jan",2:"Feb",3:"Mar",4:"Apr",5:"Maj"})[k]),datasets:sets},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},scales:{y:{beginAtZero:true,...(metric==="extent"?{max:100}:{}),title:{display:true,text:metric==="extent"?"%":"cm"}}},plugins:{tooltip:{callbacks:{afterBody:items=>items.length?"Giltiga referenssäsonger: "+n[items[0].dataIndex]+" av 30"+(n2?" · period 2: "+n2[items[0].dataIndex]+" av 30":""):""}}}}});
 $("profileStatus").textContent="Referens: "+season(start)+"–"+season(start+29)+" · "+(rank.length)+" jämförbara kompletta januari–mars för rangordning · veckoprofil visar v. 44–22 (v. 53 utelämnas i veckodiagrammet men ingår i månadsaggregat)."+(second!==""?" Period 2: "+season(+second)+"–"+season(+second+29)+" · "+Math.max(0,30-Math.abs(start-+second))+" gemensamma säsonger.":"")+"";
}
async function initProfile(){try{const r=await fetch("historical-seaice-profile.json");if(!r.ok)throw Error("Klimatprofilen väntar på publicering");profile=await r.json();if(profile.seasons!==46)throw Error("Ofullständig klimatprofil");for(let y=1980;y<=1996;y++)$("profilePeriod").add(new Option(season(y)+"–"+season(y+29),y));$("profilePeriod").value="1991";for(let y=1980;y<=1996;y++)$("profilePeriod2").add(new Option(season(y)+"–"+season(y+29),y));for(let y=1980;y<=2025;y++)$("profileSeason").add(new Option(season(y),y));$("profileSeason").value="2025";for(const id of ["profilePeriod","profilePeriod2","profileSeason","profileMetric","profileResolution","profileMin","mode"])$(id).addEventListener("change",renderProfile);new ResizeObserver(()=>chart?.resize()).observe($("iceClimateProfile").parentElement);renderProfile()}catch(e){$("profileStatus").textContent=e.message}}
addFocus($("pilotCard"));addFocus($("profileCard"));initMap();initProfile();
})();