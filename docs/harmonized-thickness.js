"use strict";
(()=>{
const $=id=>document.getElementById(id);
let data,charts=[];
const period=y=>y+"/"+String(+y+1).slice(-2)+"–"+(+y+29)+"/"+String(+y+30).slice(-2);
const quant=(a,p)=>{const s=a.slice().sort((x,y)=>x-y),i=(s.length-1)*p;return s[Math.floor(i)]+(s[Math.ceil(i)]-s[Math.floor(i)])*(i%1)};
function render(){
if(!data)return;
const res=$("htResolution").value,source=$("htSource").value,minimum=+$("htMin").value,coverage=+$("htCoverage").value,month=+$("htMonth").value,classified=$("htClass").value==="classified";
const keys=res==="week"?[44,45,46,47,48,49,50,51,52,...Array.from({length:22},(_,i)=>i+1)]:[11,12,1,2,3,4,5];
const rows=data.rows.filter(r=>r.mode===$("mode").value);
const a=+$("htPeriod").value,b=$("htPeriod2").value;
function value(r,metric){
const t=r.thickness;if(!t||(source!=="combined"&&r.source!==source))return null;
if(metric==="mean"){if(t.ice===0||t.coverage===null||t.coverage+1e-8<coverage)return null;return classified?t.classified:t.mean}
const e=classified?t.classified_equivalent:t.equivalent;
return e===null?null:metric==="volume"?e*t.sea/100:e;
}
function profile(start,metric){
const cols=keys.map(k=>{
const v=[];
for(let y=start;y<start+30;y++){
const rr=rows.filter(r=>r.y===y&&r[res]===k);
if(!rr.length)continue;
const valid=rr.map(r=>value(r,metric)).filter(Number.isFinite);
// Ice-free weeks are valid observed weeks, but do not enter mean thickness.
const observed=rr.filter(r=>Number.isFinite(value(r,metric))||(metric==="mean"&&r.thickness?.ice===0&&(source==="combined"||source===r.source))).length;
if(!valid.length||observed<Math.max(1,Math.ceil(rr.length*(res==="month"?month:100)/100)))continue;
v.push(valid.reduce((s,x)=>s+x,0)/valid.length);
}return v;});
return {n:cols.map(c=>c.length),q:p=>cols.map(c=>c.length>=minimum?quant(c,p):null)};
}
charts.forEach(c=>c.destroy());charts=[];
for(const [metric,unit] of [["mean","cm"],["equivalent","cm"],["volume","miljoner m³"]]){
const p=profile(a,metric),q=b===""?null:profile(+b,metric),sets=[];
const add=(v,label,color,fill)=>sets.push({label,data:v,borderColor:color,backgroundColor:fill||color,fill:fill?"-1":false,pointRadius:2,spanGaps:false});
add(p.q(.1),"P10","#aeb4b9");add(p.q(.9),"P90","#aeb4b9","rgba(145,150,155,.17)");add(p.q(.25),"P25","#8e969c");add(p.q(.75),"P75","#8e969c","rgba(110,120,130,.26)");add(p.q(.5),"Median – "+period(a),"#626970");
if(q){add(q.q(.1),"P10 – "+period(+b),"#c58a72");add(q.q(.9),"P90 – "+period(+b),"#c58a72","rgba(198,100,65,.1)");add(q.q(.5),"Median – "+period(+b),"#b34e42")}
charts.push(new Chart($("ht-"+metric),{type:"line",data:{labels:keys.map(k=>res==="week"?"v. "+k:({11:"Nov",12:"Dec",1:"Jan",2:"Feb",3:"Mar",4:"Apr",5:"Maj"})[k]),datasets:sets},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},scales:{y:{min:0,title:{display:true,text:unit}}},plugins:{tooltip:{callbacks:{afterBody:items=>items.length?"Giltiga säsonger: "+p.n[items[0].dataIndex]+(q?" / "+q.n[items[0].dataIndex]:"")+" av 30":""}}}}}));
$("ht-status-"+metric).textContent="Giltiga säsonger per punkt: "+p.n.join(", ")+(q?" | Period 2: "+q.n.join(", "):"");
}
$("htMonth").disabled=res==="week";
}
(async()=>{try{const r=await fetch("harmonized-thickness-profile.json");if(!r.ok)throw Error("Tjockleksunderlag ännu inte publicerat");data=await r.json();for(let y=1960;y<=1996;y++)for(const id of ["htPeriod","htPeriod2"])$(id).add(new Option(period(y),y));$("htPeriod").value="1960";$("htPeriod2").value="1996";for(const id of ["htPeriod","htPeriod2","htResolution","htSource","htCoverage","htMonth","htClass","htMin","mode"])$(id).addEventListener("change",render);$("htStatus").textContent="Pilot: samma observationsdatum som koncentrationsprofilen. Ingen imputering.";render()}catch(e){$("htStatus").textContent=e.message}})();
for(const metric of ["mean","equivalent","volume"])addFocus($("ht-card-"+metric));
})();
