let DATA=null;let PRECIP_STATIONS=null;let PRESSURE_STATIONS=null;let WEATHER_STATIONS=null;let HUMIDITY_STATIONS=null;const charts={};let seaIceLeafletMap=null;let seaIceSeasonLayer=null;let seaIceSeasonManifest=null;const seaIceSeasonCache=new Map();let seaIceSeasonTimer=null;let algaeLeafletMap=null;let algaeSeasonLayer=null;let algaeSeasonManifest=null;let algaeHistoryIndex=null;const algaeSeasonCache=new Map();let snowMapLeaflet=null;let snowMapLayer=null;let snowMapBoundaryLayer=null;let snowMapIndex=null;let snowMapSeasonData=null;let snowGridIndex=null;let snowGridData=null;let snowGridGeometry=null;let snowGridSeries=null;let copernicusSnowDuration=null;let smhiRenderedSnowDaily=null;let smhiRenderedSnowQa=null;const snowMapSeasonCache=new Map();const snowGridCache=new Map();let lightningMapLeaflet=null;let lightningMapLayer=null;let lightningMapBoundary=null;let lightningMapIndex=null;let lightningMapData=null;const lightningMapCache=new Map();let algaeSeasonTimer=null;const months=['Jan','Feb','Mar','Apr','Maj','Jun','Jul','Aug','Sep','Okt','Nov','Dec'];const hours=Array.from({length:24},(_,i)=>String(i).padStart(2,'0'));const MONTH_GREEN='#4f9d69';const SUN_YELLOW='#f2c94c';const PRECIP_DARK_BLUE='#163a5f';let temp2Start=null;const dateYearCache={};
const el=id=>document.getElementById(id);
let globalLoadingCount=0;
function beginGlobalLoading(text='Laddar…'){
  globalLoadingCount++;
  const box=el('globalLoading'),label=el('globalLoadingText');
  if(label&&text)label.textContent=text;
  if(box)box.classList.remove('is-hidden');
  let ended=false;
  return ()=>{
    if(ended)return;
    ended=true;
    globalLoadingCount=Math.max(0,globalLoadingCount-1);
    if(globalLoadingCount===0&&box)box.classList.add('is-hidden');
  };
}
const nativeFetch=window.fetch.bind(window);
window.fetch=async function(...args){
  const done=beginGlobalLoading('Laddar data…');
  try{return await nativeFetch(...args);}
  finally{done();}
};
function destroyChart(id){if(charts[id]){charts[id].destroy();delete charts[id];}}
function lineChart(id,labels,datasets,yTitle,extra={}){destroyChart(id);charts[id]=new Chart(el(id),{type:'line',data:{labels,datasets:datasets.map(d=>({borderWidth:2,pointRadius:0,tension:.15,...d}))},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:datasets.length>1}},scales:{x:{grid:{display:false}},y:{title:{display:!!yTitle,text:yTitle}}},...extra}});}
function barChart(id,labels,data,yTitle,color=null){destroyChart(id);charts[id]=new Chart(el(id),{type:'bar',data:{labels,datasets:[{data,borderWidth:0,...(color?{backgroundColor:color}:{})}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{grid:{display:false}},y:{beginAtZero:true,title:{display:!!yTitle,text:yTitle}}}}});}
function currentFilters(){return{from:+el('yearFrom').value,to:+el('yearTo').value,month:+el('month').value};}
function inYears(r,f){return r.year>=f.from&&r.year<=f.to;}
function directionName(deg){const names=['N','NO','O','SO','S','SV','V','NV'];return names[Math.round((((deg||0)%360)+360)%360/45)%8];}
function updateCompass(deg,label=''){if(deg==null||Number.isNaN(+deg))return;const d=((+deg%360)+360)%360;el('windArrow').style.transform='translate(-50%,-100%) rotate('+d+'deg)';el('windCompassText').textContent=(label?label+' · ':'')+d.toFixed(0)+'° = vind från '+directionName(d);}
function circularFromParts(rows){let s=0,c=0,n=0;rows.forEach(r=>{s+=r.sin_sum||0;c+=r.cos_sum||0;n+=r.count||0;});if(!n||(!s&&!c))return null;let d=Math.atan2(s,c)*180/Math.PI;d=(d+360)%360;return d===0?360:d;}
function temperatureMetric(){return el('tempMetric').value;}
function metricName(m){
  if(m==='min')return 'Absolut minimum';
  if(m==='max')return 'Absolut maximum';
  if(m==='avg_daily_min')return 'Genomsnittligt dygnsminimum';
  if(m==='avg_daily_max')return 'Genomsnittligt dygnsmaximum';
  return 'Genomsnittlig';
}
// SMHI parameter 13 uses distinct manual (0–99) and automatic (100+) codes.
// Do not treat code 100 as clear skies or use n%100: 185 is a snow shower.
function weatherPhenomenon(code){
  const n=Number(code);
  if(!Number.isInteger(n)||n<0)return 'Okänt väderfenomen';
  if(n>=509&&n<=511)return 'Väderobservation saknas';
  if(n===100||n===508)return 'Inget signifikant väder observerat';
  if(n>=101&&n<=103)return n===101?'Moln minskar':n===102?'Molnighet oförändrad':'Moln ökar';
  if(n===104||n===105||n===110)return 'Dis eller rök';
  if(n===111||n===178)return 'Isnålar';
  if(n===112)return 'Blixt på avstånd';
  if(n===118)return 'Kraftiga vindbyar';
  if(n===120||(n>=130&&n<=135))return 'Dimma';
  if(n>=127&&n<=129)return 'Snödrev eller sandstorm';
  if(n===126||(n>=190&&n<=199)||(n>=91&&n<=99))return 'Åska';
  if(n===125||(n>=147&&n<=148)||(n>=164&&n<=166))return 'Underkyld nederbörd';
  if(n===121||(n>=140&&n<=142))return 'Nederbörd';
  if(n===122||(n>=150&&n<=159))return 'Duggregn';
  if(n===123||(n>=143&&n<=144)||(n>=160&&n<=163))return 'Regn';
  if(n===124||(n>=145&&n<=146)||(n>=170&&n<=173))return 'Snöfall';
  if(n>=174&&n<=179)return 'Snö, hagel eller iskorn';
  if(n>=167&&n<=168)return 'Regn och snö';
  if(n>=180&&n<=184)return 'Regnskurar';
  if(n===185)return 'Lätta snöbyar';
  if(n===186)return 'Måttliga snöbyar';
  if(n===187)return 'Kraftiga snöbyar';
  if(n===189||(n>=284&&n<=291))return 'Hagel eller snöhagel';
  if(n===192)return 'Åska med nederbörd';
  if(n>=200)return 'SMHI väderkod '+n;
  // Manual 0–99 categories.
  if(n===0)return 'Molnens utveckling ej observerad';
  if(n===1)return 'Moln minskar';
  if(n===2)return 'Molnighet oförändrad';
  if(n===3)return 'Moln ökar';
  if(n===4)return 'Rök';
  if(n>=5&&n<=10)return 'Dis eller stoft';
  if(n>=11&&n<=12)return 'Låg dimma';
  if(n===13)return 'Blixt synlig';
  if(n>=14&&n<=16)return 'Nederbörd i närheten';
  if(n===17)return 'Åska utan nederbörd';
  if(n===18)return 'Kraftiga vindbyar';
  if(n===19)return 'Tromb';
  if(n===20)return 'Duggregn tidigare';
  if(n===21)return 'Regn tidigare';
  if(n===22)return 'Snöfall tidigare';
  if(n===23)return 'Regn och snö tidigare';
  if(n===24)return 'Underkyld nederbörd tidigare';
  if(n===25)return 'Regnskurar tidigare';
  if(n===26)return 'Snöbyar tidigare';
  if(n===27)return 'Hagelbyar tidigare';
  if(n===28)return 'Dimma tidigare';
  if(n===29)return 'Åska tidigare';
  if(n>=30&&n<=35)return 'Sandstorm';
  if(n>=36&&n<=39)return 'Snödrev';
  if(n>=40&&n<=49)return 'Dimma';
  if(n>=50&&n<=59)return 'Duggregn';
  if(n>=60&&n<=69)return 'Regn';
  if(n>=70&&n<=79)return 'Snö eller iskorn';
  if(n>=80&&n<=82)return 'Regnskurar';
  if(n>=83&&n<=84)return 'Regn och snö i byar';
  if(n>=85&&n<=86)return 'Snöbyar';
  if(n>=87&&n<=90)return 'Hagelbyar';
  return 'SMHI väderkod '+n;
}
function normalizedWeatherPhenomenon(code,year){
  return weatherPhenomenon(code);
}
function temp2Quantile(values,q){
  const v=values.filter(x=>x!=null&&Number.isFinite(x)).slice().sort((a,b)=>a-b);
  if(!v.length)return null;
  if(v.length===1)return v[0];
  const pos=(v.length-1)*q;
  const base=Math.floor(pos),rest=pos-base;
  return v[base+1]!==undefined?v[base]+rest*(v[base+1]-v[base]):v[base];
}
function temp2AnnualMean(year,temperature){
  const rows=temperature.monthly.filter(r=>r.year===year&&Number.isFinite(r.avg));
  if(rows.length!==12||new Set(rows.map(r=>r.month)).size!==12||rows.some(r=>!Number.isInteger(r.month)||r.month<1||r.month>12))return null;
  const days=r=>new Date(Date.UTC(year,r.month,0)).getUTCDate();
  return rows.reduce((sum,r)=>sum+r.avg*days(r),0)/rows.reduce((sum,r)=>sum+days(r),0);
}
function setupTemp2Slider(){
  const years=stationYears('temperature',DATA.temperature,el('temperature2Station')?.value);
  if(!years.length)return;
  const period=30;
  const minStart=years[0],maxStart=Math.max(minStart,years[years.length-1]-(period-1));
  const centerOffset=(period-1)/2;
  const minCenter=minStart+centerOffset,maxCenter=maxStart+centerOffset;
  temp2Start=maxStart;
  const s=el('temp2Start');
  s.min=minCenter;s.max=maxCenter;s.step=1;s.value=temp2Start+centerOffset;
  s.oninput=e=>{temp2Start=Math.round((+e.target.value)-centerOffset);renderTemp2();};
  renderTemp2();
}
// Keep every dashboard on Kallax until the independent station inventory
// has verified a comparable series. Each page has its own station selection.
function pageWeatherSeries(kind,legacy,id=null){
  const choice=id||(kind==='temperature'?(el('temperature1Station')?.value||'162860'):(el(kind+'Station')?.value||'162860'));
  if(choice==='162860'||!WEATHER_STATIONS)return legacy;
  return (WEATHER_STATIONS.stations?.[kind]||[]).find(s=>s.id===choice)||legacy;
}
function stationYears(kind,legacy,id){
  const source=pageWeatherSeries(kind,legacy,id);
  const items=kind==='wind'?(source.speed_annual||[]):kind==='snow'?(source.annual_mean||[]):(source.annual||[]);
  return [...new Set(items.map(r=>r.year))].sort((a,b)=>a-b);
}
// Observed years in the local dataset; these indicate data coverage, not official station operating dates.
function observedYearRange(rows){
  const years=(rows||[]).map(x=>Number(x.year)).filter(Number.isFinite);
  return years.length?{first:Math.min(...years),last:Math.max(...years)}:null;
}
function stationPeriodLabel(name,range,latestYear){
  if(!range)return name;
  const period=range.last>=latestYear?range.first+'–':range.first+'–'+range.last;
  return name+' ('+period+')';
}
function updateStationPeriodLabels(){
  if(!DATA)return;
  const latestYear=Math.max(...DATA.years);
  const codeRange=observedYearRange(DATA.weather?.codes);
  const weather=el('weatherStation');
  if(weather){
    weather.options[0].textContent=stationPeriodLabel('Luleå-Kallax Flygplats',codeRange,latestYear);
    el('weatherStationInfo').textContent='Endast Kallax har verifierade väderkoder (SMHI parameter 13) i rapportens data. Årtalen avser första och sista observationsår, inte verifierade öppnings-/stängningsdatum.';
  }
  const kinds={temperature:['temperature1Station','temperature2Station'],wind:['windStation'],snow:['snowStation'],
    visibility:['visibilityStation'],zerocross:['zerocrossStation'],vegetation:['vegetationStation']};
  for(const [kind,ids] of Object.entries(kinds)){
    for(const id of ids){
      const select=el(id);if(!select)continue;
      for(const opt of select.options){
        const station=(WEATHER_STATIONS?.stations?.[kind]||[]).find(x=>String(x.id)===opt.value);
        const isKallax=opt.value==='162860';
        const rows=kind==='temperature'?(isKallax?DATA.temperature?.monthly:station?.monthly||station?.annual):
          kind==='wind'?(isKallax?DATA.wind?.speed_annual:station?.speed_annual||station?.speed_monthly):
          kind==='snow'?(isKallax?DATA.snow?.annual_mean:station?.annual_mean):
          kind==='visibility'?(isKallax?DATA.visibility?.monthly:station?.monthly):
          kind==='zerocross'?(isKallax?DATA.zero_crossings:station?.days):
          (isKallax?DATA.vegetation?.climate_10y:station?.climate_10y);
        const range=kind==='vegetation'?
          yearBoundsFromRows(rows,'window_end'):observedYearRange(rows);
        if(range)opt.textContent=stationPeriodLabel(station?.name||'Luleå-Kallax Flygplats',
          kind==='vegetation'?{first:range.min,last:range.max}:range,latestYear);
      }
    }
  }
  for(const [id,dataset,key] of [['precipStation',PRECIP_STATIONS,'monthly'],['pressureStation',PRESSURE_STATIONS,'annual']]){
    const select=el(id);if(!select||!dataset)continue;
    const stations=Array.isArray(dataset.stations)?dataset.stations:Object.values(dataset.stations||{});
    for(const opt of select.options){
      const item=stations.find(x=>String(x.id)===opt.value);
      if(id==='precipStation'&&opt.value==='municipal'){
        const range=observedYearRange(dataset.municipal);
        if(range)opt.textContent=stationPeriodLabel('Kommunmedel (stationsmedel)',range,latestYear);
        continue;
      }
      // Kallax precipitation charts use the long historical dashboard series,
      // not the separate short recent-period station audit.
      const rows=id==='precipStation'&&opt.value==='162860'
        ?(DATA.precipitation?.monthly_total||DATA.precipitation?.annual||[])
        :(item?.[key]||item?.monthly||item?.annual||[]);
      const range=observedYearRange(rows);
      if(range)opt.textContent=stationPeriodLabel(item?.name||'Luleå-Kallax Flygplats',range,latestYear);
    }
  }
  const humiditySelect=el('humidityStation');
  if(humiditySelect){
    for(const opt of humiditySelect.options){
      const item=HUMIDITY_STATIONS?.stations?.find(x=>String(x.id)===opt.value);
      const rows=opt.value==='162860'?DATA.humidity?.monthly:item?.monthly;
      const range=observedYearRange(rows);
      if(range)opt.textContent=stationPeriodLabel(item?.name||'Luleå-Kallax Flygplats',range,latestYear);
    }
  }
  const sunshine=el('sunshineStation');
  if(sunshine&&DATA.sunshine){
    const range=observedYearRange(DATA.sunshine.monthly_total||DATA.sunshine.annual||[]);
    if(range)sunshine.options[0].textContent=stationPeriodLabel('Luleå Sol',range,latestYear);
    updateStationQuality('sunshine');
  }
}
function selectedStationData(kind){
  const id=el(kind+'Station')?.value||'162860';
  if(kind==='sunshine')return DATA.sunshine;
  if(kind==='humidity')return id==='162860'?DATA.humidity:(HUMIDITY_STATIONS?.stations||[]).find(x=>String(x.id)===id)||{annual:[],monthly:[]};
  const fallback={visibility:DATA.visibility,zerocross:{days:DATA.zero_crossings},
    vegetation:DATA.vegetation,temperature:DATA.temperature,wind:DATA.wind,snow:DATA.snow}[kind];
  if(id==='162860')return fallback;
  return (WEATHER_STATIONS?.stations?.[kind]||[]).find(item=>String(item.id)===id)||{annual:[],monthly:[],days:[],climate_10y:[]};
}
function stationCoverageRows(kind,id){
  const source=kind==='sunshine'?DATA.sunshine:
    kind==='pressure'?(PRESSURE_STATIONS?.stations||[]).find(x=>String(x.id)===id):
    kind==='precip'?(id==='162860'?DATA.precipitation:PRECIP_STATIONS?.stations?.find(x=>String(x.id)===id)):
    selectedStationData(kind);
  if(!source)return [];
  if(kind==='vegetation')return source.climate_10y||[];
  if(kind==='zerocross')return source.days||[];
  if(kind==='sunshine')return source.monthly_total||source.annual||[];
  if(kind==='precip')return source.monthly_total||source.monthly||source.annual||[];
  return source.monthly||source.annual||source.annual_mean||source.speed_annual||[];
}
function updateStationQuality(kind){
  const node=el(kind+'StationInfo')||(kind==='pressure'?el('pressureStationStatus'):null);
  if(!node||!DATA)return;
  const id=el(kind+'Station')?.value||'162860';
  const rows=stationCoverageRows(kind,id);
  const range=kind==='vegetation'?yearBoundsFromRows(rows,'window_end'):yearBoundsFromRows(rows);
  const yearsWithData=new Set(rows.map(r=>kind==='vegetation'?r.window_end:r.year).filter(Number.isFinite));
  const hasGaps=range&&yearsWithData.size<range.max-range.min+1;
  const limited=rows.some(r=>r.limited)||rows.length<12||hasGaps;
  const limitedMonths=rows.filter(r=>r.limited).length;
  const years=range?range.min+'–'+range.max:'ingen beräknad serie';
  const note=kind==='vegetation'?'Årtalen avser slutåret för de 10-åriga beräkningsfönstren.':
    kind==='zerocross'?'Enbart dygn där en nollgenomgång observerats redovisas.':'Årtalen avser faktisk tillgänglig serie för sidan.';
  node.textContent='Datatäckning: '+years+'. '+note+
    (limited?' Begränsat underlag eller luckor kan påverka jämförbarheten.':'')+
    (limitedMonths?' '+limitedMonths+' delperioder har låg observationstäckning.':'');
}
function setupWeatherStationPickers(){
  if(!WEATHER_STATIONS)return;
  for(const [kind,ids] of Object.entries({
    temperature:['temperature1Station','temperature2Station'],
    wind:['windStation'],snow:['snowStation'],
    visibility:['visibilityStation'],zerocross:['zerocrossStation'],vegetation:['vegetationStation']
  })){
    const listed=WEATHER_STATIONS.stations?.[kind]||[];
    const candidates=listed.some(x=>x.id==='162860')?listed:[{id:'162860',name:'Luleå-Kallax Flygplats',source:'existing-dashboard'},...listed];
    const options=candidates.filter(x=>x.id==='162860'||(
      kind==='wind'?(x.speed_annual?.length||x.speed_monthly?.length):
      kind==='snow'?x.seasons?.length:
      kind==='zerocross'?x.days?.length:
      kind==='vegetation'?x.climate_10y?.length:
      (x.annual?.length||x.monthly?.length)
    ));
    for(const id of ids){
      const select=el(id);if(!select)continue;
      const prev=select.value||'162860';
      select.replaceChildren();
      for(const item of options){
        const opt=document.createElement('option');
        opt.value=item.id;opt.textContent=item.name;select.appendChild(opt);
      }
      select.value=options.some(o=>o.id===prev)?prev:'162860';
      const info=el(id.replace('Station','StationInfo'));
      if(info)info.textContent=options.length>1?
        'Välj station; korta eller ofullständiga serier kan ge osäkra jämförelser.':
        'Endast en station har hittills tillgängliga beräknade data för denna sida.';
    }
  }
  updateStationPeriodLabels();
  for(const kind of ['visibility','zerocross','vegetation'])updateStationQuality(kind);
}

// Give the climate-profile legend the same line/point colors and symbols as the plot.
// Chart.js defaults to filled rectangles; those misrepresent single-point series.
function temp2LegendLabels(chart){
  const hidden=new Set(['P10','P25','10–90 percentil','25–75 percentil']);
  return Chart.defaults.plugins.legend.labels.generateLabels(chart)
    .filter(item=>!hidden.has(item.text))
    .map(item=>{
      const dataset=chart.data.datasets[item.datasetIndex]||{};
      const singlePoint=dataset.showLine===false;
      const stroke=singlePoint?(dataset.pointBackgroundColor||dataset.borderColor):dataset.borderColor;
      return {
        ...item,
        pointStyle:singlePoint?'circle':'line',
        fillStyle:stroke,
        strokeStyle:stroke,
        lineWidth:singlePoint?1:(dataset.borderWidth||2),
        lineDash:singlePoint?[]:(dataset.borderDash||[]),
      };
    });
}

function renderTemp2(){
  const period=30;
  const tempSeries=pageWeatherSeries('temperature',DATA.temperature,el('temperature2Station')?.value);
  const allYears=stationYears('temperature',DATA.temperature,el('temperature2Station')?.value);
  if(!allYears.length){destroyChart('tempProfiles');return;}
  const fallbackStart=Math.max(allYears[0],allYears[allYears.length-1]-(period-1));
  const start=temp2Start??fallbackStart;
  const years=Array.from({length:period},(_,i)=>start+i).filter(y=>allYears.includes(y));
  if(!years.length)return;
  const latestYear=years[years.length-1];
  el('temp2PeriodLabel').textContent=start+'–'+(start+period-1)+' · '+years.length+' år med data';

  const yearMeans=years.map(y=>({year:y,mean:temp2AnnualMean(y,tempSeries)})).filter(x=>x.mean!=null&&Number.isFinite(x.mean));
  const extremeYear=yearMeans.length
    ? yearMeans.reduce((best,cur)=>cur.mean>best.mean?cur:best,yearMeans[0]).year
    : null;
  el('temp2PeriodLabel').textContent+=' · '+yearMeans.length+' år med 12 månadsmedel';

  const selectedMonth=+(el('month')?.value||0);

  destroyChart('tempProfiles');

  if(selectedMonth){
    const values=years.map(y=>{
      const r=tempSeries.monthly.find(x=>x.year===y&&x.month===selectedMonth);
      return r?.avg??null;
    });
    const p10=temp2Quantile(values,.10),p25=temp2Quantile(values,.25),median=temp2Quantile(values,.50),p75=temp2Quantile(values,.75),p90=temp2Quantile(values,.90);
    const latestIndex=years.indexOf(latestYear),extremeIndex=years.indexOf(extremeYear);
    charts.tempProfiles=new Chart(el('tempProfiles'),{
      type:'line',
      data:{labels:years,datasets:[
        {label:'Månadsmedel',data:values,borderColor:'#9ca3af',backgroundColor:'rgba(156,163,175,.15)',pointRadius:2,borderWidth:1.5,tension:.12},
        {label:'Median',data:years.map(()=>median),borderColor:'#6b7280',pointRadius:0,borderWidth:2},
        {label:'10–90 percentil',data:years.map(()=>p90),borderColor:'rgba(0,0,0,0)',pointRadius:0,borderWidth:0,fill:{target:{value:p10},above:'rgba(209,213,219,.28)'}},
        {label:'25–75 percentil',data:years.map(()=>p75),borderColor:'rgba(0,0,0,0)',pointRadius:0,borderWidth:0,fill:{target:{value:p25},above:'rgba(156,163,175,.28)'}},
        {label:latestYear+' (senaste år)',data:years.map((_,i)=>i===latestIndex?values[i]:null),showLine:false,pointRadius:6,borderColor:'#2563eb',backgroundColor:'#2563eb',pointBackgroundColor:'#2563eb',pointBorderColor:'#2563eb'},
        {label:extremeYear===null?'Inget komplett år':extremeYear+' (varmaste år)',data:years.map((_,i)=>i===extremeIndex?values[i]:null),showLine:false,pointRadius:6,borderColor:'#2e8b57',backgroundColor:'#2e8b57',pointBackgroundColor:'#2e8b57',pointBorderColor:'#2e8b57'}
      ]},
      options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
        plugins:{legend:{display:true,labels:{usePointStyle:true,pointStyleWidth:28,generateLabels:temp2LegendLabels}},
          tooltip:{callbacks:{label:c=>c.parsed.y==null?c.dataset.label:c.dataset.label+': '+c.parsed.y.toLocaleString('sv-SE',{maximumFractionDigits:2})+' °C'}}},
        scales:{x:{grid:{display:false}},y:{title:{display:true,text:'°C'}}}}
    });
    return;
  }

  const stats=[...Array(12)].map((_,i)=>{
    const vals=years.map(y=>{
      const r=tempSeries.monthly.find(x=>x.year===y&&x.month===i+1);
      return r?.avg??null;
    }).filter(v=>v!=null&&Number.isFinite(v));
    return {
      p10:temp2Quantile(vals,.10),
      p25:temp2Quantile(vals,.25),
      median:temp2Quantile(vals,.50),
      p75:temp2Quantile(vals,.75),
      p90:temp2Quantile(vals,.90)
    };
  });

  const latestSeries=[...Array(12)].map((_,i)=>{
    const r=tempSeries.monthly.find(x=>x.year===latestYear&&x.month===i+1);
    return r?.avg??null;
  });
  const extremeSeries=[...Array(12)].map((_,i)=>{
    const r=tempSeries.monthly.find(x=>x.year===extremeYear&&x.month===i+1);
    return r?.avg??null;
  });

  charts.tempProfiles=new Chart(el('tempProfiles'),{
    type:'line',
    data:{labels:months,datasets:[
      {label:'P10',data:stats.map(d=>d.p10),borderColor:'rgba(0,0,0,0)',backgroundColor:'rgba(0,0,0,0)',pointRadius:0,borderWidth:0},
      {label:'10–90 percentil',data:stats.map(d=>d.p90),borderColor:'rgba(0,0,0,0)',backgroundColor:'rgba(209,213,219,.42)',pointRadius:0,borderWidth:0,fill:'-1'},
      {label:'P25',data:stats.map(d=>d.p25),borderColor:'rgba(0,0,0,0)',backgroundColor:'rgba(0,0,0,0)',pointRadius:0,borderWidth:0},
      {label:'25–75 percentil',data:stats.map(d=>d.p75),borderColor:'rgba(0,0,0,0)',backgroundColor:'rgba(156,163,175,.42)',pointRadius:0,borderWidth:0,fill:'-1'},
      {label:start+'–'+(start+period-1)+' median',data:stats.map(d=>d.median),borderColor:'#737373',backgroundColor:'#737373',pointRadius:0,borderWidth:2,tension:.2},
      {label:extremeYear===null?'Inget komplett år':extremeYear+' (varmaste år)',data:extremeSeries,borderColor:'#2e8b57',backgroundColor:'#2e8b57',pointRadius:0,borderWidth:2,borderDash:[5,4],tension:.2},
      {label:latestYear+' (senaste år)',data:latestSeries,borderColor:'#2563eb',backgroundColor:'#2563eb',pointRadius:0,borderWidth:2.5,tension:.2}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{
        legend:{display:true,labels:{usePointStyle:true,pointStyleWidth:28,generateLabels:temp2LegendLabels}},
        tooltip:{callbacks:{label:c=>{
          if(c.parsed.y==null)return c.dataset.label;
          return c.dataset.label+': '+c.parsed.y.toLocaleString('sv-SE',{maximumFractionDigits:2})+' °C';
        }}}
      },
      scales:{x:{grid:{display:false}},y:{title:{display:true,text:'°C'}}}
    }
  });
}
function weatherChart(rows){
  destroyChart('weatherCodes');
  const selected=el('weatherCode').value;
  const years=[...new Set(rows.map(r=>r.year))].sort((a,b)=>a-b);
  const totals={};rows.forEach(r=>totals[r.year]=(totals[r.year]||0)+r.count);

  const categories=[...new Set(rows.map(r=>normalizedWeatherPhenomenon(r.code,r.year)))].sort((a,b)=>a.localeCompare(b,'sv'));
  if(selected==='all'){
    const datasets=categories.map(category=>({
      label:category,
      data:years.map(y=>{
        const n=rows.filter(r=>r.year===y&&normalizedWeatherPhenomenon(r.code,r.year)===category).reduce((s,r)=>s+r.count,0);
        return totals[y]?100*n/totals[y]:0;
      }),
      borderWidth:0
    }));
    charts.weatherCodes=new Chart(el('weatherCodes'),{type:'bar',data:{labels:years,datasets},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'nearest',intersect:true},
      plugins:{legend:{display:false},tooltip:{displayColors:false,callbacks:{title:items=>String(items[0].label),label:c=>(c.dataset.label||'')+': '+c.parsed.y.toFixed(1)+' %'}}},
      scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,min:0,max:100,title:{display:true,text:'Andel observationer (%)'},ticks:{callback:v=>v+' %'}}}}});
    el('weatherTitle').textContent='Rådande väder – fördelning per år';
    el('weatherHint').textContent='Väderkoder med samma betydelse är sammanslagna till gemensamma vädertyper för att färgerna ska vara jämförbara över tid.';
  }else{
    const vals=years.map(y=>{
      const n=rows.filter(r=>r.year===y&&normalizedWeatherPhenomenon(r.code,r.year)===selected).reduce((s,r)=>s+r.count,0);
      return totals[y]?100*n/totals[y]:0;
    });
    charts.weatherCodes=new Chart(el('weatherCodes'),{type:'bar',data:{labels:years,datasets:[{label:selected,data:vals,borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,
      plugins:{legend:{display:false},tooltip:{displayColors:false,callbacks:{title:items=>String(items[0].label),label:c=>selected+': '+c.parsed.y.toFixed(1)+' %'}}},
      scales:{x:{grid:{display:false}},y:{beginAtZero:true,max:100,title:{display:true,text:'Andel observationer (%)'},ticks:{callback:v=>v+' %'}}}}});
    el('weatherTitle').textContent=selected+' – andel observationer per år';
    el('weatherHint').textContent='Andel av samtliga väderobservationer det året som tillhör vald vädertyp.';
  }
}
function aggregateMonthlyMean(rows,key='avg'){return [...Array(12)].map((_,i)=>{const a=rows.filter(r=>r.month===i+1).map(r=>r[key]).filter(v=>v!=null);return a.length?a.reduce((s,v)=>s+v,0)/a.length:null;});}
function linearRegression(xs,ys){
  const pts=xs.map((x,i)=>[+x,ys[i]]).filter(p=>Number.isFinite(p[0])&&p[1]!=null&&Number.isFinite(p[1]));
  if(pts.length<10||Math.max(...pts.map(p=>p[0]))-Math.min(...pts.map(p=>p[0]))<9)return null;
  const xm=pts.reduce((s,p)=>s+p[0],0)/pts.length,ym=pts.reduce((s,p)=>s+p[1],0)/pts.length;
  const den=pts.reduce((s,p)=>s+(p[0]-xm)*(p[0]-xm),0);
  if(!den)return null;
  const slope=pts.reduce((s,p)=>s+(p[0]-xm)*(p[1]-ym),0)/den,intercept=ym-slope*xm;
  return {slope,intercept};
}
function linearTrend(xs,ys){
  const reg=linearRegression(xs,ys);
  return reg?xs.map(x=>reg.slope*(+x)+reg.intercept):ys.map(()=>null);
}
function trendRateText(xs,ys,unit,startLabel=null,endLabel=null){
  const reg=linearRegression(xs,ys);
  const valid=xs.map((x,i)=>({x:+x,y:ys[i],label:String(x)})).filter(p=>Number.isFinite(p.x)&&p.y!=null&&Number.isFinite(p.y));
  if(!reg)return 'Linjär trend visas först vid minst 10 observationer över minst 10 kalenderår.';
  const per10=reg.slope*10;
  const n=Math.abs(per10);
  const decimals=n>=100?0:n>=10?1:2;
  const value=(per10>=0?'+':'')+per10.toLocaleString('sv-SE',{minimumFractionDigits:decimals,maximumFractionDigits:decimals});
  const from=startLabel??valid[0].label,to=endLabel??valid[valid.length-1].label;
  return 'Från '+from+' till '+to+': '+value+' '+unit+' per 10 år (historisk linjär trend; '+valid.length+' observationer).'+(valid.length<30?' Kort serie – tolka försiktigt.':'');
}
// Retain calendar gaps; only years with twelve finite, distinct monthly values enter annual trends.
function annualQualityRows(annual,monthly,f,metric){
 const selected=f.month?monthly.filter(r=>r.month===f.month):annual;
 const byYear=new Map(selected.map(r=>[r.year,r]));
 const counts=new Map();
 for(const r of monthly){if(Number.isFinite(r[metric])&&Number.isInteger(r.month)&&r.month>=1&&r.month<=12){if(!counts.has(r.year))counts.set(r.year,new Set());counts.get(r.year).add(r.month);}}
 const rows=Array.from({length:Math.max(0,f.to-f.from+1)},(_,i)=>{
  const year=f.from+i,r=byYear.get(year),value=Number.isFinite(r?.[metric])?r[metric]:null;
  const complete=f.month?value!==null:counts.get(year)?.size===12;
  return {year,value,complete,trend:complete?value:null,partial:!complete?value:null};
 });
 return rows;
}
function snowClassShare(v,snowShare,onlySnow){
 if(!Number.isFinite(v)||!Number.isFinite(snowShare)||snowShare<0||snowShare>100)return null;
 return onlySnow?(snowShare>0?Math.max(0,100*v/snowShare):null):Math.max(0,v);
}
function selectedAnnualRows(annualRows,monthlyRows,f){
  if(!f.month)return annualRows.filter(r=>inYears(r,f));
  return monthlyRows.filter(r=>inYears(r,f)&&r.month===f.month);
}
function precipTypeShares(rows,groupKey){
  const groups={};
  rows.forEach(r=>{
    const k=groupKey(r);
    if(!groups[k])groups[k]={rain:0,mixed:0,snow:0};
    groups[k][r.type]=(groups[k][r.type]||0)+r.count;
  });
  return Object.keys(groups).sort((a,b)=>+a-+b).map(k=>{
    const g=groups[k],tot=g.rain+g.mixed+g.snow;
    return {key:k,rain:tot?100*g.rain/tot:0,mixed:tot?100*g.mixed/tot:0,snow:tot?100*g.snow/tot:0};
  });
}
function renderPrecipTypeChart(id,labels,rows){
  destroyChart(id);
  const datasets=[
    {label:'Regn',data:rows.map(r=>r.rain),stack:'type',backgroundColor:'rgba(54,162,235,0.55)',borderWidth:0},
    {label:'Snöblandat regn',data:rows.map(r=>r.mixed),stack:'type',backgroundColor:'rgba(255,99,132,0.45)',borderWidth:0},
    {label:'Snö',data:rows.map(r=>r.snow),stack:'type',backgroundColor:'rgba(255,159,64,0.55)',borderWidth:0}
  ];
  charts[id]=new Chart(el(id),{type:'bar',data:{labels,datasets},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
    plugins:{legend:{display:true},tooltip:{callbacks:{label:c=>c.dataset.label+': '+c.parsed.y.toFixed(1).replace('.',',')+' %'}}},
    scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,min:0,max:100,title:{display:true,text:'andel (%)'},ticks:{callback:v=>v+' %'}}}}});
}

function dayOfYearLabel(doy){
  const d=new Date(Date.UTC(2001,0,1));
  d.setUTCDate(doy);
  return d.toLocaleDateString('sv-SE',{day:'numeric',month:'short',timeZone:'UTC'}).replace('.','');
}
function renderVegetation(f){
  const vegetation=selectedStationData('vegetation');
  if(!vegetation)return;
  const climate=(vegetation.climate_10y||[]).filter(r=>r.window_end>=f.from&&r.window_end<=f.to);
  const labels=climate.map(r=>r.window_end);
  const lengthVals=climate.map(r=>r.length_days);

  destroyChart('vegetationLength');
  charts.vegetationLength=new Chart(el('vegetationLength'),{
    data:{labels,datasets:[
      {type:'bar',label:'Längd',data:lengthVals,borderWidth:0},
      {type:'line',label:'Linjär trend',data:linearTrend(labels,lengthVals),borderWidth:2,pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{title:items=>'10-årsperiod t.o.m. '+items[0].label,label:c=>c.dataset.label+': '+Math.round(c.parsed.y)+' dygn'}}},
      scales:{x:{grid:{display:false}},y:{beginAtZero:false,title:{display:true,text:'dygn'}}}}
  });
  el('vegetationLengthTrendText').textContent=trendRateText(labels,lengthVals,'dygn');

  const startVals=climate.map(r=>r.start_doy);
  const startFinite=startVals.filter(Number.isFinite);
  const startAxisMin=startFinite.length?Math.min(...startFinite)-7:undefined;
  const startAxisMax=startFinite.length?Math.max(...startFinite)+7:undefined;
  el('vegetationStartTrendText').textContent=trendRateText(labels,startVals,'dygn');
  destroyChart('vegetationStart');
  charts.vegetationStart=new Chart(el('vegetationStart'),{
    data:{labels,datasets:[
      {type:'bar',label:'Start',data:startVals,backgroundColor:'rgba(230,126,34,0.42)',borderWidth:0},
      {type:'line',label:'Linjär trend',data:linearTrend(labels,startVals),borderWidth:2,pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{title:items=>'10-årsperiod t.o.m. '+items[0].label,label:c=>c.dataset.label==='Start'?'Start: '+dayOfYearLabel(c.parsed.y):'Trend: '+dayOfYearLabel(c.parsed.y)}}},
      scales:{x:{grid:{display:false}},y:{min:startAxisMin,max:startAxisMax,title:{display:true,text:'datum'},ticks:{callback:v=>dayOfYearLabel(v)}}}}
  });

  const endVals=climate.map(r=>r.end_doy);
  const endFinite=endVals.filter(Number.isFinite);
  const endAxisMin=endFinite.length?Math.min(...endFinite)-7:undefined;
  const endAxisMax=endFinite.length?Math.max(...endFinite)+7:undefined;
  el('vegetationEndTrendText').textContent=trendRateText(labels,endVals,'dygn');
  destroyChart('vegetationEnd');
  charts.vegetationEnd=new Chart(el('vegetationEnd'),{
    data:{labels,datasets:[
      {type:'bar',label:'Slut',data:endVals,backgroundColor:'rgba(46,139,87,0.40)',borderWidth:0},
      {type:'line',label:'Linjär trend',data:linearTrend(labels,endVals),borderWidth:2,pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{title:items=>'10-årsperiod t.o.m. '+items[0].label,label:c=>c.dataset.label==='Slut'?'Slut: '+dayOfYearLabel(c.parsed.y):'Trend: '+dayOfYearLabel(c.parsed.y)}}},
      scales:{x:{grid:{display:false}},y:{min:endAxisMin,max:endAxisMax,title:{display:true,text:'datum'},ticks:{callback:v=>dayOfYearLabel(v)}}}}
  });

  const frost=climate.filter(r=>r.frost_days!=null);
  el('vegetationFrostTrendText').textContent=trendRateText(frost.map(r=>r.window_end),frost.map(r=>r.frost_days),'dygn');
  destroyChart('vegetationFrost');
  charts.vegetationFrost=new Chart(el('vegetationFrost'),{
    data:{labels:frost.map(r=>r.window_end),datasets:[
      {type:'bar',label:'Frostnätter',data:frost.map(r=>r.frost_days),backgroundColor:'#6b8fb3',borderWidth:0},
      {type:'line',label:'Linjär trend',data:linearTrend(frost.map(r=>r.window_end),frost.map(r=>r.frost_days)),borderWidth:2,pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{title:items=>'År '+items[0].label,label:c=>c.dataset.label+': '+Math.round(c.parsed.y)+' dygn'}}},
      scales:{x:{grid:{display:false}},y:{beginAtZero:true,title:{display:true,text:'dygn'}}}}
  });

}

function daylightHoursForDate(dateStr){
  const s=solarTimes(dateStr);
  if(s.polarDay)return 24;
  if(s.polarNight)return 0;
  if(s.sunriseMinutes==null||s.sunsetMinutes==null)return null;
  let mins=s.sunsetMinutes-s.sunriseMinutes;
  if(mins<0)mins+=1440;
  return mins/60;
}
function daylightHoursInMonth(year,month){
  const days=new Date(Date.UTC(year,month,0)).getUTCDate();
  let total=0,valid=0;
  for(let d=1;d<=days;d++){
    const dateStr=year+'-'+String(month).padStart(2,'0')+'-'+String(d).padStart(2,'0');
    const h=daylightHoursForDate(dateStr);
    if(h!=null&&Number.isFinite(h)){total+=h;valid++;}
  }
  return valid===days?total:null;
}

async function loadLightningMapIndex(){
  if(lightningMapIndex)return lightningMapIndex;
  const r=await fetch('lightning_map/index.json?v=2',{cache:'no-store'});
  if(!r.ok)throw new Error('Blixtkartan väntar på första kartbygget.');
  lightningMapIndex=await r.json();
  return lightningMapIndex;
}

async function loadLightningMapYear(year){
  const key=Number(year);
  if(!Number.isFinite(key))throw new Error('Ogiltigt blixtår.');
  if(lightningMapCache.has(key))return lightningMapCache.get(key);
  const idx=await loadLightningMapIndex();
  const meta=(idx.years||[]).find(x=>Number(x.year)===key);
  if(!meta)throw new Error('Blixtkartan saknar data för '+key+'.');
  const r=await fetch('lightning_map/'+meta.file+'?v=2',{cache:'no-store'});
  if(!r.ok)throw new Error('Blixtkartan saknar data för '+key+'.');
  const data=await r.json();
  lightningMapCache.set(key,data);
  return data;
}

async function loadLightningMapRange(from,to){
  const idx=await loadLightningMapIndex();
  const years=(idx.years||[]).map(x=>Number(x.year)).filter(y=>y>=from&&y<=to).sort((a,b)=>a-b);
  if(!years.length)throw new Error('Inga blixtår finns i valt intervall.');
  const data=await Promise.all(years.map(loadLightningMapYear));
  return {years,data};
}

function lightningSurfaceLabel(s){
  return {mainland:'Fastland',islands:'Öar',sea:'Hav',inland_water:'Inlandsvatten',uncertain:'Osäkert område'}[s]||s;
}

function lightningGridCount(cell,surface,month){
  if(surface==='all'){
    return month ? Number(cell.by_month?.[String(month)]||0) : Number(cell.count||0);
  }
  if(month){
    return Number(cell.by_surface_month?.[surface]?.[String(month)]||0);
  }
  return Number(cell.by_surface?.[surface]||0);
}

function lightningHexToRgb(hex){
  const h=hex.replace('#','');
  return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)];
}
function lightningMixColor(a,b,t){
  const x=lightningHexToRgb(a),y=lightningHexToRgb(b);
  const c=x.map((v,i)=>Math.round(v+(y[i]-v)*Math.max(0,Math.min(1,t))));
  return '#'+c.map(v=>v.toString(16).padStart(2,'0')).join('');
}
function lightningDensityColor(v,max){
  if(v<=0)return 'rgba(0,0,0,0)';
  const p=Math.max(0,Math.min(1,max>0?v/max:0));
  return p<=0.5
    ? lightningMixColor('#bfdbfe','#facc15',p/0.5)
    : lightningMixColor('#facc15','#dc2626',(p-0.5)/0.5);
}

async function renderLightningMapLayer(filterOverride=null){
  if(!lightningMapLeaflet)return;
  if(lightningMapLayer)lightningMapLeaflet.removeLayer(lightningMapLayer);
  lightningMapLayer=L.layerGroup();

  const mode=el('lightningMapMode')?.value||'grid2000';
  const surface=el('lightningMapSurface')?.value||'all';
  const status=el('lightningMapStatus');
  const f=filterOverride||currentFilters();

  if(mode==='none'){
    if(status)status.textContent='Blixtlagret är avstängt.';
    return;
  }

  if(status)status.textContent='Laddar blixtdata för valt filter…';

  try{
    const range=await loadLightningMapRange(f.from,f.to);
    const month=Number(f.month)||0;
    const monthLabel=month?months[month-1]:'alla månader';

    if(mode==='points'){
      const pts=[];
      range.data.forEach(data=>{
        (data.points||[]).forEach(p=>{
          if(month&&Number(p.month)!==month)return;
          if(surface!=='all'&&p.surface!==surface)return;
          pts.push(p);
        });
      });
      pts.forEach(p=>{
        const m=L.circleMarker([p.lat,p.lon],{
          radius:3,color:'#111827',weight:.4,fillColor:'#f59e0b',fillOpacity:.72
        });
        const current=p.current_ka==null?'okänd':Number(p.current_ka).toLocaleString('sv-SE',{maximumFractionDigits:1})+' kA';
        m.bindPopup((p.datetime_utc||'')+'<br>'+lightningSurfaceLabel(p.surface)+'<br>Strömstyrka: '+current);
        m.addTo(lightningMapLayer);
      });
      lightningMapLayer.addTo(lightningMapLeaflet);
      if(status)status.textContent=f.from+'–'+f.to+' · '+monthLabel+': '+pts.length.toLocaleString('sv-SE')+' registrerade urladdningar'+(surface==='all'?'.':' · '+lightningSurfaceLabel(surface)+'.');
      return;
    }

    const gridSize=mode==='grid1000'?1000:mode==='grid4000'?4000:2000;
    const aggregated=new Map();
    range.data.forEach(data=>{
      const grid=(data.grids?.[String(gridSize)]||[]);
      grid.forEach(c=>{
        const n=lightningGridCount(c,surface,month);
        if(n<=0)return;
        const key=String(c.lon)+','+String(c.lat);
        if(!aggregated.has(key))aggregated.set(key,{c,sum:0});
        aggregated.get(key).sum+=n;
      });
    });

    const yearCount=range.years.length;
    const isAverage=yearCount>1;
    const cells=[...aggregated.values()].map(x=>({
      c:x.c,
      n:isAverage?x.sum/yearCount:x.sum
    })).filter(x=>x.n>0);
    const max=Math.max(1,...cells.map(x=>x.n));

    cells.forEach(({c,n})=>{
      const poly=L.polygon(c.polygon.map(x=>[x[1],x[0]]),{
        color:'#aeb8c4',weight:.55,opacity:.82,
        fillColor:lightningDensityColor(n,max),fillOpacity:.72
      });
      const valueText=isAverage
        ? n.toLocaleString('sv-SE',{maximumFractionDigits:2})+' urladdningar per år'
        : n.toLocaleString('sv-SE',{maximumFractionDigits:0})+' urladdningar';
      const km=gridSize/1000;
      poly.bindPopup('<b>'+km+' × '+km+' km-ruta</b><br>'+valueText+'<br>'+monthLabel+(surface==='all'?'':' · '+lightningSurfaceLabel(surface)));
      poly.addTo(lightningMapLayer);
    });
    lightningMapLayer.addTo(lightningMapLeaflet);

    const total=cells.reduce((s,x)=>s+x.n,0);
    if(status){
      status.textContent=(isAverage?'Medel '+f.from+'–'+f.to:f.from)+' · '+monthLabel+': '+
        total.toLocaleString('sv-SE',{maximumFractionDigits:isAverage?1:0})+
        (isAverage?' urladdningar per år i genomsnitt':' urladdningar')+
        ' · '+cells.length.toLocaleString('sv-SE')+' belagda '+(gridSize/1000)+' × '+(gridSize/1000)+' km-rutor'+
        (surface==='all'?'.':' · '+lightningSurfaceLabel(surface)+'.');
    }
  }catch(err){
    if(status)status.textContent=err.message;
  }
}

function setupLightningMapControls(){
  el('lightningMapMode')?.addEventListener('change',()=>renderLightningMapLayer());
  el('lightningMapSurface')?.addEventListener('change',()=>renderLightningMapLayer());
}

async function initLightningMap(){
  const mapEl=el('lightningMap');
  if(!mapEl||typeof L==='undefined')return;
  const status=el('lightningMapStatus');
  if(lightningMapLeaflet){
    setTimeout(()=>lightningMapLeaflet.invalidateSize(),50);
    return;
  }
  try{
    if(status)status.textContent='Laddar blixtkartan…';
    lightningMapLeaflet=L.map(mapEl,{zoomControl:true});
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:18,attribution:'&copy; OpenStreetMap contributors'
    }).addTo(lightningMapLeaflet);

    const br=await fetch('lightning_map/boundary.geojson?v=1',{cache:'no-store'});
    if(br.ok){
      const boundary=await br.json();
      lightningMapBoundary=L.geoJSON(boundary,{style:{color:'#dc2626',weight:2.4,fill:false}}).addTo(lightningMapLeaflet);
      const b=lightningMapBoundary.getBounds();if(b.isValid())lightningMapLeaflet.fitBounds(b.pad(.04));
    }

    const legend=L.control({position:'topright'});
    legend.onAdd=()=>{
      const div=L.DomUtil.create('div','seaice-map-legend');
      div.innerHTML='<b>Blixtar per rutnätscell</b>'+
        '<div style="margin:5px 0 2px;width:118px;height:12px;border-radius:2px;background:linear-gradient(90deg,#bfdbfe 0%,#facc15 50%,#dc2626 100%)"></div>'+
        '<div style="display:flex;justify-content:space-between;width:118px;font-size:11px"><span>Låg</span><span>Medel</span><span>Hög</span></div>'+
        '<div style="margin-top:5px"><i style="background:transparent;border:2px solid #dc2626"></i>Luleå kommun</div>';
      return div;
    };
    legend.addTo(lightningMapLeaflet);

    await loadLightningMapIndex();
    await renderLightningMapLayer();
  }catch(err){
    if(status)status.textContent=err.message;
  }
}

function renderLightning(f){
  if(lightningMapLeaflet)renderLightningMapLayer(f);
  const L=DATA.lightning||{};
  const has=(L.annual||[]).length>0;
  const noData=el('lightningNoData');
  if(noData)noData.style.display=has?'none':'block';
  ['lightningAnnual','lightningDays','lightningMonthly','lightningUncertain'].forEach(id=>{
    const canvas=el(id);if(canvas)canvas.parentElement.style.display=has?'block':'none';
    if(!has)destroyChart(id);
  });
  if(!has)return;

  const classes=[
    {key:'mainland',label:'Fastland',color:'rgba(79,157,105,0.68)'},
    {key:'islands',label:'Öar',color:'rgba(242,201,76,0.68)'},
    {key:'sea',label:'Hav',color:'rgba(54,162,235,0.62)'},
    {key:'inland_water',label:'Inlandsvatten',color:'rgba(125,187,214,0.52)'}
  ];
  const annualClasses=[
    ...classes,
    {key:'uncertain_area_500',label:'Osäkert område',color:'rgba(156,163,175,0.72)'}
  ];
  const annualSource=f.month?(L.monthly_by_year||[]).filter(r=>r.month===f.month):(L.annual||[]);
  const rows=annualSource.filter(r=>r.year>=f.from&&r.year<=f.to).sort((a,b)=>a.year-b.year);
  const years=rows.map(r=>r.year);

  destroyChart('lightningAnnual');
  charts.lightningAnnual=new Chart(el('lightningAnnual'),{
    type:'bar',
    data:{labels:years,datasets:annualClasses.map(x=>({label:x.label,stack:'surface',backgroundColor:x.color,borderWidth:0,data:rows.map(r=>{
      const uncertain=r.uncertain_area_500||0;
      if(x.key==='uncertain_area_500')return uncertain;
      const bySurface=r.uncertain_by_surface||{};
      return Math.max(0,(r[x.key]||0)-(bySurface[x.key]||0));
    })}))},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{label:c=>c.dataset.label+': '+Math.round(c.parsed.y)}}},
      scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,beginAtZero:true,title:{display:true,text:'urladdningar'},ticks:{precision:0}}}}
  });

  const dayVals=rows.map(r=>r.lightning_days||0);
  destroyChart('lightningDays');
  charts.lightningDays=new Chart(el('lightningDays'),{
    data:{labels:years,datasets:[
      {type:'bar',label:'Blixtdygn',data:dayVals,backgroundColor:'rgba(99,102,241,0.58)',borderWidth:0},
      {type:'line',label:'Linjär trend',data:linearTrend(years,dayVals),borderWidth:2,pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{label:c=>c.dataset.label+': '+Number(c.parsed.y).toLocaleString('sv-SE',{maximumFractionDigits:1})+' dygn'}}},
      scales:{x:{grid:{display:false}},y:{beginAtZero:true,title:{display:true,text:'dygn'},ticks:{precision:0}}}}
  });
  if(el('lightningDaysTrendText'))el('lightningDaysTrendText').textContent=trendRateText(years,dayVals,'dygn');

  const monthRows=(L.monthly_by_year||[]).filter(r=>r.year>=f.from&&r.year<=f.to);
  const monthAgg=months.map((_,i)=>{
    const rr=monthRows.filter(r=>r.month===i+1);
    const yearsN=new Set(rr.map(r=>r.year)).size||1;
    const out={};
    annualClasses.forEach(x=>{
      if(x.key==='uncertain_area_500'){
        out[x.key]=rr.reduce((s,r)=>s+(r.uncertain_area_500||0),0)/yearsN;
      }else{
        out[x.key]=rr.reduce((s,r)=>{
          const bySurface=r.uncertain_by_surface||{};
          return s+Math.max(0,(r[x.key]||0)-(bySurface[x.key]||0));
        },0)/yearsN;
      }
    });
    return out;
  });
  destroyChart('lightningMonthly');
  charts.lightningMonthly=new Chart(el('lightningMonthly'),{
    type:'bar',
    data:{labels:months,datasets:annualClasses.map(x=>({label:x.label,stack:'surface',backgroundColor:x.color,borderWidth:0,data:monthAgg.map(r=>r[x.key]||0)}))},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{label:c=>c.dataset.label+': '+c.parsed.y.toFixed(1).replace('.',',')}}},
      scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,beginAtZero:true,title:{display:true,text:'genomsnitt per år'}}}}
  });

  const uncertaintyTypes=[
    {key:'mainland__sea',label:'Fastland ↔ hav',color:'#2563eb'},
    {key:'islands__sea',label:'Öar ↔ hav',color:'#f59e0b'},
    {key:'inland_water__mainland',label:'Fastland ↔ inlandsvatten',color:'#16a34a'},
    {key:'inland_water__islands',label:'Öar ↔ inlandsvatten',color:'#a855f7'},
    {key:'inland_water__sea',label:'Hav ↔ inlandsvatten',color:'#06b6d4'},
    {key:'islands__mainland',label:'Fastland ↔ öar',color:'#ec4899'}
  ];
  const visibleTypes=uncertaintyTypes.filter(t=>rows.some(r=>((r.uncertainty_pairs||{})[t.key]||0)>0));
  const uncertaintyDatasets=visibleTypes.map(t=>({
    label:t.label,
    stack:'uncertainty',
    backgroundColor:t.color,
    borderWidth:0,
    data:rows.map(r=>((r.uncertainty_pairs||{})[t.key]||0))
  }));
  uncertaintyDatasets.push({
    label:'Kommungräns',
    stack:'uncertainty',
    backgroundColor:'#374151',
    borderWidth:0,
    data:rows.map(r=>r.municipality_boundary_uncertain_500||0)
  });
  destroyChart('lightningUncertain');
  charts.lightningUncertain=new Chart(el('lightningUncertain'),{
    type:'bar',
    data:{labels:years,datasets:uncertaintyDatasets},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{label:c=>c.dataset.label+': '+Math.round(c.parsed.y)}}},
      scales:{
        x:{stacked:true,grid:{display:false}},
        y:{stacked:true,beginAtZero:true,title:{display:true,text:'urladdningar'},ticks:{precision:0}}
      }}
  });
}

function seaIceTypeColor(t){
  if(t===8)return '#a78bfa';
  if(t>=6)return '#60a5fa';
  if(t>=4)return '#93c5fd';
  return '#bfdbfe';
}

function formatSeaIceMapDate(iso){
  const d=new Date(iso+'T12:00:00Z');
  return d.toLocaleDateString('sv-SE',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
}

let seaIceMapIndex=null,seaIceMapFolder=null,seaIceRequest=0,seaIceCoverageLayer=null;
async function loadSeaIceSeasonManifest(){
  if(seaIceSeasonManifest)return seaIceSeasonManifest;
  const status=el('seaIceSeasonStatus'),select=el('seaIceSeasonSelect');
  if(!seaIceMapIndex){
    const r=await fetch('seaice/index.json',{cache:'no-store'});
    if(!r.ok)throw new Error('Säsongsindex saknas.');
    seaIceMapIndex=(await r.json()).seasons||[];
    select.replaceChildren(...seaIceMapIndex.map(x=>new Option(x.season,x.folder)));
    select.disabled=!seaIceMapIndex.length;
  }
  const folder=select.value;
  if(!seaIceMapIndex.some(x=>x.folder===folder))throw new Error('Inga publicerade kartsäsonger.');
  const r=await fetch('seaice/'+folder+'/manifest.json',{cache:'no-store'});
  if(!r.ok)throw new Error('Säsongens kartindex saknas.');
  const manifest=await r.json();
  if(select.value!==folder)throw new Error('Säsongsval ändrat.');
  const dates=manifest.dates||[];
  if(!dates.length)throw new Error('Inga kartdatum för vald säsong.');
  seaIceMapFolder=folder;seaIceSeasonManifest=manifest;
  const slider=el('seaIceSeasonSlider');
  slider.min=0;slider.max=String(dates.length-1);slider.value=slider.max;slider.disabled=false;
  el('seaIcePrevDate').disabled=dates.length<2;el('seaIceNextDate').disabled=true;
  updateSeaIceSeasonDateLabel();
  if(status)status.textContent='Välj datum. Endast publicerade kartdatum visas.';
  return manifest;
}

function updateSeaIceSeasonDateLabel(){
  const dates=seaIceSeasonManifest?.dates||[];
  const slider=el('seaIceSeasonSlider');
  if(!slider||!dates.length)return;
  const item=dates[Number(slider.value)];
  if(!item)return;
  const label=el('seaIceSeasonDateLabel');
  if(label)label.textContent=formatSeaIceMapDate(item.date);
}

async function showSeaIceSeasonDate(index){
  if(!seaIceLeafletMap)return;
  const request=++seaIceRequest;
  const manifest=await loadSeaIceSeasonManifest();
  const folder=seaIceMapFolder;
  const dates=manifest.dates||[];
  if(!dates.length)return;
  const safe=Math.max(0,Math.min(dates.length-1,Number(index)||0));
  const slider=el('seaIceSeasonSlider');
  slider.value=String(safe);
  updateSeaIceSeasonDateLabel();
  el('seaIcePrevDate').disabled=safe===0;el('seaIceNextDate').disabled=safe===dates.length-1;
  const item=dates[safe];
  const status=el('seaIceSeasonStatus');
  if(status)status.textContent='Laddar '+formatSeaIceMapDate(item.date)+'…';
  const started=performance.now();

  try{
    let geo=seaIceSeasonCache.get(item.date);
    let kb=null;
    if(!geo){
      const r=await fetch('seaice/'+folder+'/'+item.file+'?v=2',{cache:'no-store'});
      if(!r.ok)throw new Error('Kartfil saknas för '+item.date+'.');
      const textData=await r.text();
      kb=Math.round(new Blob([textData]).size/1024);
      geo=JSON.parse(textData);
      seaIceSeasonCache.set(item.date,geo);
    }

    if(request!==seaIceRequest)return;
    if(seaIceSeasonLayer)seaIceLeafletMap.removeLayer(seaIceSeasonLayer);
    if(seaIceCoverageLayer)seaIceLeafletMap.removeLayer(seaIceCoverageLayer);
    const coverage=(geo.features||[]).filter(f=>f.properties?.kind==='smhi_analysis'&&f.properties?.source_date===item.date);
    seaIceCoverageLayer=L.geoJSON({type:'FeatureCollection',features:coverage},{style:{color:'#1f5f8b',weight:2,fillColor:'#67b7e1',fillOpacity:.40}}).addTo(seaIceLeafletMap);
    el('seaIceMapStatus').textContent=coverage.length?'Analyserad havsyta för '+item.date+'.':'Historisk karta: datumsspecifik analyserad havsyta saknas och visas därför inte.';
    seaIceSeasonLayer=L.geoJSON(geo,{
      filter:f=>f.properties?.kind!=='smhi_analysis',
      style:f=>({
        color:'#334155',
        weight:1,
        fillColor:seaIceTypeColor(Number(f?.properties?.ice_type)),
        fillOpacity:.62
      }),
      onEachFeature:(f,layer)=>{
        const p=f.properties||{};
        const rows=[
          p.ice_type_name?'Istyp: '+p.ice_type_name:null,
          p.iceact?'Koncentration: '+p.iceact:null,
          p.mean_thickness_cm!=null?'Medeltjocklek: '+p.mean_thickness_cm+' cm':null,
          p.max_thickness_cm!=null?'Maximal tjocklek: '+p.max_thickness_cm+' cm':null
        ].filter(Boolean);
        if(rows.length)layer.bindPopup(rows.join('<br>'));
      }
    }).addTo(seaIceLeafletMap);

    const ms=Math.round(performance.now()-started);
    const count=(geo.features||[]).filter(f=>f.properties?.kind!=='smhi_analysis').length;
    const bits=[
      formatSeaIceMapDate(item.date)+': '+count+' ispolygoner',
      item.analysis_coverage_pct!=null?'analystäckning '+Number(item.analysis_coverage_pct).toLocaleString('sv-SE')+' %':null,
      item.ice_share_pct!=null?'isutbredning '+Number(item.ice_share_pct).toLocaleString('sv-SE',{maximumFractionDigits:4})+' %':null,
      item.mean_ice_thickness_cm!=null?'medeltjocklek '+Number(item.mean_ice_thickness_cm).toLocaleString('sv-SE')+' cm':null,
      item.max_ice_thickness_cm!=null?'max '+Number(item.max_ice_thickness_cm).toLocaleString('sv-SE')+' cm':null,
      kb!=null?kb+' kB':null,
      ms+' ms'
    ].filter(Boolean);
    if(status)status.textContent=bits.join(' · ');
  }catch(err){
    if(status)status.textContent=err.message;
  }
}

function algaeClassColor(name){
  const colors={
    surface:'#ff9900',risk:'#ffff00',cloud:'#7a7a7a',no_data:'#111827',
    class_1:'#7a7a7a',class_2:'#ffff00',class_3:'#ff9900',class_4:'#111827'
  };
  return colors[name]||'#60a5fa';
}

function algaeClassLabel(name){
  const labels={
    surface:'Ytansamling',risk:'Risk för ytansamling',cloud:'Moln',no_data:'Data saknas',
    class_1:'Klass 1 – moln (preliminär)',
    class_2:'Klass 2 – risk för ytansamling (preliminär)',
    class_3:'Klass 3 – ytansamling (preliminär)',
    class_4:'Klass 4 – data saknas (preliminär)'
  };
  if(labels[name])return labels[name];
  const m=String(name||'').match(/^class_(.+)$/);
  return m?'SMHI klass '+m[1]+' (betydelse okänd)':(name||'Övrigt');
}

function algaeClassRows(manifest){
  const dates=manifest?.dates||[];
  const keys=new Set();
  dates.forEach(r=>{
    const raw=r.classes_pct_sea||{};
    Object.keys(raw).forEach(k=>keys.add(k));
    if(!Object.keys(raw).length){
      if((r.surface_pct_sea||0)>0)keys.add('surface');
      if((r.risk_pct_sea||0)>0)keys.add('risk');
      if((r.cloud_pct_sea||0)>0)keys.add('cloud');
      if((r.no_data_pct_sea||0)>0)keys.add('no_data');
    }
  });
  const order=['class_3','surface','class_2','risk','class_1','cloud','class_4','no_data'];
  return [...keys].sort((a,b)=>{
    const ai=order.indexOf(a),bi=order.indexOf(b);
    if(ai>=0||bi>=0)return (ai<0?999:ai)-(bi<0?999:bi);
    return String(a).localeCompare(String(b),'sv');
  });
}

function algaePct(row,key){
  if(row?.classes_pct_sea&&row.classes_pct_sea[key]!=null)return Number(row.classes_pct_sea[key])||0;
  const fallback={surface:'surface_pct_sea',risk:'risk_pct_sea',cloud:'cloud_pct_sea',no_data:'no_data_pct_sea'};
  return fallback[key]&&row?.[fallback[key]]!=null?Number(row[fallback[key]])||0:0;
}

function renderAlgaeCharts(manifest){
  const rows=manifest?.dates||[];
  const keys=algaeClassRows(manifest);
  if(!el('algaeDailyClasses')||!el('algaeClassDays'))return;

  destroyChart('algaeDailyClasses');
  destroyChart('algaeClassDays');

  if(!rows.length||!keys.length){
    const msg='Klassarealer saknas i nuvarande manifest. Nästa algkörning fyller på dem från de redan sparade kartfilerna.';
    const a=el('algaeDailyClasses')?.parentElement?.querySelector('.hint');
    const b=el('algaeClassDays')?.parentElement?.querySelector('.hint');
    if(a)a.textContent=msg;
    if(b)b.textContent=msg;
    return;
  }

  charts.algaeDailyClasses=new Chart(el('algaeDailyClasses'),{
    type:'bar',
    data:{
      labels:rows.map(r=>r.date),
      datasets:keys.map(k=>({
        label:algaeClassLabel(k),
        data:rows.map(r=>algaePct(r,k)),
        backgroundColor:algaeClassColor(k),
        borderWidth:0,
        stack:'algae'
      }))
    },
    options:{
      responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{label:c=>c.dataset.label+': '+c.parsed.y.toLocaleString('sv-SE',{maximumFractionDigits:2})+' %'}}},
      scales:{
        x:{stacked:true,grid:{display:false},ticks:{autoSkip:true,maxTicksLimit:24,maxRotation:55,minRotation:35}},
        y:{stacked:true,beginAtZero:true,max:100,title:{display:true,text:'andel av kommunal havsyta (%)'},ticks:{callback:v=>v+' %'}}
      }
    }
  });

  const dayCounts=keys.map(k=>rows.reduce((n,r)=>n+(algaePct(r,k)>0?1:0),0));
  charts.algaeClassDays=new Chart(el('algaeClassDays'),{
    type:'bar',
    data:{
      labels:keys.map(algaeClassLabel),
      datasets:[{label:String(manifest.year||''),data:dayCounts,backgroundColor:keys.map(algaeClassColor),borderWidth:0}]
    },
    options:{
      responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>c.parsed.y+' observationsdagar'}}},
      scales:{x:{grid:{display:false}},y:{beginAtZero:true,title:{display:true,text:'observationsdagar'},ticks:{precision:0}}}
    }
  });
}

async function loadAlgaeHistoryIndex(){
  if(algaeHistoryIndex)return algaeHistoryIndex;
  const r=await fetch('algae/index.json?v=1',{cache:'no-store'});
  if(!r.ok){
    const current=new Date().getUTCMonth()+1>=6?new Date().getUTCFullYear():new Date().getUTCFullYear()-1;
    algaeHistoryIndex={years:[{year:current}]};
    return algaeHistoryIndex;
  }
  algaeHistoryIndex=await r.json();
  const select=el('algaeYear');
  if(select){
    const years=(algaeHistoryIndex.years||[]).map(x=>Number(x.year)).filter(Number.isFinite).sort((a,b)=>b-a);
    select.innerHTML=years.map(y=>'<option value="'+y+'">'+y+(y<=2009?' · äldre klassning':'')+'</option>').join('');
  }
  return algaeHistoryIndex;
}

async function loadAlgaeSeasonManifest(year=null,force=false){
  const status=el('algaeSeasonStatus');
  try{
    const idx=await loadAlgaeHistoryIndex();
    const available=(idx.years||[]).map(x=>Number(x.year)).filter(Number.isFinite).sort((a,b)=>b-a);
    if(year==null){
      const selected=Number(el('algaeYear')?.value);
      year=Number.isFinite(selected)&&selected?selected:(available[0]||new Date().getUTCFullYear());
    }
    if(!force&&algaeSeasonManifest&&Number(algaeSeasonManifest.year)===Number(year))return algaeSeasonManifest;

    const r=await fetch('algae/'+year+'/manifest.json?v=1',{cache:'no-store'});
    if(!r.ok)throw new Error('Ingen algsäsong hittades för '+year+'.');
    algaeSeasonManifest=await r.json();
    if(el('algaeYear'))el('algaeYear').value=String(year);
    renderAlgaeCharts(algaeSeasonManifest);

    const dates=algaeSeasonManifest.dates||[];
    const slider=el('algaeSeasonSlider');
    if(!slider||!dates.length)throw new Error('Inga algkartdatum hittades för '+year+'.');
    slider.min=0;
    slider.max=String(dates.length-1);
    slider.value=String(dates.length-1);
    slider.disabled=false;
    el('algaePrevDate').disabled=false;
    el('algaeNextDate').disabled=false;
    if(el('algaeSeasonLabel'))el('algaeSeasonLabel').textContent='Algsäsong '+year;
    updateAlgaeSeasonDateLabel();

    const legacy=algaeSeasonManifest.legacy_classification||Number(year)<=2009;
    if(status)status.textContent=legacy
      ? 'Äldre SMHI-klassning (2002–2009). Klassnamnen är preliminära och kan inte säkert jämföras över metodskiftet. Moln och dataluckor är inte algfria observationer.'
      : 'Välj datum. Klass 1 ≈ moln, klass 4 ≈ data saknas. Ingen klass 2/3 registrerades i Luleås WFS 2002–2026; detta visar inte att all algblomning saknas.';
    return algaeSeasonManifest;
  }catch(err){
    if(status)status.textContent=err.message;
    throw err;
  }
}

function updateAlgaeSeasonDateLabel(){
  const dates=algaeSeasonManifest?.dates||[];
  const slider=el('algaeSeasonSlider');
  if(!slider||!dates.length)return;
  const item=dates[Number(slider.value)];
  if(!item)return;
  const label=el('algaeSeasonDateLabel');
  if(label)label.textContent=formatSeaIceMapDate(item.date);
}

async function showAlgaeSeasonDate(index){
  if(!algaeLeafletMap)return;
  const manifest=await loadAlgaeSeasonManifest();
  const dates=manifest.dates||[];
  if(!dates.length)return;
  const safe=Math.max(0,Math.min(dates.length-1,Number(index)||0));
  const slider=el('algaeSeasonSlider');
  slider.value=String(safe);
  updateAlgaeSeasonDateLabel();
  const item=dates[safe];
  const status=el('algaeSeasonStatus');
  if(status)status.textContent='Laddar '+formatSeaIceMapDate(item.date)+'…';
  const started=performance.now();

  try{
    let geo=algaeSeasonCache.get(item.date);
    let kb=null;
    if(!geo){
      const r=await fetch('algae/'+manifest.year+'/'+item.file+'?v=1',{cache:'no-store'});
      if(!r.ok)throw new Error('Kartfil saknas för '+item.date+'.');
      const textData=await r.text();
      kb=Math.round(new Blob([textData]).size/1024);
      geo=JSON.parse(textData);
      algaeSeasonCache.set(item.date,geo);
    }

    if(algaeSeasonLayer)algaeLeafletMap.removeLayer(algaeSeasonLayer);
    algaeSeasonLayer=L.geoJSON(geo,{
      style:f=>({
        color:'#334155',
        weight:.7,
        fillColor:algaeClassColor(f?.properties?.algae_class),
        fillOpacity:.62
      }),
      onEachFeature:(f,layer)=>{
        const p=f.properties||{};
        const names={surface:'Ytansamling',risk:'Risk för ytansamling',cloud:'Moln',no_data:'Data saknas'};
        const rows=[
          'Klass: '+(names[p.algae_class]||algaeClassLabel(p.algae_class)||'Övrigt'),
          p.date?'Datum: '+p.date:null
        ].filter(Boolean);
        layer.bindPopup(rows.join('<br>'));
      }
    }).addTo(algaeLeafletMap);

    const ms=Math.round(performance.now()-started);
    const rawClasses=Object.keys(item.classes_pct_sea||{}).filter(k=>/^class_/.test(k)&&Number(item.classes_pct_sea[k])>0);
    const unknown=rawClasses.filter(k=>!['class_1','class_2','class_3','class_4'].includes(k));
    const pct=k=>Number(item.classes_pct_sea?.[k]||0).toLocaleString('sv-SE',{maximumFractionDigits:2});
    const bits=[
      formatSeaIceMapDate(item.date)+': '+(geo.features||[]).length+' polygoner',
      Number(manifest.year)<=2009?'äldre klassning; tolkning osäker':null,
      item.classes_pct_sea?.class_1!=null?'moln (klass 1) '+pct('class_1')+' %':null,
      item.classes_pct_sea?.class_4!=null?'data saknas (klass 4) '+pct('class_4')+' %':null,
      item.classes_pct_sea?.class_2!=null?'riskklass 2 '+pct('class_2')+' %':null,
      item.classes_pct_sea?.class_3!=null?'ytansamlingsklass 3 '+pct('class_3')+' %':null,
      unknown.length?'Okända klasser: '+unknown.map(k=>k.replace('class_','')).join(', '):null,
      'Inga registrerade klass 2/3 i historisk WFS-kontroll; algfrihet kan inte fastställas',
      kb!=null?kb+' kB':null,
      ms+' ms'
    ].filter(Boolean);
    if(status)status.textContent=bits.join(' · ');
  }catch(err){
    if(status)status.textContent=err.message;
  }
}

function setupAlgaeSeasonControls(){
  const slider=el('algaeSeasonSlider');
  if(!slider)return;
  slider.addEventListener('input',()=>{
    updateAlgaeSeasonDateLabel();
    clearTimeout(algaeSeasonTimer);
    algaeSeasonTimer=setTimeout(()=>showAlgaeSeasonDate(slider.value),180);
  });
  el('algaePrevDate')?.addEventListener('click',()=>showAlgaeSeasonDate(Number(slider.value)-1));
  el('algaeNextDate')?.addEventListener('click',()=>showAlgaeSeasonDate(Number(slider.value)+1));
  el('algaeYear')?.addEventListener('change',async e=>{
    const year=Number(e.target.value);
    if(algaeSeasonLayer&&algaeLeafletMap){
      algaeLeafletMap.removeLayer(algaeSeasonLayer);
      algaeSeasonLayer=null;
    }
    await loadAlgaeSeasonManifest(year,true);
    await showAlgaeSeasonDate(el('algaeSeasonSlider')?.value||0);
  });
}

async function initAlgaeMap(){
  const mapEl=el('algaeMap');
  if(!mapEl||typeof L==='undefined')return;
  const status=el('algaeMapStatus');
  if(algaeLeafletMap){
    setTimeout(()=>algaeLeafletMap.invalidateSize(),50);
    return;
  }
  if(status)status.textContent='Laddar Luleås havsgeometri…';
  try{
    const r=await fetch('seaice_analysis_area.geojson?v=1',{cache:'no-store'});
    if(!r.ok)throw new Error('Luleås havsgeometri saknas.');
    const geo=await r.json();

    algaeLeafletMap=L.map(mapEl,{zoomControl:true});
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:18,
      attribution:'&copy; OpenStreetMap contributors'
    }).addTo(algaeLeafletMap);

    const municipal=L.geoJSON(geo,{
      filter:f=>f?.properties?.kind==='municipal_sea',
      style:{color:'#dc2626',weight:2.5,fill:false,fillOpacity:0}
    }).addTo(algaeLeafletMap);
    const bounds=municipal.getBounds();
    if(bounds.isValid())algaeLeafletMap.fitBounds(bounds.pad(.03));

    const legend=L.control({position:'topright'});
    legend.onAdd=()=>{
      const div=L.DomUtil.create('div','seaice-map-legend');
      div.innerHTML=
        '<div><i style="background:#ff9900"></i>Klass 3 – ytansamling*</div>'+
        '<div><i style="background:#ffff00"></i>Klass 2 – risk*</div>'+
        '<div><i style="background:#7a7a7a"></i>Klass 1 – moln*</div>'+
        '<div><i style="background:#111827"></i>Klass 4 – data saknas*</div>'+
        '<div><i style="background:transparent;border:2px solid #dc2626"></i>Kommunal havsyta</div>';
      return div;
    };
    legend.addTo(algaeLeafletMap);

    if(status)status.textContent='SMHI:s klasser klipps mot den NMD-baserade Luleåhavsmasken. *Klassnyckeln är preliminär. Bakgrundskarta: OpenStreetMap.';
    await loadAlgaeSeasonManifest();
    await showAlgaeSeasonDate(el('algaeSeasonSlider')?.value||0);
  }catch(err){
    if(status)status.textContent=err.message;
  }
}

function snowDepthClass(cm){
  const v=Number(cm);
  if(!Number.isFinite(v)||v<1)return {label:'Barmark',color:'#b59b78'};
  if(v<3)return {label:'1–2 cm',color:'#dbeafe'};
  if(v<10)return {label:'3–9 cm',color:'#bfdbfe'};
  if(v<30)return {label:'10–29 cm',color:'#93c5fd'};
  if(v<50)return {label:'30–49 cm',color:'#60a5fa'};
  if(v<75)return {label:'50–74 cm',color:'#3b82f6'};
  if(v<100)return {label:'75–99 cm',color:'#2563eb'};
  if(v<150)return {label:'100–149 cm',color:'#4338ca'};
  if(v<200)return {label:'150–199 cm',color:'#6d28d9'};
  return {label:'200+ cm',color:'#7e22ce'};
}

async function loadSnowMapIndex(){
  if(snowMapIndex)return snowMapIndex;
  const r=await fetch('snowmap/index.json?v=1',{cache:'no-store'});
  if(!r.ok)throw new Error('Stationsdata för snötäckeskartan saknas.');
  snowMapIndex=await r.json();
  return snowMapIndex;
}

async function loadSnowGridIndex(){
  if(snowGridIndex)return snowGridIndex;
  const r=await fetch('snowgrid/index.json?v=1',{cache:'no-store'});
  if(!r.ok)throw new Error('Det analyserade snödjupslagret väntar på första GridClim-körningen.');
  snowGridIndex=await r.json();
  return snowGridIndex;
}

async function loadSnowGridSeries(){
  if(snowGridSeries)return snowGridSeries;
  const r=await fetch('snowgrid/series.json?v=3',{cache:'no-store'});
  if(!r.ok)return null;
  snowGridSeries=await r.json();
  return snowGridSeries;
}

async function loadCopernicusSnowDuration(){
  if(copernicusSnowDuration)return copernicusSnowDuration;
  const r=await fetch('snowgrid/copernicus_scd_series.json?v=1',{cache:'no-store'});
  if(!r.ok)return null;
  copernicusSnowDuration=await r.json();
  return copernicusSnowDuration;
}

function buildSnowGridTimeline(series){
  const labels=[],meanGrid=[],maxGrid=[],coverGrid=[],mainGrid=[];
  const meanRecent=[],maxRecent=[],coverRecent=[],mainRecent=[],seasonKeys=[];
  (series?.seasons||[]).slice().sort((a,b)=>a.season.localeCompare(b.season)).forEach((s,idx,arr)=>{
    const recent=s.source_type==='observations_interpolated';
    const mainlandRows=s.daily_mainland_majority||s.daily_mainland||[];
    const mainlandByDate=new Map(mainlandRows.map(r=>[r.date,r.snow_cover_share_pct]));
    (s.daily||[]).forEach(r=>{
      labels.push(r.date);
      const main=mainlandByDate.has(r.date)?mainlandByDate.get(r.date):null;
      meanGrid.push(recent?null:r.mean_cm); maxGrid.push(recent?null:r.max_cm);
      coverGrid.push(recent?null:r.snow_cover_share_pct); mainGrid.push(recent?null:main);
      meanRecent.push(recent?r.mean_cm:null); maxRecent.push(recent?r.max_cm:null);
      coverRecent.push(recent?r.snow_cover_share_pct:null); mainRecent.push(recent?main:null);
      seasonKeys.push(s.season);
    });
    if(idx<arr.length-1){
      labels.push('');
      meanGrid.push(null);maxGrid.push(null);coverGrid.push(null);mainGrid.push(null);
      meanRecent.push(null);maxRecent.push(null);coverRecent.push(null);mainRecent.push(null);
      seasonKeys.push(null);
    }
  });
  return {labels,meanGrid,maxGrid,coverGrid,mainGrid,meanRecent,maxRecent,coverRecent,mainRecent,seasonKeys};
}

function snowSeasonWeekIndex(dateStr){
  const d=new Date(dateStr+'T12:00:00Z');
  const y=d.getUTCFullYear();
  const startYear=d.getUTCMonth()>=8?y:y-1;
  const start=new Date(Date.UTC(startYear,8,1,12));
  return Math.floor((d-start)/604800000)+1;
}

function buildSnowWeeklyProfiles(series){
  const seasons=(series?.seasons||[]).slice().sort((a,b)=>a.season.localeCompare(b.season));
  const weekly=[];
  seasons.forEach(s=>{
    const byWeek=new Map();
    (s.daily||[]).forEach(r=>{
      const w=snowSeasonWeekIndex(r.date);
      if(w<1||w>53)return;
      if(!byWeek.has(w))byWeek.set(w,{depth:[],coverage:[]});
      const x=byWeek.get(w);
      if(r.mean_cm!=null&&Number.isFinite(Number(r.mean_cm)))x.depth.push(Number(r.mean_cm));
      if(r.snow_cover_share_pct!=null&&Number.isFinite(Number(r.snow_cover_share_pct)))x.coverage.push(Number(r.snow_cover_share_pct));
    });
    byWeek.forEach((v,w)=>{
      const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
      weekly.push({season:s.season,source_type:s.source_type,week:w,depth:avg(v.depth),coverage:avg(v.coverage)});
    });
  });

  const snowWeeks=[...new Set(weekly.filter(r=>(r.depth||0)>=1||(r.coverage||0)>0).map(r=>r.week))].sort((a,b)=>a-b);
  const latestSeason=seasons.at(-1)?.season||null;
  const seasonDepth=seasons.map(s=>{
    const vals=weekly.filter(r=>r.season===s.season&&r.depth!=null).map(r=>r.depth);
    return {season:s.season,mean:vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null};
  }).filter(r=>r.mean!=null);
  const snowiestSeason=seasonDepth.length?seasonDepth.reduce((a,b)=>b.mean>a.mean?b:a).season:latestSeason;

  const profile=(field)=>snowWeeks.map(week=>{
    const vals=weekly.filter(r=>r.week===week&&r[field]!=null).map(r=>r[field]);
    const find=(season)=>weekly.find(r=>r.week===week&&r.season===season)?.[field]??null;
    return {
      week,
      p10:temp2Quantile(vals,.10),
      p25:temp2Quantile(vals,.25),
      median:temp2Quantile(vals,.50),
      p75:temp2Quantile(vals,.75),
      p90:temp2Quantile(vals,.90),
      latest:find(latestSeason),
      snowiest:find(snowiestSeason)
    };
  });
  return {latestSeason,snowiestSeason,depth:profile('depth'),coverage:profile('coverage')};
}

function shortSwedishDateLabel(dateLike){
  const d=new Date(String(dateLike).slice(0,10)+'T12:00:00Z');
  if(Number.isNaN(d.getTime()))return String(dateLike||'');
  const monthNames=['jan','feb','mar','apr','maj','jun','jul','aug','sep','okt','nov','dec'];
  return d.getUTCDate()+'-'+monthNames[d.getUTCMonth()];
}

function snowSeasonWeekDateLabel(week,season){
  const match=String(season||'').match(/^(\d{4})-(\d{2}|\d{4})$/);
  const startYear=match?Number(match[1]):new Date().getUTCFullYear()-1;
  const date=new Date(Date.UTC(startYear,8,1+(Number(week)-1)*7));
  return shortSwedishDateLabel(date.toISOString().slice(0,10));
}

function renderSnowWeeklyProfileChart(id,rows,latestSeason,snowiestSeason,yTitle,maxY=null){
  if(!el(id)||!rows.length)return;
  destroyChart(id);
  charts[id]=new Chart(el(id),{
    type:'line',
    data:{labels:rows.map(r=>snowSeasonWeekDateLabel(r.week,latestSeason)),datasets:[
      {label:'P10',data:rows.map(r=>r.p10),borderColor:'rgba(0,0,0,0)',backgroundColor:'rgba(0,0,0,0)',pointRadius:0,borderWidth:0},
      {label:'10–90 percentil',data:rows.map(r=>r.p90),borderColor:'rgba(0,0,0,0)',backgroundColor:'rgba(209,213,219,.42)',pointRadius:0,borderWidth:0,fill:'-1'},
      {label:'P25',data:rows.map(r=>r.p25),borderColor:'rgba(0,0,0,0)',backgroundColor:'rgba(0,0,0,0)',pointRadius:0,borderWidth:0},
      {label:'25–75 percentil',data:rows.map(r=>r.p75),borderColor:'rgba(0,0,0,0)',backgroundColor:'rgba(156,163,175,.30)',pointRadius:0,borderWidth:0,fill:'-1'},
      {label:'Median',data:rows.map(r=>r.median),borderColor:'#6b7280',backgroundColor:'#6b7280',pointRadius:0,borderWidth:2,tension:.15},
      {label:(latestSeason||'Senaste säsong').replace('-', '/'),data:rows.map(r=>r.latest),borderColor:'#2563eb',backgroundColor:'#2563eb',pointRadius:0,borderWidth:2.5,tension:.15,spanGaps:false},
      {label:(snowiestSeason||'Snörikaste säsong').replace('-', '/')+' (snörikaste säsong)',data:rows.map(r=>r.snowiest),borderColor:'#2e8b57',backgroundColor:'#2e8b57',pointRadius:0,borderWidth:2,borderDash:[6,4],tension:.15,spanGaps:false}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{
        legend:{display:true,labels:{filter:item=>!['P10','P25'].includes(item.text)}},
        tooltip:{callbacks:{
          label:c=>c.parsed.y==null?c.dataset.label:c.dataset.label+': '+Number(c.parsed.y).toLocaleString('sv-SE',{maximumFractionDigits:1})+(yTitle==='cm'?' cm':' %')
        }}
      },
      scales:{
        x:{grid:{display:false},ticks:{autoSkip:true,maxTicksLimit:24}},
        y:{beginAtZero:true,...(maxY!=null?{max:maxY}:{}),title:{display:true,text:yTitle},ticks:yTitle==='andel (%)'?{callback:v=>v+' %'}:{}}
      }}
  });
}

function snowMapSource(){
  return el('snowMapSource')?.value||'grid';
}

async function refreshSnowMapSeasonOptions(){
  const source=snowMapSource();
  const select=el('snowMapSeason');
  if(source==='grid'){
    const idx=await loadSnowGridIndex();
    const seasons=(idx.seasons||[]).slice().sort((a,b)=>b.season.localeCompare(a.season));
    select.innerHTML=seasons.map(s=>{
      const partial=s.last_date && !String(s.last_date).endsWith('-07-31');
      return '<option value="'+s.season+'">'+s.season.replace('-', '/')+(partial?' · ofullständig':'')+'</option>';
    }).join('');
    if(seasons.length)select.value=seasons[0].season;
  }else{
    const idx=await loadSnowMapIndex();
    const seasons=(idx.seasons||[]).slice().sort((a,b)=>b.season.localeCompare(a.season));
    select.innerHTML=seasons.map(s=>'<option value="'+s.season+'">'+s.season.replace('-', '/')+'</option>').join('');
    if(seasons.length)select.value=seasons[0].season;
  }
}

async function loadSnowGridSeason(season=null,force=false){
  const idx=await loadSnowGridIndex();
  const available=(idx.seasons||[]).slice().sort((a,b)=>b.season.localeCompare(a.season));
  season=season||el('snowMapSeason')?.value||available[0]?.season;
  if(!season)throw new Error('Ingen analyserad snösäsong hittades.');
  if(!force&&snowGridData&&snowGridData.season===season)return snowGridData;
  if(snowGridCache.has(season)){
    const cached=snowGridCache.get(season);
    snowGridData=cached.data;snowGridGeometry=cached.grid;
  }else{
    const meta=available.find(x=>x.season===season);
    const [dr,gr]=await Promise.all([
      fetch('snowgrid/'+(meta?.file||season+'.json')+'?v=1',{cache:'no-store'}),
      fetch('snowgrid/'+(meta?.grid_file||season+'_grid.geojson')+'?v=1',{cache:'no-store'})
    ]);
    if(!dr.ok||!gr.ok)throw new Error('GridClim-data saknas för '+season+'.');
    snowGridData=await dr.json();
    snowGridGeometry=await gr.json();
    snowGridCache.set(season,{data:snowGridData,grid:snowGridGeometry});
  }
  if(el('snowMapSeason'))el('snowMapSeason').value=season;
  if(el('snowMapSeasonLabel'))el('snowMapSeasonLabel').textContent='Snösäsong '+season.replace('-', '/');
  setupSnowMapSlider();
  updateSnowMapCopy();
  await renderSnowMapCharts();
  return snowGridData;
}

async function loadSnowMapSeason(season=null,force=false){
  if(snowMapSource()==='grid')return loadSnowGridSeason(season,force);
  const idx=await loadSnowMapIndex();
  const available=(idx.seasons||[]).slice().sort((a,b)=>b.season.localeCompare(a.season));
  season=season||el('snowMapSeason')?.value||available[0]?.season;
  if(!season)throw new Error('Ingen snösäsong hittades.');
  if(!force&&snowMapSeasonData&&snowMapSeasonData.season===season)return snowMapSeasonData;
  if(snowMapSeasonCache.has(season)){
    snowMapSeasonData=snowMapSeasonCache.get(season);
  }else{
    const meta=available.find(x=>x.season===season);
    const r=await fetch('snowmap/'+(meta?.file||season+'.json')+'?v=1',{cache:'no-store'});
    if(!r.ok)throw new Error('Stationsdata saknas för '+season+'.');
    snowMapSeasonData=await r.json();
    snowMapSeasonCache.set(season,snowMapSeasonData);
  }
  if(el('snowMapSeason'))el('snowMapSeason').value=season;
  if(el('snowMapSeasonLabel'))el('snowMapSeasonLabel').textContent='Snösäsong '+season.replace('-', '/');
  setupSnowMapSlider();
  await renderSnowMapCharts();
  return snowMapSeasonData;
}

function snowMapDates(){
  const month=Number(el('month')?.value||0);
  const keep=d=>!month || Number(String(d).slice(5,7))===month;
  if(snowMapSource()==='grid')return (snowGridData?.days||[]).map(r=>r.date).filter(keep);
  return [...new Set((snowMapSeasonData?.observations||[]).map(r=>r.date).filter(keep))].sort();
}

function setupSnowMapSlider(){
  const slider=el('snowMapDateSlider');
  const dates=snowMapDates();
  if(!slider||!dates.length)return;
  slider.min=0;slider.max=String(dates.length-1);slider.value=String(dates.length-1);slider.disabled=false;
  el('snowMapPrevDate').disabled=false;el('snowMapNextDate').disabled=false;
  updateSnowMapDateLabel();
}

function updateSnowMapDateLabel(){
  const dates=snowMapDates(),slider=el('snowMapDateSlider');
  if(!dates.length||!slider)return;
  const d=dates[Math.max(0,Math.min(dates.length-1,Number(slider.value)||0))];
  if(el('snowMapDateLabel'))el('snowMapDateLabel').textContent=formatSeaIceMapDate(d);
}

function updateSnowMapCopy(){
  const grid=snowMapSource()==='grid';
  const recent=grid&&snowGridData?.source_type==='observations_interpolated';
  if(el('snowMapTitle'))el('snowMapTitle').textContent=grid
    ?(recent?'Interpolerat snödjup i Luleå kommun':'Analyserat snödjup i Luleå kommun')
    :'Observerat snödjup i och nära Luleå kommun';
  if(el('snowMapHint'))el('snowMapHint').textContent=grid
    ?(recent
      ?'Varje 2,5 km-gridcell visar IDW-interpolerat snödjup från SMHI:s snödjupsstationer. Detta är en separat metod från GridClim.'
      :'Varje 2,5 km-gridcell visar analyserat snödjup från SMHIGridClim inom Luleå kommun.')
    :'Fyllda cirklar är stationer inom kommunen; ringmarkerade stationer ligger utanför kommunen men inom 60 km.';
  if(el('snowMapMeanTitle'))el('snowMapMeanTitle').textContent=grid?'Snödjup per snösäsong':'Genomsnittligt observerat snödjup per datum';
  if(el('snowMapMeanHint'))el('snowMapMeanHint').textContent=grid
    ?'Säsongerna visas efter varandra. Linjerna visar analyserat medel- och maxsnödjup inom Luleå kommun.'
    :'Medelvärde för tillgängliga stationer inom Luleå kommun; närliggande stationer används om kommunstationer saknas.';
  if(el('snowMapCoverageTitle'))el('snowMapCoverageTitle').textContent=grid?'Andel fastlandsyta med olika snödjup per snösäsong':'Andel stationer med mätbart snötäcke';
  if(el('snowMapCoverageHint'))el('snowMapCoverageHint').textContent=grid
    ?'Visar hur den snötäckta delen av Luleås fastland fördelas mellan snödjupsklasserna 1–4, 5–9, 10–24, 25–49, 50–74, 75–99, 100–124 och ≥125 cm. Barmark ingår inte; varje säsongs stapel normaliseras till 100 % av den snötäckta ytan. Endast GridClim-perioden visas. Kustceller viktas efter fastlandsandel och dagar med mindre än 80 % giltig fastlandstäckning utesluts.'
    :'Andel rapporterande stationer med minst 1 cm snödjup.';
}

async function renderSnowMapCharts(){
  const grid=snowMapSource()==='grid';
  if(grid){
    const series=await loadSnowGridSeries();
    if(series?.seasons?.length){
      const f=currentFilters();
      const selectedSeries={...series,seasons:(series.seasons||[])
        .filter(x=>{
          const sy=Number(String(x.season||'').slice(0,4));
          return sy>=f.from&&sy<=f.to;
        })
        .map(x=>({...x,
          daily:(x.daily||[]).filter(r=>!f.month||Number(String(r.date).slice(5,7))===f.month),
          daily_mainland_majority:(x.daily_mainland_majority||[]).filter(r=>!f.month||Number(String(r.date).slice(5,7))===f.month),
          daily_depth_class_pct:(x.daily_depth_class_pct||[]).filter(r=>!f.month||Number(String(r.date).slice(5,7))===f.month)
        }))};
      const t=buildSnowGridTimeline(selectedSeries);
      const sourceBySeason=new Map((selectedSeries.seasons||[]).map(s=>[s.season,s.source_type==='observations_interpolated'?'Interpolerat från stationsobservationer':'GridClim']));
      const meanAll=t.labels.map((_,i)=>t.meanGrid[i]??t.meanRecent[i]??null);
      const maxAll=t.labels.map((_,i)=>t.maxGrid[i]??t.maxRecent[i]??null);
      destroyChart('snowMapMean');
      charts.snowMapMean=new Chart(el('snowMapMean'),{
        type:'line',
        data:{labels:t.labels,datasets:[
          {label:'Medel – GridClim',data:t.meanGrid,borderColor:'#67b7e1',borderWidth:2,pointRadius:2,spanGaps:false},
          {label:'Max – GridClim',data:t.maxGrid,borderColor:'#1f5f8b',borderWidth:2,pointRadius:2,spanGaps:false},
          {label:'Medel – IDW',data:t.meanRecent,borderColor:'#d97706',borderDash:[5,3],borderWidth:2,pointRadius:2,spanGaps:false},
          {label:'Max – IDW',data:t.maxRecent,borderColor:'#92400e',borderDash:[5,3],borderWidth:2,pointRadius:2,spanGaps:false}
        ]},
        options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
          plugins:{legend:{display:true},tooltip:{callbacks:{
            title:items=>items[0]?.label||'',
            label:c=>c.dataset.label+': '+Number(c.parsed.y).toLocaleString('sv-SE',{maximumFractionDigits:1})+' cm',
            afterBody:items=>{
              const i=items?.[0]?.dataIndex;
              const season=t.seasonKeys[i];
              return season?['Datakälla: '+(sourceBySeason.get(season)||'okänd')]:[];
            }
          }}},
          scales:{x:{grid:{display:false},ticks:{autoSkip:true,maxTicksLimit:18,maxRotation:45}},y:{beginAtZero:true,title:{display:true,text:'cm'}}}}
      });

      const gridclimSeasons=(selectedSeries.seasons||[])
        .filter(s=>s.source_type!=='observations_interpolated')
        .filter(s=>s.seasonal_threshold_cover_pct && Object.keys(s.seasonal_threshold_cover_pct).length);
      const onlySnow=el('snowCoverageDenominator')?.value==='snow';
      const coverageDefs=[
        ...(!onlySnow?[{label:'Barmark (<1 cm)',color:'#c9b89c',value:s=>100-Number(s.seasonal_threshold_cover_pct?.ge_1)}]:[]),
        {label:'1–4 cm',color:'#b7d1c6',value:s=>Number(s.seasonal_threshold_cover_pct?.ge_1)-Number(s.seasonal_threshold_cover_pct?.ge_5)},
        {label:'5–9 cm',color:'#FFFFFF',border:'#cbd5e1',value:s=>Number(s.seasonal_threshold_cover_pct?.ge_5)-Number(s.seasonal_threshold_cover_pct?.ge_10)},
        {label:'10–24 cm',color:'#DEEBF7',value:s=>Number(s.seasonal_threshold_cover_pct?.ge_10)-Number(s.seasonal_threshold_cover_pct?.ge_25)},
        {label:'25–49 cm',color:'#9ED0F3',value:s=>Number(s.seasonal_threshold_cover_pct?.ge_25)-Number(s.seasonal_threshold_cover_pct?.ge_50)},
        {label:'50–74 cm',color:'#3B9DDC',value:s=>Number(s.seasonal_threshold_cover_pct?.ge_50)-Number(s.seasonal_threshold_cover_pct?.ge_75)},
        {label:'75–99 cm',color:'#3874B9',value:s=>Number(s.seasonal_threshold_cover_pct?.ge_75)-Number(s.seasonal_threshold_cover_pct?.ge_100)},
        {label:'100–124 cm',color:'#8C96C6',value:s=>Number(s.seasonal_threshold_cover_pct?.ge_100)-Number(s.seasonal_threshold_cover_pct?.ge_125)},
        {label:'≥125 cm',color:'#810F7C',value:s=>Number(s.seasonal_threshold_cover_pct?.ge_125)}
      ];
      const coverageLabels=gridclimSeasons.map(s=>String(s.season||'').replace('-', '/'));
      const coverageDatasets=coverageDefs.map(def=>({
        label:def.label,
        stack:'depth',
        data:gridclimSeasons.map(s=>{
          const snowShare=Number(s.seasonal_threshold_cover_pct?.ge_1);
          const v=def.value(s);
          return snowClassShare(v,snowShare,onlySnow);
        }),
        backgroundColor:def.color,
        borderColor:def.border||def.color,
        borderWidth:def.border?0.5:0,
        borderRadius:0,
        categoryPercentage:.82,
        barPercentage:.9
      }));

      destroyChart('snowMapCoverage');
      charts.snowMapCoverage=new Chart(el('snowMapCoverage'),{
        type:'bar',
        data:{labels:coverageLabels,datasets:coverageDatasets},
        options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
          plugins:{
            legend:{display:true},
            tooltip:{callbacks:{
              label:c=>c.dataset.label+': '+Number(c.parsed.y).toLocaleString('sv-SE',{maximumFractionDigits:1})+' %',
              afterBody:items=>{
                const i=items?.[0]?.dataIndex;
                const days=gridclimSeasons[i]?.seasonal_threshold_cover_days_used;
                return Number.isFinite(Number(days))?['Giltiga dagar: '+days,'Källa: GridClim']:[ 'Källa: GridClim' ];
              }
            }}
          },
          scales:{
            x:{stacked:true,grid:{display:false},title:{display:true,text:'snösäsong'},ticks:{autoSkip:true,maxTicksLimit:18,maxRotation:45}},
            y:{stacked:true,min:0,max:100,title:{display:true,text:onlySnow?'andel snötäckt fastlandsyta (%)':'andel hela fastlandsytan (%)'},ticks:{callback:v=>v+' %'}}
          }
        }
      });

      const weekly=buildSnowWeeklyProfiles(selectedSeries);
      renderSnowWeeklyProfileChart('snowWeeklyDepthProfile',weekly.depth,weekly.latestSeason,weekly.snowiestSeason,'cm');
      renderSnowWeeklyProfileChart('snowWeeklyCoverageProfile',weekly.coverage,weekly.latestSeason,weekly.snowiestSeason,'andel (%)',100);

      return;

    }
  }

  destroyChart('snowWeeklyDepthProfile');
  destroyChart('snowWeeklyCoverageProfile');
  const rows=snowMapSeasonData?.daily||[];
  if(!rows.length)return;
  lineChart('snowMapMean',rows.map(r=>r.date),[
    {label:'Observerat medelsnödjup',data:rows.map(r=>r.mean_cm),borderColor:'#2563eb'}
  ],'cm',{scales:{x:{grid:{display:false},ticks:{autoSkip:true,maxTicksLimit:18,maxRotation:45}},y:{beginAtZero:true,title:{display:true,text:'cm'}}}});
  lineChart('snowMapCoverage',rows.map(r=>r.date),[
    {label:'Stationer med snötäcke',data:rows.map(r=>r.snow_cover_share_pct),borderColor:'#6d28d9'}
  ],'andel (%)',{scales:{x:{grid:{display:false},ticks:{autoSkip:true,maxTicksLimit:18,maxRotation:45}},y:{min:0,max:100,title:{display:true,text:'andel (%)'},ticks:{callback:v=>v+' %'}}}});
}

function renderSelectedSnowDepthClassMean(series){
  const canvas=el('smhiRenderedSnowDaily');
  if(!canvas)return false;
  const f=currentFilters();
  if(el('smhiRenderedSnowDailyTitle')){
    el('smhiRenderedSnowDailyTitle').textContent='Genomsnittlig daglig snödjupsfördelning '+f.from+'–'+f.to;
  }
  const defs=[
    {key:'Barmark (0 cm)',label:'Barmark (0 cm)',color:'#71A58F'},
    {key:'1–4 cm',label:'1–4 cm',color:'#b7d1c6'},
    {key:'5–9 cm',label:'5–9 cm',color:'#FFFFFF',border:'#cbd5e1'},
    {key:'10–24 cm',label:'10–24 cm',color:'#DEEBF7'},
    {key:'25–49 cm',label:'25–49 cm',color:'#9ED0F3'},
    {key:'50–74 cm',label:'50–74 cm',color:'#3B9DDC'},
    {key:'75–99 cm',label:'75–99 cm',color:'#3874B9'},
    {key:'100–124 cm',label:'100–124 cm',color:'#8C96C6'},
    {key:'≥125 cm',label:'≥125 cm',color:'#810F7C'}
  ];
  const byDay=new Map();
  for(const season of (series?.seasons||[])){
    const sy=Number(String(season.season||'').slice(0,4));
    if(sy<f.from||sy>f.to)continue;
    for(const row of (season.daily_depth_class_pct||[])){
      if(row.qa_reliable===false)continue;
      const d=new Date(row.date+'T12:00:00Z');
      if(f.month && d.getUTCMonth()+1!==f.month)continue;
      const seasonDay=Math.floor((d-new Date(Date.UTC(sy,7,1,12)))/86400000);
      if(seasonDay<0||seasonDay>365)continue;
      if(!byDay.has(seasonDay))byDay.set(seasonDay,{n:0,sums:Object.fromEntries(defs.map(x=>[x.key,0]))});
      const g=byDay.get(seasonDay);g.n++;
      for(const def of defs){
        const value=Number(row.class_pct?.[def.key]);
        if(Number.isFinite(value))g.sums[def.key]+=value;
      }
    }
  }
  const days=[...byDay.keys()].sort((a,b)=>a-b);
  if(!days.length)return false;
  const refYear=2025;
  const labels=days.map(day=>shortSwedishDateLabel(new Date(Date.UTC(refYear,7,1+day)).toISOString().slice(0,10)));
  destroyChart('smhiRenderedSnowDaily');
  charts.smhiRenderedSnowDaily=new Chart(canvas,{
    type:'bar',
    data:{labels,datasets:defs.map(def=>({
      label:def.label,stack:'depth',
      data:days.map(day=>{const g=byDay.get(day);return g.n?g.sums[def.key]/g.n:0;}),
      backgroundColor:def.color,borderColor:def.border||def.color,borderWidth:def.border?0.5:0,
      barPercentage:1,categoryPercentage:1
    }))},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{label:c=>c.dataset.label+': '+Number(c.parsed.y).toLocaleString('sv-SE',{maximumFractionDigits:1})+' %'}}},
      scales:{x:{stacked:true,grid:{display:false},ticks:{autoSkip:true,maxTicksLimit:18,maxRotation:45}},
        y:{stacked:true,min:0,max:100,title:{display:true,text:'genomsnittlig andel gridceller (%)'},ticks:{callback:v=>v+' %'}}}}
  });
  if(el('smhiRenderedSnowQa'))el('smhiRenderedSnowQa').textContent=
    'Medel över valda snösäsonger '+f.from+'–'+f.to+(f.month?' för '+months[f.month-1].toLowerCase():'')+
    '. Varje datumposition visar genomsnittlig andel gridceller i respektive snödjupsklass.';
  return true;
}

async function renderSmhiRenderedSnowDaily(){
  if(!el('smhiRenderedSnowDaily'))return;
  try{
    const series=await loadSnowGridSeries();
    if(renderSelectedSnowDepthClassMean(series))return;
    if(!smhiRenderedSnowDaily){
      const r=await fetch('snowgrid/smhi_snow_lulea_daily_2526.json?v=1',{cache:'no-store'});
      if(!r.ok)throw new Error('Den dagliga SMHI-kartserien saknas.');
      smhiRenderedSnowDaily=await r.json();
    }
    if(!smhiRenderedSnowQa){
      const qr=await fetch('snowgrid/smhi_snow_lulea_classification_2026-02-15.json?v=1',{cache:'no-store'});
      if(qr.ok)smhiRenderedSnowQa=await qr.json();
    }
    const rows=smhiRenderedSnowDaily?.daily||[];
    if(!rows.length)throw new Error('Inga klassificerade SMHI-kartdagar hittades.');

    const defs=[
      {key:'share_barmark',label:'Barmark',color:'#71A58F'},
      {key:'share_1_2',label:'1–2 cm',color:'#b7d1c6'},
      {key:'share_3_9',label:'3–9 cm',color:'#FFFFFF',border:'#cbd5e1'},
      {key:'share_10_29',label:'10–29 cm',color:'#DEEBF7'},
      {key:'share_30_49',label:'30–49 cm',color:'#9ED0F3'},
      {key:'share_50_74',label:'50–74 cm',color:'#3B9DDC'},
      {key:'share_75_99',label:'75–99 cm',color:'#3874B9'},
      {key:'share_100_149',label:'100–149 cm',color:'#8C96C6'},
      {key:'share_150_199',label:'150–199 cm',color:'#8C6BB1'},
      {key:'share_200plus',label:'200+ cm',color:'#810F7C'}
    ];

    destroyChart('smhiRenderedSnowDaily');
    charts.smhiRenderedSnowDaily=new Chart(el('smhiRenderedSnowDaily'),{
      type:'bar',
      data:{
        labels:rows.map(r=>shortSwedishDateLabel(r.date)),
        datasets:defs.map(d=>({
          label:d.label,
          stack:'depth',
          data:rows.map(r=>Number(r[d.key]||0)),
          backgroundColor:d.color,
          borderColor:d.border||d.color,
          borderWidth:d.border?0.5:0,
          barPercentage:1,
          categoryPercentage:1
        }))
      },
      options:{
        responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
        plugins:{
          legend:{display:true},
          tooltip:{callbacks:{
            title:items=>{
              const i=items?.[0]?.dataIndex;
              const r=rows[i];
              return r?formatSeaIceMapDate(r.date)+' · klassificerad yta '+Number(r.classified_area_share_pct||0).toLocaleString('sv-SE',{maximumFractionDigits:1})+' %':'';
            },
            label:c=>c.dataset.label+': '+Number(c.parsed.y).toLocaleString('sv-SE',{maximumFractionDigits:1})+' %'
          }}
        },
        scales:{
          x:{stacked:true,grid:{display:false},ticks:{autoSkip:true,maxTicksLimit:18,maxRotation:45}},
          y:{stacked:true,min:0,max:100,title:{display:true,text:'andel klassificerad kommunyta (%)'},ticks:{callback:v=>v+' %'}}
        }
      }
    });

    const qa=smhiRenderedSnowQa?.qa||{};
    const cq=smhiRenderedSnowQa?.classification||{};
    const classShares=rows.map(r=>Number(r.classified_area_share_pct)).filter(Number.isFinite);
    const avgClass=classShares.length?classShares.reduce((a,b)=>a+b,0)/classShares.length:null;
    const bits=[
      (smhiRenderedSnowDaily.processed_days||rows.length)+' kartdagar',
      (smhiRenderedSnowDaily.failed_days||0)+' misslyckade dagar',
      smhiRenderedSnowDaily.metres_per_pixel_approx!=null?'ca '+Number(smhiRenderedSnowDaily.metres_per_pixel_approx).toLocaleString('sv-SE',{maximumFractionDigits:0})+' m/pixel':null,
      qa.fractional_raster_area_error_pct_vs_official!=null?'QA areafel '+Number(qa.fractional_raster_area_error_pct_vs_official).toLocaleString('sv-SE',{maximumFractionDigits:2})+' % mot SCB-geometrin':null,
      avgClass!=null?'genomsnittligt '+avgClass.toLocaleString('sv-SE',{maximumFractionDigits:1})+' % av kommunytan färgklassificerad':null,
      cq.classified_area_share_pct!=null?'testdatum 15 feb: '+Number(cq.classified_area_share_pct).toLocaleString('sv-SE',{maximumFractionDigits:1})+' % klassificerad':null
    ].filter(Boolean);
    if(el('smhiRenderedSnowQa'))el('smhiRenderedSnowQa').textContent=bits.join(' · ')+'.';
  }catch(err){
    destroyChart('smhiRenderedSnowDaily');
    if(el('smhiRenderedSnowQa'))el('smhiRenderedSnowQa').textContent=err.message;
  }
}

async function showSnowMapDate(index){
  if(!snowMapLeaflet)return;
  await loadSnowMapSeason();
  const dates=snowMapDates();
  if(!dates.length)return;
  const safe=Math.max(0,Math.min(dates.length-1,Number(index)||0));
  const slider=el('snowMapDateSlider');slider.value=String(safe);updateSnowMapDateLabel();
  const d=dates[safe];
  if(snowMapLayer)snowMapLeaflet.removeLayer(snowMapLayer);
  snowMapLayer=L.layerGroup();

  if(snowMapSource()==='grid'){
    const day=(snowGridData.days||[]).find(x=>x.date===d);
    const values=day?.values_cm||[];
    snowMapLayer=L.geoJSON(snowGridGeometry,{
      filter:f=>{
        const p=f?.properties||{};
        return Boolean(p.touches_mainland) && Number(p.mainland_share_pct||0)>0;
      },
      style:f=>{
        const id=Number(f?.properties?.cell_id??f?.id??0);
        const v=values[id];
        const cls=snowDepthClass(v??0);
        return {color:'#94a3b8',weight:.55,fillColor:cls.color,fillOpacity:.78};
      },
      onEachFeature:(f,layer)=>{
        const id=Number(f?.properties?.cell_id??f?.id??0);
        const v=values[id];
        const recent=snowGridData?.source_type==='observations_interpolated';
        const sourceLabel=recent?'SMHI MetObs · IDW-interpolerat 2,5 km':'SMHIGridClim 2,5 km';
        const valueLabel=recent?'Interpolerat snödjup':'Analyserat snödjup';
        layer.bindPopup('<b>'+sourceLabel+'</b><br>Datum: '+d+'<br>'+valueLabel+': '+(v==null?'saknas':Number(v).toLocaleString('sv-SE',{maximumFractionDigits:1})+' cm'));
      }
    }).addTo(snowMapLeaflet);
    const vals=values.filter(v=>v!=null&&Number.isFinite(Number(v)));
    const status=el('snowMapStatus');
    if(status){
      const recent=snowGridData?.source_type==='observations_interpolated';
      const sourceText=recent?'SMHI MetObs · IDW-interpolerat snödjup':'SMHIGridClim · analyserat snödjup';
      const partial=recent&&snowGridData?.season==='2025-26'?' · säsongen är ofullständig':'';
      status.textContent=formatSeaIceMapDate(d)+': '+vals.length+' gridceller · '+sourceText+', 2,5 km'+partial+'.';
    }
    return;
  }

  const rows=(snowMapSeasonData.observations||[]).filter(r=>r.date===d);
  const stationMeta=snowMapSeasonData.stations||{};
  let insideCount=0;
  rows.forEach(r=>{
    const s=stationMeta[r.station_id];if(!s)return;
    const cls=snowDepthClass(r.depth_cm);
    if(s.inside_municipality)insideCount++;
    const marker=L.circleMarker([s.latitude,s.longitude],{
      radius:s.inside_municipality?8:6,
      color:s.inside_municipality?'#0f172a':'#64748b',
      weight:s.inside_municipality?1.5:2,
      dashArray:s.inside_municipality?null:'4 3',
      fillColor:cls.color,fillOpacity:.9
    });
    marker.bindPopup('<b>'+s.name+'</b><br>Datum: '+d+'<br>Snödjup: '+Number(r.depth_cm).toLocaleString('sv-SE',{maximumFractionDigits:1})+' cm<br>Klass: '+cls.label+(s.inside_municipality?'<br>Inom Luleå kommun':'<br>Nära Luleå kommun'));
    marker.addTo(snowMapLayer);
  });
  snowMapLayer.addTo(snowMapLeaflet);
  const status=el('snowMapStatus');
  if(status){
    const mode=insideCount?'varav '+insideCount+' inom kommunen':'inga kommunstationer rapporterade – närliggande stationer visas';
    status.textContent=formatSeaIceMapDate(d)+': '+rows.length+' stationer · '+mode+'.';
  }
}

function setupSnowMapControls(){
  el('snowMapSource')?.addEventListener('change',async()=>{
    if(snowMapLayer&&snowMapLeaflet){snowMapLeaflet.removeLayer(snowMapLayer);snowMapLayer=null;}
    updateSnowMapCopy();
    await refreshSnowMapSeasonOptions();
    await loadSnowMapSeason(el('snowMapSeason')?.value,true);
    await showSnowMapDate(el('snowMapDateSlider')?.value||0);
  });
  el('snowMapSeason')?.addEventListener('change',async e=>{
    await loadSnowMapSeason(e.target.value,true);
    await showSnowMapDate(el('snowMapDateSlider')?.value||0);
  });
  el('snowMapDateSlider')?.addEventListener('input',e=>{updateSnowMapDateLabel();showSnowMapDate(e.target.value);});
  el('snowMapPrevDate')?.addEventListener('click',()=>showSnowMapDate(Number(el('snowMapDateSlider').value)-1));
  el('snowMapNextDate')?.addEventListener('click',()=>showSnowMapDate(Number(el('snowMapDateSlider').value)+1));
}

async function initSnowMap(){
  const mapEl=el('snowMap');
  if(!mapEl||typeof L==='undefined')return;
  const status=el('snowMapStatus');
  if(snowMapLeaflet){
    setTimeout(()=>snowMapLeaflet.invalidateSize(),50);
    await renderSmhiRenderedSnowDaily();
    return;
  }
  try{
    if(status)status.textContent='Laddar Luleå kommun och snödjupslager…';
    snowMapLeaflet=L.map(mapEl,{zoomControl:true});
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:18,attribution:'&copy; OpenStreetMap contributors'
    }).addTo(snowMapLeaflet);

    const br=await fetch('snowmap_boundary.geojson?v=1',{cache:'no-store'});
    if(!br.ok)throw new Error('Kommungränsen för snötäckeskartan saknas.');
    const boundary=await br.json();
    snowMapBoundaryLayer=L.geoJSON(boundary,{style:{color:'#dc2626',weight:2.5,fillColor:'#ffffff',fillOpacity:.03}}).addTo(snowMapLeaflet);
    const bounds=snowMapBoundaryLayer.getBounds();if(bounds.isValid())snowMapLeaflet.fitBounds(bounds.pad(.12));

    const legend=L.control({position:'topright'});
    legend.onAdd=()=>{
      const div=L.DomUtil.create('div','seaice-map-legend');
      const classes=[0,1,3,10,30,50,75,100,150,200];
      div.innerHTML='<b>Snödjup</b>'+classes.map(v=>{const c=snowDepthClass(v);return '<div><i style="background:'+c.color+'"></i>'+c.label+'</div>';}).join('')+
        '<div><i style="background:transparent;border:2px solid #dc2626"></i>Luleå kommun</div>';
      return div;
    };
    legend.addTo(snowMapLeaflet);

    updateSnowMapCopy();
    await refreshSnowMapSeasonOptions();
    await loadSnowMapSeason();
    await showSnowMapDate(el('snowMapDateSlider')?.value||0);
    await renderSmhiRenderedSnowDaily();
  }catch(err){
    if(status)status.textContent=err.message;
    if(el('snowMapSource'))el('snowMapSource').value='stations';
    try{
      updateSnowMapCopy();
      await refreshSnowMapSeasonOptions();
      await loadSnowMapSeason();
      await showSnowMapDate(el('snowMapDateSlider')?.value||0);
    }catch{}
  }
}

function setupSeaIceSeasonControls(){
  const slider=el('seaIceSeasonSlider');
  if(!slider)return;
  el('seaIceSeasonSelect').addEventListener('change',async()=>{
    ++seaIceRequest;clearTimeout(seaIceSeasonTimer);seaIceSeasonManifest=null;slider.disabled=true;
    if(seaIceSeasonLayer)seaIceLeafletMap.removeLayer(seaIceSeasonLayer);
    if(seaIceCoverageLayer)seaIceLeafletMap.removeLayer(seaIceCoverageLayer);
    try{await loadSeaIceSeasonManifest();await showSeaIceSeasonDate(slider.value);}catch(e){el('seaIceSeasonStatus').textContent=e.message;}
  });
  slider.addEventListener('input',()=>{
    updateSeaIceSeasonDateLabel();
    clearTimeout(seaIceSeasonTimer);
    seaIceSeasonTimer=setTimeout(()=>showSeaIceSeasonDate(slider.value),180);
  });
  el('seaIcePrevDate')?.addEventListener('click',()=>showSeaIceSeasonDate(Number(slider.value)-1));
  el('seaIceNextDate')?.addEventListener('click',()=>showSeaIceSeasonDate(Number(slider.value)+1));
}

async function initSeaIceMap(){
  const mapEl=el('seaIceMap');
  if(!mapEl||typeof L==='undefined')return;
  const status=el('seaIceMapStatus');
  if(seaIceLeafletMap){
    setTimeout(()=>seaIceLeafletMap.invalidateSize(),50);
    return;
  }
  if(status)status.textContent='Laddar kartgeometri…';
  try{
    const r=await fetch('seaice_analysis_area.geojson?v=1',{cache:'no-store'});
    if(!r.ok)throw new Error('Kartgeometrin är ännu inte genererad. Kör havsishämtningen i refresh-all-läge en gång.');
    const geo=await r.json();

    seaIceLeafletMap=L.map(mapEl,{zoomControl:true});
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:18,
      attribution:'&copy; OpenStreetMap contributors'
    }).addTo(seaIceLeafletMap);

    const analysis=L.geoJSON(geo,{
      filter:f=>f?.properties?.kind==='smhi_analysis',
      style:{color:'#1f5f8b',weight:2,fillColor:'#67b7e1',fillOpacity:.40}
    });

    const municipal=L.geoJSON(geo,{
      filter:f=>f?.properties?.kind==='municipal_sea',
      style:{color:'#dc2626',weight:2.5,fill:false,fillOpacity:0}
    }).addTo(seaIceLeafletMap);

    const bounds=municipal.getBounds();
    if(bounds.isValid())seaIceLeafletMap.fitBounds(bounds.pad(.03));

    const legend=L.control({position:'topright'});
    legend.onAdd=()=>{
      const div=L.DomUtil.create('div','seaice-map-legend');
      div.innerHTML=
        '<div><i style="background:rgba(103,183,225,.55);border:2px solid #1f5f8b"></i>SMHI analyserad havsyta</div>'+
        '<div><i style="background:transparent;border:2px solid #dc2626"></i>Kommunal havsyta</div>';
      return div;
    };
    legend.addTo(seaIceLeafletMap);

    const analysisFeature=(geo.features||[]).find(f=>f?.properties?.kind==='smhi_analysis');
    const sourceDate=analysisFeature?.properties?.source_date;
    if(status)status.textContent=sourceDate
      ? 'Kartgeometri från SMHI:s analys '+sourceDate+'. Bakgrundskarta: OpenStreetMap.'
      : 'Bakgrundskarta: OpenStreetMap.';
    await loadSeaIceSeasonManifest();
    await showSeaIceSeasonDate(el('seaIceSeasonSlider')?.value||0);
  }catch(err){
    if(status)status.textContent=err.message;
  }
}

function seaIceSeasonDateRange(startYear){
  const out=[];
  let d=new Date(Date.UTC(startYear,9,15));
  const end=new Date(Date.UTC(startYear+1,5,6));
  while(d<=end){
    out.push(d.toISOString().slice(0,10));
    d.setUTCDate(d.getUTCDate()+1);
  }
  return out;
}

function buildSeaIceSeasonTimeline(dailyRows,seasonalRows){
  const byDate=new Map(dailyRows.map(r=>[r.date,r]));
  const labels=[],rows=[],seasonKeys=[];
  const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Stockholm'});
  seasonalRows.forEach((s,idx)=>{
    seaIceSeasonDateRange(s.start_year).filter(date=>date<=today).forEach(date=>{
      labels.push(date);
      rows.push(byDate.get(date)||null);
      seasonKeys.push(s.season);
    });
    if(idx<seasonalRows.length-1){
      labels.push('');
      rows.push(null);
      seasonKeys.push(null);
    }
  });
  return {labels,rows,seasonKeys};
}

function buildSeaIceMissingTail(timeline,field){
  const out=Array(timeline.rows.length).fill(null);
  const seasons=[...new Set(timeline.seasonKeys.filter(Boolean))];
  seasons.forEach(season=>{
    const idxs=[];
    timeline.seasonKeys.forEach((s,i)=>{if(s===season)idxs.push(i);});
    let lastIdx=-1,lastValue=null;
    idxs.forEach(i=>{
      const r=timeline.rows[i];
      const v=r?r[field]:null;
      if(v!==null&&v!==undefined&&Number.isFinite(Number(v))){
        lastIdx=i;
        lastValue=Number(v);
      }
    });
    if(lastIdx<0)return;
    const seasonEnd=idxs[idxs.length-1];
    if(lastIdx>=seasonEnd)return;
    // Start at the last observed point so the grey dashed segment connects
    // cleanly to the measured line, then carry that last known value forward.
    for(let i=lastIdx;i<=seasonEnd;i++)out[i]=lastValue;
  });
  return out;
}

function renderSeaIceSources(){
  const dates=(DATA.sea_ice?.daily||[]).map(r=>String(r.date||'')).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const yr=d=>Number(d.slice(0,4))+(Date.parse(d+'T00:00:00Z')-Date.UTC(Number(d.slice(0,4)),0,1))/(Date.UTC(Number(d.slice(0,4))+1,0,1)-Date.UTC(Number(d.slice(0,4)),0,1));
  const rows=[
    {name:'SMHI – lokal polygonstatistik',range:dates.length?[yr(dates[0]),yr(dates.at(-1))]:null,period:dates.length?dates[0]+' – '+dates.at(-1):'Saknas',info:'Faktiska lokala observationsdatum; luckor kan förekomma. Uppdateras med ordinarie statistik.',color:'#245987'},
    {name:'Copernicus – lokal historisk analys',range:[yr('1980-11-03'),yr('2026-05-10')],period:'1980–2026 (46 issäsonger)',info:'4 152 observationsdatum på fast havsyta ca 2 332 km²; koncentration och tjocklek granskade. Ändpunkterna visar produktens katalogperiod, inte kontinuerlig lokal täckning.',color:'#245987'},
    {name:'BASIS – lokal historisk analys (pilot)',range:[yr('1960-11-25'),yr('1979-06-04')],period:'1960-11-25 – 1979-06-04 (19 issäsonger)',info:'1 042 observationer; preliminär georeferering och klassad istjocklek. Ingår i harmoniserad koncentrationsprofil.',color:'#568b79'},
    {name:'Harmoniserad BASIS–Copernicus (pilot)',range:[yr('1960-11-25'),yr('1979-06-04')],period:'1960/61–1978/79',info:'Historisk del av harmoniserad analys. 1979/80 saknas.',color:'#568b79'},
    {name:'Harmoniserad analys – modern del',range:[yr('1980-11-03'),yr('2026-05-10')],period:'1980/81–2025/26',info:'Modern del av harmoniserad analys; källövergången är inte kalibrerad. Tjockleksprofiler kräver separat publicering.',color:'#568b79'},
    {name:'SMHI – historiska iskartor (katalog)',range:[2003,new Date().getFullYear()+0.5],period:'Från 2003 (översiktlig kataloguppgift)',info:'Inte en verifierad sammanhängande lokal polygonserie. Stickprov i vektorarkivet har genomförts.',color:'#999999'},
    {name:'SMHI – digitaliserade isunderlag',range:[1957,1957.5],period:'Från 1957; slutår ej verifierat',info:'Startmarkör för maximal isutbredning i Östersjöområdet; inte en lokal tidsserie.',color:'#999999'}
  ];
  destroyChart('seaIceSources');
  charts.seaIceSources=new Chart(el('seaIceSources'),{type:'bar',data:{labels:rows.map(r=>r.name),datasets:[{label:'Tidsomfång',data:rows.map(r=>r.range),backgroundColor:rows.map(r=>r.color),borderWidth:0}]},options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>rows[c.dataIndex].period,afterLabel:c=>rows[c.dataIndex].info}}},scales:{x:{min:1950,max:Math.max(2030,new Date().getFullYear()+2),ticks:{stepSize:10},title:{display:true,text:'År'}},y:{ticks:{autoSkip:false}}}}});
}

function renderSeaIce(f){
  renderSeaIceSources();
  const S=DATA.sea_ice||{};
  const seasonal=(S.seasonal||[])
    .filter(r=>r.start_year>=f.from&&r.start_year<=f.to)
    .sort((a,b)=>a.start_year-b.start_year);
  const selectedStarts=new Set(seasonal.map(r=>r.start_year));
  const daily=(S.daily||[])
    .filter(r=>selectedStarts.has(Number(String(r.season||'').slice(0,4))))
    .sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  const timeline=buildSeaIceSeasonTimeline(daily,seasonal);

  const noData=el('seaIceNoData');
  const has=daily.length>0||seasonal.length>0;
  if(noData)noData.style.display=has?'none':'block';
  ['seaIceDaily','seaIceThickness','seaIceFast','seaIceLength'].forEach(id=>{
    const canvas=el(id);
    if(canvas)canvas.parentElement.style.display=has?'block':'none';
    if(!has)destroyChart(id);
  });
  if(!has)return;

  if(timeline.rows.length){
    

    lineChart('seaIceDaily',timeline.labels,[
      {label:'Isutbredning',data:timeline.rows.map(r=>r?r.ice_share_pct:null),borderColor:'#111827',backgroundColor:'#111827',borderWidth:2,pointRadius:ctx=>ctx.raw==null?0:2,pointHoverRadius:5,spanGaps:false},
    ],'%');

    lineChart('seaIceThickness',timeline.labels,[
      {label:'Medeltjocklek',data:timeline.rows.map(r=>r?r.mean_ice_thickness_cm:null),borderColor:'#67b7e1',backgroundColor:'#67b7e1',borderWidth:2,pointRadius:ctx=>ctx.raw==null?0:2,pointHoverRadius:5,spanGaps:false},
      {label:'Maximal tjocklek',data:timeline.rows.map(r=>r?r.max_ice_thickness_cm:null),borderColor:'#1f5f8b',backgroundColor:'#1f5f8b',borderWidth:2,pointRadius:ctx=>ctx.raw==null?0:2,pointHoverRadius:5,spanGaps:false},
    ],'cm');
  }else{
    destroyChart('seaIceDaily');
    destroyChart('seaIceThickness');
  }

  const labels=seasonal.map(r=>r.season);
  barChart('seaIceFast',labels,seasonal.map(r=>r.max_fast_ice_share_pct),'%','#d8b4fe');
  barChart('seaIceLength',labels,seasonal.map(r=>r.season_length_days),'dygn');

  const latest=seasonal.length?seasonal[seasonal.length-1]:null;
  const latestDaily=daily.at(-1);
  const note=el('seaIceLatest');
  if(note){
    note.textContent=latest
      ? 'Senaste analys i valda issäsonger: '+(latestDaily?.date||'–')+'. Senaste issäsong: '+latest.season+
        '. Maximal isutbredning '+(latest.max_ice_share_pct==null?'saknas':Number(latest.max_ice_share_pct).toFixed(1).replace('.',','))+
        ' % den '+(latest.max_ice_date||'–')+'.'
      : '';
  }
}

function renderPressure(f){
  if(!el('pressureAnnual')||!el('pressureMonthly'))return;
  const sid=el('pressureStation').value||'162860';
  const selected=PRESSURE_STATIONS?.stations?.find(s=>s.id===sid);
  const local=DATA.pressure;
  const station=selected || (sid==='162860'&&local?{id:'162860',name:'Luleå-Kallax Flygplats',annual:local.annual,monthly:local.monthly}:null);
  if(!station){
    el('pressureAnnualTrendText').textContent='Ingen tillgänglig lufttrycksserie för stationen.';
    destroyChart('pressureAnnual');destroyChart('pressureMonthly');
    return;
  }
  const annual=f.month?
    (station.monthly||[]).filter(r=>r.month===f.month&&inYears(r,f)):
    (station.annual||[]).filter(r=>inYears(r,f));
  const years=annual.map(r=>r.year),values=annual.map(r=>r.avg);
  destroyChart('pressureAnnual');
  charts.pressureAnnual=new Chart(el('pressureAnnual'),{
    type:'line',
    data:{labels:years,datasets:[
      {label:f.month?months[f.month-1]+' medel':'Årsmedel',data:values,borderWidth:2,pointRadius:0,tension:.15},
      {label:'Linjär trend',data:linearTrend(years,values),
        pointRadius:0,borderWidth:2,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{
        label:c=>c.dataset.label+': '+c.parsed.y.toLocaleString('sv-SE',{maximumFractionDigits:2})+' hPa'
      }}},
      scales:{x:{grid:{display:false}},y:{title:{display:true,text:'hPa'}}}
    }
  });
  el('pressureAnnualTrendText').textContent=trendRateText(years,values,'hPa')+
    ' · '+station.name+(f.month?' · '+months[f.month-1]:'');
  const monthly=(station.monthly||[]).filter(r=>inYears(r,f));
  const monthMeans=aggregateMonthlyMean(monthly);
  // Pressure differences are only a few hPa: avoid Chart.js bar default (zero baseline).
  // Derive the visible range from the twelve means within the selected year interval.
  const observedMeans=monthMeans.filter(v=>v!=null&&Number.isFinite(v));
  const low=observedMeans.length?Math.min(...observedMeans):null;
  const high=observedMeans.length?Math.max(...observedMeans):null;
  const padding=low==null?null:Math.max(0.5,(high-low)*0.15);
  const pressureAxis=low==null?{beginAtZero:false}:{
    beginAtZero:false,
    min:Math.floor((low-padding)*2)/2,
    max:Math.ceil((high+padding)*2)/2
  };
  destroyChart('pressureMonthly');
  charts.pressureMonthly=new Chart(el('pressureMonthly'),{
    type:'bar',
    data:{labels:months,datasets:[{data:monthMeans,backgroundColor:MONTH_GREEN,borderWidth:0}]},
    options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},
      tooltip:{callbacks:{label:c=>c.parsed.y.toLocaleString('sv-SE',{maximumFractionDigits:2})+' hPa'}}},
      scales:{x:{grid:{display:false}},y:{...pressureAxis,title:{display:true,text:'hPa'}}}
    }
  });
}
function setupPressureStations(data){
  if(!data?.stations?.length)return;
  PRESSURE_STATIONS=data;
  const select=el('pressureStation');
  if(!select)return;
  const old=select.value||'162860';
  const verified=data.stations.filter(s=>s.annual?.length||s.monthly?.length);
  select.innerHTML=verified.map(s=>'<option value="'+s.id+'">'+s.name+'</option>').join('');
  select.value=verified.some(s=>s.id===old)?old:(verified[0]?.id||'');
  updateStationPeriodLabels();
  updateStationQuality('pressure');
  const tests=data.station_audit||[];
  const verifiedOthers=verified.filter(s=>s.id!=='162860');
  const status=el('pressureStationStatus');
  if(status)updateStationQuality('pressure');
  const method=el('pressureStationMethod');
  if(method){
    method.replaceChildren();
    const intro=document.createElement('p');
    intro.textContent='SMHI parameter 9, hPa. Som riktmärke krävs minst 65 % av dagarna (minst 15) för god månadstäckning och minst nio sådana månader för en jämförbar årsserie. Kortare observerade serier visas med kvalitetsvarning, inte som fullständiga år. Kontrollerade stationer:';
    method.appendChild(intro);
    const list=document.createElement('ul');
    for(const item of tests){
      const li=document.createElement('li');
      li.textContent=item.name+': '+(item.annual_years>0?
        item.annual_years+' godkända år, '+item.complete_months+' månader':
        item.listed_for_pressure?'SMHI uppger tryckstation men otillräckliga användbara data':'Ingen verifierad lufttrycksserie')+'.';
      list.appendChild(li);
    }
    method.appendChild(list);
  }
  if(document.querySelector('#tabs button.active')?.dataset.page==='pressure'){
    applyPageYearBounds('pressure',true);
  }
  renderPressure(currentFilters());
}

function render(){
  const f=currentFilters(),m=temperatureMetric(),name=metricName(m);
  const activePage=document.querySelector('#tabs button.active')?.dataset.page||'start';
  if(activePage==='temp1'){
  const temp1Series=pageWeatherSeries('temperature',DATA.temperature,el('temperature1Station')?.value);
  const ta=annualQualityRows(temp1Series.annual,temp1Series.monthly,f,m);const taYears=ta.map(r=>r.year),taVals=ta.map(r=>r.trend);
  lineChart('tempAnnual',taYears,[{label:name,data:taVals},{label:'Ofullständigt år',data:ta.map(r=>r.partial),showLine:false,pointRadius:5,borderColor:'#b45309',backgroundColor:'#b45309'},{label:'Linjär trend',data:linearTrend(taYears,taVals),pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}],'°C');
  el('tempAnnualTitle').textContent=name+' lufttemperatur '+(f.month?'i '+months[f.month-1].toLowerCase()+' per år':'per år');
  el('tempAnnualTrendText').textContent=trendRateText(taYears,taVals,'°C');
  let tm=temp1Series.monthly.filter(r=>inYears(r,f));
  const tMonthAgg=[...Array(12)].map((_,i)=>{
    const rows=tm.filter(r=>r.month===i+1);if(!rows.length)return null;
    if(m==='min')return Math.min(...rows.map(r=>r.min));
    if(m==='max')return Math.max(...rows.map(r=>r.max));
    const vals=rows.map(r=>r[m]).filter(v=>v!=null);
    return vals.length?vals.reduce((s,v)=>s+v,0)/vals.length:null;
  });lineChart('tempMonthly',months,[{label:'°C',data:tMonthAgg,borderColor:MONTH_GREEN,backgroundColor:MONTH_GREEN}],'°C');el('tempMonthlyTitle').textContent=name+' lufttemperatur per månad';

  }
  if(activePage==='temp2'){
  renderTemp2();

  }
  if(activePage==='vegetation'){
  renderVegetation(f);


  }
  if(activePage==='lightning'){
  renderLightning(f);

  }
  if(activePage==='seaice'){
  renderSeaIce(f);


  }
  if(activePage==='precip'){
  const selectedPrecipStation=el('precipStation')?.value||'162860';
  const precipSeries=selectedPrecipStation==='162860'
    ?DATA.precipitation.monthly_total
    :selectedPrecipStation==='municipal'
      ?(PRECIP_STATIONS?.municipal||[])
      :(PRECIP_STATIONS?.stations||[]).find(st=>String(st.id)===selectedPrecipStation)?.monthly||[];
  const precipAnnual=Array.from(precipSeries.reduce((m,r)=>{
    const item=m.get(r.year)||{year:r.year,sum:0,months:0};item.sum+=r.sum;item.months++;m.set(r.year,item);return m;
  },new Map()).values()).filter(r=>r.months===12).sort((a,b)=>a.year-b.year).map(r=>({year:r.year,sum:Math.round(r.sum*100)/100}));
  const precipInfo=el('precipStationInfo');
  if(precipInfo){
    const counts=precipSeries.map(r=>r.stations).filter(Number.isFinite);
    precipInfo.textContent=selectedPrecipStation==='municipal'
      ?'Oviktat medel av tillgängliga stationer per månad (antal stationer: '+(counts.length?Math.min(...counts)+'–'+Math.max(...counts):'saknas')+'). Endast kompletta månader ingår. Detta är ett stationsmedel, inte ett arealvägt kommunmedel. Nederbördstyp baseras fortsatt på Kallax.'
      :'SMHI:s dygnsnederbörd (parameter 5) summerad till månader. Årstotaler visas för år med 12 kompletta månader. Nederbördstyp baseras fortsatt på Kallax.';
  }
  const pa=annualQualityRows(selectedPrecipStation==='162860'?DATA.precipitation.annual:precipAnnual,precipSeries,f,'sum');const paYears=pa.map(r=>r.year),paVals=pa.map(r=>r.trend);
  destroyChart('precipAnnual');
  charts.precipAnnual=new Chart(el('precipAnnual'),{
    data:{labels:paYears,datasets:[
      {type:'bar',label:f.month?months[f.month-1]+' nederbörd':'Årsnederbörd',data:paVals,borderWidth:0},{type:'bar',label:'Ofullständigt år',data:pa.map(r=>r.partial),backgroundColor:'#b45309',borderWidth:0},
      {type:'line',label:'Linjär trend',data:linearTrend(paYears,paVals),borderWidth:2,pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{label:c=>c.dataset.label+': '+Math.round(c.parsed.y)+' mm'}}},
      scales:{x:{grid:{display:false}},y:{beginAtZero:true,title:{display:true,text:'mm'},ticks:{precision:0}}}}
  });
  el('precipAnnualTrendText').textContent=trendRateText(paYears,paVals,'mm');
  let pm=precipSeries.filter(r=>inYears(r,f));
  const precipMonthVals=aggregateMonthlyMean(pm,'sum');
  destroyChart('precipMonthly');
  charts.precipMonthly=new Chart(el('precipMonthly'),{type:'bar',data:{labels:months,datasets:[{data:precipMonthVals,borderWidth:0,backgroundColor:MONTH_GREEN}]},
    options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>Math.round(c.parsed.y)+' mm'}}},
      scales:{x:{grid:{display:false}},y:{beginAtZero:true,title:{display:true,text:'mm'},ticks:{precision:0}}}}});

  // Monthly data retain chronological order; annual extremes mean the lowest/highest MONTH in each year.
  const timelineRows=precipSeries
    .filter(r=>inYears(r,f)&&Number.isInteger(Number(r.year))&&Number(r.month)>=1&&Number(r.month)<=12)
    .map(r=>({...r,year:Number(r.year),month:Number(r.month),sum:r.sum==null?null:Number(r.sum)}))
    .sort((a,b)=>a.year-b.year||a.month-b.month);
  const timelineMode=el('precipTimelineMode')?.value||'all';
  const threshold=Math.max(0,Number(el('precipTimelineMin')?.value)||0);
  const minLabel=el('precipTimelineMinLabel');
  if(minLabel)minLabel.hidden=timelineMode!=='threshold';
  const byMonth=new Map(timelineRows.map(r=>[r.year*12+r.month-1,Number.isFinite(r.sum)?r.sum:null]));
  const first=timelineRows.length?timelineRows[0].year*12+timelineRows[0].month-1:null;
  const last=timelineRows.length?timelineRows[timelineRows.length-1].year*12+timelineRows[timelineRows.length-1].month-1:null;
  let ticks=first===null?[]:Array.from({length:last-first+1},(_,i)=>first+i);
  let values=ticks.map(k=>byMonth.get(k)??null);
  if(timelineMode==='threshold')values=values.map(v=>v!==null&&v>=threshold?v:null);
  if(timelineMode==='minyear'||timelineMode==='maxyear'){
    const annual=new Map();
    timelineRows.forEach(r=>{
      if(r.sum===null||!Number.isFinite(r.sum))return;
      const prev=annual.get(r.year);
      if(!prev||(timelineMode==='minyear'?r.sum<prev.sum:r.sum>prev.sum))annual.set(r.year,r);
    });
    const selected=[...annual.values()].sort((a,b)=>a.year-b.year);
    ticks=selected.map(r=>r.year*12+r.month-1);
    values=selected.map(r=>r.sum);
  }
  // Cold winter tones and warm summer tones; one consistent colour per calendar month.
  const PRECIP_MONTH_COLORS=['#315b97','#477ac1','#669dda','#55abae','#72b877','#b3c35b','#efc45d','#f39d50','#df7657','#bf647e','#886da7','#526c9f'];
  const labels=ticks.map(k=>months[k%12]+' '+Math.floor(k/12));
  destroyChart('precipTimeline');
  charts.precipTimeline=new Chart(el('precipTimeline'),{
    type:'bar',
    data:{labels,datasets:[{label:'Månadsnederbörd',data:values,backgroundColor:ticks.map(k=>PRECIP_MONTH_COLORS[k%12]),borderWidth:0,categoryPercentage:0.95,barPercentage:0.95}]},
    options:{responsive:true,maintainAspectRatio:false,animation:false,
      plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>'Nederbörd: '+c.parsed.y.toLocaleString('sv-SE',{maximumFractionDigits:1})+' mm',afterLabel:c=>{if(selectedPrecipStation!=='municipal')return '';const k=ticks[c.dataIndex];const row=precipSeries.find(r=>r.year===Math.floor(k/12)&&r.month===k%12+1);return row?'Antal stationer: '+row.stations:'';}}}},
      scales:{x:{grid:{display:false},ticks:{autoSkip:false,maxRotation:0,minRotation:0,callback:function(value,index){
        const k=ticks[index];
        return (timelineMode==='minyear'||timelineMode==='maxyear')?String(Math.floor(k/12)):(k%12===0&&Math.floor(k/12)%5===0?String(Math.floor(k/12)):'');
      }}},y:{beginAtZero:true,title:{display:true,text:'Nederbörd (mm)'},ticks:{precision:0}}}
    }
  });

  let pt=DATA.precipitation.types.filter(r=>inYears(r,f));
  let ptAnnual=pt;if(f.month)ptAnnual=ptAnnual.filter(r=>r.month===f.month);
  const pta=precipTypeShares(ptAnnual,r=>r.year);
  const ptaLabels=pta.map(r=>r.key);
  renderPrecipTypeChart('precipTypeAnnual',ptaLabels,pta);
  el('precipTypeSourceText').textContent='Datakälla för nederbördstyp: '+(DATA.precipitation.type_source||'okänd');
  const ptm=precipTypeShares(pt,r=>r.month);
  const ptmByMonth=months.map((_,i)=>ptm.find(r=>+r.key===i+1)||{key:i+1,rain:0,mixed:0,snow:0});
  renderPrecipTypeChart('precipTypeMonthly',months,ptmByMonth);


  }
  if(activePage==='weather'){
  let wc=DATA.weather.codes.filter(r=>inYears(r,f));if(f.month)wc=wc.filter(r=>r.month===f.month);weatherChart(wc);


  }
  if(activePage==='wind'){
  const windSeries=pageWeatherSeries('wind',DATA.wind);
  const ws=(f.month?windSeries.speed_monthly.filter(r=>inYears(r,f)&&r.month===f.month):windSeries.speed_annual.filter(r=>inYears(r,f))),
        wm=(f.month?windSeries.max_monthly.filter(r=>inYears(r,f)&&r.month===f.month):windSeries.max_annual.filter(r=>inYears(r,f))),
        wg=(f.month?windSeries.gust_max_monthly.filter(r=>inYears(r,f)&&r.month===f.month):windSeries.gust_max_annual.filter(r=>inYears(r,f)));
  const windYears=[...new Set([...ws.map(r=>r.year),...wm.map(r=>r.year),...wg.map(r=>r.year)])].sort((a,b)=>a-b);
  lineChart('windSpeed',windYears,[
    {label:'Årsmedel',data:windYears.map(y=>{const x=ws.find(a=>a.year===y);return x?x.avg:null;})},
    {label:f.month?months[f.month-1]+' högsta medelvind':'Årets högsta medelvind',data:windYears.map(y=>{const x=wm.find(a=>a.year===y);return x?x.max:null;})},
    {label:f.month?months[f.month-1]+' högsta byvind':'Årets högsta byvind',data:windYears.map(y=>{const x=wg.find(a=>a.year===y);return x?x.max:null;})}
  ],'m/s');

  const wd=(f.month?windSeries.direction_monthly.filter(r=>inYears(r,f)&&r.month===f.month):windSeries.direction_annual.filter(r=>inYears(r,f)));destroyChart('windDirection');charts.windDirection=new Chart(el('windDirection'),{type:'line',data:{labels:wd.map(r=>r.year),datasets:[{data:wd.map(r=>r.avg),showLine:false,pointRadius:3}]},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'nearest',intersect:false},onHover:(e,pts)=>{if(pts.length){const i=pts[0].index;updateCompass(wd[i].avg,String(wd[i].year));}},plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>c.parsed.y.toFixed(0)+'° ('+directionName(c.parsed.y)+')'}}},scales:{x:{grid:{display:false}},y:{min:0,max:360,title:{display:true,text:'grader'},ticks:{stepSize:45,callback:v=>v+'° '+directionName(v)}}}}});
  const wdm=windSeries.direction_monthly.filter(r=>inYears(r,f));const monthly=[...Array(12)].map((_,i)=>circularFromParts(wdm.filter(r=>r.month===i+1)));destroyChart('windDirectionMonthly');charts.windDirectionMonthly=new Chart(el('windDirectionMonthly'),{type:'line',data:{labels:months,datasets:[{data:monthly,showLine:false,pointRadius:3,borderColor:MONTH_GREEN,backgroundColor:MONTH_GREEN}]},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'nearest',intersect:false},onHover:(e,pts)=>{if(pts.length){const i=pts[0].index;updateCompass(monthly[i],months[i]);}},plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>c.parsed.y.toFixed(0)+'° ('+directionName(c.parsed.y)+')'}}},scales:{x:{grid:{display:false}},y:{min:0,max:360,title:{display:true,text:'grader'},ticks:{stepSize:45,callback:v=>v+'° '+directionName(v)}}}}});
  let wds=windSeries.direction_sectors.filter(r=>inYears(r,f));if(f.month)wds=wds.filter(r=>r.month===f.month);
  const windShareYears=[...new Set(wds.map(r=>r.year))].sort((a,b)=>a-b);
  const windDirs=['N','NO','O','SO','S','SV','V','NV'];
  const WIND_DIR_COLORS={
    N:'rgba(243,234,42,0.80)',
    NO:'rgba(238,177,44,0.80)',
    O:'rgba(217,37,31,0.80)',
    SO:'rgba(142,42,115,0.80)',
    S:'rgba(70,58,151,0.80)',
    SV:'rgba(120,173,214,0.80)',
    V:'rgba(125,187,97,0.80)',
    NV:'rgba(184,207,55,0.80)'
  };
  const windTotals={};wds.forEach(r=>windTotals[r.year]=(windTotals[r.year]||0)+r.count);
  destroyChart('windDirectionShares');
  charts.windDirectionShares=new Chart(el('windDirectionShares'),{type:'bar',data:{labels:windShareYears,datasets:windDirs.map(dir=>({
    label:dir,stack:'dir',borderWidth:0,backgroundColor:WIND_DIR_COLORS[dir],
    data:windShareYears.map(y=>{const n=wds.filter(r=>r.year===y&&r.direction===dir).reduce((s,r)=>s+r.count,0);return windTotals[y]?100*n/windTotals[y]:0;})
  }))},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
    plugins:{legend:{display:true},tooltip:{callbacks:{label:c=>c.dataset.label+': '+c.parsed.y.toFixed(1).replace('.',',')+' %'}}},
    scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,min:0,max:100,title:{display:true,text:'andel (%)'},ticks:{callback:v=>v+' %'}}}}});

  const wdsMonthly=windSeries.direction_sectors.filter(r=>inYears(r,f));
  const monthlyTotals={};
  wdsMonthly.forEach(r=>monthlyTotals[r.month]=(monthlyTotals[r.month]||0)+r.count);
  destroyChart('windDirectionSharesMonthly');
  charts.windDirectionSharesMonthly=new Chart(el('windDirectionSharesMonthly'),{
    type:'bar',
    data:{labels:months,datasets:windDirs.map(dir=>({
      label:dir,stack:'dir',borderWidth:0,backgroundColor:WIND_DIR_COLORS[dir],
      data:months.map((_,i)=>{
        const month=i+1;
        const n=wdsMonthly.filter(r=>r.month===month&&r.direction===dir).reduce((s,r)=>s+r.count,0);
        return monthlyTotals[month]?100*n/monthlyTotals[month]:0;
      })
    }))},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{label:c=>c.dataset.label+': '+c.parsed.y.toFixed(1).replace('.',',')+' %'}}},
      scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,min:0,max:100,title:{display:true,text:'andel (%)'},ticks:{callback:v=>v+' %'}}}}
  });


  }
  if(activePage==='pressure'){
  renderPressure(f);


  }
  if(activePage==='visibility'){
  const visibility=selectedStationData('visibility');
  const va=selectedAnnualRows(visibility.annual||[],visibility.monthly||[],f);
  const vaYears=va.map(r=>r.year),vaVals=va.map(r=>Math.round(r.avg));
  destroyChart('visibilityAnnual');
  charts.visibilityAnnual=new Chart(el('visibilityAnnual'),{
    data:{labels:vaYears,datasets:[
      {type:'line',label:f.month?months[f.month-1]+' medel':'Årsmedel',data:vaVals,borderWidth:2,pointRadius:0,tension:.15},
      {type:'line',label:'Linjär trend',data:linearTrend(vaYears,vaVals),borderWidth:2,pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{label:c=>c.dataset.label+': '+Math.round(c.parsed.y)+' meter'}}},
      scales:{x:{grid:{display:false}},y:{title:{display:true,text:'meter'},ticks:{precision:0,callback:v=>Math.round(v)}}}}
  });
  if(el('visibilityAnnualTrendText'))el('visibilityAnnualTrendText').textContent=trendRateText(vaYears,vaVals,'meter');
  let vm=(visibility.monthly||[]).filter(r=>inYears(r,f));
  const vmVals=aggregateMonthlyMean(vm).map(v=>v==null?null:Math.round(v));
  destroyChart('visibilityMonthly');
  charts.visibilityMonthly=new Chart(el('visibilityMonthly'),{type:'bar',data:{labels:months,datasets:[{data:vmVals,borderWidth:0,backgroundColor:MONTH_GREEN}]},
    options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>Math.round(c.parsed.y)+' meter'}}},
      scales:{x:{grid:{display:false}},y:{beginAtZero:true,title:{display:true,text:'meter'},ticks:{precision:0,callback:v=>Math.round(v)}}}}});


  }
  if(activePage==='humidity'){
  const humiditySeries=selectedStationData('humidity');
  const ha=selectedAnnualRows(humiditySeries.annual||[],humiditySeries.monthly||[],f);const haYears=ha.map(r=>r.year),haVals=ha.map(r=>r.avg);
  lineChart('humidityAnnual',haYears,[{label:f.month?months[f.month-1]+' medel':'Årsmedel',data:haVals},{label:'Linjär trend',data:linearTrend(haYears,haVals),pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}],'%');
  el('humidityAnnualTrendText').textContent=trendRateText(haYears,haVals,'procentenheter');
  let hm=(humiditySeries.monthly||[]).filter(r=>inYears(r,f));barChart('humidityMonthly',months,aggregateMonthlyMean(hm),'%',MONTH_GREEN);


  }
  if(activePage==='sunshine'){
  const sunA=selectedAnnualRows(DATA.sunshine.annual,DATA.sunshine.monthly_total,f);const sunYears=sunA.map(r=>r.year),sunVals=sunA.map(r=>r.hours);
  destroyChart('sunAnnual');
  charts.sunAnnual=new Chart(el('sunAnnual'),{
    data:{labels:sunYears,datasets:[
      {type:'bar',label:f.month?months[f.month-1]+' solskenstid':'Solskenstid per år',data:sunVals,borderWidth:0},
      {type:'line',label:'Linjär trend',data:linearTrend(sunYears,sunVals),borderWidth:2,pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true}},
      scales:{x:{grid:{display:false}},y:{beginAtZero:true,title:{display:true,text:'timmar'}}}}
  });
  el('sunAnnualTrendText').textContent=trendRateText(sunYears,sunVals,'timmar');
  let sunM=DATA.sunshine.monthly_total.filter(r=>inYears(r,f));
  const sunMonthVals=aggregateMonthlyMean(sunM,'hours').map(v=>v==null?null:Math.round(v));
  destroyChart('sunMonthly');
  charts.sunMonthly=new Chart(el('sunMonthly'),{type:'bar',data:{labels:months,datasets:[{data:sunMonthVals,borderWidth:0,backgroundColor:MONTH_GREEN}]},
    options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>Math.round(c.parsed.y)+' timmar'}}},
      scales:{x:{grid:{display:false}},y:{beginAtZero:true,title:{display:true,text:'timmar'},ticks:{precision:0,callback:v=>Math.round(v)+' timmar'}}}}});

  const irrSource=f.month
    ? (DATA.sunshine.irradiance_monthly||[]).filter(r=>inYears(r,f)&&r.month===f.month)
    : (DATA.sunshine.irradiance_annual||[]).filter(r=>inYears(r,f));
  const irrYears=irrSource.map(r=>r.year),irrVals=irrSource.map(r=>r.kwh_m2);
  destroyChart('irradianceAnnual');
  charts.irradianceAnnual=new Chart(el('irradianceAnnual'),{
    data:{labels:irrYears,datasets:[
      {type:'bar',label:f.month?months[f.month-1]+' solinstrålning':'Årlig solinstrålning',data:irrVals,borderWidth:0,backgroundColor:'rgba(230,126,34,0.55)'},
      {type:'line',label:'Linjär trend',data:linearTrend(irrYears,irrVals),borderWidth:2,pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{label:c=>c.parsed.y==null?c.dataset.label+': –':c.dataset.label+': '+Math.round(c.parsed.y)+' kWh/m²'}}},
      scales:{x:{grid:{display:false}},y:{beginAtZero:true,title:{display:true,text:'kWh/m²'}}}}
  });
  el('irradianceAnnualTrendText').textContent=trendRateText(irrYears,irrVals,'kWh/m²');

  const irrMonthlyRows=(DATA.sunshine.irradiance_monthly||[])
    .filter(r=>inYears(r,f)&&r.kwh_m2!=null);
  const daylightAdjusted=months.map((_,i)=>{
    const month=i+1;
    const vals=irrMonthlyRows.filter(r=>r.month===month).map(r=>{
      const daylightHours=daylightHoursInMonth(r.year,month);
      return daylightHours&&daylightHours>0 ? (r.kwh_m2*1000/daylightHours) : null;
    }).filter(v=>v!=null&&Number.isFinite(v));
    return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null;
  });
  destroyChart('irradianceDaylightMonthly');
  charts.irradianceDaylightMonthly=new Chart(el('irradianceDaylightMonthly'),{
    type:'bar',
    data:{labels:months,datasets:[{label:'Genomsnittlig global irradians under dagsljus',data:daylightAdjusted,borderWidth:0,backgroundColor:'rgba(242,201,76,0.55)'}]},
    options:{responsive:true,maintainAspectRatio:false,
      plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>c.parsed.y==null?'–':Math.round(c.parsed.y)+' W/m²'}}},
      scales:{x:{grid:{display:false}},y:{beginAtZero:true,title:{display:true,text:'W/m² under sol över horisonten'},ticks:{precision:0}}}}
  });

  const monthlyEnergy=months.map((_,i)=>{
    const vals=irrMonthlyRows.filter(r=>r.month===i+1).map(r=>r.kwh_m2).filter(v=>v!=null&&Number.isFinite(v));
    return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null;
  });
  barChart('irradianceEnergyMonthly',months,monthlyEnergy,'kWh/m²','rgba(230,126,34,0.55)');


  }
  if(activePage==='snow'){
  const snowSeries=pageWeatherSeries('snow',DATA.snow);
  const snowA=snowSeries.annual_mean.filter(r=>r.year>=f.from&&r.year<=f.to),
        snowMax=snowSeries.annual_max.filter(r=>r.year>=f.from&&r.year<=f.to);
  const snowMeanYears=snowA.map(r=>r.year),snowMeanVals=snowA.map(r=>r.avg),snowMeanLabels=snowA.map(r=>r.label||String(r.year));
  destroyChart('snowMeanAnnual');
  charts.snowMeanAnnual=new Chart(el('snowMeanAnnual'),{
    type:'line',
    data:{labels:snowMeanLabels,datasets:[
      {label:'Medelsnödjup',data:snowMeanVals,borderWidth:2,pointRadius:1,tension:.15},
      {label:'Linjär trend',data:linearTrend(snowMeanYears,snowMeanVals),borderWidth:2,pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:true}},scales:{x:{grid:{display:false}},y:{title:{display:true,text:'cm'}}}}
  });
  el('snowMeanTrendText').textContent=trendRateText(snowMeanYears,snowMeanVals,'cm',snowMeanLabels[0]??null,snowMeanLabels[snowMeanLabels.length-1]??null);

  const snowMaxYears=snowMax.map(r=>r.year),snowMaxVals=snowMax.map(r=>r.max),snowMaxLabels=snowMax.map(r=>r.label||String(r.year));
  destroyChart('snowMaxAnnual');
  charts.snowMaxAnnual=new Chart(el('snowMaxAnnual'),{
    type:'line',
    data:{labels:snowMaxLabels,datasets:[
      {label:'Största snödjup',data:snowMaxVals,borderWidth:2,pointRadius:1,tension:.15},
      {label:'Linjär trend',data:linearTrend(snowMaxYears,snowMaxVals),borderWidth:2,pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:true}},scales:{x:{grid:{display:false}},y:{title:{display:true,text:'cm'}}}}
  });
  el('snowMaxTrendText').textContent=trendRateText(snowMaxYears,snowMaxVals,'cm',snowMaxLabels[0]??null,snowMaxLabels[snowMaxLabels.length-1]??null);

  let snowM=snowSeries.monthly.filter(r=>r.year>=f.from&&r.year<=f.to);
  const snowMonthOrder=[8,9,10,11,12,1,2,3,4,5,6,7];
  const snowMonthlyAll=aggregateMonthlyMean(snowM);
  const snowMonthLabels=snowMonthOrder.map(m=>months[m-1]);
  const snowMonthlySeasonOrder=snowMonthOrder.map(m=>snowMonthlyAll[m-1]);
  barChart('snowMonthly',snowMonthLabels,snowMonthlySeasonOrder,'cm',MONTH_GREEN);
  const snowSeasons=snowSeries.seasons.filter(s=>s.start_year>=f.from&&s.start_year<=f.to);
  const seasonLabels=snowSeasons.map(s=>s.label),seasonVals=snowSeasons.map(s=>s.length_days);
  const seasonYears=snowSeasons.map(s=>s.start_year);
  const seasonTrend=linearTrend(seasonYears,seasonVals);
  destroyChart('snowSeason');
  el('snowSeasonTrendText').textContent=trendRateText(seasonYears,seasonVals,'dygn',seasonLabels[0]??null,seasonLabels[seasonLabels.length-1]??null);
  charts.snowSeason=new Chart(el('snowSeason'),{
    data:{labels:seasonLabels,datasets:[
      {type:'bar',label:'Säsongslängd',data:seasonVals,borderWidth:0},
      {type:'line',label:'Linjär trend',data:seasonTrend,borderWidth:2,pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true},tooltip:{callbacks:{label:c=>c.dataset.label+': '+(c.parsed.y==null?'–':c.parsed.y.toFixed(1))+' dygn'}}},
      scales:{x:{grid:{display:false}},y:{beginAtZero:true,title:{display:true,text:'dygn'}}}}
  });


  }
  if(activePage==='zerocross'){
  const zeroSeries=selectedStationData('zerocross');
  let z=(zeroSeries.days||[]).filter(r=>inYears(r,f));if(f.month)z=z.filter(r=>r.month===f.month);
  const zy={};z.forEach(r=>zy[r.year]=(zy[r.year]||0)+1);
  const zYears=Object.keys(zy).map(Number).sort((a,b)=>a-b),zVals=zYears.map(y=>zy[y]);
  destroyChart('zeroAnnual');
  charts.zeroAnnual=new Chart(el('zeroAnnual'),{
    data:{labels:zYears,datasets:[
      {type:'bar',label:'Dygn med nollgenomgång',data:zVals,borderWidth:0},
      {type:'line',label:'Linjär trend',data:linearTrend(zYears,zVals),borderWidth:2,pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:true}},
      scales:{x:{grid:{display:false}},y:{beginAtZero:true,title:{display:true,text:'dygn'}}}}
  });
  el('zeroAnnualTrendText').textContent=trendRateText(zYears,zVals,'dygn');
  const zeroStation=el('zerocrossStation')?.value||'162860';
  const tempCoverage=(zeroStation==='162860'?DATA.temperature.monthly:
      (WEATHER_STATIONS?.stations?.temperature||[]).find(st=>st.id===zeroStation)?.monthly||[])
      .filter(r=>inYears(r,f));
  const zAllMonths=(zeroSeries.days||[]).filter(r=>inYears(r,f));
  const zm=[...Array(12)].map((_,i)=>{
    const yearsCovered=new Set(tempCoverage.filter(r=>r.month===i+1).map(r=>r.year)).size;
    return yearsCovered?zAllMonths.filter(r=>r.month===i+1).length/yearsCovered:null;
  });
  barChart('zeroMonthly',months,zm,'dygn per år',MONTH_GREEN);
  const crossByYear={};z.forEach(r=>{if(!crossByYear[r.year])crossByYear[r.year]={sum:0,n:0};crossByYear[r.year].sum+=r.crossings;crossByYear[r.year].n++;});
  const trendYears=Object.keys(crossByYear).map(Number).sort((a,b)=>a-b),trendVals=trendYears.map(y=>crossByYear[y].sum/crossByYear[y].n);
  lineChart('zeroTrend',trendYears,[{label:'Genomsnitt',data:trendVals,pointRadius:2},{label:'Linjär trend',data:linearTrend(trendYears,trendVals),pointRadius:0,borderDash:[6,4],borderColor:'#ff6384',backgroundColor:'rgba(255,99,132,0.35)'}],'genomgångar per dygn');
  el('zeroTrendText').textContent=trendRateText(trendYears,trendVals,'genomgångar/dygn');
  el('zeroTable').innerHTML='<table><thead><tr><th>Datum</th><th>Min °C</th><th>Max °C</th><th>Antal genomgångar</th><th>Riktning</th><th>Observationer</th></tr></thead><tbody>'+z.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(r=>'<tr><td>'+r.date+'</td><td>'+r.min+'</td><td>'+r.max+'</td><td>'+r.crossings+'</td><td>'+r.directions.join(', ')+'</td><td>'+r.observations+'</td></tr>').join('')+'</tbody></table>';


  }
  if(activePage==='data'){
  el('coverage').innerHTML='<table><thead><tr><th>Parameter</th><th>Från</th><th>Till</th><th>Observationer</th></tr></thead><tbody>'+DATA.coverage.map(r=>'<tr><td>'+r.name+'</td><td>'+r.min_date+'</td><td>'+r.max_date+'</td><td>'+r.rows.toLocaleString('sv-SE')+'</td></tr>').join('')+'</tbody></table>';
  // Data coverage in the method table is computed from the same dataset as the charts.
  const coverageByParameter={9:'Lufttryck',16:'Molnmängd',39:'Daggpunkt',1:'Lufttemperatur',3:'Vindriktning',4:'Vindhastighet',5:'Nederbörd 1 dygn',6:'Relativ luftfuktighet',7:'Nederbörd 1 timme',8:'Snödjup',10:'Solskenstid',11:'Global irradians',12:'Sikt',13:'Rådande väder',17:'Nederbördstyp 12 timmar',18:'Nederbördstyp 24 timmar',21:'Byvind'};
  document.querySelectorAll('.method-coverage').forEach(cell=>{
    const code=cell.dataset.coverage;
    if(/^\d+(,\d+)*$/.test(code)){
      const sources=code.split(',').map(id=>DATA.coverage.find(r=>r.name===coverageByParameter[id])).filter(r=>r&&r.rows>0);
      cell.textContent=sources.length?sources.map(r=>r.name+': '+r.min_date+'–'+r.max_date+' ('+r.rows.toLocaleString('sv-SE')+' obs.)').join('; '):'Inga observationer i aktuell datafil';
    }else{
      const descriptions={snowgrid:'Varierar mellan rasterkällor och snösäsonger; se snötäckeskartan.',lightning:'Varierar med insamlade blixtobservationer; se blixtdiagram.',seaice:'Varierar per issäsong och dataunderlag; se havsisdiagram.',stromoren:'Se aktuell tidsperiod för Strömören på vattenståndssidan.',basin:'Varierar per station och datum; endast samtidiga observationer jämförs.'};
      cell.textContent=descriptions[code]||'Ej fastställd';
    }
  });

  }
}
function solarTimes(dateStr,lat=65.543,lon=22.124){
  const [y,m,d]=dateStr.split('-').map(Number);
  const rad=Math.PI/180,deg=180/Math.PI;
  const jd=Math.floor((Date.UTC(y,m-1,d)-Date.UTC(2000,0,1,12))/86400000)+2451545.0;
  const n=jd-2451545.0+0.0008;
  const jStar=n-lon/360;
  const M=(357.5291+0.98560028*jStar)%360;
  const C=1.9148*Math.sin(M*rad)+0.0200*Math.sin(2*M*rad)+0.0003*Math.sin(3*M*rad);
  const lambda=(M+C+180+102.9372)%360;
  const jTransit=2451545.0+jStar+0.0053*Math.sin(M*rad)-0.0069*Math.sin(2*lambda*rad);
  const delta=Math.asin(Math.sin(lambda*rad)*Math.sin(23.44*rad));
  const h0=-0.833*rad;
  const cosOmega=(Math.sin(h0)-Math.sin(lat*rad)*Math.sin(delta))/(Math.cos(lat*rad)*Math.cos(delta));
  if(cosOmega<-1)return {sunrise:null,sunset:null,dayLength:'24 h 00 min',sunriseMinutes:null,sunsetMinutes:null,polarDay:true,polarNight:false};
  if(cosOmega>1)return {sunrise:null,sunset:null,dayLength:'0 h 00 min',sunriseMinutes:null,sunsetMinutes:null,polarDay:false,polarNight:true};
  const omega=Math.acos(cosOmega)*deg;
  const jSet=jTransit+omega/360;
  const jRise=jTransit-omega/360;
  const jdToDate=j=>new Date((j-2440587.5)*86400000);
  const parts=t=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(t);
  const hm=t=>{const p=parts(t);const h=+p.find(x=>x.type==='hour').value,mn=+p.find(x=>x.type==='minute').value;return {text:String(h).padStart(2,'0')+':'+String(mn).padStart(2,'0'),minutes:h*60+mn};};
  const rise=jdToDate(jRise),set=jdToDate(jSet),r=hm(rise),s=hm(set);
  const mins=Math.round((set-rise)/60000);
  return {sunrise:r.text,sunset:s.text,dayLength:Math.floor(mins/60)+' h '+String(mins%60).padStart(2,'0')+' min',sunriseMinutes:r.minutes,sunsetMinutes:s.minutes,polarDay:false,polarNight:false};
}
function hourlyAverage(obs){
  return hours.map((_,h)=>{
    const vals=(obs||[]).filter(r=>+r.time.slice(0,2)===h).map(r=>+r.value).filter(Number.isFinite);
    return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null;
  });
}
function hourlySum(obs){
  return hours.map((_,h)=>{
    const vals=(obs||[]).filter(r=>+r.time.slice(0,2)===h).map(r=>+r.value).filter(Number.isFinite);
    return vals.length?vals.reduce((a,b)=>a+b,0):null;
  });
}
function hourlyWeather(obs){
  return hours.map((_,h)=>{
    const rows=(obs||[]).filter(r=>+r.time.slice(0,2)===h).sort((a,b)=>a.time.localeCompare(b.time));
    return rows.length?String(rows[rows.length-1].code):null;
  });
}
function sunHourFractions(sun){
  if(sun.polarDay)return hours.map(()=>100);
  if(sun.polarNight)return hours.map(()=>0);
  if(sun.sunriseMinutes==null||sun.sunsetMinutes==null)return hours.map(()=>null);
  return hours.map((_,h)=>{
    const a=h*60,b=(h+1)*60;
    let overlap=0;
    if(sun.sunsetMinutes>=sun.sunriseMinutes){
      overlap=Math.max(0,Math.min(b,sun.sunsetMinutes)-Math.max(a,sun.sunriseMinutes));
    }else{
      overlap=Math.max(0,Math.min(b,sun.sunsetMinutes)-a)+Math.max(0,b-Math.max(a,sun.sunriseMinutes));
    }
    return Math.round(100*overlap/60);
  });
}
function alignedHourlyOptions(yTitle,max=null,tooltipLabel=null){
  const tooltipCallbacks={
    title:items=>{
      const h=String(items[0]?.label??'').padStart(2,'0');
      return 'Timme: '+h+':00-'+h+':59';
    },
    ...(tooltipLabel?{label:tooltipLabel}:{})
  };
  return {responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
    plugins:{legend:{display:false},tooltip:{callbacks:tooltipCallbacks}},
    scales:{
      x:{grid:{display:false},offset:false,ticks:{autoSkip:false,maxRotation:0,minRotation:0,callback:(v,i)=>i%2===0?hours[i]:''}},
      y:{beginAtZero:max!=null,...(max!=null?{max}:{}),title:{display:true,text:yTitle},afterFit:s=>{s.width=72;}}
    }};
}
function dateNumericObservations(obs,min=-Infinity,max=Infinity){
  return (obs||[]).map(r=>Number(r.value)).filter(v=>Number.isFinite(v)&&v>=min&&v<=max);
}
function dateAverage(values){
  return values.length?values.reduce((sum,v)=>sum+v,0)/values.length:null;
}
function dateFormat(value,digits=1){
  return value==null||!Number.isFinite(value)?'–':
    value.toLocaleString('sv-SE',{maximumFractionDigits:digits});
}
function dateHourlyValues(obs,min=-Infinity,max=Infinity,aggregation='avg'){
  return hours.map((_,h)=>{
    const vals=(obs||[]).filter(r=>Number(r.time.slice(0,2))===h)
      .map(r=>Number(r.value)).filter(v=>Number.isFinite(v)&&v>=min&&v<=max);
    return vals.length?(aggregation==='sum'?vals.reduce((a,b)=>a+b,0):dateAverage(vals)):null;
  });
}
function dateDrawObservationChart(id,series,unit,options={}){
  destroyChart(id);
  const valid=series.some(d=>d.data.some(Number.isFinite));
  const status=el(id+'Status');
  if(status)status.textContent=valid?'':'Inga tillgängliga observationer för detta datum.';
  if(!valid)return;
  const opts=alignedHourlyOptions(unit,options.max??null);
  opts.plugins.legend.display=series.length>1;
  opts.plugins.tooltip.callbacks.label=ctx=>{
    const v=ctx.parsed.y;
    if(v==null)return ctx.dataset.label;
    const name=ctx.dataset.label?ctx.dataset.label+': ':'';
    const append=options.suffix??(' '+unit);
    let extra='';
    if(options.windDirections&&ctx.datasetIndex===0){
      const deg=options.windDirections[ctx.dataIndex];
      if(Number.isFinite(deg))extra=' · från '+directionName(deg);
    }
    return name+dateFormat(v,1)+append+extra;
  };
  charts[id]=new Chart(el(id),{type:options.bar?'bar':'line',
    data:{labels:hours,datasets:series.map(d=>({
      borderWidth:2,pointRadius:1,spanGaps:false,tension:.12,
      ...(options.bar?{categoryPercentage:1,barPercentage:1}:{}),...d
    }))},
    options:opts});
}
function dateMostSignificantWeather(observations){
  const valid=(observations||[]).map(r=>Number(r.code))
    .filter(n=>Number.isInteger(n)&&n<509);
  // The most frequently observed significant phenomenon. Code 100 does not mean sunny.
  const counts=new Map();
  for(const n of valid){
    const label=weatherPhenomenon(n);
    if(label==='Inget signifikant väder observerat'||label.includes('oförändrad')||label.includes('minskar')||label.includes('ökar'))continue;
    counts.set(label,(counts.get(label)||0)+1);
  }
  return [...counts].sort((a,b)=>b[1]-a[1])[0]?.[0]||null;
}
function dateRenderOverview(day,minT,maxT){
  const cloud=dateNumericObservations(day.cloud_cover,0,100);
  const sunSeconds=dateNumericObservations(day.sunshine_seconds,0,3600);
  const wind=dateNumericObservations(day.wind_speed,0,100);
  const gust=dateNumericObservations(day.wind_gust,0,100);
  const vis=dateNumericObservations(day.visibility,0,100000);
  const humidity=dateNumericObservations(day.humidity,0,100);
  const pressure=dateNumericObservations(day.pressure,850,1100);
  const windDir=dateNumericObservations(day.wind_direction,0,360);
  const windDirX=windDir.reduce((sum,d)=>sum+Math.sin(d*Math.PI/180),0);
  const windDirY=windDir.reduce((sum,d)=>sum+Math.cos(d*Math.PI/180),0);
  const windMeanDir=windDir.length&&Math.hypot(windDirX,windDirY)>0.01*windDir.length?
    (Math.atan2(windDirX,windDirY)*180/Math.PI+360)%360:null;
  const sunHours=sunSeconds.length?sunSeconds.reduce((a,b)=>a+b,0)/3600:null;
  const cloudMean=dateAverage(cloud);
  const maxGust=gust.length?Math.max(...gust):null;
  const minVis=vis.length?Math.min(...vis)/1000:null;
  const precip=day.precipitation_calendar_mm;
  const cards=[
    ['Temperatur',minT==null?'–':dateFormat(minT)+' till '+dateFormat(maxT)+' °C','SMHI Kallax'],
    ['Molnighet',cloudMean==null?'–':dateFormat(cloudMean,0)+' %','Medel av '+cloud.length+' obs. · Kallax'],
    ['Uppmätt solsken',sunHours==null?'–':dateFormat(sunHours,1)+' tim','Luleå Sol · '+sunSeconds.length+' timvärden'],
    ['Vindriktning',windMeanDir==null?'–':directionName(windMeanDir)+' ('+dateFormat(windMeanDir,0)+'°)','Cirkulärt medel · Kallax'],
    ['Byvind, max',maxGust==null?'–':dateFormat(maxGust)+' m/s','Kallax'],
    ['Lägsta sikt',minVis==null?'–':dateFormat(minVis,1)+' km','Kallax'],
    ['Nederbörd kalenderdag',precip==null?'–':dateFormat(precip)+' mm',
      precip==null?'Ofullständig timserie':(day.precipitation_calendar_hours||0)+' timvärden']
  ];
  const box=el('dateWeatherOverview');
  box.replaceChildren();
  for(const [name,value,note] of cards){
    const tile=document.createElement('div');tile.className='date-overview-tile';
    const heading=document.createElement('span');heading.className='date-overview-label';heading.textContent=name;
    const val=document.createElement('strong');val.textContent=value;
    const detail=document.createElement('small');detail.textContent=note;
    tile.append(heading,val,detail);box.appendChild(tile);
  }
  const statements=[];
  if(minT!=null) statements.push('Temperaturen varierade mellan '+dateFormat(minT)+' och '+dateFormat(maxT)+' °C.');
  if(cloud.length>=6){
    const cloudWord=cloudMean>=75?'övervägande mulet':cloudMean<=25?'övervägande liten molnighet':'växlande molnighet';
    statements.push('Den observerade molnigheten tyder på '+cloudWord+' (medel '+dateFormat(cloudMean,0)+' %).');
  }
  if(sunSeconds.length>=6){
    statements.push('Vid Luleå Sol registrerades '+dateFormat(sunHours,1)+' timmars solsken'+(sunSeconds.length<20?' under '+sunSeconds.length+' tillgängliga timobservationer':'')+'.');
  }
  if(wind.length>=6){
    const windAvg=dateAverage(wind);
    statements.push('Medelvind under observationerna var '+dateFormat(windAvg,1)+' m/s'+(maxGust!=null?', högsta noterade byvind '+dateFormat(maxGust)+' m/s':'')+'.');
  }
  if(precip!=null){
    statements.push('Timobservationerna ger '+dateFormat(precip,1)+' mm nederbörd för kalenderdygnet.');
  }else if((day.precipitation_calendar_hours||0)>0){
    statements.push('Timnederbörden är ofullständig ('+day.precipitation_calendar_hours+
      '/'+(day.precipitation_expected_hours||24)+' timmar); ingen säker kalenderdygnssumma redovisas.');
  }
  const phenomenon=dateMostSignificantWeather(day.weather);
  if(phenomenon)statements.push('Ett registrerat väderfenomen var '+phenomenon.toLowerCase()+'.');
  if(!statements.length)statements.push('För få observationer för en tillförlitlig dygnsbeskrivning.');
  el('dateWeatherNarrative').textContent=statements.join(' ');
}
async function loadDateWeather(dateStr){
  if(!dateStr)return;
  const year=dateStr.slice(0,4);
  el('dateWeatherStatus').textContent='Laddar '+dateStr+'…';
  try{
    if(!dateYearCache[year]){
      const r=await fetch('daily/'+year+'.json',{cache:'no-store'});
      if(!r.ok)throw new Error('Ingen detaljdata för '+year);
      dateYearCache[year]=await r.json();
    }
    const day=dateYearCache[year].days[dateStr];
    if(!day)throw new Error('Inga observationer för valt datum.');
    el('dateWeatherStatus').textContent=dateStr;
    const tempHourly=hourlyAverage(day.temperature||[]);
    const tvals=dateNumericObservations(day.temperature,-90,60);
    const minT=tvals.length?Math.min(...tvals):null;
    const maxT=tvals.length?Math.max(...tvals):null;
    const dewHourly=dateHourlyValues(day.dew_point,-100,60);
    dateDrawObservationChart('dateTemp',[
      {label:'Temperatur',data:tempHourly,borderColor:'#d97706'},
      {label:'Daggpunkt',data:dewHourly,borderColor:'#0f766e'}
    ],'°C');
    dateRenderOverview(day,minT,maxT);
    const sun=solarTimes(dateStr),sunFractions=sunHourFractions(sun);
    const possibleSun=sunFractions.map(v=>v==null?null:v*0.6);
    // Average repeated clock hours at the autumn DST transition so the unit
    // remains minutes per hour, not minutes across two physical hours.
    const observedSun=dateHourlyValues((day.sunshine_seconds||[]).filter(r=>r.value!=null&&String(r.value).trim()!==''),0,3600).map(v=>v==null?null:v/60);
    destroyChart('dateSun');
    const sunOptions=alignedHourlyOptions('minuter per timme',60);
    sunOptions.plugins.legend.display=true;
    sunOptions.plugins.tooltip.callbacks.label=c=>c.dataset.label+': '+dateFormat(c.parsed.y,1)+' min';
    sunOptions.plugins.tooltip.callbacks.afterBody=items=>items.length&&observedSun[items[0].dataIndex]==null?'Uppmätt solskenstid saknas för timmen.':'';
    charts.dateSun=new Chart(el('dateSun'),{type:'bar',data:{labels:hours,datasets:[
      {label:'Sol över horisonten (beräknad)',data:possibleSun,order:2,grouped:false,categoryPercentage:1,barPercentage:1,borderWidth:1,borderColor:'#d4ac35',backgroundColor:'rgba(242,201,76,0.22)'},
      {label:'Faktisk solskenstid (uppmätt)',data:observedSun,order:1,grouped:false,categoryPercentage:1,barPercentage:.65,borderWidth:1,borderColor:'#d97706',backgroundColor:'#f4c542'}
    ]},options:sunOptions});
    el('dateSunStatus').textContent=observedSun.some(Number.isFinite)?'':'Uppmätt solskenstid saknas för detta datum. Endast beräknad dagslängd visas.';
    const precipHourly=hourlySum(day.precipitation_hourly||[]);
    destroyChart('datePrecip');
    charts.datePrecip=new Chart(el('datePrecip'),{type:'bar',
      data:{labels:hours,datasets:[{data:precipHourly,borderWidth:1.5,
        borderColor:PRECIP_DARK_BLUE,categoryPercentage:1,barPercentage:1,
        backgroundColor:'rgba(22,58,95,0.52)'}]},
      options:alignedHourlyOptions('mm',null,c=>(c.parsed.y??0).toLocaleString('sv-SE')+' mm')});
    const observed24=day.precipitation_24h_mm??day.precipitation_mm;
    const calendarTotal=day.precipitation_calendar_mm;
    const calendarCount=day.precipitation_calendar_hours??0;
    const expectedCount=day.precipitation_expected_hours??24;
    const summary=[
      ['Nederbörd kalenderdygn (svensk tid)',calendarTotal==null?'– (timdata '+calendarCount+'/'+expectedCount+')':dateFormat(calendarTotal)+' mm'],
      ['SMHI dygnsmätning, 06 UTC',observed24==null?'–':dateFormat(observed24)+' mm (föregående 24 h)'],
      ['Snödjup',day.snow_cm==null?'–':dateFormat(day.snow_cm)+' cm'],
      ['Temperatur min',minT==null?'–':dateFormat(minT)+' °C'],
      ['Temperatur max',maxT==null?'–':dateFormat(maxT)+' °C'],
      ['Soluppgång',sun.sunrise??(sun.polarDay?'Midnattssol':'–')],
      ['Solnedgång',sun.sunset??(sun.polarDay?'Midnattssol':'–')],
      ['Dagslängd',sun.dayLength??'–']
    ];
    const table=document.createElement('table'),body=document.createElement('tbody');
    for(const [name,value] of summary){
      const tr=document.createElement('tr'),th=document.createElement('th'),td=document.createElement('td');
      th.textContent=name;td.textContent=value;tr.append(th,td);body.appendChild(tr);
    }
    table.appendChild(body);
    el('dateSummary').replaceChildren(table);
    const note=document.createElement('p');note.className='hint';
    note.textContent='Soltider är beräknade för Luleå-Kallax. SMHI:s 06 UTC-mätning avser föregående 24 timmar; kalenderdygnssumman visas endast vid fullständig timtäckning (23/24/25 timmar vid tidsomställning).';
    el('dateSummary').append(note);

    dateDrawObservationChart('dateCloud',[
      {label:'Molnmängd',data:dateHourlyValues(day.cloud_cover,0,100),borderColor:'#64748b'}
    ],'%',{max:100,suffix:' %'});
    const dirs=dateHourlyValues(day.wind_direction,0,360);
    dateDrawObservationChart('dateWind',[
      {label:'Vindhastighet',data:dateHourlyValues(day.wind_speed,0,100),borderColor:'#2563eb'},
      {label:'Byvind',data:dateHourlyValues(day.wind_gust,0,100),borderColor:'#dc2626'}
    ],'m/s',{windDirections:dirs,suffix:' m/s'});
    dateDrawObservationChart('dateVisibility',[
      {label:'Sikt',data:dateHourlyValues(day.visibility,0,100000).map(v=>v==null?null:v/1000),borderColor:'#0d9488'}
    ],'km');
    dateDrawObservationChart('dateHumidity',[
      {label:'Relativ luftfuktighet',data:dateHourlyValues(day.humidity,0,100),borderColor:'#0284c7'}
    ],'%',{max:100,suffix:' %'});
    dateDrawObservationChart('datePressure',[
      {label:'Lufttryck',data:dateHourlyValues(day.pressure,850,1100),borderColor:'#7c3aed'}
    ],'hPa');
    dateDrawObservationChart('dateIrradiance',[
      {label:'Global irradians',data:dateHourlyValues(day.solar_irradiance,0,1600),borderColor:'#ea580c'}
    ],'W/m²');

    const weatherByHour=hourlyWeather(day.weather||[]);
    const codes=[...new Set(weatherByHour.filter(c=>c!=null))];
    destroyChart('dateWeather');
    const datasets=codes.map(code=>({label:weatherPhenomenon(code),
      data:weatherByHour.map(c=>c===code?100:null),borderWidth:0,
      categoryPercentage:1,barPercentage:1}));
    charts.dateWeather=new Chart(el('dateWeather'),{type:'bar',
      data:{labels:hours,datasets},
      options:{...alignedHourlyOptions('registrerat väder',100),
        interaction:{mode:'nearest',intersect:true},
        plugins:{
          legend:{display:codes.length<=10},
          tooltip:{mode:'nearest',intersect:true,
            filter:item=>item.raw!=null,
            callbacks:{
              title:items=>{const h=String(items[0]?.label??'').padStart(2,'0');return 'Timme: '+h+':00-'+h+':59';},
              label:c=>c.dataset.label
            }}
        },
        scales:{x:{stacked:true,grid:{display:false},offset:false,
          ticks:{autoSkip:false,maxRotation:0,minRotation:0,callback:(v,i)=>i%2===0?hours[i]:''}},
          y:{stacked:true,min:0,max:100,ticks:{callback:v=>v+' %'},
             title:{display:true,text:'registrerat väder'},afterFit:s=>{s.width=72;}}}
      }});
  }catch(err){
    el('dateWeatherStatus').textContent=err.message;
    el('dateSummary').textContent=err.message;
    el('dateWeatherOverview').replaceChildren();
    el('dateWeatherNarrative').textContent='';
    ['dateTemp','dateSun','datePrecip','dateWeather','dateCloud','dateWind',
     'dateVisibility','dateHumidity','datePressure','dateIrradiance'].forEach(destroyChart);
  }
}

function setupDateWeather(){
  const picker=el('dateWeatherPicker');
  const cov=DATA.coverage.find(r=>r.name==='Lufttemperatur')||DATA.coverage[0];
  if(cov&&cov.min_date&&cov.min_date!=='-')picker.min=cov.min_date;
  if(cov&&cov.max_date&&cov.max_date!=='-'){picker.max=cov.max_date;picker.value=cov.max_date;}
  picker.addEventListener('change',()=>loadDateWeather(picker.value));
  if(picker.value)loadDateWeather(picker.value);
}
function updateRangeTrack(){
  const a=+el('rangeFrom').value,b=+el('rangeTo').value,min=+el('rangeFrom').min,max=+el('rangeFrom').max;
  const left=((a-min)/(max-min))*100,right=100-((b-min)/(max-min))*100;
  el('rangeSelected').style.left=left+'%';el('rangeSelected').style.right=right+'%';
}
function yearBoundsFromRows(rows,key='year'){
  const vals=(rows||[]).map(r=>Number(r?.[key])).filter(Number.isFinite);
  return vals.length?{min:Math.min(...vals),max:Math.max(...vals)}:null;
}
function pageYearBounds(page){
  const fallback={min:DATA.years[0],max:DATA.years[DATA.years.length-1]};
  const candidates={
    temp1:()=>yearBoundsFromRows(pageWeatherSeries('temperature',DATA.temperature,el('temperature1Station')?.value)?.annual||[]),
    temp2:()=>yearBoundsFromRows(pageWeatherSeries('temperature',DATA.temperature,el('temperature2Station')?.value)?.annual||[]),
    precip:()=>{
      const choice=el('precipStation')?.value||'162860';
      const series=choice==='162860'?(DATA.precipitation?.monthly_total||DATA.precipitation?.annual):
        choice==='municipal'?PRECIP_STATIONS?.municipal:
        PRECIP_STATIONS?.stations?.find(s=>String(s.id)===choice)?.monthly;
      return yearBoundsFromRows(series||[]);
    },
    wind:()=>yearBoundsFromRows(pageWeatherSeries('wind',DATA.wind)?.speed_annual||[]),
    weather:()=>yearBoundsFromRows(DATA.weather?.codes),
    visibility:()=>yearBoundsFromRows(selectedStationData('visibility').monthly||[]),
    pressure:()=>yearBoundsFromRows((PRESSURE_STATIONS?.stations||[]).find(s=>s.id===el('pressureStation')?.value)?.monthly||
      DATA.pressure?.monthly||[]),
    humidity:()=>yearBoundsFromRows(selectedStationData('humidity').annual?.length?selectedStationData('humidity').annual:selectedStationData('humidity').monthly||[]),
    sunshine:()=>yearBoundsFromRows(DATA.sunshine?.monthly_total||DATA.sunshine?.annual),
    snow:()=>yearBoundsFromRows(pageWeatherSeries('snow',DATA.snow)?.annual_mean||[]),
    zerocross:()=>yearBoundsFromRows(selectedStationData('zerocross').days||[]),
    vegetation:()=>yearBoundsFromRows(selectedStationData('vegetation').climate_10y||[],'window_end'),
    lightning:()=>yearBoundsFromRows(DATA.lightning?.annual),
    seaice:()=>{const ys=(DATA.sea_ice?.seasonal||[]).map(r=>Number(r.start_year)).filter(Number.isFinite);return ys.length?{min:Math.min(...ys),max:Math.max(...ys)}:{min:2017,max:2017};},
    snowmap:()=>({min:1990,max:2025}),
    dateweather:()=>yearBoundsFromRows(DATA.temperature?.annual||DATA.temperature?.monthly)
  };
  try{return candidates[page]?.()||fallback;}catch{return fallback;}
}
function iceSeasonLabel(y){return y+'/'+String(Number(y)+1).slice(-2);}
function filterPeriodLabel(y,page=climatePage()){return page==='seaice'?iceSeasonLabel(y):String(y);}
function applyPageYearBounds(page,resetToFull=true){
  if(!DATA||!el('yearFrom')||!el('yearTo')||!el('rangeFrom')||!el('rangeTo'))return;
  const b=pageYearBounds(page);
  const season=page==='seaice';
  for(const [suffix,word] of [['From','Från'],['To','Till']]){
    el('year'+suffix+'Caption').textContent=word+(season?' issäsong':' år');
    el('range'+suffix).setAttribute('aria-label',word+(season?' issäsong':' år'));
  }
  const allYears=Array.from({length:Math.max(0,b.max-b.min+1)},(_,i)=>b.min+i);
  if(!allYears.length)return;
  ['yearFrom','yearTo'].forEach(id=>el(id).innerHTML=allYears.map(y=>'<option value="'+y+'">'+filterPeriodLabel(y,page)+'</option>').join(''));
  ['rangeFrom','rangeTo'].forEach(id=>{el(id).min=b.min;el(id).max=b.max;el(id).step=1;});
  let from=resetToFull?b.min:Math.max(b.min,Math.min(b.max,Number(el('yearFrom').value)||b.min));
  let to=resetToFull?b.max:Math.max(b.min,Math.min(b.max,Number(el('yearTo').value)||b.max));
  if(from>to){from=b.min;to=b.max;}
  el('yearFrom').value=String(from);el('yearTo').value=String(to);
  el('rangeFrom').value=String(from);el('rangeTo').value=String(to);
  el('rangeFromLabel').textContent=filterPeriodLabel(from,page);el('rangeToLabel').textContent=filterPeriodLabel(to,page);
  updateRangeTrack();
}

function syncYear(source,value,renderNow=true){
  let a=+el('yearFrom').value,b=+el('yearTo').value;
  if(source==='from')a=+value;else b=+value;
  if(a>b){if(source==='from')b=a;else a=b;}
  el('yearFrom').value=a;el('yearTo').value=b;
  el('rangeFrom').value=a;el('rangeTo').value=b;
  el('rangeFromLabel').textContent=filterPeriodLabel(a);el('rangeToLabel').textContent=filterPeriodLabel(b);
  updateRangeTrack();
  if(renderNow){
    render();
    const active=document.querySelector('#tabs button.active')?.dataset.page;
    if(active==='snowmap'){
      renderSnowMapCharts();
      renderSmhiRenderedSnowDaily();
      setupSnowMapSlider();
      showSnowMapDate(0);
    }
  }
}
// URL state for page and supported global filters.
const climateStations={temp1:'temperature1Station',temp2:'temperature2Station',precip:'precipStation',weather:'weatherStation',wind:'windStation',visibility:'visibilityStation',pressure:'pressureStation',humidity:'humidityStation',sunshine:'sunshineStation',snow:'snowStation',zerocross:'zerocrossStation',vegetation:'vegetationStation'};
let pendingClimateLink=null,climateNavId=0;
function climatePage(){return document.querySelector('#tabs button.active')?.dataset.page||'start';}
function parseClimateLink(hash){const [page,query='']=hash.slice(1).split('?');return {page,params:new URLSearchParams(query)};}
const climateExtraFilters={temp1:['tempMetric'],temp2:['month','temp2Start'],precip:['precipTimelineMode','precipTimelineMin'],weather:['weatherCode'],snowmap:['snowMapSource','snowCoverageDenominator'],lightning:['lightningMapMode','lightningMapSurface']};
function writeClimateLink(push=false){
 const page=climatePage(),p=new URLSearchParams();
 if(DATA&&page!=='start'){
  if(!['dateweather','sealevel','algae','temp2','data'].includes(page)){p.set('from',el('yearFrom').value);p.set('to',el('yearTo').value);if(page!=='seaice')p.set('month',el('month').value);}
  const station=el(climateStations[page]);if(station?.value)p.set('station',station.value);
  for(const id of climateExtraFilters[page]||[]){const e=el(id);if(e&&e.value!=='')p.set(id,e.value);}
 }
 const hash='#'+page+(p.toString()?'?'+p.toString():'');
 if(location.hash!==hash)history[push?'pushState':'replaceState'](null,'',hash);
}
function restoreClimateLink(link,page){
 if(!link||link.page!==page)return;
 const p=link.params,station=el(climateStations[page]);
 if(station&&Array.from(station.options).some(o=>o.value===p.get('station'))){station.value=p.get('station');if(page==='temp2')setupTemp2Slider();applyPageYearBounds(page,true);}
 const valid=(id,v)=>v!==null&&Array.from(el(id).options).some(o=>o.value===v);
 const from=p.get('from'),to=p.get('to');
 if(valid('yearFrom',from)&&valid('yearTo',to)&&Number(from)<=Number(to)){syncYear('from',from,false);syncYear('to',to,false);}
 if(page!=='seaice'&&valid('month',p.get('month')))el('month').value=p.get('month');
 for(const id of climateExtraFilters[page]||[]){const e=el(id),v=p.get(id);if(!e||v===null||id==='month')continue;if(e.tagName==='SELECT'){if([...e.options].some(o=>o.value===v))e.value=v;}else if(['range','number'].includes(e.type)&&v.trim()!==''&&Number.isFinite(Number(v))){const n=Number(v),min=e.min===''?-Infinity:Number(e.min),max=e.max===''?Infinity:Number(e.max);if(n>=min&&n<=max){e.value=v;if(id==='temp2Start')temp2Start=Math.round(Number(e.value)-14.5);}}}
}
function setupClimateNavigation(){
 const nav=el('tabs'),groups=[...nav.querySelectorAll('.nav-group')],bar=document.createElement('div');bar.className='topic-menu';bar.setAttribute('aria-label','Ämnesgrupper');
 const buttons=groups.map((g,i)=>{const b=document.createElement('button');b.type='button';b.textContent=g.querySelector('.nav-group-label').textContent;g.id='topic-group-'+i;b.setAttribute('aria-controls',g.id);b.addEventListener('click',()=>{if(!g.contains(nav.querySelector('button.active')))g.querySelector('button[data-page]')?.click();});bar.append(b);return b;});
 nav.before(bar);
 function update(){const active=nav.querySelector('button.active');groups.forEach((g,i)=>{const current=g.contains(active);g.hidden=!current;buttons[i].setAttribute('aria-expanded',String(current));});}
 new MutationObserver(update).observe(nav,{subtree:true,attributes:true,attributeFilter:['class']});update();
 function openLink(){const link=parseClimateLink(location.hash);const target=[...nav.querySelectorAll('button[data-page]')].find(b=>b.dataset.page===link.page)||nav.querySelector('[data-page="start"]');pendingClimateLink=link;target.click();}
 window.addEventListener('hashchange',openLink);
 document.addEventListener('change',e=>{if(['yearFrom','yearTo','rangeFrom','rangeTo','month',...Object.values(climateStations),...Object.values(climateExtraFilters).flat()].includes(e.target.id))writeClimateLink();});
 el('resetFilters').addEventListener('click',()=>writeClimateLink());
 if(location.hash)openLink();
}

function setupTabs(){
  document.querySelectorAll('#tabs button').forEach(btn=>btn.addEventListener('click',()=>{
    const navId=++climateNavId,link=pendingClimateLink;pendingClimateLink=null;
    const done=beginGlobalLoading('Laddar '+btn.textContent.trim()+'…');
    setTimeout(async()=>{
      try{
        document.querySelectorAll('#tabs button').forEach(x=>x.classList.remove('active'));
        document.querySelectorAll('.page').forEach(x=>x.classList.remove('active'));
        btn.classList.add('active');
        document.querySelectorAll('#tabs button').forEach(x=>x.setAttribute('aria-current',x===btn?'page':'false'));
        el('page-'+btn.dataset.page).classList.add('active');
        document.body.classList.toggle('start-active',btn.dataset.page==='start');
        document.body.classList.toggle('dateweather-active',btn.dataset.page==='dateweather');
        document.body.classList.toggle('sealevel-active',btn.dataset.page==='sealevel');
        document.body.classList.toggle('temp2-active',btn.dataset.page==='temp2');
        document.body.classList.toggle('algae-active',btn.dataset.page==='algae');
        const monthFilter=el('globalMonthFilter');
        if(monthFilter)monthFilter.style.display=btn.dataset.page==='seaice'?'none':'';
        if(btn.dataset.page==='seaice'&&el('month'))el('month').value='0';
        if(btn.dataset.page==='start'){writeClimateLink(!link);return;}
        await ensureDashboard();
        if(navId!==climateNavId)return;
        applyPageYearBounds(btn.dataset.page,true);
        render();
        await loadSupportingData(btn.dataset.page);
        if(navId!==climateNavId)return;
        restoreClimateLink(link,btn.dataset.page);
        render();writeClimateLink(!link);
        if(btn.dataset.page==='dateweather'&&!dateWeatherInitialized){
          dateWeatherInitialized=true;
          setupDateWeather();
        }
        if(btn.dataset.page==='seaice')await initSeaIceMap();
        if(btn.dataset.page==='algae')await initAlgaeMap();
        if(btn.dataset.page==='snowmap')await initSnowMap();
        if(btn.dataset.page==='lightning')await initLightningMap();
        setTimeout(()=>{
          Object.values(charts).forEach(c=>c.resize());
          if(seaIceLeafletMap)seaIceLeafletMap.invalidateSize();
          if(algaeLeafletMap)algaeLeafletMap.invalidateSize();
          if(snowMapLeaflet)snowMapLeaflet.invalidateSize();
          if(lightningMapLeaflet)lightningMapLeaflet.invalidateSize();
        },80);
      }catch(err){
        console.error('Could not load selected page:',err);
        const area=el('page-'+btn.dataset.page);
        if(area){
          let warning=area.querySelector('.page-load-error');
          if(!warning){warning=document.createElement('p');warning.className='page-load-error';area.prepend(warning);}
          warning.textContent='Data kunde inte laddas. Kontrollera anslutningen och välj sidan igen.';
        }
      }finally{
        setTimeout(done,100);
      }
    },0);
  }));
}

function setupFilters(){const years=DATA.years,min=years[0],max=years[years.length-1];['yearFrom','yearTo'].forEach(id=>el(id).innerHTML=years.map(y=>'<option value="'+y+'">'+y+'</option>').join(''));el('yearFrom').value=min;el('yearTo').value=max;['rangeFrom','rangeTo'].forEach(id=>{el(id).min=min;el(id).max=max;el(id).step=1;});el('rangeFrom').value=min;el('rangeTo').value=max;el('rangeFromLabel').textContent=min;el('rangeToLabel').textContent=max;updateRangeTrack();const activePage=document.querySelector('#tabs button.active')?.dataset.page||'start';applyPageYearBounds(activePage,true);el('yearFrom').addEventListener('change',e=>syncYear('from',e.target.value,true));
el('yearTo').addEventListener('change',e=>syncYear('to',e.target.value,true));
el('rangeFrom').addEventListener('input',e=>syncYear('from',e.target.value,false));
el('rangeTo').addEventListener('input',e=>syncYear('to',e.target.value,false));
el('rangeFrom').addEventListener('change',e=>syncYear('from',e.target.value,true));
el('rangeTo').addEventListener('change',e=>syncYear('to',e.target.value,true));
el('month').addEventListener('change',()=>{
  render();
  const active=document.querySelector('#tabs button.active')?.dataset.page;
  if(active==='snowmap'){
    renderSnowMapCharts();
    renderSmhiRenderedSnowDaily();
    setupSnowMapSlider();
    showSnowMapDate(0);
  }
});
for(const id of ['temperature1Station','temperature2Station','windStation','snowStation',
  'visibilityStation','zerocrossStation','vegetationStation','sunshineStation','humidityStation']){
  el(id).addEventListener('change',()=>{
    if(id==='temperature2Station')setupTemp2Slider();
    const page=({temperature1Station:'temp1',temperature2Station:'temp2',windStation:'wind',
      snowStation:'snow',visibilityStation:'visibility',zerocrossStation:'zerocross',
      vegetationStation:'vegetation',sunshineStation:'sunshine',humidityStation:'humidity'})[id];
    applyPageYearBounds(page,true);
    updateStationQuality(page==='temp1'||page==='temp2'?'temperature':page);
    render();
  });
}
el('precipStation').addEventListener('change',()=>{applyPageYearBounds('precip',true);render();});
el('pressureStation').addEventListener('change',()=>{applyPageYearBounds('pressure',true);updateStationQuality('pressure');render();});
el('snowCoverageDenominator')?.addEventListener('change',()=>renderSnowMapCharts());
el('precipTimelineMode').addEventListener('change',render);
el('precipTimelineMin').addEventListener('change',render);
el('tempMetric').addEventListener('change',render);
el('weatherCode').addEventListener('change',render);
el('weatherStation').addEventListener('change',()=>{applyPageYearBounds('weather',true);render();});
el('resetFilters').addEventListener('click',()=>{
  const activePage=document.querySelector('#tabs button.active')?.dataset.page||'temp1';
  applyPageYearBounds(activePage,true);
  el('month').value='0';render();
});}
function setupWeatherCodes(){
  const types=[...new Set(DATA.weather.codes.map(r=>normalizedWeatherPhenomenon(r.code,r.year)))].sort((a,b)=>a.localeCompare(b,'sv'));
  el('weatherCode').innerHTML='<option value="all">Alla vädertyper</option>'+types.map(t=>'<option value="'+t+'">'+t+'</option>').join('');
  el('weatherCode').value='all';
}
// Load the shared dashboard only when the visitor opens a data page.
// The static Start page must not download or parse the large dataset.
let dashboardPromise=null;
let dateWeatherInitialized=false;
const supplementPromises=new Map();
const supplementErrors=new Set();
function updateSupplementStatus(){const note=el('supplementStatus');if(!note)return;note.hidden=!supplementErrors.size;note.textContent=supplementErrors.size?'Kompletterande stationsdata kunde inte läsas: '+[...supplementErrors].join(', ')+'. Försök öppna berört ämne igen.':'';}
function loadSupplement(name,handler){
  if(supplementPromises.has(name))return supplementPromises.get(name);
  const promise=fetch(name,{cache:'default'})
    .then(r=>{if(!r.ok)throw new Error(name+' HTTP '+r.status);return r.json();})
    .then(data=>{
      handler(data);
      supplementErrors.delete(name);updateSupplementStatus();
      const active=document.querySelector('#tabs button.active')?.dataset.page;
      if(DATA&&active&&active!=='start')render();
    })
    .catch(err=>{console.warn('Optional station file unavailable:',name,err);
      supplementPromises.delete(name);
      supplementErrors.add(name);updateSupplementStatus();
    });
  supplementPromises.set(name,promise);
  return promise;
}
function loadSupportingData(page){
  if(page==='precip')return loadSupplement('precip_stations.json',data=>{
    if(!data?.stations?.length)return;
    PRECIP_STATIONS=data;
    const chooser=el('precipStation'),previous=chooser.value;
    chooser.replaceChildren();
    const add=(id,name)=>{const opt=document.createElement('option');opt.value=id;opt.textContent=name;chooser.appendChild(opt);};
    if(DATA.precipitation?.monthly_total?.length)add('162860','Luleå-Kallax Flygplats');
    for(const station of data.stations.filter(st=>st.id!=='162860'&&st.monthly?.length))add(station.id,station.name);
    if(data.municipal?.length)add('municipal','Kommunmedel (stationsmedel)');
    if([...chooser.options].some(opt=>opt.value===previous))chooser.value=previous;
    updateStationPeriodLabels();
    if(document.querySelector('#tabs button.active')?.dataset.page==='precip')applyPageYearBounds('precip',true);
  });
  if(['temp1','temp2','wind','snow','visibility','zerocross','vegetation'].includes(page)){
    return loadSupplement('weather_stations.json',data=>{
      if(!data?.stations)return;
      WEATHER_STATIONS=data;
      setupWeatherStationPickers();
      const active=document.querySelector('#tabs button.active')?.dataset.page;
      if(['temp1','temp2','wind','snow','visibility','zerocross','vegetation'].includes(active))applyPageYearBounds(active,true);
    });
  }
  if(page==='humidity'&&!HUMIDITY_STATIONS)return loadSupplement('humidity_stations.json',data=>{
    if(data?.status==='not_generated'){const info=el('humidityStationInfo');if(info)info.textContent='Kallax visas. Inventeringen av ytterligare stationer är ännu inte publicerad; deras datatillgång är inte verifierad.';return;}
    if(!Array.isArray(data?.stations))return;
    HUMIDITY_STATIONS=data;
    const select=el('humidityStation');if(!select)return;
    const previous=select.value||'162860';
    select.replaceChildren();
    const options=[{id:'162860',name:'Luleå-Kallax Flygplats'},...data.stations.filter(x=>String(x.id)!=='162860'&&x.monthly?.length)];
    for(const station of options){
      const option=document.createElement('option');option.value=String(station.id);option.textContent=station.name;select.appendChild(option);
    }
    select.value=options.some(x=>String(x.id)===previous)?previous:'162860';
    const info=el('humidityStationInfo');
    if(info)info.textContent=options.length>1
      ?'SMHI parameter 6: '+(options.length-1)+' ytterligare station(er) i kommunen med verifierade observationer. Kortare serier kan vara ofullständiga.'
      :'SMHI parameter 6: inga ytterligare kommunstationer med användbar serie identifierades i senaste kontrollen.';
    updateStationPeriodLabels();
    if(document.querySelector('#tabs button.active')?.dataset.page==='humidity')applyPageYearBounds('humidity',true);
  });
  if(page==='pressure')return loadSupplement('pressure_stations.json',data=>{
    setupPressureStations(data);
    updateStationPeriodLabels();
  });
  return Promise.resolve();
}
function ensureDashboard(){
  if(DATA)return Promise.resolve(DATA);
  if(dashboardPromise)return dashboardPromise;
  dashboardPromise=fetch('dashboard_data.json',{cache:'default'})
    .then(r=>{if(!r.ok)throw new Error('dashboard_data.json saknas (HTTP '+r.status+')');return r.json();})
    .then(d=>{
      DATA=d;
      el('updated').textContent='Rapport genererad: '+(d.generated_at||'okänt');
      const status=document.getElementById('dataStatus');
      if(status){
        status.replaceChildren();
        for(const row of d.coverage||[]){
          const li=document.createElement('li');
          li.textContent=row.name+': senaste observation '+(row.max_date||'okänd')+' · '+Number(row.rows||0).toLocaleString('sv-SE')+' observationer';
          status.appendChild(li);
        }
      }
      if(d.weather?.source_url)el('weatherSource').href=d.weather.source_url;
      setupWeatherCodes();setupTemp2Slider();setupSeaIceSeasonControls();setupAlgaeSeasonControls();
      setupSnowMapControls();setupLightningMapControls();setupFilters();
      try{updateStationPeriodLabels();}catch(err){console.warn('Station periods:',err);}
      return d;
    })
    .catch(err=>{
      dashboardPromise=null;
      throw err;
    });
  return dashboardPromise;
}
setupTabs();
setupClimateNavigation();
document.querySelectorAll('[data-go-page]').forEach(button=>button.addEventListener('click',()=>{
  const target=document.querySelector('#tabs button[data-page="'+button.dataset.goPage+'"]');
  if(target)target.click();
}));
document.body.classList.add('start-active');
el('globalLoading')?.classList.add('is-hidden');
