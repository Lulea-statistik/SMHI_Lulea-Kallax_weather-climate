"use strict";
(()=>{
const $=id=>document.getElementById(id),label=y=>y+"/"+String(y+1).slice(-2);
let rows=[],profile,trend;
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
 const latest=start+29,selection=$("iceClimateCompare").value,compare=selection==="latest"?latest:Number(selection);
 const sets=[dataset("P10",q(.1),"#c1c5cb"),dataset("P90",q(.9),"#c1c5cb",{fill:"-1",backgroundColor:"rgba(209,213,219,.28)"}),dataset("P25",q(.25),"#9ca3af"),dataset("P75",q(.75),"#9ca3af",{fill:"-1",backgroundColor:"rgba(156,163,175,.28)"}),dataset("Median",q(.5),"#6b7280"),dataset(label(compare)+(compare===latest?" (senaste år)":""),series(compare,keys,res,m,c),"#2563eb")];
 if(extreme>=0)sets.push(dataset(label(years[extreme])+" – högst jan–mar",matrix[extreme],"#2e8b57",{borderDash:[6,4]}));
 profile?.destroy();profile=new Chart($("iceClimateMain"),config(keys.map(k=>"v. "+k),sets,"%",cols.map(a=>a.length)));
 $("iceClimateLabel").textContent=label(start)+"–"+label(start+29);
}
function drawTrend(){
 const source=$("iceTrendSource").value,stat=$("iceTrendStat").value,c=+$("iceTrendCoverage").value,mm=$("iceTrendWindow").value.split(",").map(Number);
 const years=Array.from({length:66},(_,i)=>1960+i);
 const values=years.map(y=>{
 if(y===1979||(source==="BASIS"&&y>=1980)||(source==="Copernicus"&&y<1980))return null;
 const a=mm.map(m=>aggregate(rows.filter(r=>r.y===y&&r.month===m),"conc",c,stat));
 if(!a.every(valid))return null;
 return stat==="max"?Math.max(...a):stat==="median"?quant(a,.5):mean(a);
 });
 const sets=[dataset("BASIS",values.map((v,i)=>years[i]<1980?v:null),"#568b79"),dataset("Copernicus",values.map((v,i)=>years[i]>=1980?v:null),"#245987")];
 const trendGroups=[["BASIS",y=>y<1980],["Copernicus",y=>y>=1980]];
 if(source==="combined"&&years.some((y,i)=>y<1980&&valid(values[i]))&&years.some((y,i)=>y>=1980&&valid(values[i])))trendGroups.push(["BASIS + Copernicus",()=>true]);
 if($("iceTrendLine").checked)for(const [name,condition] of trendGroups){
 const pts=years.map((y,i)=>[y,values[i]]).filter(([y,v])=>condition(y)&&valid(v));
 if(pts.length<10)continue;
 const x=mean(pts.map(p=>p[0])),z=mean(pts.map(p=>p[1])),s=pts.reduce((a,p)=>a+(p[0]-x)*(p[1]-z),0)/pts.reduce((a,p)=>a+(p[0]-x)**2,0);
 sets.push(dataset("Linjär trend – "+name,years.map(y=>y>=pts[0][0]&&y<=pts.at(-1)[0]?z+s*(y-x):null),"#ff6384",{borderDash:name==="BASIS + Copernicus"?[]:[6,4],borderWidth:name==="BASIS + Copernicus"?3:2,pointRadius:0}));
 }
 trend?.destroy();trend=new Chart($("iceTrendMain"),config(years.map(label),sets,"%",null));
 $("iceTrendStatus").textContent=values.filter(valid).length+" giltiga issäsonger. Luckan 1979/80 och övrigt bortfall visas utan interpolering.";
}
(async()=>{try{
 const r=await fetch("harmonized-seaice-profile.json");if(!r.ok)throw Error("Koncentrationsunderlag saknas");const d=await r.json();rows=d.rows.filter(r=>r.mode==="all_values");
 if(d.meta.basis_seasons!==19||d.meta.copernicus_seasons!==46)throw Error("Oväntad säsongsinventering");
 for(let y=1980;y<=2025;y++)$("iceClimateCompare").add(new Option(label(y),y));
 $("iceClimateCompare").value="latest";
 $("iceClimateData").textContent="Areaviktad iskoncentration (%).";
 for(const id of ["iceClimateMin","iceClimateCompare"])$(id).addEventListener("input",drawProfile);
 $("iceClimateStart").addEventListener("input",()=>{$("iceClimateCompare").value="latest";drawProfile()});
 for(const id of ["iceTrendSource","iceTrendStat","iceTrendCoverage","iceTrendWindow","iceTrendLine"])$(id).addEventListener("change",drawTrend);
 drawProfile();drawTrend();
}catch(e){$("iceClimateData").textContent=e.message;$("iceTrendStatus").textContent=e.message}})();
})();
