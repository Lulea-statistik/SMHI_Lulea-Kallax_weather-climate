"use strict";
(async()=>{
const status=document.getElementById("status"),root=document.getElementById("charts"),group=document.getElementById("group"),dialog=document.getElementById("focusDialog"),slot=document.getElementById("focusSlot");
const instances=new Map();let focused=null,placeholder=null,previousButton=null;
const el=(tag,text,cls)=>{const a=document.createElement(tag);if(text!==undefined)a.textContent=text;if(cls)a.className=cls;return a;};
const groups={coverage:["D01","D13","D14"],spatial:["D02","D03"],temporal:["D04","D05","D06","D07","D08","D09"],classes:["D10","D11","D12"]};
const colors=["#346d99","#c75b48","#648d66","#9474ad"];
function close(){if(dialog.open)dialog.close();}
dialog.addEventListener("close",()=>{if(focused&&placeholder){placeholder.replaceWith(focused);instances.get(focused.id)?.resize();focused=null;placeholder=null;previousButton?.focus();previousButton=null;}});
document.getElementById("closeFocus").addEventListener("click",close);
dialog.addEventListener("click",e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close();}});
function filter(){let n=0;for(const a of root.children){a.hidden=group.value!=="all"&&!groups[group.value].includes(a.id);if(!a.hidden){n++;instances.get(a.id)?.resize();}}document.getElementById("count").textContent=n+" diagram";}
group.addEventListener("change",filter);
function reveal(){const id=location.hash.slice(1);const a=document.getElementById(id);if(a&&root.contains(a)){if(a.hidden){group.value="all";filter();}a.scrollIntoView({block:"start"});}}
window.addEventListener("hashchange",reveal);
try{
 const res=await fetch("seaice-method-data.json");if(!res.ok)throw Error("HTTP "+res.status);const data=await res.json();
 if(typeof Chart==="undefined")throw Error("Diagrambiblioteket kunde inte laddas");
 for(const d of data){
  const card=el("article",undefined,"chart-card");card.id=d.id;
  const btn=el("button","Fokusläge","focus");btn.type="button";btn.addEventListener("click",()=>{if(focused)return;previousButton=btn;focused=card;placeholder=el("div");card.replaceWith(placeholder);slot.append(card);dialog.showModal();instances.get(d.id)?.resize();});card.append(btn,el("h2",d.id+" · "+d.title),el("p",d.note,"small"));
  const plot=el("div",undefined,"plot"),canvas=el("canvas");canvas.setAttribute("role","img");canvas.setAttribute("aria-label",d.title+" ("+d.unit+")");plot.append(canvas);card.append(plot);
  const links=el("p",undefined,"small"),a=el("a","Verifierad körning");a.href=d.source;const anchor=el("a","Direktlänk");anchor.href="#"+d.id;links.append(a," · ",anchor);card.append(links);
  const detail=el("details"),sum=el("summary","Visa diagramdata"),scroll=el("div",undefined,"scroll"),table=el("table"),head=el("thead"),tr=el("tr");tr.append(el("th","Kategori"));for(const s of d.series)tr.append(el("th",s.label+" ("+d.unit+")"));head.append(tr);table.append(head);const tbody=el("tbody");d.labels.forEach((v,i)=>{const r=el("tr");r.append(el("th",v));for(const s of d.series)r.append(el("td",Number(s.values[i]).toLocaleString("sv-SE",{maximumFractionDigits:3})));tbody.append(r);});table.append(tbody);scroll.append(table);detail.append(sum,scroll);card.append(detail);root.append(card);
  const ch=new Chart(canvas,{type:"bar",data:{labels:d.labels,datasets:d.series.map((s,i)=>({label:s.label,data:s.values,backgroundColor:colors[i%colors.length]}))},options:{responsive:true,maintainAspectRatio:false,locale:"sv-SE",interaction:{mode:"index",intersect:false},scales:{y:{beginAtZero:true,title:{display:true,text:d.unit}}},plugins:{legend:{display:d.series.length>1},tooltip:{callbacks:{label:c=>c.dataset.label+": "+Number(c.raw).toLocaleString("sv-SE",{maximumFractionDigits:2})+" "+d.unit}}}}});instances.set(d.id,ch);
 }
 status.textContent="";filter();reveal();
}catch(e){status.textContent="Diagram kunde inte laddas: "+e.message;}
})();