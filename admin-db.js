// Адмін-панель, «База й сервер»: що лежить у базі (раніше це був розділ «База даних» в аналітиці).
// Дані: /api/admin/an/db (SQL-функція an_db) і /api/admin/an/items (товари за цифрою).
(()=>{
let D=null,SORT=["n",-1],ALL=false,RO=null;
const pct=(a,b)=>b?Math.round(100*a/b):0,num=v=>v==null?"—":fmtN(v),ago=t=>{if(!t)return"—";const s=(Date.now()-new Date(t))/1000;return s<60?"щойно":s<3600?Math.round(s/60)+" хв тому":s<86400?Math.round(s/3600)+" год тому":Math.round(s/86400)+" дн тому"},
 day=d=>d.slice(8,10)+"."+d.slice(5,7),q=s=>esc(JSON.stringify(s));
const link=(store,f,t,inner,cls="")=>`<button class="dbl ${cls}" onclick="dbItems(${q(store)},'${f}',${q(t)})">${inner}</button>`;
const COLS=[["store","Магазин",x=>`<span class="dbs">${shopLogo(x.store)}<b>${esc(x.store)}</b></span>`],["n","Товарів",x=>link(x.store,"","усі товари",num(x.n))],
 ["avg_disc","Сер. знижка",x=>x.avg_disc==null?"—":x.avg_disc+"%"],["max_disc","Макс.",x=>x.max_disc==null?"—":x.max_disc+"%"],
 ["no_img","Без фото",x=>{const p=pct(x.no_img,x.n);return link(x.store,"noimg","без фото",`${num(x.no_img)} · ${p}%`,p>20?"bad":p>5?"mid":"ok")}],
 ["no_old","Без старої ціни",x=>link(x.store,"noold","без старої ціни",num(x.no_old))],["no_cat","Без категорії",x=>link(x.store,"nocat","без категорії",num(x.no_cat))],
 ["promos","Акцій",x=>num(x.promos)],["cats","Категорій",x=>num(x.cats)],["avg_price","Ціни",x=>`<span>${num(x.min_price)}–${num(x.max_price)} ₴<br><small class="mut">сер. ${num(x.avg_price)}</small></span>`],
 ["newest","Оновлено",x=>{const h=(Date.now()-new Date(x.newest))/36e5;return `<span class="dbl ${h>48?"bad":h>24?"mid":"ok"}">${ago(x.newest)}</span>`}]];
const kpi=(ic,l,v,h="",js="")=>`<${js?"button":"div"} class="card kpi" ${js?`onclick="${js}"`:""}><span class="ki">${ic}</span><div class="l">${l}</div><div class="v">${v}</div>${h?`<div class="h">${h}</div>`:""}</${js?"button":"div"}>`;
const bars=(L,c)=>{if(!L.length)return'<div class="empty"><p>Немає даних</p></div>';const m=Math.max(1,...L.map(x=>x[1])),k=Math.ceil(L.length/12);
 return `<div class="dbb" style="--c:${c}">${L.map(([t,v],i)=>`<div title="${esc(t)}: ${fmtN(v)}"><em>${L.length<=12&&v?fmtN(v):""}</em><i style="height:${v?Math.max(2,Math.round(100*v/m)):0}%"></i><span>${i%k?"":esc(t)}</span></div>`).join("")}</div>`};
const prod=x=>x.key?`<a href="/#p=${encodeURIComponent(x.key)}" target="_blank" rel="noopener" title="Відкрити товар на сайті">${esc(x.name)}</a>`:esc(x.name);
const list=(heads,rows,cut)=>rows.length?`<table class="atable${cut&&rows.length>8?" dbcut":""}"><thead><tr>${heads.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>${cut&&rows.length>8?`<button class="gray" style="width:100%;margin-top:10px" onclick="this.previousElementSibling.classList.remove('dbcut');this.remove()">Показати всі ${rows.length}</button>`:""}`:'<div class="empty"><p>Немає даних</p></div>';
function stores(){const[k,d]=SORT,L=[...(D.stores||[])].sort((a,b)=>{const x=a[k],y=b[k];return (x==null)-(y==null)||(typeof x==="string"?x.localeCompare(y,"uk"):x-y)*d}),cut=!ALL&&L.length>8;
 $("dbT").innerHTML=`<div class="dbscroll"><table class="atable"><thead><tr>${COLS.map(([c,t])=>`<th aria-sort="${c===k?(d>0?"ascending":"descending"):"none"}"><button onclick="dbSort('${c}')">${t}${c===k?(d>0?" ↑":" ↓"):""}</button></th>`).join("")}</tr></thead><tbody>${(cut?L.slice(0,8):L).map(x=>`<tr>${COLS.map(([,t,f])=>`<td data-l="${t}">${f(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${cut?`<button class="gray" style="width:100%;margin-top:10px" onclick="dbAll()">Показати всі ${L.length}</button>`:""}`;$("dbSel").value=k}
window.dbSort=k=>{SORT=[k,SORT[0]===k?-SORT[1]:k==="store"?1:-1];stores()};
window.dbAll=()=>{ALL=true;stores()};
// частка магазинів: площа плитки = кількість товарів
function tiles(){const el=$("dbTree");if(!el)return;const W=el.clientWidth,H=el.clientHeight,L=(D.stores||[]).filter(x=>x.n>0).sort((a,b)=>b.n-a.n),tot=L.reduce((a,x)=>a+x.n,0),out=[];if(!W||!tot)return;
 let X=0,Y=0,w=W,h=H,rest=L.map(x=>({x,a:x.n/tot*W*H}));const sum=R=>R.reduce((a,b)=>a+b.a,0),worst=(R,s)=>{const S=sum(R);return Math.max(...R.map(r=>Math.max(s*s*r.a/(S*S),S*S/(s*s*r.a))))};
 while(rest.length){const s=Math.min(w,h);let R=[rest[0]],i=1;while(i<rest.length&&worst([...R,rest[i]],s)<=worst(R,s))R.push(rest[i++]);const d=sum(R)/s;let o=0;
  R.forEach(r=>{const l=r.a/d;out.push(w>=h?[r.x,X,Y+o,d,l]:[r.x,X+o,Y,l,d]);o+=l});if(w>=h){X+=d;w-=d}else{Y+=d;h-=d}rest=rest.slice(i)}
 const m=L[0].n;el.innerHTML=out.map(([x,l,t,a,b])=>{const p=x.n/m;return `<button onclick="dbItems(${q(x.store)},'','усі товари')" title="${esc(x.store)}: ${fmtN(x.n)}" style="left:${l}px;top:${t}px;width:${Math.max(0,a-3)}px;height:${Math.max(0,b-3)}px;background:${p>.7?"#84b9f3":p>.4?"#9dc8f7":p>.15?"#b6d5f8":"#d9e9fc"}">${a>50&&b>50?shopLogo(x.store):""}${a>84&&b>84?`<span>${esc(x.store)}</span>`:""}${a>50&&b>(a>84?108:76)?`<b>${fmtN(x.n)}</b>`:""}</button>`}).join("")}
function draw(){const L=D.stores||[],s=k=>L.reduce((a,x)=>a+(x[k]||0),0),m=(D.meta||{}).db||{},w=(D.meta||{}).worker;
 $("dbStat").innerHTML=`<div class="grid dbk">${kpi("🗂","Товарів у базі",num(D.total))}${kpi("🏪","Магазинів",L.length)}${kpi("🖼","Без фото",num(s("no_img")),pct(s("no_img"),D.total)+"% бази","dbItems('','noimg','Без фото')")}${kpi("👯","Дублікатів назв",num(D.dupes),"однакова назва в одному магазині")}${kpi("🔥","Знижка 50%+",num(s("big_disc")),"","dbItems('','big','Знижка 50%+')")}${kpi("🕒","Оновлено останнім",ago(L.reduce((a,x)=>x.newest>a?x.newest:a,"")))}</div>
 <div class="grid g2">${card("🏪 Стан по магазинах",'<div id="dbT"></div>',{full:true,r:`<label class="dbsel">Сортувати <select id="dbSel" onchange="dbSort(this.value)">${COLS.map(([c,t])=>`<option value="${c}">${t}</option>`).join("")}</select></label>`})}
 ${card("📉 Розподіл знижок",bars((D.disc_hist||[]).map(x=>[x.b+"%",x.n]),"#257de0"))}${card("📅 Оновлення товарів по днях",bars((D.updated_by_day||[]).map(x=>[day(x.d),x.n]),"#16a34a"))}
 ${card("🔥 Найбільші знижки зараз",list(["Товар","Магазин","Ціна","Знижка"],(D.top_disc||[]).map(x=>[prod({...x,key:x.key||x.url}),esc(x.store),num(x.new_price)+"\u00a0₴",`−${x.discount}%`]),true))}
 ${card("⭐ Найпопулярніші в базі",list(["Товар","Магазин","Ціна","Попул."],(D.top_pop||[]).map(x=>[prod(x),esc(x.store),num(x.new_price)+"\u00a0₴",num(x.pop)]),true))}
 ${card("🧩 Частка магазинів у базі",'<div class="dbtree" id="dbTree"></div>')}
 ${card("⚙️ Службове",list(["Що","Значення"],[["Остання вигрузка",m.updated||m.merged||m.t?fmtDate(m.updated||m.merged||m.t):"—"],["Джерело",esc(m.src||m.source||"—")],["Програма на Mac",esc(w?JSON.stringify(w).slice(0,160):"—")]]))}</div>`;
 stores();labelTables();tiles();if(RO)RO.disconnect();RO=new ResizeObserver(tiles);RO.observe($("dbTree"))}
async function load(){const b=$("dbStat");if(!b)return;b.setAttribute("aria-busy","true");
 try{const d=await getJ("/api/admin/an/db");if(!$("dbStat"))return;D=d;draw()}catch(e){if($("dbStat"))$("dbStat").innerHTML=`<div class="err">Статистика бази не завантажилась: ${esc(e.message)}</div><button class="gray" onclick="dbLoad()">Спробувати ще раз</button>`}
 if($("dbStat"))$("dbStat").removeAttribute("aria-busy")}
window.dbLoad=load;
window.dbItems=async(store,f,t)=>{const m=$("modal"),box=b=>{m.innerHTML=`<div class="mbox dbbox" role="dialog" aria-modal="true" aria-label="${esc(t)}"><div class="ch"><h3>${esc(store?store+": "+t:t)}</h3><span class="sp"></span><button class="gray sm" onclick="closeModal()" aria-label="Закрити">✕</button></div>${b}</div>`};
 box('<div class="wait">Завантажую…</div>');m.classList.remove("hidden");const my=m.firstChild;
 let L;try{L=(await getJ(`/api/admin/an/items?store=${encodeURIComponent(store)}&f=${f}`)).items||[]}catch(e){if(m.firstChild===my)box(`<div class="err">${esc(e.message)}</div>`);return}
 if(m.firstChild!==my||m.classList.contains("hidden"))return;
 box(list(["Товар",...(store?[]:["Магазин"]),"Ціна","Знижка","Оновлено"],L.map(x=>[prod(x),...(store?[]:[esc(x.store)]),num(x.new_price)+"\u00a0₴",x.discount?`−${x.discount}%`:"—",ago(x.updated_at)]))+(L.length>=300?'<p class="mut">Показано перші 300, від найбільшої знижки.</p>':""));
 m.querySelectorAll(".atable").forEach(tb=>{const h=[...tb.querySelectorAll("th")].map(x=>x.textContent);tb.querySelectorAll("tbody tr").forEach(r=>[...r.children].forEach((c,i)=>c.dataset.l=h[i]))})};
const was=AFTER.db;
AFTER.db=a=>{if(was)was(a);const b=document.createElement("div");b.id="dbStat";b.innerHTML='<div class="wait">Завантажую статистику бази…</div>';ALL=false;
 const u=$("updBox");if(u)u.after(b);else $("admin").prepend(b);if(D)draw();load()};
})();
