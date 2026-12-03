"use strict";
(()=>{
const $=id=>document.getElementById(id),label=y=>y+"/"+String(y+1).slice(-2);
let rows=[],profile,trend,latestTrendSeason;
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const quant=(a,p)=>{if(!a.length)return null;const s=a.slice().sort((x,y)=>x-y),i=(s.length-1)*p;return s[Math.floor(i)]+(s[Math.ceil(i)]-s[Math.floor(i)])*(i%1)};
const valid=Number.isFinite;
function aggregate(rr,m,coverage,stat="mean"){
 const vals=rr.map(r=>r.value).filter(valid);
 const n=vals.length;
 if(!vals.length||n<Math.max(1,Math.ceil(rr.length*coverage/100)))return null;
 return stat==="max"?Math.max(...vals):stat==="median"?quant(vals,.5):mean(vals);
}
function series(y,keys,res,m,c){return keys.map(k=>aggregate(rows.filter(r=>r.y===y&&r[res]===k),m,res==="week"?100:c))}
function dataset(label,data,color,extra={}){return {label,data,borderColor:color,backgroundColor:color,pointRadius:2,spanGaps:false,...extra}}
function config(labels,sets,unit,n){return {type:"line",data:{labels,datasets:sets},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},scales:{y:{min:0,...(unit==="%"?{max:100}:{}),title:{display:true,text:unit}}},plugins:{tooltip:{callbacks:{afterBody:items=>n&&items.length?"Giltiga säsonger: "+n[items[0].dataIndex]+" av 30":""}}}}}}
function drawProfile(){
 const start=+$("iceClimateStart").value,m="conc",res="week",c=100,min=+$("iceClimateMin").value;
 const keys=[44,45,46,47,48,49,50,51,52,...Array.from({length:22},(_,i)=>i+1)];
 const years=Array.from({length:30},(_,i)=>start+i),matrix=years.map(y=>series(y,keys,res,m,c));
 const cols=keys.map((_,i)=>matrix.map(a=>a[i]).filter(valid)),q=p=>cols.map(a=>a.length>=min?quant(a,p):null);
 const extremes=years.map(y=>{const a=series(y,[1,2,3],"month",m,100);return a.every(valid)?mean(a):null});
 const extreme=extremes.reduce((best,v,i)=>valid(v)&&(best<0||v>extremes[best])?i:best,-1);
 const latest=start+29;
 const sets=[dataset("P10",q(.1),"#c1c5cb"),dataset("P90",q(.9),"#c1c5cb",{fill:"-1",backgroundColor:"rgba(209,213,219,.28)"}),dataset("P25",q(.25),"#9ca3af"),dataset("P75",q(.75),"#9ca3af",{fill:"-1",backgroundColor:"rgba(156,163,175,.28)"}),dataset("Median",q(.5),"#6b7280"),dataset(label(latest)+" (senaste år)",series(latest,keys,res,m,c),"#2563eb")];
 if(extreme>=0)sets.push(dataset(label(years[extreme])+" – högst jan–mar",matrix[extreme],"#2e8b57",{borderDash:[6,4]}));
 // ISO week belongs to the month containing its Thursday; use latest season
 // in the selected window as the calendar reference for month labels only.
 const monthGroups=new Map();
 keys.forEach((week,i)=>{
   const y=week>=44?latest:latest+1;
   const jan4=new Date(Date.UTC(y,0,4));
   const thursday=new Date(jan4.getTime()+((4-(jan4.getUTCDay()||7))+(week-1)*7)*86400000);
   const month=thursday.getUTCMonth();
   if(!monthGroups.has(month))monthGroups.set(month,[]);
   monthGroups.get(month).push(i);
 });
 const monthNames=["Jan","Feb","Mar","Apr","Maj","Jun","Jul","Aug","Sep","Okt","Nov","Dec"];
 const monthTicks=new Map(Array.from(monthGroups,([month,indices])=>[indices[Math.floor((indices.length-1)/2)],monthNames[month]]));
 const cfg=config(keys.map(k=>"v. "+k),sets,"%",cols.map(a=>a.length));
 cfg.options.scales.x={type:"category",position:"bottom",weight:0,ticks:{maxRotation:0,autoSkip:true}};
 cfg.options.scales.xMonths={type:"category",axis:"x",position:"bottom",weight:1,grid:{display:false,drawTicks:false},border:{display:false},ticks:{autoSkip:false,maxRotation:0,callback:value=>monthTicks.get(value)||""}};
 profile?.destroy();profile=new Chart($("iceClimateMain"),cfg);
 $("iceClimateLabel").textContent=label(start)+"–"+label(start+29);
}
function drawTrend(){
 const source=$("iceTrendSource").value,stat=$("iceTrendStat").value,c=+$("iceTrendCoverage").value,mm=$("iceTrendWindow").value.split(",").map(Number);
 const years=Array.from({length:latestTrendSeason-1960+1},(_,i)=>1960+i);
 const values=years.map(y=>{
 if(y===1979||(source==="BASIS"&&y>=1980)||(source==="Copernicus"&&y<1980))return null;
 const a=mm.map(m=>aggregate(rows.filter(r=>r.y===y&&r.month===m),"conc",c,stat));
 if(!a.every(valid))return null;
 return stat==="max"?Math.max(...a):stat==="median"?quant(a,.5):mean(a);
 });
 const sets=[dataset("BASIS",values.map((v,i)=>years[i]<1980?v:null),"#568b79"),dataset("Copernicus",values.map((v,i)=>years[i]>=1980?v:null),"#245987")];
 const trendGroups=[["BASIS",y=>y<1980],["Copernicus",y=>y>=1980]];
 if(source==="combined"&&years.some((y,i)=>y<1980&&valid(values[i]))&&years.some((y,i)=>y>=1980&&valid(values[i])))trendGroups.push(["BASIS + Copernicus",()=>true]);
 const summaries=[];
 for(const [name,condition] of trendGroups){
 const pts=years.map((y,i)=>[y,values[i]]).filter(([y,v])=>condition(y)&&valid(v));
 if(!pts.length)continue;
 if(pts.length<10){summaries.push(name+": För få giltiga issäsonger för linjär trend ("+pts.length+"; minst 10 krävs).");continue;}
 const x=mean(pts.map(p=>p[0])),z=mean(pts.map(p=>p[1])),s=pts.reduce((a,p)=>a+(p[0]-x)*(p[1]-z),0)/pts.reduce((a,p)=>a+(p[0]-x)**2,0);
 const rate=s*10, rounded=Math.round(Math.abs(rate)*100)/100;
 const formatted=(rounded===0?"":rate<0?"−":"+")+rounded.toLocaleString("sv-SE",{minimumFractionDigits:2,maximumFractionDigits:2});
 summaries.push(name+": Från "+label(pts[0][0])+" till "+label(pts.at(-1)[0])+": "+formatted+" procentenheter per 10 år (historisk linjär trend; "+pts.length+" observationer)."+(pts.length<30?" Kort serie – tolka försiktigt.":""));
 if($("iceTrendLine").checked)sets.push(dataset("Linjär trend – "+name,years.map(y=>y>=pts[0][0]&&y<=pts.at(-1)[0]?z+s*(y-x):null),"#ff6384",{borderDash:name==="BASIS + Copernicus"?[]:[6,4],borderWidth:name==="BASIS + Copernicus"?3:2,pointRadius:0}));
 }
 $("iceTrendRates").replaceChildren(...(summaries.length?summaries:["Inga giltiga issäsonger för trendberäkning."]).map(line=>{const p=document.createElement("p");p.textContent=line;return p;}));
 trend?.destroy();trend=new Chart($("iceTrendMain"),config(years.map(label),sets,"%",null));
 $("iceTrendStatus").textContent=values.filter(valid).length+" giltiga issäsonger. Luckan 1979/80 och övrigt bortfall visas utan interpolering.";
}
(async()=>{try{
 const r=await fetch("harmonized-seaice-profile.json");if(!r.ok)throw Error("Koncentrationsunderlag saknas");const d=await r.json();rows=d.rows.filter(r=>r.mode==="all_values");
 if(d.meta.basis_seasons!==19||d.meta.copernicus_seasons<46)throw Error("Oväntad säsongsinventering");
 const observedCopernicus=rows.filter(r=>r.source==="Copernicus"&&Number.isInteger(r.y)&&valid(r.value));
 if(!observedCopernicus.length)throw Error("Copernicusobservationer saknas");
 latestTrendSeason=Math.max(...observedCopernicus.map(r=>r.y));
 const slider=$("iceClimateStart");
 slider.max=String(latestTrendSeason-29);
 slider.value=slider.max;
 $("iceTrendHeading").textContent="Istäcke i Luleå Kommun 1960-"+(latestTrendSeason+1);
 $("iceClimateData").textContent="Areaviktad iskoncentration (%).";
 for(const id of ["iceClimateMin","iceClimateStart"])$(id).addEventListener("input",drawProfile);
 for(const id of ["iceTrendSource","iceTrendStat","iceTrendCoverage","iceTrendWindow","iceTrendLine"])$(id).addEventListener("change",drawTrend);
 drawProfile();drawTrend();
}catch(e){$("iceClimateData").textContent=e.message;$("iceTrendStatus").textContent=e.message}})();
})();
