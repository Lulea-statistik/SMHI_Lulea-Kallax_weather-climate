"use strict";
(()=>{
const $=id=>document.getElementById(id),label=y=>y+"/"+String(+y+1).slice(-2),period=y=>label(y)+"–"+label(+y+29);
let data,chart;
const quant=(a,p)=>{const s=a.slice().sort((x,y)=>x-y),i=(s.length-1)*p;return s[Math.floor(i)]+(s[Math.ceil(i)]-s[Math.floor(i)])*(i%1)};
function render(){
 if(!data)return;
 const mode=$("mode").value,source=$("harmSource").value,res=$("harmResolution").value,min=+$("harmMin").value;
 const keys=res==="week"?[44,45,46,47,48,49,50,51,52,...Array.from({length:22},(_,i)=>i+1)]:[11,12,1,2,3,4,5];
 const rows=data.rows.filter(r=>r.mode===mode);
 function profile(start){
   const matrix=Array.from({length:30},(_,i)=>{const y=start+i;return keys.map(k=>{const a=rows.filter(r=>r.y===y&&r[res]===k);if(!a.length||a.some(r=>r.value==null||(source!=="combined"&&r.source!==source)))return null;return a.reduce((s,r)=>s+r.value,0)/a.length})});
   const cols=keys.map((k,i)=>matrix.map(r=>r[i]).filter(Number.isFinite));
   return {n:cols.map(a=>a.length),q:p=>cols.map(a=>a.length>=min?quant(a,p):null)};
 }
 const a=+$("harmPeriod").value,b=$("harmPeriod2").value,p=profile(a),q=b===""?null:profile(+b);
 const sets=[];function add(s,name,c,fill){sets.push({label:name,data:s,borderColor:c,backgroundColor:fill||c,fill:fill?"-1":false,pointRadius:2,spanGaps:false})}
 add(p.q(.1),"P10 – "+period(a),"#aeb4b9");add(p.q(.9),"P90 – "+period(a),"#aeb4b9","rgba(145,150,155,.17)");add(p.q(.25),"P25","#8e969c");add(p.q(.75),"P75","#8e969c","rgba(110,120,130,.26)");add(p.q(.5),"Median – "+period(a),"#626970");
 if(q){add(q.q(.1),"P10 – "+period(+b),"#c58a72");add(q.q(.9),"P90 – "+period(+b),"#c58a72","rgba(198,100,65,.1)");add(q.q(.5),"Median – "+period(+b),"#b34e42")}
 if(chart)chart.destroy();chart=new Chart($("harmProfile"),{type:"line",data:{labels:keys.map(k=>res==="week"?"v. "+k:({11:"Nov",12:"Dec",1:"Jan",2:"Feb",3:"Mar",4:"Apr",5:"Maj"})[k]),datasets:sets},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},scales:{y:{min:0,max:100,title:{display:true,text:"Areaviktad iskoncentration (%)"}}},plugins:{tooltip:{callbacks:{afterBody:items=>items.length?"Giltiga säsonger: "+p.n[items[0].dataIndex]+(q?" / "+q.n[items[0].dataIndex]:"")+" av 30":""}}}}});
 const count=(start)=>{let x=0,y=0;for(let i=start;i<start+30;i++){if(i<=1978&&source!=="Copernicus")x++;if(i>=1980&&source!=="BASIS")y++}return x+" BASIS + "+y+" Copernicus (före täckningskrav)"};
 $("harmStatus").textContent=period(a)+": "+count(a)+(q?" · "+period(+b)+": "+count(+b):"")+" · BASIS-yta "+data.meta.basis_area_km2.toFixed(2)+" km²; Copernicus "+data.meta.copernicus_area_km2.toFixed(2)+" km²."+(p.n.every(n=>n<min)?" För få säsonger i period 1 – sänk minimiantalet.":"");
}
(async()=>{try{const r=await fetch("harmonized-seaice-profile.json");if(!r.ok)throw Error("Pilotunderlag ännu inte publicerat");data=await r.json();if(data.meta.basis_seasons!==19||data.meta.copernicus_seasons<46)throw Error("Felaktig säsongsinventering");const seasons=data.rows.filter(r=>r.source==="Copernicus"&&Number.isInteger(r.y)&&Number.isFinite(r.value));if(!seasons.length)throw Error("Copernicusobservationer saknas");const latestStart=Math.max(...seasons.map(r=>r.y))-29;for(let y=1960;y<=latestStart;y++){for(const id of ["harmPeriod","harmPeriod2"])$(id).add(new Option(period(y),y))}$("harmPeriod").value="1960";$("harmPeriod2").value=String(latestStart);for(const id of ["harmSource","harmPeriod","harmPeriod2","harmResolution","harmMin","mode"])$(id).addEventListener("change",render);new ResizeObserver(()=>chart?.resize()).observe($("harmProfile").parentElement);render()}catch(e){$("harmStatus").textContent=e.message}})();
addFocus($("harmonizedCard"));
})();