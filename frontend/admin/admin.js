// Адмін-панель: розділи, меню, налаштування сайту. Пошук і таблиця товарів — в app.js, аналітика — в analytics.html.

// ── дрібниці ──
function toast(m,bad){const t=$("toast");t.textContent=m;t.classList.toggle("bad",!!bad);t.classList.add("show");clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove("show"),bad?6000:2600)}
// зберегти на сервері: повертає відповідь або null, помилку показує сам
async function post(url,body,ok="Збережено, на сайті зміниться за хвилину"){
 try{const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(d.error||"помилка "+r.status);if(ok)toast("✅ "+ok);return d}
 catch(e){toast("⚠️ Не збережено: "+e.message,true);return null}}
const getJ=async url=>{const r=await fetch(url,{cache:"no-store"}),d=await r.json();if(!r.ok||d.error)throw new Error(d.error||"помилка "+r.status);return d};
const LOGO={"АТБ":"atb.png","Сільпо":"silpo.png","Сімі":"simi.png","Аврора":"avrora.png","Копійочка":"kopiyochka.png","Ева":"eva.png","Брокард":"brocard.png","Мейкап":"makeup.png","JYSK":"jysk.png","Sinsay":"sinsay.png","Ашан":"auchan.png","Аптека 3і":"apteka3i.png","Подорожник":"podorozhnyk.png",
 "Епіцентр":"https://epicentrk.ua/favicon.ico","Rozetka":"https://rozetka.com.ua/favicon.ico","Varus":"https://varus.ua/favicon.ico","Фора":"https://fora.ua/favicon.ico","АНЦ":"https://anc.net.ua/favicon.ico","Аптека 9-1-1":"https://apteka911.ua/favicon.ico","Бажаємо здоров'я":"https://apteka.net.ua/sites/default/files/favicon_2.ico","Близенько":"https://blyzenko.ua/wp-content/uploads/2024/09/fav_icon_b.svg","Рукавичка":"https://market.rukavychka.ua/image/catalog/logo/favicon.png"};
const shopLogo=n=>`<span class="lg" style="--c:${storeColor(n)}"><b>${esc(n[0]||"?")}</b>${LOGO[n]?`<img src="${/^http/.test(LOGO[n])?LOGO[n]:"/icons/stores/"+LOGO[n]}" alt="" loading="lazy" onload="this.previousElementSibling.remove()" onerror="this.remove()">`:""}</span>`;
const sw=(on,js,label,id="")=>`<label class="sw"><input type="checkbox" role="switch" ${id?`id="${id}"`:""} ${on?"checked":""} onchange="${js}" aria-label="${esc(label)}"><ios-sw></ios-sw></label>`;
// кільце з часткою: p — 0..1
const ring=(p,inner,c="#2563eb",s=92)=>{const L=2*Math.PI*42;return `<span class="ring" style="width:${s/16}rem;height:${s/16}rem"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="none" stroke="#e9ebef" stroke-width="9"/>${p>0?`<circle cx="50" cy="50" r="42" fill="none" stroke="${c}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${Math.min(1,p)*L} ${L}" transform="rotate(-90 50 50)"/>`:""}</svg><span>${inner}</span></span>`};
const spark=v=>{const m=Math.max(1,...v),n=v.length;return `<svg class="spark" viewBox="0 0 ${n*10} 34" preserveAspectRatio="none" aria-hidden="true">${v.map((x,i)=>`<rect x="${i*10+1.5}" width="7" rx="2" y="${33-Math.max(x?3:1,x/m*31)}" height="${Math.max(x?3:1,x/m*31)}" fill="${x?"#2563eb":"#dfe3e9"}"/>`).join("")}</svg>`};
const card=(h,body,{r="",full=false,cls=""}={})=>`<div class="card ${cls}" ${full?"data-full":""}>${h?`<h3>${h}${r?`<span class="r">${r}</span>`:""}</h3>`:""}${body}</div>`;
const note=t=>`<div class="note">${t}</div>`;
// на телефоні таблиця складається з карток: підписи колонок беремо із заголовка
function labelTables(){$("admin").querySelectorAll(".atable").forEach(t=>{const h=[...t.querySelectorAll("thead th")].map(x=>x.textContent);t.querySelectorAll("tbody tr").forEach(tr=>[...tr.children].forEach((td,i)=>{if(!td.colSpan||td.colSpan<2)td.dataset.l=h[i]||""}))})}

// ── розділи ──
const NAV=[["Головне",[["main","🏠","Огляд"],["upd","🔄","Оновлення"],["hist","🕘","Історія"]]],
 ["Сайт",[["head","🔝","Шапка сайту"],["dock","🧭","Нижній док"],["feed","🔀","Стрічка товарів"],["ai","🤖","ШІ-помічник"],["cmp","⚖️","Порівняння"],["snd","🔊","Звуки"],["look","🎨","Вигляд"],["app","📲","Застосунок"]]],
 ["Товари",[["parser","🔎","Пошук на сайтах"],["goods","🛍","Товари в базі"],["shops","🏪","Магазини"]]],
 ["Люди",[["cast","📣","Розсилка"],["/admin/studio","🎬","Редактор реклами"],["/admin/analytics","📊","Аналітика"],["/admin/heatmap","🔥","Теплова карта"],["fb","📇","Контакти"],["tg","✈️","Telegram-бот"]]],
 ["Система",[["db","🗄","База й сервер"],["log","📜","Журнал"],["clear","🧹","Очищення"]]]];
const PAGE={},NAME={};NAV.forEach(([,L])=>L.forEach(([k,i,n])=>NAME[k]=[i,n]));
const BOT=["main","upd","dock","/admin/analytics"];
let CUR="",FBN=0;                                      // FBN — скільки вхідних від гостей ще не прочитано (cast.js)
function navMark(k){CUR=k;const[i,n]=NAME[k]||["",""];$("title").textContent=n;document.title=n+" · Адмін-панель";
 if(location.hash.slice(1)!==k)history.pushState(null,"","#"+k);
 $("nav").innerHTML=NAV.map(([t,L])=>`<div class="sep">${t}</div>`+L.map(([p,i,n])=>`<button class="${p===k?"on":""}" onclick="go('${p}')"><span>${i}</span>${n}${p==="cast"?`<em class="nb" ${FBN?"":"hidden"}>${FBN}</em>`:""}</button>`).join("")).join("");
 const more=!BOT.includes(k);
 $("bot").innerHTML=BOT.map(p=>`<button class="${p===k?"on":""}" onclick="go('${p}')"><span>${NAME[p][0]}</span>${p==="dock"?"Док":NAME[p][1]}</button>`).join("")+
  `<button class="${more?"on":""}" onclick="menu(true)" aria-haspopup="true"><span>${more?i:"☰"}</span>${more?esc(n.split(/[ -]/)[0]):"Ще"}</button>`}
function menu(on){if(on&&!$("side").classList.contains("open"))history.pushState({menu:1},"");else if(!on&&history.state&&history.state.menu)return history.back();
 $("side").classList.toggle("open",on);$("shade").classList.toggle("on",on)}
function go(k,push=true){
 if(k[0]==="/"){location.href=k;return}
 if(DOCKDIRTY&&k!==CUR&&!confirm("Зміни не збережено. Вийти без збереження?"))return;
 DOCKDIRTY=false;$("side").classList.remove("open");$("shade").classList.remove("on");
 if(history.state&&history.state.menu)history.replaceState(null,"","#"+(push?k:location.hash.slice(1)));
 clearTimeout(admTimer);clearInterval(lgT);if(sndA){sndA.pause();sndA=null}
 if(k==="goods"){leaveJob();openDb();return}
 if(k==="parser"){goHome();scrollTo(0,0);return}
 if(!PAGE[k])k="main";
 leaveJob();showSec("admin");navMark(k);scrollTo(0,0);loadAdmin(true)}
addEventListener("popstate",()=>{const s=$("side");if(s.classList.contains("open")&&!(history.state&&history.state.menu)){s.classList.remove("open");$("shade").classList.remove("on");if((location.hash.slice(1)||"main")===CUR)return}
 const k=location.hash.slice(1)||"main";if(k!==CUR)go(k,false)});
addEventListener("beforeunload",e=>{if(DOCKDIRTY)e.preventDefault()});

let ADM=null,admTimer=0,lgT=0;
// force=false — тихе оновлення цифр під час оновлення бази: сторінки з полями вводу не перемальовуємо
async function loadAdmin(force=true){
 clearTimeout(admTimer);const k=CUR;if(!PAGE[k])return;
 if(force&&!ADM)$("admin").innerHTML='<div class="wait">Завантажую…</div>';
 let a;try{a=await getJ("/api/admin")}catch(e){if(CUR===k)$("admin").innerHTML=`<div class="err">Не вдалося відкрити: ${esc(e.message)}</div><button onclick="loadAdmin()">Спробувати ще раз</button>`;return}
 ADM=a;if(CUR!==k)return;
 if(force||k==="main"){$("admin").innerHTML=PAGE[k](a);labelTables();if(AFTER[k])AFTER[k](a)}
 if(a.running)admTimer=setTimeout(()=>loadAdmin(false),5000)}
const AFTER={};
const jobCard=a=>a.running?`<button class="card run" data-full onclick="runListing({type:'update'},'Оновлення товарів')"><span class="spin"></span><span><b>Йде оновлення бази</b><br><small>${DB.update_products?fmtN(DB.update_products)+" товарів зібрано · ":""}натисни, щоб дивитися хід</small></span></button>`:"";

// ── огляд ──
PAGE.main=a=>{const db=a.db||{},st=Object.entries(db.stores||{}).sort((x,y)=>y[1]-x[1]),mx=st.length?st[0][1]:1;
 const lamp=(on,ico,n,sub,k)=>`<button class="lamp ${on==null?"":on?"on":"off"}" ${on==null?`id="lm_${k}"`:""} onclick="go('${k}')"><span class="li">${ico}</span><b>${n}</b><small>${sub}</small></button>`;
 const act=(ico,n,js,c)=>`<button class="act" style="--c:${c}" onclick="${js}"><span>${ico}</span>${n}</button>`;
 return `<div class="grid g4" id="kpi">${jobCard(a)}${["👥","🛒","🔎"].map(i=>`<div class="card kpi"><span class="ki">${i}</span><div class="l">&nbsp;</div><div class="v">…</div></div>`).join("")}
  <button class="card kpi" onclick="go('goods')"><span class="ki">🗂</span><div class="l">Товарів у базі</div><div class="v">${fmtN(db.count)}</div><div class="h">оновлено ${fmtDate(db.updated)}</div></button></div>
 <div class="grid g2">${card("⚡ Швидкі дії",`<div class="acts">${act("🔄","Оновити товари","openUpdateDialog()","#2563eb")}${act("🧭","Нижній док","go('dock')","#7c3aed")}${act("🔥","Теплова карта","go('/admin/heatmap')","#ea580c")}${act("📊","Аналітика","go('/admin/analytics')","#0891b2")}${act("🛍","Відкрити сайт","window.open('/')","#16a34a")}${act("📜","Журнал","go('log')","#475569")}</div>`)}
 ${card("💡 Що працює на сайті",`<div class="lamps">${lamp(a.ai_tab,"🤖","ШІ",a.ai_tab?"у доку":"сховано","ai")}${lamp(a.cmp_tab,"⚖️","Порівняння",a.cmp_tab?"у доку":"сховано","cmp")}${lamp((a.intro||{}).on,"🎬","Заставка",(a.intro||{}).on?"увімкнена":"вимкнена","look")}${lamp((a.supa||{}).key,"🗄","База",(a.supa||{}).key?"на зв'язку":"немає ключа","db")}${lamp(null,"✈️","Telegram","…","tg")}${a.public?lamp(null,"🖥","Mac","…","upd"):""}</div>`)}
 ${st.length?card("🏪 Магазини в базі",`<div class="shops">${st.map(([n,v])=>`<button class="shop" onclick="openStoreRows('${esc(n).replace(/&#39;/g,"\\'")}')" title="Показати товари">${ring(Math.sqrt(v/mx),shopLogo(n),storeColor(n),84)}<b>${fmtN(v)}</b><small>${esc(n)}</small></button>`).join("")}</div>`,{full:true,r:"натисни, щоб побачити товари"}):""}</div>`};
AFTER.main=async a=>{
 getJ("/api/admin/an/report?days=1").then(d=>{const k=d.kpi||{},p=d.kpi_prev||{},b=$("kpi");if(!b||CUR!=="main")return;
  const h=Array.from({length:24},(_,i)=>(d.heat||[]).filter(x=>x.h===i).reduce((s,x)=>s+x.n,0));
  const df=(x,y)=>x==null||y==null||x===y?'<span class="flat">як учора</span>':x>y?`<span class="up">▲ ${fmtN(x-y)}</span>`:`<span class="down">▼ ${fmtN(y-x)}</span>`;
  const kp=[["👥","Гостей за добу",k.visitors,p.visitors,"overview",spark(h)],["🛒","Додали в кошик",k.cart_adds,p.cart_adds,"overview",""],["🔎","Пошуків",k.searches,p.searches,"search",""]];
  b.querySelectorAll("div.kpi").forEach((e,i)=>{const[ic,l,v,o,to,sp]=kp[i];e.outerHTML=`<a class="card kpi ${sp?"sp":""}" href="/admin/analytics#${to}"><span class="ki">${ic}</span><div class="l">${l}</div><div class="v">${fmtN(v)}</div><div class="d">${df(v,o)}</div>${sp}</a>`})
 }).catch(()=>{const b=$("kpi");if(b)b.querySelectorAll("div.kpi").forEach((e,i)=>{e.querySelector(".v").textContent="—";e.querySelector(".l").textContent=["Гостей за добу","Додали в кошик","Пошуків"][i]})});
 const set=(id,on,t)=>{const e=$("lm_"+id);if(e){e.classList.add(on?"on":"off");e.querySelector("small").textContent=t}};
 fetch("/api/admin/tg",{cache:"no-store"}).then(r=>r.json()).then(d=>set("tg",d.hook_ok&&!d.hook_err,d.hook_ok?`${fmtN(d.users||0)} ${plural(d.users||0,"людина","людини","людей")}`:"не підключений")).catch(()=>set("tg",false,"немає відповіді"));
 if(a.public)getJ("/api/worker").then(w=>set("upd",w.online,w.online?"онлайн":w.age!=null?fmtAgo(w.age):"офлайн")).catch(()=>set("upd",false,"немає відповіді"))};
function openStoreRows(n){fromDbOr(r=>r.store===n,{type:"stores",stores:STORES.filter(s=>s.name===n).map(s=>s.key)},`Усі товари: ${n}`)}

// ── оновлення бази ──
PAGE.upd=a=>{const last=(a.runs||[])[0],mx=last?Math.max(...last.stores.map(s=>s.products),1):1;
 return `<div class="grid g2">${jobCard(a)}
 ${card("🔄 Оновити зараз",`<p class="mut">Програма збере свіжі товари й ціни та замінить їх у базі. Магазини й ліміти вибереш у наступному вікні.</p><button class="bigb" onclick="openUpdateDialog()">🔄 Оновити товари</button>`)}
 ${a.public?card("🖥 Програма на Mac",'<div id="wk" class="wait sm">Перевіряю…</div>'):card("🕛 Наступне автооновлення",`<div class="hero"><b>${a.next_auto?fmtDate(a.next_auto):"—"}</b><small>щодня о 00:05</small></div>`)}
 ${last?card("📦 Останнє оновлення",`<div class="shops">${[...last.stores].sort((x,y)=>y.products-x.products).map(s=>`<div class="shop" title="${esc(s.name)}: ${fmtDur(s.duration_s)}, ${fmtSpeed(s.per_sec)} тов/с">${ring(s.products/mx,shopLogo(s.name),s.errors?"#E30713":storeColor(s.name),84)}<b>${fmtN(s.products)}</b><small>${esc(s.name)}</small><small class="${s.errors?"bad":""}">${s.errors?`⚠️ помилок ${s.errors}`:"⏱ "+fmtDur(s.duration_s)}</small></div>`).join("")}</div>`,{full:true,r:`${fmtDate(last.finished)} · ${fmtN(last.products)} тов. · ${fmtDur(last.duration_s)}`}):""}
 ${a.public?card("🕒 Оновлення за розкладом",'<p class="mut">База може оновлюватися сама на сервері: вибери дату, час і скільки товарів брати. Окремо від цього програма на Mac, якщо вона запущена, оновлює базу щодня о 00:05.</p><button class="gray" onclick="go(&quot;db&quot;)">📅 Налаштувати розклад</button>',{full:true}):card("🌙 Щоденне оновлення о 00:05",`<div id="aBox">${limitsForm(a.auto_settings||{},"a")}</div><label class="chkline ucmp"><input type="checkbox" id="aCmp" ${a.auto_cmp!==false?"checked":""}><span>⚖️ Ще дознайти товари для порівняння<br><small class="mut">одразу після оновлення; не закривай програму, доки не скінчиться</small></span></label><div class="mbtns"><button onclick="saveAutoSettings()">💾 Зберегти</button></div>`,{full:true,r:a.auto_saved?"":"зараз: усі магазини, без лімітів"})}</div>`};
AFTER.upd=a=>{if(a.public)getJ("/api/worker").then(w=>{if($("wk"))$("wk").outerHTML=`<div class="hero"><span class="big">${w.online?"🟢":"⚪️"}</span><b>${w.online?"Онлайн":"Офлайн"}</b><small>${w.online?(w.busy?"зараз оновлює базу":"чекає на задачу"):w.age!=null?"була на зв'язку "+fmtAgo(w.age):"ще не підключалась"}</small></div>${w.online?"":'<p class="mut">Ева, Аврора й JYSK оновлюються лише через неї. Щоб увімкнути, запусти naradari.command на Mac.</p>'}`}).catch(()=>{if($("wk"))$("wk").textContent="Не вдалося перевірити"})};
async function saveAutoSettings(){const st=readLimits("a");if(!st.stores.length){toast("Обери хоча б один магазин",true);return}
 st.cmp=$("aCmp").checked;await post("/api/admin/settings",st,"Збережено, так оновлюватиметься кожної ночі")}

// ── історія ──
const KIND={search:"🔎 Пошук",url:"🔗 Посилання",catalog:"📁 Категорія"};
const chipsOf=L=>`<div class="mini">${L.map(s=>`<span style="--c:${storeColor(s.name)}">${esc(s.name)}${s.products!=null?" "+fmtN(s.products):""}</span>`).join("")}</div>`;
PAGE.hist=a=>{const runs=a.runs||[],S=a.searches||[];
 return `<div class="grid">${card("🔄 Оновлення бази",runs.length?runs.map(r=>`<details class="hrun"><summary><span class="hi">${r.status==="done"?"✅":r.status==="stopped"?"⏹":"⚠️"}</span><span><b>${fmtN(r.products)} товарів</b><small>${fmtDate(r.started)} · ${r.auto?"саме вночі":r.mode==="append"?"доповнення":"вручну"}</small></span><span class="r">⏱ ${fmtDur(r.duration_s)}</span></summary>
   ${r.error?`<div class="err">${esc(r.error)}</div>`:""}${r.stores.map(s=>`<div class="hs">${shopLogo(s.name)}<b>${esc(s.name)}</b><span>${fmtN(s.products)} тов.${s.limit_hit?" · ліміт":""}</span><span class="mut">${fmtDur(s.duration_s)}</span>${s.errors?`<span class="bad">⚠️ ${s.errors}</span>`:""}</div>`).join("")}</details>`).join("")
   :`<div class="empty">🕘<p>Тут порожньо. ${a.public?'Повна історія оновлень є в <a href="/admin/analytics#jobs">аналітиці</a>.':"Історія з'явиться після першого оновлення."}</p></div>`,{full:true})}
 ${card("🔎 Пошук товарів на сайтах магазинів",S.length?`<table class="atable"><thead><tr><th>Запит</th><th>Коли</th><th>Знайдено</th><th>Нових у базі</th><th>Магазини</th><th></th></tr></thead><tbody>${S.map((x,i)=>`<tr><td><b>${esc(x.kind==="catalog"?x.title:x.query.replace(/^https?:\/\/(www\.)?/,""))}</b><br><small class="mut">${KIND[x.kind]||esc(x.kind)}</small></td><td>${fmtDate(x.t)}</td><td class="num">${fmtN(x.products)}</td><td class="num">${x.added?"+"+fmtN(x.added):"—"}</td><td>${chipsOf(x.per.length?x.per:x.stores.map(n=>({name:n})))}</td>
   <td class="acts2">${x.products?`<button class="gray sm" onclick="openSearchFromDb(${i})">📂 Показати</button>`:""}<button class="gray sm" onclick="repeatSearch(${i})" aria-label="Шукати знову">🔄</button></td></tr>`).join("")}</tbody></table>`:'<div class="empty">🔎<p>Ще нічого не шукали. Усе, що знайдеш у «Пошук на сайтах», додається в базу й записується тут.</p></div>',{full:true})}</div>`};

// ── верхня шапка: у рамці справжній сайт, він показує зміни ще до збереження (headSet у mobile.html) ──
let H=null,HB=null,HSEL="",HL=[],HDR=null;           // H — у редакторі, HB — відповідь сервера, HL — кружечки по порядку
const HRS=[["🔍 Пошук",[["sw","Довжина",55,100,1,"%"],["sh","Висота",70,150,5,"%"]]],["↕️ Кнопка сортування",[["btn","Розмір кнопки",60,160,5,"%"],["ic","Розмір іконки",60,160,5,"%"]]],
 ["↔️ Відступи",[["gap","Між пошуком і кнопкою",0,40,1," px"],["side","Від країв екрана",0,40,1," px"],["top","Зверху",0,60,1," px"],["down","Від пошуку до магазинів",5,70,1," px"]]],["🏪 Кружечки магазинів",[["st","Розмір",60,140,5,"%"],["sgap","Відстань між ними",0,40,1," px"]]]];
const HSPN={radar:["📡","Радар"],tg:["✈️","Telegram"],add:["➕","Запропонувати"],ct:["💬","Контакти"]};
PAGE.head=()=>'<div class="wait">Завантажую шапку…</div>';
AFTER.head=async()=>{try{HB=await getJ("/api/admin/head")}catch(e){$("admin").innerHTML=`<div class="err">${esc(e.message)}</div>`;return}
 if(CUR!=="head")return;H=HB.head;HL=[];HSEL="";DOCKDIRTY=false;
 const rng=L=>L.map(([k,t,a,b,s])=>`<label class="rng"><span>${t}<b id="hv_${k}"></b></span><input type="range" id="h_${k}" min="${a}" max="${b}" step="${s}" oninput="hdSet('${k}',+this.value)"></label>`).join("");
 $("admin").innerHTML=`<div class="dockp headp"><div class="card phc"><div class="phone" id="phone"><iframe id="phf" src="/?preview=1&notrack=1" title="Сайт" tabindex="-1" aria-hidden="true"></iframe></div>
   <p class="mut c">Це справжній сайт на телефоні. Зміни видно одразу, а відвідувачі побачать їх після збереження.</p></div>
  <div class="dcol">${card("🔀 Порядок магазинів",'<p class="mut">Перетягни магазин на нове місце. На телефоні спершу притримай його пальцем. Або торкнись і посунь стрілками.</p><div class="hmv" id="hmv"></div><div class="hts" id="hts"><div class="wait sm">Завантажую магазини…</div></div>')}
   ${card("🏷 Кнопки під магазинами",'<p class="mut">Порядок, видимість і назва кожної кнопки. Порожня назва означає звичайну.</p><div id="hchips"><div class="wait sm">Завантажую…</div></div><button class="gray hadd" onclick="shopsGo()">＋ Нова категорія</button>')}
   ${card("🖼 Іконка сортування",'<div class="hics" id="hics"></div>')}
   ${HRS.map(([t,L])=>card(t,rng(L))).join("")}
   <div class="savebar" id="sbar"><span id="sbt"></span><button class="gray" onclick="hdReset()">Як було спочатку</button><button id="hdsave" onclick="hdSave()">💾 Зберегти на сайт</button></div></div></div>`;
 dkFit();hdDraw();const f=$("phf");f.onload=()=>hdLoad(f,0)};
// магазини беремо із самого сайту; чекаємо, доки він застосує налаштування магазинів
function hdLoad(f,n){if(CUR!=="head"||$("phf")!==f)return;const w=f.contentWindow;if(!w||!w.headSet){$("hts").textContent="Сайт у рамці не відкрився. Онови сторінку.";return}
 if(!n){const s=w.document.createElement("style");s.textContent="@media(max-height:400px){.tabs,.dglass{visibility:hidden!important}}html{scrollbar-width:none}::-webkit-scrollbar{display:none}";w.document.head.appendChild(s)}
 w.headSet(H,true);if(!w.document.querySelector("#stories .st")&&n<60){setTimeout(()=>hdLoad(f,n+1),250);return}
 HL=w.headStores();hdTiles();hdChips()}
const hdW=()=>{const f=$("phf");return f&&f.contentWindow&&f.contentWindow.headSet?f.contentWindow:null};
function hdDraw(){for(const [,L] of HRS)for(const [k,,,,,u] of L){$("h_"+k).value=H[k];$("hv_"+k).textContent=H[k]+u}
 $("hics").innerHTML=Object.entries(HB.icons).map(([k,p])=>`<button class="${H.icon===k?"on":""}" aria-pressed="${H.icon===k}" aria-label="Іконка ${k}" onclick="hdSet('icon','${k}')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${p}</svg></button>`).join("");
 $("sbar").classList.toggle("dirty",DOCKDIRTY);$("sbt").textContent=DOCKDIRTY?"Є незбережені зміни":"На сайті зараз саме так";$("hdsave").disabled=!DOCKDIRTY;
 const w=hdW();if(w)w.headSet(H,true)}
function hdSet(k,v){H[k]=v;DOCKDIRTY=true;hdDraw()}
// рядок кнопок під магазинами: список дає сайт (chipList), тут порядок, вимикачі й назви
function hdChips(){const w=hdW(),box=$("hchips");if(!w||!box)return;const L=w.chipList();
 box.innerHTML=L.map((c,i)=>`<div class="dr ${c.on?"":"off"}"><input class="grow" value="${esc(c.name)}" placeholder="${esc(c.n)}" maxlength="30" aria-label="Назва кнопки: ${esc(c.n)}" oninput="hdChipName('${c.k}',this.value)">
  <span class="mv"><button class="gray" ${i?"":"disabled"} onclick="hdChipMove(${i},-1)" aria-label="${esc(c.n)}: лівіше">←</button><button class="gray" ${i<L.length-1?"":"disabled"} onclick="hdChipMove(${i},1)" aria-label="${esc(c.n)}: правіше">→</button></span>
  ${c.k==="g:"?'<span class="lock" title="Повертає до всіх магазинів, тому завжди видно">🔒</span>':sw(c.on,`hdChipOn('${c.k}',this.checked)`,c.n)}</div>`).join("")}
function hdChipName(k,v){H.names={...H.names};v.trim()?H.names[k]=v.trim():delete H.names[k];DOCKDIRTY=true;hdDraw()}
function hdChipOn(k,on){H.chipsOff=on?H.chipsOff.filter(x=>x!==k):[...H.chipsOff,k];DOCKDIRTY=true;hdDraw();hdChips()}
function hdChipMove(i,d){const w=hdW();if(!w)return;const L=w.chipList().map(c=>c.k);[L[i],L[i+d]]=[L[i+d],L[i]];H.chips=L;DOCKDIRTY=true;hdDraw();hdChips()}
const hdName=x=>(HSPN[x.k]||[])[1]||x.t||x.n;
function hdTiles(){const box=$("hts"),was={};box.querySelectorAll("button").forEach(b=>was[b.dataset.k]=[b.offsetLeft,b.offsetTop]);
 box.querySelectorAll(".wait").forEach(e=>e.remove());const have={};box.querySelectorAll("button").forEach(b=>have[b.dataset.k]=b);
 HL.forEach(x=>{let b=have[x.k];if(!b){b=document.createElement("button");b.type="button";b.dataset.k=x.k;b.innerHTML=(HSPN[x.k]?`<span class="lg em">${HSPN[x.k][0]}</span>`:shopLogo(x.n))+`<small>${esc(hdName(x))}</small>`;b.oncontextmenu=e=>e.preventDefault()}
  b.className=(HSEL===x.k?"on ":"")+(HDR&&HDR.on&&HDR.k===x.k?"held":"");box.appendChild(b)});
 box.querySelectorAll("button").forEach(b=>{const o=was[b.dataset.k];if(o&&(o[0]!==b.offsetLeft||o[1]!==b.offsetTop))b.animate([{transform:`translate(${o[0]-b.offsetLeft}px,${o[1]-b.offsetTop}px)`},{transform:"none"}],{duration:160,easing:"ease-out"})});
 const i=HL.findIndex(x=>x.k===HSEL);$("hmv").innerHTML=i<0?"<small>Магазин не вибрано</small>":`<b>${esc(hdName(HL[i]))}<small>${i+1}-й з ${HL.length}</small></b><button class="gray" ${i?"":"disabled"} onclick="hdMove(0)">На початок</button><button class="gray" ${i?"":"disabled"} onclick="hdMove(${i-1})" aria-label="Лівіше">←</button><button class="gray" ${i<HL.length-1?"":"disabled"} onclick="hdMove(${i+1})" aria-label="Правіше">→</button>`}
function hdMove(to){const i=HL.findIndex(x=>x.k===HSEL);if(i<0)return;const [x]=HL.splice(i,1);HL.splice(to,0,x);hdOrder()}
function hdOrder(){H.order=HL.map(x=>x.k);DOCKDIRTY=true;hdDraw();hdTiles();const w=hdW();if(w&&HSEL)w.headSee(HSEL)}
function hdReset(){H=JSON.parse(JSON.stringify(HB.def));DOCKDIRTY=true;hdDraw();const w=hdW();if(w){HL=w.headStores();HSEL="";hdTiles();hdChips()}}
async function hdSave(){$("hdsave").disabled=true;const d=await post("/api/admin/head",H,"Шапку збережено, на сайті зміниться за хвилину");if(d){HB=d;H=d.head;DOCKDIRTY=false}if(CUR==="head")hdDraw()}
// мишкою тягнемо одразу, пальцем — після короткого притримування, щоб сторінка й далі горталась
document.addEventListener("pointerdown",e=>{const b=e.target.closest("#hts button");if(!b||e.button||HDR)return;
 HDR={k:b.dataset.k,id:e.pointerId,x:e.clientX,y:e.clientY,on:false,was:HL.map(x=>x.k).join(),touch:e.pointerType!=="mouse"};
 if(HDR.touch){const d=HDR;d.t=setTimeout(()=>{if(HDR===d)hdLift()},230)}});
function hdLift(){const d=HDR;d.on=true;HSEL=d.k;if(navigator.vibrate)navigator.vibrate(12);d.g=document.createElement("div");d.g.className="ghost";d.g.innerHTML=$("hts").querySelector(`[data-k="${d.k}"]`).innerHTML.replace(/ on(load|error)="[^"]*"/g,"");document.body.appendChild(d.g);hdGhost();hdTiles();requestAnimationFrame(hdEdge)}
const hdGhost=()=>HDR.g.style.transform=`translate(${HDR.x}px,${HDR.y}px) translate(-50%,-75%)`;
document.addEventListener("pointermove",e=>{const d=HDR;if(!d||e.pointerId!==d.id)return;const far=Math.hypot(e.clientX-d.x,e.clientY-d.y);
 if(!d.on){if(far<6)return;if(d.touch){clearTimeout(d.t);HDR=null;return}hdLift()}
 d.x=e.clientX;d.y=e.clientY;hdGhost();hdPlace()});
// біля краю екрана сторінка гортається сама, щоб дотягти магазин до потрібного рядка
function hdEdge(){const d=HDR;if(!d||!d.on)return;const ph=innerWidth<=900,top=ph?$("phone").getBoundingClientRect().bottom+30:90,bot=innerHeight-(ph?120:60),R=$("hts").getBoundingClientRect(),y=scrollY;
 if(d.y<top&&R.top<top)scrollBy(0,-7);else if(d.y>bot&&R.bottom>bot)scrollBy(0,7);if(scrollY!==y)hdPlace();requestAnimationFrame(hdEdge)}
function hdPlace(){const d=HDR,R=$("hts").getBoundingClientRect(),x=d.x-R.left,y=d.y-R.top,t=[...$("hts").children].find(b=>x>=b.offsetLeft&&x<b.offsetLeft+b.offsetWidth&&y>=b.offsetTop&&y<b.offsetTop+b.offsetHeight);
 if(!t||t.dataset.k===d.k)return;const i=HL.findIndex(x=>x.k===d.k),j=HL.findIndex(x=>x.k===t.dataset.k),[q]=HL.splice(i,1);HL.splice(j,0,q);hdTiles()}
document.addEventListener("touchmove",e=>{if(HDR&&HDR.on)e.preventDefault()},{passive:false});
function hdDrop(e){const d=HDR;if(!d||e.pointerId!==d.id)return;HDR=null;clearTimeout(d.t);if(d.g)d.g.remove();
 if(!d.on){if(e.type==="pointerup"){HSEL=HSEL===d.k?"":d.k;hdTiles();const w=hdW();if(w&&HSEL)w.headSee(HSEL)}return}
 if(HL.map(x=>x.k).join()!==d.was)hdOrder();else hdTiles()}
document.addEventListener("pointerup",hdDrop);document.addEventListener("pointercancel",hdDrop);

// ── нижній док: копія справжнього, кнопки можна тягати ──
let DOCKDIRTY=false,D=null,DB0=null;       // D — те, що зараз у редакторі; DB0 — відповідь сервера (кнопки, ліміт)
const BCOL={violet:"#7c3aed",red:"#E30713",orange:"#c2410c",green:"#15803d",blue:"#2563eb",black:"#111"};
const dv=()=>D.order.filter(k=>D.on.includes(k));
// ── стрічка товарів: щоразу інше (у рамці справжній сайт, feedSet і feedNext у mobile.html) ──
let FC=null,FB0=null;
const FDM=[["new","✨ Щоразу нові","Великі знижки впереміш, кожен вхід інші товари"],["rot","🎡 Щоразу інша добірка","Раз найбільша знижка, раз економія, раз дешеві"],["disc","🔥 Найбільша знижка","Як було: завжди той самий порядок"]];
const FDB=[["disc","Найбільша знижка у %"],["save","Найбільша економія в ₴"],["cheap","Дешеві товари зі знижкою від 20 %"]];
const FDR={mix:["Наскільки перемішувати",0,90,10,v=>v?v+"%":"не перемішувати"],views:["Ховати в кінець після показів",1,5,1,v=>v+" "+plural(v,"візит","візити","візитів")],days:["Знову показувати через",1,30,1,v=>v+" "+plural(v,"день","дні","днів")]};
PAGE.feed=()=>'<div class="wait">Завантажую стрічку…</div>';
AFTER.feed=async()=>{try{FB0=await getJ("/api/admin/feed")}catch(e){$("admin").innerHTML=`<div class="err">${esc(e.message)}</div>`;return}
 if(CUR!=="feed")return;FC=FB0.feed;DOCKDIRTY=false;const rng=k=>`<label class="rng" id="fl_${k}"><span>${FDR[k][0]}<b id="fv_${k}"></b></span><input type="range" id="f_${k}" min="${FDR[k][1]}" max="${FDR[k][2]}" step="${FDR[k][3]}" oninput="fdSet('${k}',+this.value)"></label>`;
 $("admin").innerHTML=`<div class="dockp feedp"><div class="card phc"><div class="phone" id="phone"><iframe id="phf" src="/?preview=1&notrack=1" title="Сайт" tabindex="-1" aria-hidden="true"></iframe></div>
   <button id="fdn" onclick="fdNext()">👤 Людина зайшла ще раз</button><p class="mut c" id="fdt">Натисни кнопку й побачиш, які товари будуть наступного разу.</p></div>
  <div class="dcol">${card("🔀 Що показувати першим",'<div class="fdm" id="fdm"></div><div id="fdb"></div>'+rng("mix"))}
   ${card("👁 Уже переглянуті товари",`<div class="dr"><b>Ставити в кінець</b><span id="fds"></span></div><div class="dr" id="fder"><b>Значок ока на картці</b><span id="fde"></span></div>${rng("views")}${rng("days")}<p class="mut">Переглянутий товар той, що був на екрані хоча б секунду. Якщо ціна змінилась, він знову вважається новим.</p>`)}
   <div class="savebar" id="sbar"><span id="sbt"></span><button class="gray" onclick="F=JSON.parse(JSON.stringify(FB0.def));DOCKDIRTY=true;fdDraw()">Як було спочатку</button><button id="fdsave" onclick="fdSave()">💾 Зберегти на сайт</button></div></div></div>`;
 dkFit();fdDraw();const f=$("phf");f.onload=()=>{const w=fdW();if(!w)return;const s=w.document.createElement("style");s.textContent=".tabs,.dglass{visibility:hidden!important}html{scrollbar-width:none}::-webkit-scrollbar{display:none}";w.document.head.appendChild(s);w.feedSet(FC,true)}};
const fdW=()=>{const f=$("phf");return f&&f.contentWindow&&f.contentWindow.feedSet?f.contentWindow:null};
function fdDraw(){const on=FC.mode!=="disc";
 $("fdm").innerHTML=FDM.map(([k,t,d])=>`<button class="${FC.mode===k?"on":""}" aria-pressed="${FC.mode===k}" onclick="fdSet('mode','${k}')"><b>${t}</b><small>${d}</small></button>`).join("");
 $("fdb").innerHTML=FC.mode==="rot"?FDB.map(([k,t])=>`<div class="dr"><b>${t}</b>${sw(FC.by.includes(k),`fdBy('${k}',this.checked)`,t)}</div>`).join(""):"";
 $("fds").innerHTML=sw(FC.seen,"fdSet('seen',this.checked)","Переглянуті в кінець");$("fde").innerHTML=sw(FC.eye,"fdSet('eye',this.checked)","Значок ока");
 for(const k in FDR){$("f_"+k).value=FC[k];$("fv_"+k).textContent=FDR[k][4](FC[k]);$("fl_"+k).hidden=!on||(k!=="mix"&&!FC.seen)}
 $("fder").hidden=!FC.seen||!on;$("fdn").disabled=!on;
 $("sbar").classList.toggle("dirty",DOCKDIRTY);$("sbt").textContent=DOCKDIRTY?"Є незбережені зміни":"На сайті зараз саме так";$("fdsave").disabled=!DOCKDIRTY;
 const w=fdW();if(w)w.feedSet(FC,true)}
function fdSet(k,v){FC[k]=v;DOCKDIRTY=true;fdDraw()}
function fdBy(k,on){const L=FDB.map(x=>x[0]).filter(x=>x===k?on:FC.by.includes(x));if(!L.length){toast("Залиш хоча б одну добірку",true);fdDraw();return}fdSet("by",L)}
function fdNext(){const w=fdW();if(!w||!w.document.querySelector("#bands .card[data-k]")){toast("Сайт у рамці ще відкривається",true);return}
 const k=w.feedNext();$("fdt").textContent=FC.mode==="rot"?"Зараз добірка: "+FDB.find(x=>x[0]===k)[1].toLowerCase():"Так виглядає наступний вхід. Натисни ще раз."}
async function fdSave(){$("fdsave").disabled=true;const d=await post("/api/admin/feed",FC,"Стрічку збережено, на сайті зміниться за хвилину");if(d){FB0=d;FC=d.feed;DOCKDIRTY=false}if(CUR==="feed")fdDraw()}

PAGE.dock=()=>'<div class="wait">Завантажую док…</div>';
AFTER.dock=async()=>{try{DB0=await getJ("/api/admin/dock")}catch(e){$("admin").innerHTML=`<div class="err">${esc(e.message)}</div>`;return}
 if(CUR!=="dock")return;D=DB0.dock;DOCKDIRTY=false;
 $("admin").innerHTML=`<div class="dockp"><div class="card phc"><div class="phone" id="phone"><iframe id="phf" src="/?preview=1&notrack=1" title="Сайт" tabindex="-1" aria-hidden="true"></iframe>
   <div class="dk" id="dk" aria-label="Копія нижнього дока"></div></div><p class="mut c">Потягни кнопку, щоб переставити. Щоб прибрати, витягни її з дока вниз.</p>
   <div class="dkscr" id="dkscr"><button class="gray" onclick="dkScr(-1)" aria-label="Гортати док ліворуч">‹</button><span>Гортати док</span><button class="gray" onclick="dkScr(1)" aria-label="Гортати док праворуч">›</button></div>
   <div class="tray" id="tray"></div></div>
  <div class="dcol">${card("🔘 Кнопки",'<div id="dkl"></div>',{r:'<span id="dkn"></span>'})}
   ${card("📐 Розміри дока",DKR.map(([k,t,a,b])=>dkRange(k,t,a,b,k==="up"?1:5)).join(""),{r:'<button class="gray sm" onclick="dkRz()">Скинути</button>'})}
   ${card("🌗 Скло дока",DKG.map(([k,t,a,b,s])=>dkRange(k,t,a,b,s)).join("")+'<p class="mut">Чим менше, тим прозоріше скло. Чим більше, тим краще видно білі підписи на світлих товарах.</p>',{r:`<button class="gray sm" onclick="D.dark=DB0.def.dark;D.blur=DB0.def.blur;dkCh()">Скинути</button>`})}
   ${card('🏷 Вигляд слова «Бета»',`<div class="bpos" id="bpos"></div><div class="cols" id="bcol"></div>`)}
   <div class="savebar" id="sbar"><span id="sbt"></span><button class="gray" onclick="dkReset()">Як було спочатку</button><button id="dksave" onclick="dkSave()">💾 Зберегти на сайт</button></div></div></div>`;
 const f=$("phf");f.onload=()=>{try{const s=f.contentDocument.createElement("style");s.textContent=".tabs,.dglass{visibility:hidden!important}html{scrollbar-width:none}::-webkit-scrollbar{display:none}";f.contentDocument.head.appendChild(s)}catch(e){}};
 dkFit();dkDraw()};
const dkRange=(k,t,lo,hi,st)=>`<label class="rng"><span>${t}<b id="rv_${k}"></b></span><input type="range" id="r_${k}" min="${lo}" max="${hi}" step="${st}" oninput="dkSet('${k}',+this.value)"></label>`;
function dkScr(d){$("dk").scrollBy({left:d*140,behavior:"smooth"})}
// та сама функція, що в mobile.html; копія показує телефон завширшки 390
function dockCalc(c,d,vw,max){const s=(d.size||100)/100,ic=(d.icon||100)/100,g=(d.gap||100)/100,base=Math.min(vw-28,max),px=6*s;let w=Math.min(vw-12,base*s),inn=w-2-2*px;
 const v0=Math.max(2.5,Math.round(inn*4.5/((base-14)*s)-.5)+.5);let u=(c<v0?inn/c:(inn+px)/v0)*g;
 if(c*u<=inn+.5)w=c*u+2+2*px;                       // усі вміщаються: док стискається до кнопок
 else{let v=(inn+px)/u,f=Math.floor(v);v=Math.min(c-.5,f+Math.min(.7,Math.max(.3,v-f)));u=(inn+px)/v}      // крайню кнопку завжди видно частково
 const bf=Math.min(12.5*s,u/6.3),pad=Math.max(3,(63*s*(d.h||100)/100-2-25*s*ic-3-bf*1.2)/2);
 return {"--dw":w+"px","--ds":s,"--di":s*ic,"--bu":u+"px","--bf":bf+"px","--dp":pad+"px","--up":d.up??2,"--gd":(d.dark??35)/100,"--gb":d.blur??2}}
function dkSize(n){const st=$("phone").style,v=dockCalc(n,D,390,412);for(const k in v)st.setProperty(k,v[k]);
 // числом, а не змінною: -webkit-backdrop-filter у старших Safari змінних не розуміє
 let gs=$("dkBlur");if(!gs){gs=document.createElement("style");gs.id="dkBlur";document.head.appendChild(gs)}
 gs.textContent=`.dk{-webkit-backdrop-filter:blur(${v["--gb"]}px);backdrop-filter:blur(${v["--gb"]}px)}`;
 $("dkscr").classList.toggle("off",n*parseFloat(v["--bu"])<=parseFloat(v["--dw"])-1)}
const DKR=[["size","Увесь док",80,130],["h","Висота дока",80,170],["icon","Розмір іконок",70,160],["gap","Відступи між іконками",80,150],["up","Відстань від низу екрана",0,10]];
const DKG=[["dark","Темний колір",0,80,5,"%"],["blur","Розмиття",0,20,1," px"]];
function dkRz(){for(const [k] of DKR)D[k]=DB0.def[k];dkCh()}
function dkFit(){const p=$("phone");if(!p)return;const u=UI(),w=Math.min(340*u,(p.parentNode.clientWidth||p.closest(".dockp").clientWidth)-36*u,innerWidth>900?Math.max(250,(innerHeight-190*u)*9/16):1e4);   // телефон 9:16, на комп'ютері вміщається у вікно
 p.style.setProperty("--k",w/390);p.style.width=w+"px"}
addEventListener("resize",dkFit);
const dkBtn=k=>{const b=DB0.buttons[k];return `${b.svg}${esc(b.n)}<span class="beta">Бета</span>`};
function dkDraw(all=true){const L=dv(),dk=$("dk"),n=L.length,sx=dk.scrollLeft;dkSize(n);
 // кнопки не створюємо заново, а переставляємо — тоді видно, як вони їдуть на нове місце
 const was={};dk.querySelectorAll("button").forEach(b=>was[b.dataset.k]=b.getBoundingClientRect().left);
 dk.querySelectorAll("button").forEach(b=>{if(!L.includes(b.dataset.k))b.remove()});
 L.forEach(k=>{let b=dk.querySelector(`[data-k="${k}"]`);if(!b){b=document.createElement("button");b.dataset.k=k;b.innerHTML=dkBtn(k);b.type="button";b.setAttribute("aria-label",DB0.buttons[k].n)}
  b.classList.toggle("bt",D.beta.includes(k));b.classList.toggle("on",k==="home");b.classList.toggle("held",DRAG&&DRAG.k===k);dk.appendChild(b)});
 dk.scrollLeft=sx;dk.className=`dk ${D.pos==="tl"?"b-tl":D.pos==="b"?"b-b":""}`;$("phone").style.setProperty("--beta",BCOL[D.color]);
 const K=dk.getBoundingClientRect().width/dk.offsetWidth||1;
 dk.querySelectorAll("button").forEach(b=>{const o=was[b.dataset.k],x=b.getBoundingClientRect().left;if(o!=null&&Math.abs(o-x)>1)b.animate([{transform:`translateX(${(o-x)/K}px)`},{transform:"none"}],{duration:180,easing:"ease-out"})});
 const off=D.order.filter(k=>!D.on.includes(k));
 $("tray").innerHTML=off.length?off.map(k=>`<button type="button" class="tr ${DRAG&&DRAG.k===k?"held":""}" data-k="${k}">${DB0.buttons[k].svg}${esc(DB0.buttons[k].n)}</button>`).join(""):'<span class="mut">Усі кнопки в доку</span>';
 if(!all)return;
 $("dkn").textContent=n>4?`${n} кнопок, гортається`:`${n} на екрані`;
 for(const [k,,,,,u] of [...DKR,...DKG]){$("r_"+k).value=D[k];$("rv_"+k).textContent=D[k]+(u||"%")}
 $("dkl").innerHTML=[...L,...off].map((k,i)=>{const on=D.on.includes(k),b=DB0.buttons[k];return `<div class="dr ${on?"":"off"}"><span class="di">${b.svg}</span><b>${esc(b.n)}</b>
   <button class="bb ${D.beta.includes(k)?"on":""}" style="--beta:${BCOL[D.color]}" aria-pressed="${D.beta.includes(k)}" onclick="dkBeta('${k}')" title="Слово «Бета» на кнопці">Бета</button>
   <span class="mv"><button class="gray" ${on&&i>0?"":"disabled"} onclick="dkMove('${k}',-1)" aria-label="${esc(b.n)}: ліворуч">←</button><button class="gray" ${on&&i<n-1?"":"disabled"} onclick="dkMove('${k}',1)" aria-label="${esc(b.n)}: праворуч">→</button></span>
   ${k==="home"?'<span class="lock" title="Без «Головної» нікуди повертатись, тому вона завжди в доку">🔒</span>':sw(on,`dkOn('${k}',this.checked)`,b.n+" у доку")}</div>`}).join("");
 $("bpos").innerHTML=[["tl","Ліворуч"],["tr","Праворуч"],["b","Під назвою"]].map(([k,t])=>`<button class="${D.pos===k?"on":""}" aria-pressed="${D.pos===k}" onclick="dkSet('pos','${k}')"><span class="dk demo ${k==="tl"?"b-tl":k==="b"?"b-b":""}" style="--beta:${BCOL[D.color]}"><span class="b bt on">${DB0.buttons.cmp.svg}Кнопка<span class="beta">Бета</span></span></span>${t}</button>`).join("");
 $("bcol").innerHTML=Object.entries(BCOL).map(([k,c])=>`<button class="${D.color===k?"on":""}" aria-pressed="${D.color===k}" style="background:${c}" aria-label="Колір: ${({violet:"фіолетовий",red:"червоний",orange:"помаранчевий",green:"зелений",blue:"синій",black:"чорний"})[k]}" onclick="dkSet('color','${k}')"></button>`).join("");
 $("sbar").classList.toggle("dirty",DOCKDIRTY);$("sbt").textContent=DOCKDIRTY?"Є незбережені зміни":"На сайті зараз саме так";$("dksave").disabled=!DOCKDIRTY}
const dkCh=()=>{DOCKDIRTY=true;dkDraw()};
function dkSet(k,v){D[k]=v;dkCh()}
function dkBeta(k){D.beta=D.beta.includes(k)?D.beta.filter(x=>x!==k):[...D.beta,k];dkCh()}
function dkPut(L){D.on=L;D.order=[...L,...D.order.filter(k=>!L.includes(k))]}
function dkMove(k,d){const L=dv(),i=L.indexOf(k);L.splice(i,1);L.splice(i+d,0,k);dkPut(L);dkCh();dkSee(k)}
function dkSee(k){const b=$("dk").querySelector(`[data-k="${k}"]`);if(b)$("dk").scrollTo({left:b.offsetLeft-($("dk").clientWidth-b.offsetWidth)/2,behavior:"smooth"})}
function dkOn(k,on){const L=dv(); if(!on&&L.length<3){toast("Залиш у доку хоча б дві кнопки",true);dkDraw();return}dkPut(on?[...L,k]:L.filter(x=>x!==k));dkCh();if(on)dkSee(k)}
function dkReset(){D=JSON.parse(JSON.stringify(DB0.def));dkCh()}
async function dkSave(){const b=$("dksave");b.disabled=true;const d=await post("/api/admin/dock",D,"Док збережено, на сайті зміниться за хвилину");if(d){DB0=d;D=d.dock;DOCKDIRTY=false}if(CUR==="dock")dkDraw()}
// перетягування пальцем або мишкою: у доку — переставити, витягти вниз — прибрати, з полички в док — додати
let DRAG=null;
document.addEventListener("pointerdown",e=>{const b=e.target.closest("#dk button,#tray button");if(!b||e.button||DRAG)return;e.preventDefault();
 const r=b.getBoundingClientRect();DRAG={k:b.dataset.k,id:e.pointerId,x:e.clientX,y:e.clientY,was:[...dv()],moved:false,src:b,r}});
document.addEventListener("pointermove",e=>{if(!DRAG||e.pointerId!==DRAG.id)return;
 if(!DRAG.moved){if(Math.hypot(e.clientX-DRAG.x,e.clientY-DRAG.y)<6)return;DRAG.moved=true;
  const g=DRAG.g=document.createElement("div"),b=DB0.buttons[DRAG.k];g.className="ghost";g.innerHTML=`${b.svg}${esc(b.n)}`;document.body.appendChild(g);dkDraw(false);requestAnimationFrame(dkEdge)}
 DRAG.x=e.clientX;DRAG.y=e.clientY;DRAG.g.style.transform=`translate(${e.clientX}px,${e.clientY}px) translate(-50%,-70%)`;dkPlace()});
const dkNear=R=>DRAG.y>R.top-90&&DRAG.y<R.bottom+22;
function dkPlace(){const dk=$("dk"),R=dk.getBoundingClientRect(),K=R.width/dk.offsetWidth||1;let L=dv().filter(k=>k!==DRAG.k);
 if(dkNear(R)){const i=L.filter(k=>{const b=dk.querySelector(`[data-k="${k}"]`);return b&&R.left+(b.offsetLeft+b.offsetWidth/2-dk.scrollLeft)*K<DRAG.x}).length;L.splice(i,0,DRAG.k)}
 else if(DRAG.k==="home"||L.length<2)L=DRAG.was;
 if(L.join()!==dv().join()){dkPut(L);dkDraw(false)}}
// тримаєш кнопку біля краю дока — він гортається сам
function dkEdge(){if(!DRAG||!DRAG.moved||!$("dk"))return;const dk=$("dk"),R=dk.getBoundingClientRect(),was=dk.scrollLeft;
 if(dkNear(R)){if(DRAG.x<R.left+36)dk.scrollLeft-=5;else if(DRAG.x>R.right-36)dk.scrollLeft+=5;if(dk.scrollLeft!==was)dkPlace()}requestAnimationFrame(dkEdge)}
function dkDrop(e){if(!DRAG||e.pointerId!==DRAG.id)return;const d=DRAG;DRAG=null;if(d.g)d.g.remove();
 if(e.type==="pointercancel"){dkPut(d.was);dkDraw();return}
 if(!d.moved){if(d.src.closest("#tray"))dkOn(d.k,true);return}
 if(d.was.join()!==dv().join())DOCKDIRTY=true;dkDraw()}
document.addEventListener("pointerup",dkDrop);document.addEventListener("pointercancel",dkDrop);

// ── ШІ ──
let AIC=null;
PAGE.ai=()=>'<div class="wait">Завантажую…</div>';
AFTER.ai=async()=>{try{AIC=await getJ("/api/admin/ai_cfg?used=1")}catch(e){$("admin").innerHTML=`<div class="err">${esc(e.message)}</div>`;return}if(CUR==="ai")aiDraw()};
function aiDraw(){const a=ADM,c=AIC.cfg,site=c.key==="site",u=AIC.used||{},days=[...Array(14)].map((_,i)=>{const d=new Date(Date.now()-(13-i)*864e5);return d.toLocaleDateString("sv-SE",{timeZone:"Europe/Kyiv"})}),today=u[days[13]]||0;
 const opt=(k,ico,t,s)=>`<button class="ko ${c.key===k?"on":""}" role="radio" aria-checked="${c.key===k}" onclick="aiKey('${k}')"><span class="kp">${ico}</span><b>${t}</b><small>${s}</small></button>`;
 const step=(k,ico,t)=>`<div class="stp"><span class="si">${ico}</span><span><b>${t}</b></span><input type="number" min="1" max="${k==="day_all"?5000:500}" inputmode="numeric" id="ai_${k}" value="${c[k]}" onchange="aiLim('${k}')" aria-label="${t}"></div>`;
 $("admin").innerHTML=`<div class="grid g2">
 ${card("🤖 Кнопка ШІ на сайті",`<div class="hero">${sw(a.ai_tab,"aiTab(this)","Кнопка ШІ на сайті","aiOn")}<b>${a.ai_tab?"Є в нижньому доку":"Схована"}</b><small>${a.ai_tab?"гості можуть спитати ШІ, де вигідніше":"гості не бачать помічника"}</small></div><div class="acts3"><button class="gray" onclick="go('dock')">🧭 Місце й «Бета»</button><a class="btnlink" href="/admin/analytics#ai">💬 Переписки й промти</a></div>`)}
 ${card("🔑 На чиєму ключі працює ШІ",`<div class="kos" role="radiogroup" aria-label="На чиєму ключі працює ШІ">${opt("own","🙋<i>🔑</i>","Ключ гостя","кожен вставляє свій безкоштовний ключ Gemini")}${opt("site","😎<i>🔑</i>","Мій ключ","усі питають одразу, витрачається мій ліміт")}</div>
  <div class="kst ${AIC.site_key?"ok":"no"}">${AIC.site_key?"✅ Мій ключ є на сервері. Гості його не бачать":`⚠️ Мого ключа на сервері немає. ${a.public?"Додай GEMINI_API_KEY у Vercel → Settings → Environment Variables і зроби Redeploy":"Встав його нижче"}`}</div>`)}
 ${site?card("🛡 Ліміт на моєму ключі",`<div class="limr">${ring(today/c.day_all,`<b>${fmtN(today)}</b><small>з ${fmtN(c.day_all)}</small>`,today>=c.day_all?"#E30713":"#7c3aed",132)}<div>${step("day_all","👥","Запитань на день, усі разом")}${step("day_one","🙋","Запитань на день, одна людина")}<p class="mut">Коли ліміт закінчиться, гість зможе підключити свій ключ або прийти завтра.</p></div></div>`):""}
 ${site?card("📈 Запитання по днях",`<div class="bars">${days.map((d,i)=>{const n=u[d]||0,m=Math.max(1,...days.map(x=>u[x]||0));return `<div title="${d}: ${n}"><b>${n||""}</b><i style="height:${n?Math.max(4,n/m*100):2}%"></i><small>${i%2?d.slice(8):""}</small></div>`}).join("")}</div>`,{r:"на моєму ключі, 14 днів"}):""}
 ${a.public?"":card("🔐 Мій ключ Gemini на цьому Mac",`<div class="srow"><input id="aiKey" class="grow" type="password" autocomplete="off" placeholder="${a.site.ai_key?"збережено "+esc(a.site.ai_key):"ключ з aistudio.google.com"}" aria-label="Ключ Gemini"><input id="aiModel" value="${esc(a.site.ai_model||"gemini-2.5-flash")}" aria-label="Модель" style="width:170px"><button onclick="saveAi()">💾 Зберегти</button>${a.site.ai_key?'<button class="gray" onclick="saveAi(true)">Видалити</button>':""}</div>`)}</div>`}
async function aiTab(c){c.disabled=true;const d=await post("/api/admin/ai_tab",{on:c.checked});if(d)ADM.ai_tab=d.on;if(CUR==="ai")aiDraw()}
async function aiSaveCfg(b){const d=await post("/api/admin/ai_cfg",b);if(d)AIC={...AIC,cfg:d.cfg,site_key:d.site_key};if(CUR==="ai")aiDraw()}
function aiKey(k){if(k===AIC.cfg.key)return;aiSaveCfg({key:k})}
function aiLim(k){const v=Math.round(+$("ai_"+k).value);if(!(v>=1)){toast("Введи число від 1",true);aiDraw();return}aiSaveCfg({[k]:v})}
async function saveAi(clear){const k=clear?"":$("aiKey").value.trim();if(!clear&&!k){toast("Встав ключ",true);return}
 if(await post("/api/admin/site",{ai_key:k,ai_model:$("aiModel").value.trim()},clear?"Ключ видалено":"Ключ збережено"))loadAdmin()}

// ── порівняння ──
PAGE.cmp=a=>`<div class="grid g2">${card("⚖️ Вкладка на сайті",`<div class="hero">${sw(a.cmp_tab,"saveCmp({on:this.checked})","Вкладка «Порівняння»")}<b>${a.cmp_tab?"Є в нижньому доку":"Схована"}</b><small>той самий товар у різних магазинах</small></div><div class="acts3"><button class="gray" onclick="go('dock')">🧭 Місце й «Бета»</button></div>`)}
 ${card("🔗 Знайдені пари",`<div class="hero" id="cmpI"><b>…</b></div><div class="acts3"><button id="cmpGo" onclick="saveCmp({rebuild:true})">🔄 Знайти зараз</button></div><p class="mut c">Після оновлення бази це робиться саме.</p>`)}</div>`;
const cmpInfo=i=>{const e=$("cmpI");if(e)e.innerHTML=i&&i.at?`${ring(1,`<b>${fmtN(i.n)}</b><small>${plural(i.n,"товар","товари","товарів")}</small>`,"#16a34a",132)}<small>${fmtDate(i.at)}</small>`:"<b>—</b><small>ще не рахувалось</small>"};
AFTER.cmp=()=>getJ("/api/admin/compare").then(d=>cmpInfo(d.info)).catch(e=>{if($("cmpI"))$("cmpI").innerHTML=`<small>${esc(e.message)}</small>`});
async function saveCmp(b){const g=$("cmpGo");if(b.rebuild&&g){g.disabled=true;g.textContent="⏳ Шукаю, до хвилини…"}
 const d=await post("/api/admin/compare",b,b.rebuild?"Готово, пари оновлено":undefined);if(d)ADM.cmp_tab=d.on;if(CUR!=="cmp")return;$("admin").innerHTML=PAGE.cmp(ADM);d?cmpInfo(d.info):AFTER.cmp()}

// ── звуки ──
const SICO={add:"🛒",dec:"➖",fav:"❤️",open:"🛍",close:"✖️",home:"🏠",tab:"🧭",view:"🔲",radar:"📡",click:"👆",hover:"🖱",bg:"🎵"};
PAGE.snd=a=>`<div class="snds">${(a.ui_acts||[]).map(x=>`<div class="card snd ${a.ui.snd[x.k]?"":"off"}" id="sc_${x.k}"><button class="pl" onclick="playSnd('${x.k}')" aria-label="Прослухати: ${esc(x.n)}"><span>${SICO[x.k]||"🔊"}</span><i>▶</i></button><label for="snd_${x.k}">${esc(x.n)}</label>
 <select id="snd_${x.k}" data-v="${esc(a.ui.snd[x.k])}" onchange="saveSnd('${x.k}')">${x.opts.map(([f,t])=>`<option value="${f}"${f===a.ui.snd[x.k]?" selected":""}>${esc(t)}</option>`).join("")}</select></div>`).join("")}</div>`;
const SND_VOL={"click.wav":.5,"tick.wav":.5,"close.mp3":.5,"hover.wav":1,"ambient.mp3":.3};let sndA=null,sndT=0;
function playSnd(k){const v=$("snd_"+k).value;clearTimeout(sndT);if(sndA){sndA.pause();if(k==="bg"&&sndA.k===k){sndA=null;return}sndA=null}
 const go=f=>{const s=sndA=new Audio("/sounds/"+f);s.k=k;s.volume=SND_VOL[f]||(/^smiley/.test(f)?.45:.4);s.onended=()=>{if(sndA===s)sndA=null};s.play().catch(e=>{if(e.name!=="AbortError")toast("⚠️ Не вдалося програти",true)})};
 if(v==="alt"){go("list.mp3");sndT=setTimeout(()=>go("spiral.mp3"),900)}else if(v)go(v)}
async function saveSnd(k){const s=$("snd_"+k);playSnd(k);s.disabled=true;if(await post("/api/admin/ui",{snd:{[k]:s.value}})){s.dataset.v=s.value;ADM.ui.snd[k]=s.value}else s.value=s.dataset.v;s.disabled=false;$("sc_"+k).classList.toggle("off",!s.value)}

// ── вигляд ──
const mini=(top,low)=>`<svg viewBox="0 0 60 104" class="mini-ph"><rect x="2" y="2" width="56" height="100" rx="10" fill="#fff" stroke="#22262e" stroke-width="4"/><path d="M4 12a8 8 0 0 1 8-8h36a8 8 0 0 1 8 8v40H4z" fill="${top}"/><path d="M4 52h52v40a8 8 0 0 1-8 8H12a8 8 0 0 1-8-8z" fill="${low}"/><circle cx="30" cy="26" r="9" fill="#fff" stroke="#E30713" stroke-width="2"/>${[10,32].map(x=>`<rect x="${x}" y="58" width="18" height="24" rx="4" fill="#fff"/>`).join("")}</svg>`;
PAGE.look=a=>{const p=a.ui.paint,it=a.intro||{},m=a.ui.mq??(a.site||{}).marquee_speed??25;
 return `<div class="grid g2">${card("🎨 Сторінка магазину",`<div class="kos" role="radiogroup" aria-label="Колір сторінки магазину"><button class="ko ${p?"on":""}" role="radio" aria-checked="${p}" onclick="savePaint(true)">${mini("#f47","#E30713")}<b>Уся в кольорі</b><small>плавно фарбується</small></button><button class="ko ${p?"":"on"}" role="radio" aria-checked="${!p}" onclick="savePaint(false)">${mini("#fff","#E30713")}<b>Білий верх</b><small>колір лише знизу</small></button></div>`)}
 ${card("☀️ Світла тема в усіх",`<div class="hero">${sw(!!a.ui.light,"saveLight(this.checked)","Світла тема в усіх")}<b>${a.ui.light?"Завжди світлий":"Як вирішить телефон"}</b><small>${a.ui.light?"телефонам із темною темою заборонено затемнювати сайт":"на телефоні з темною темою браузер може сам затемнити сайт"}</small></div>`)}
 ${card("🎬 Заставка при вході",`<div class="hero">${sw(it.on!==false,"saveIntro()","Заставка","introOn")}<b>${it.on!==false?"Показується":"Вимкнена"}</b><small>один раз за відкриття сайту</small></div><div class="acts3"><a class="btnlink" href="/m?intro=1" target="_blank">▶ Подивитись</a></div>
  <details class="adv"><summary>Налаштування анімації</summary><div class="srow"><input id="introCfg" class="grow" aria-label="Налаштування анімації" value='${esc(JSON.stringify(it.cfg||{}))}'><button onclick="saveIntro(true)">💾 Зберегти</button></div></details>${a.public&&!a.kv&&!a.gh_env?note("Щоб перемикач діяв назавжди, додай GITHUB_TOKEN у Vercel."):""}`)}
 ${card("🏃 Рядок категорій на головній",`<div class="mq"><div id="mqL">${Array(4).fill("<span>🥛 Молоко</span><span>🍞 Хліб</span><span>🥤 Напої</span><span>🍫 Солодощі</span><span>🧴 Краса</span><span>🧺 Для дому</span>").join("")}</div></div>
  <div class="rng"><span>🧍</span><input type="range" id="mqSpeed" min="0" max="120" value="${m}" oninput="mqDemo()" onchange="saveMq()" aria-label="Швидкість рядка категорій"><span>🏃</span></div><p class="mut c" id="mqVal"></p>`)}</div>`};
AFTER.look=()=>mqDemo();
function mqDemo(){const v=+$("mqSpeed").value,e=$("mqL");$("mqVal").textContent=v?v+" пікселів за секунду":"стоїть на місці";if(mqDemo.a)mqDemo.a.cancel();const w=e.scrollWidth/2;if(v)mqDemo.a=e.animate([{transform:"none"},{transform:`translateX(-${w}px)`}],{duration:w/v*1000,iterations:Infinity})}
async function saveMq(){const v=+$("mqSpeed").value;if(await post("/api/admin/ui",{mq:v}))ADM.ui.mq=v}
async function saveLight(on){if(await post("/api/admin/ui",{light:on}))ADM.ui.light=on;if(CUR==="look"){$("admin").innerHTML=PAGE.look(ADM);mqDemo()}}
async function savePaint(on){if(on===ADM.ui.paint)return;if(await post("/api/admin/ui",{paint:on})){ADM.ui.paint=on;if(CUR==="look"){$("admin").innerHTML=PAGE.look(ADM);mqDemo()}}}
async function saveIntro(cfg){const b={on:$("introOn").checked};if(cfg){try{b.cfg=JSON.parse($("introCfg").value)}catch(e){toast("⚠️ Налаштування мають бути у форматі JSON",true);return}}
 const d=await post("/api/admin/intro",b,"");if(d){toast("✅ "+d.msg);ADM.intro={...ADM.intro,on:b.on,cfg:d.cfg}}if(CUR==="look"){$("admin").innerHTML=PAGE.look(ADM);mqDemo()}}

// ── магазини ──
// редагування відбувається в самому сайті (/?edit=shops + shopedit.js), тут він у рамці
let SHT="edit",SHNEW=false;
PAGE.shops=a=>`<div class="seg shseg" role="tablist"><button data-t="edit" onclick="shTab('edit')">✏️ Редагувати</button><button onclick="CA.t='in';CA.bf='idea';go('cast')">💌 Пропозиції</button><button data-t="cnt" onclick="shTab('cnt')">📦 Товари</button></div>
 <div data-p="edit" class="shed"><iframe id="shf" src="/?edit=shops&notrack=1" title="Редактор магазинів і категорій"></iframe></div>
 <div data-p="cnt" class="grid g2">${card("🏪 Магазини на сайті",`<div class="shops">${(a.stores||[]).map(s=>{const n=((a.db||{}).stores||{})[s.name]||0;return `<button class="shop ${n?"":"dim"}" onclick="openStoreRows('${esc(s.name).replace(/&#39;/g,"\\'")}')">${shopLogo(s.name)}<b>${fmtN(n)}</b><small>${esc(s.name)}</small></button>`}).join("")}</div>`,{full:true,r:"товарів у базі"})}
 ${card("➕ Додані вручну",(a.custom||[]).length?a.custom.map(c=>`<div class="hs"><span class="lg" style="--c:${esc(c.color||"#444")}"><b>${esc(c.name[0])}</b></span><span class="grow"><b>${esc(c.name)}</b><br><a class="sm" href="${/^https?:/.test(c.promo_url)?esc(c.promo_url):"#"}" target="_blank" rel="noopener">сторінка акцій ↗</a></span><button class="gray sm" onclick="delCustom('${esc(c.key)}','${esc(c.name).replace(/&#39;/g,"\\'")}')" aria-label="Видалити ${esc(c.name)}">🗑</button></div>`).join(""):'<div class="empty">🏪<p>Ще немає. Додати можна у вкладці «Редагувати», кнопка «Підключити магазин».</p></div>')}</div>`;
function shTab(t){SHT=t;document.querySelectorAll("#admin [data-p]").forEach(e=>e.hidden=e.dataset.p!==t);document.querySelectorAll(".shseg button").forEach(b=>{b.classList.toggle("on",b.dataset.t===t);b.setAttribute("aria-selected",b.dataset.t===t)})}
// «＋ Нова категорія» з розділу «Шапка сайту»: відкриваємо редактор одразу на ній
function shopsGo(){SHT="edit";SHNEW=true;go("shops")}
function shWait(f,n){if(!SHNEW||$("shf")!==f)return;const w=f.contentWindow;let ok=false;try{ok=w.eval("typeof EDREADY!=='undefined'&&EDREADY")}catch(e){}
 if(ok){SHNEW=false;w.spCat()}else if(n<80)setTimeout(()=>shWait(f,n+1),200)}
AFTER.shops=()=>{shTab(SHT);const f=$("shf");if(f)f.onload=()=>shWait(f,0)};

// ── контакти на сайті (contacts.py); відгуки гостей — у «Розсилці» (cast.js) ──
let CT=null;
const CTN={telegram:["Telegram","@нік"],instagram:["Instagram","@нік"],tiktok:["TikTok","@нік"],facebook:["Facebook","нік або посилання"],viber:["Viber","+380…"],whatsapp:["WhatsApp","+380…"],phone:["Телефон","+380…"],email:["Пошта","name@example.com"],site:["Сайт","https://…"]};
PAGE.fb=()=>'<div id="ctBox" class="wait">Завантажую…</div>';
AFTER.fb=()=>ctLoad();
async function ctLoad(){try{CT=(await getJ("/api/admin/contacts")).contacts}catch(e){if($("ctBox"))$("ctBox").innerHTML=`<div class="err">${esc(e.message)}</div>`;return}ctDraw()}
function ctCh(){DOCKDIRTY=true;$("ctbar").classList.add("dirty");$("ctbt").textContent="Є незбережені зміни"}
function ctDraw(){const b=$("ctBox");if(!b)return;b.className="grid g2";
 b.innerHTML=`${card("📇 Де тебе знайти",`<p class="mut">Це побачать усі відвідувачі сайту в кружечку «Контакти».</p><div>${CT.items.map((x,i)=>`<div class="ctr"><select aria-label="Вид контакту" onchange="CT.items[${i}].t=this.value;ctCh();ctDraw()">${Object.keys(CTN).map(k=>`<option value="${k}" ${k===x.t?"selected":""}>${CTN[k][0]}</option>`).join("")}</select>
   <input value="${esc(x.v)}" maxlength="200" placeholder="${CTN[x.t][1]}" aria-label="Контакт" oninput="CT.items[${i}].v=this.value;ctCh()"><input value="${esc(x.l)}" maxlength="40" placeholder="Підпис, можна порожній" aria-label="Підпис" oninput="CT.items[${i}].l=this.value;ctCh()">
   <span><button class="gray sm" ${i?"":"disabled"} onclick="ctUp(${i})" aria-label="Вище">↑</button><button class="gray sm" onclick="CT.items.splice(${i},1);ctCh();ctDraw()" aria-label="Прибрати контакт">🗑</button></span></div>`).join("")||'<p class="mut">Поки жодного. На сайті зараз видно лише форму для відгуку.</p>'}</div>
  <button class="gray hadd" ${CT.items.length<12?"":"disabled"} onclick="CT.items.push({t:'telegram',v:'',l:''});ctCh();ctDraw()">＋ Додати контакт</button>`)}
 ${card("💬 Кружечок на сайті",`<div class="srow"><span class="grow">Показувати кружечок</span>${sw(CT.on,"CT.on=this.checked;ctCh()","Показувати кружечок")}</div>
  <label class="ctf">Назва<input value="${esc(CT.title)}" maxlength="24" oninput="CT.title=this.value;ctCh()"></label><label class="ctf">Кілька слів про себе<textarea rows="4" maxlength="500" placeholder="Можна залишити порожнім" oninput="CT.text=this.value;ctCh()">${esc(CT.text)}</textarea></label>
  <p class="mut">Місце кружечка змінюється в розділі «Шапка сайту».</p>`)}
 <div class="savebar ${DOCKDIRTY?"dirty":""}" id="ctbar" data-full><span id="ctbt">${DOCKDIRTY?"Є незбережені зміни":"Усе збережено"}</span><button onclick="ctSave()">💾 Зберегти на сайт</button></div>`}
function ctUp(i){const L=CT.items;[L[i-1],L[i]]=[L[i],L[i-1]];ctCh();ctDraw()}
async function ctSave(){CT.items=CT.items.filter(x=>x.v.trim());const d=await post("/api/admin/contacts",CT);if(d){CT=d.contacts;DOCKDIRTY=false}if(CUR==="fb")ctDraw()}

// ── застосунок: підказка «На головний екран» після пошуку слова (a2hAsk у mobile.html) ──
PAGE.app=()=>'<div id="apBox"><div class="wait">Завантажую…</div></div>';
AFTER.app=async()=>{let d;try{d=await getJ("/api/admin/app")}catch(e){if($("apBox"))$("apBox").innerHTML=`<div class="err">${esc(e.message)}</div>`;return}if($("apBox"))apDraw(d)};
function apDraw(d){const a=d.app;$("apBox").innerHTML=`<div class="grid g2">${card("📲 Підказка в пошуку",`<p class="mut">Коли гість шукає одне з цих слів, сайт пропонує поставити «На радарі» на головний екран. Тим, у кого застосунок уже є, підказка не з'являється.</p>
  <label class="apf"><b>Слова, через кому</b><input id="apW" value="${esc(a.words.join(", "))}" placeholder="мівіна, кава" maxlength="600" autocapitalize="off" oninput="DOCKDIRTY=true"></label>
  <label class="apf"><b>Заголовок</b><input id="apT" value="${esc(a.title)}" placeholder="${esc(d.def.title)}" maxlength="60" oninput="DOCKDIRTY=true;apPrev()"></label>
  <label class="apf"><b>Текст</b><textarea id="apX" rows="3" placeholder="${esc(d.def.text)}" maxlength="200" oninput="DOCKDIRTY=true;apPrev()">${esc(a.text)}</textarea></label>
  <button class="bigb" id="apS" onclick="apSave()">💾 Зберегти</button>`,{r:sw(a.on,"DOCKDIRTY=true","Показувати підказку","apOn")})}
 ${card("👀 Так це бачить гість",`<div class="appv"><img src="/icons/icon-180.png" alt=""><b id="apPT"></b><p id="apPX"></p><span>Установити</span><span class="lt">Не зараз</span></div>
  <p class="mut">На Android і в Chrome кнопка одразу відкриває встановлення. На iPhone сайт не може встановити себе сам, тому там показуються кроки.</p>`)}</div>`;$("apBox").dataset.def=JSON.stringify(d.def);apPrev()}
function apPrev(){const f=JSON.parse($("apBox").dataset.def);$("apPT").textContent=$("apT").value.trim()||f.title;$("apPX").textContent=$("apX").value.trim()||f.text}
async function apSave(){$("apS").disabled=true;const d=await post("/api/admin/app",{on:$("apOn").checked,words:$("apW").value.split(/[,\n;]+/),title:$("apT").value,text:$("apX").value});if(!$("apS"))return;$("apS").disabled=false;if(d){DOCKDIRTY=false;apDraw(d)}}

// ── Telegram ──
PAGE.tg=()=>'<div id="tgBox"><div class="wait">Перевіряю бота…</div></div>';
AFTER.tg=()=>loadTg();
async function loadTg(action,extra){const b=$("tgBox");if(!b)return;if(action)b.style.opacity=.5;
 try{const r=await fetch("/api/admin/tg",action?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...extra})}:{cache:"no-store"}),d=await r.json();b.style.opacity=1;
  if(!r.ok){toast("⚠️ "+(d.error||"Не вдалося"),true);if(!action)b.innerHTML=`<div class="err">${esc(d.error||"Не вдалося")}</div>`;return}
  window.TGSQL=d.sql||"";const P=d.people||[];
  const l=(ok,i,n,s)=>`<div class="lamp ${ok?"on":"off"}"><span class="li">${i}</span><b>${n}</b><small>${s}</small></div>`;
  b.innerHTML=`<div class="grid g2">${card("✈️ Стан бота",`<div class="lamps">${l(d.hook_ok&&!d.hook_err,"🤖",d.bot?"@"+esc(d.bot):"Бот",d.hook_ok?"підключений":"не підключений")}${l(d.token,"🔑","Токен",d.token?"є":"немає")}${l(d.db,"🔔","Сповіщення",d.db?fmtN(d.watches):"немає таблиць")}${l(d.new_ok,"🌐","Домен",d.new_ok?"працює":"не додано")}</div>
    ${d.hook_err?note("Остання помилка: "+esc(d.hook_err)):""}${d.token?"":note(ADM.public?"Додай у Vercel змінну TELEGRAM_BOT_TOKEN і зроби Redeploy.":"Токен потрібен лише на Vercel: відкрий адмінку на сайті.")}
    ${d.db?"":`${note("Таблиць сповіщень ще немає: скопіюй SQL, встав його в SQL Editor, натисни Run і онови сторінку.")}<div class="acts3"><button onclick="copySql(this)">📋 Скопіювати SQL</button><a class="btnlink" href="${esc(d.sql_url||"")}" target="_blank">Відкрити SQL Editor ↗</a></div>`}
    <div class="acts3">${d.token?`<button class="${d.hook_ok?"gray":""}" onclick="loadTg('setup')">🔌 ${d.hook_ok?"Підключити заново":"Підключити бота"}</button>`:""}${d.adm_link&&d.hook_ok?`<a class="btnlink" href="${esc(d.adm_link)}" target="_blank">🛠 Стати адміном</a>`:""}<a class="btnlink" href="/moved" target="_blank">📡 Сторінка переїзду</a></div>`)}
   ${d.db&&d.token?card("📣 Написати всім у боті",`<textarea id="tgBc" rows="4" placeholder="Текст повідомлення" aria-label="Текст розсилки"></textarea><button class="bigb" onclick="$('tgBc').value.trim()&&confirm('Надіслати це всім у боті (${+d.users||0})?')&&loadTg('broadcast',{text:$('tgBc').value})">📣 Надіслати · ${fmtN(+d.users||0)} ${plural(+d.users||0,"людина","людини","людей")}</button>
    <details class="adv"><summary>Додати адміна за Telegram ID</summary><div class="srow"><input id="tgAdm" class="grow" inputmode="numeric" placeholder="123456789" aria-label="Telegram ID"><button onclick="loadTg('addadmin',{chat:$('tgAdm').value})">Додати</button></div></details>`):""}
   ${P.length?card("👥 Люди в боті",`<div class="ppl">${P.map(x=>{const nm=x.name||"ще не заходив";return `<div class="pp"><span class="av" style="background:hsl(${[...nm].reduce((h,c)=>h*31+c.charCodeAt(0)>>>0,7)%360} 55% 42%)">${esc(nm[0].toUpperCase())}</span><div><b>${x.is_admin||x.owner?"🛠 ":""}${esc(nm)}${x.blocked?" 🚫":x.paused?" ⏸":""}</b><small>${fmtDate(x.last_seen)} · 🎯 ${((x.watch_hits||[])[0]||{}).count||0} · ID ${esc(String(x.chat_id))}</small>
     <div class="wts">${x.watches.map(w=>`<span>${esc(w.emoji||"🔎")} ${esc(w.title)} −${+w.min_discount||0}%</span>`).join("")}${(x.stores||[]).map(s=>`<span>🏪 ${esc(s)}</span>`).join("")}</div>
     <div class="pa"><button class="gray sm" onclick="loadTg('test',{id:'${esc(x.id)}'})">🧪 Тест</button>${x.owner?"":`<button class="gray sm" onclick="loadTg('${x.is_admin?"unadmin":"admin"}',{id:'${esc(x.id)}'})">${x.is_admin?"Зняти адміна":"🛠 Адмін"}</button><button class="gray sm" onclick="confirm('Видалити людину і всі її сповіщення?')&&loadTg('deluser',{id:'${esc(x.id)}'})" aria-label="Видалити">🗑</button>`}</div></div></div>`}).join("")}</div>`,{full:true,r:fmtN(P.length)}):""}</div>`;
  if(d.msg)toast(d.msg)}
 catch(e){b.style.opacity=1;if(!action)b.innerHTML='<div class="err">Не вдалося перевірити бота</div>';else toast("⚠️ Немає зв'язку",true)}}

// ── оновлення бази зараз або за розкладом: працює на сервері, вкладку можна закрити (autoupd.py) ──
let UPD=null,UF=null,updT=0;               // UPD — відповідь сервера; UF — що вибрано у формі
const REP={"":"Один раз",day:"Щодня",week:"Щотижня"},NLIM=[["","Усі"],[500,"500"],[1000,"1000"],[2000,"2000"],[5000,"5000"]];
const kyiv=t=>new Date(t).toLocaleString("uk-UA",{timeZone:"Europe/Kyiv",weekday:"short",day:"numeric",month:"long",hour:"2-digit",minute:"2-digit"});
const wall=t=>{const d=new Date(t+":00Z");return isNaN(d)?"":d.toLocaleString("uk-UA",{timeZone:"UTC",day:"numeric",month:"long",hour:"2-digit",minute:"2-digit"})};
const updWhat=st=>{const v=[...new Set(st.stores.map(k=>st.limits[k]||0))];return `${st.stores.length} ${plural(st.stores.length,"магазин","магазини","магазинів")} · ${v.length>1?"різні ліміти":v[0]?`до ${fmtN(v[0])} тов. з кожного`:"усі товари"}`};
AFTER.db=()=>{UPD=UF=null;updP=0;feedOff();updLoad()};
async function updLoad(){clearTimeout(updT);if(CUR!=="db"||!$("updBox"))return;
 let d;try{d=await getJ("/api/admin/upd")}catch(e){if($("updBox")&&!UPD)$("updBox").innerHTML=`<div class="err">Розклад не завантажився: ${esc(e.message)}</div>`;else updT=setTimeout(updLoad,8000);return}
 updGot(d)}
function updGot(d){if(CUR!=="db"||!$("updBox"))return;const first=!UPD,was=UPD&&UPD.run&&UPD.run.live;UPD=d;
 if(first){const st=((d.plans[0]||d.run||{}).settings)||{},all=ready().map(s=>s.key),t=new Date(d.now+":00Z");t.setUTCDate(t.getUTCDate()+1);
  const lim={...(st.limits||{})},v=[...new Set((st.stores||all).map(k=>lim[k]||""))];
  if(v.length===1)all.forEach(k=>lim[k]=v[0]||null);
  UF={stores:all,limits:lim,n:v.length===1?v[0]:null,when:"at",date:t.toISOString().slice(0,10),time:"03:00",rep:"day",cmp:st.cmp!==false};$("updBox").innerHTML=updHtml()}
 else{$("updRun").innerHTML=updRun();$("updRun").className=d.run&&d.run.live?"":"fin";$("updCmp").innerHTML=updCmp();$("updPlans").innerHTML=updPlans();updBtn()}
 feedAdd(d.run);updSpin();
 const live=d.run&&d.run.live;if(was&&!live){dbInfo();toast("✅ Оновлення бази завершено")}
 clearTimeout(updT);updT=setTimeout(updLoad,d.run&&d.run.live?2000:d.cmp&&d.cmp.busy?8000:30000)}
// дошук для «Порівняння» після оновлення: скільки лишилось і де йде
const updCmp=()=>{const c=UPD.cmp||{};if(!c.on||!(c.busy||c.want))return"";const mac=c.src==="Mac";
 return `<div class="hs ucmpst"><span class="uic">⚖️</span><span class="grow"><b>Дознаходжу товари для порівняння</b><br><small class="mut">${c.busy?(c.left!=null?`лишилось ${fmtN(c.left)} пошуків · `:"")+(mac?"на Mac: не закривай програму, доки не скінчиться":"на сервері"):"почнеться протягом хвилини"}</small></span></div>`};
const updHtml=()=>`<div id="updRun" class="${UPD.run&&UPD.run.live?"":"fin"}">${updRun()}</div><div id="updCmp">${updCmp()}</div><div class="grid g2 updg">${card("🔄 Оновити базу",'<div id="updForm">'+updForm()+"</div>")}<div id="updSide"><div id="feedBox" class="hidden">${card("🛒 Щойно знайдені товари",'<div class="feed" id="feed"></div>',{r:'<span id="feedN"></span>'})}</div>${card("🕒 Заплановано",`<div id="updPlans">${updPlans()}</div>`,{r:"за київським часом"})}</div></div>`;
// ── фото товарів, які щойно знайшов парсер: нові стають угору, старі з'їжджають униз ──
const FEED_MAX=40;let FQ=[],FSEEN=new Set(),feedT=0;       // FQ — ще не показані
function feedOff(){clearInterval(feedT);feedT=0;FQ=[];FSEEN=new Set()}
function feedAdd(r){const L=((r||{}).fresh||[]).filter(x=>x.k&&x.i&&!FSEEN.has(x.k)&&FSEEN.add(x.k)),b=$("feedBox");if(!b)return;
 if(L.length||r&&r.live)b.classList.remove("hidden");
 if(!$("feed").children.length&&!L.length)$("feed").innerHTML='<p class="mut c fw">Чекаю перші товари…</p>';
 $("feedN").textContent=r&&r.live?"наживо":"оновлення завершено";
 if(L.length)FQ=[...FQ,...L].slice(-FEED_MAX);            // знаходить швидше, ніж встигаєш побачити: показуємо найсвіжіші
 if(FQ.length&&!feedT){feedStep();feedT=setInterval(feedStep,600)}}
function feedStep(){const f=$("feed");if(!f||!FQ.length){clearInterval(feedT);feedT=0;return}
 const still=matchMedia("(prefers-reduced-motion:reduce)").matches||document.hidden,was=new Map([...f.children].map(e=>[e,[e.offsetLeft,e.offsetTop]]));
 const w=f.querySelector(".fw");if(w)w.remove();
 FQ.splice(0,5).forEach(x=>{const a=document.createElement("a"),im=new Image();a.className="fi";a.title=`${x.n||""} · ${x.s||""}${x.p?` · ${fmtN(x.p)} грн`:""}`;
  if(/^https?:/.test(x.u||"")){a.href=x.u;a.target="_blank";a.rel="noopener"}
  im.alt=x.n||"";im.decoding="async";im.onerror=()=>{if(im.dataset.o){im.replaceWith("🛍")}else{im.dataset.o=1;im.src=x.i}};
  im.src=/^https?:/.test(x.i)?"https://wsrv.nl/?url="+encodeURIComponent(x.i)+"&w=200&h=200&fit=inside&we&output=webp&q=80":x.i;
  a.innerHTML=shopLogo(x.s||"?");a.prepend(im);f.prepend(a)});
 while(f.children.length>FEED_MAX)f.lastChild.remove();
 if(!still)[...f.children].forEach(e=>{const o=was.get(e);if(!o)e.animate([{opacity:0,transform:"translateY(-24px) scale(.8)"},{opacity:1,transform:"none"}],{duration:420,easing:"ease-out"});
  else if(o[0]!==e.offsetLeft||o[1]!==e.offsetTop)e.animate([{transform:`translate(${o[0]-e.offsetLeft}px,${o[1]-e.offsetTop}px)`},{transform:"none"}],{duration:420,easing:"ease-out"})})}
function updForm(){const f=UF,n=f.stores.length,all=ready(),mac=all.filter(s=>(UPD.blocked.includes(s.key)||!UPD.here)&&f.stores.includes(s.key)),w=UPD.worker||{};
 return `<div class="ul">Скільки товарів брати з кожного магазину</div>
 <div class="uchips" role="group" aria-label="Скільки товарів з кожного магазину">${NLIM.map(([v,t])=>`<button class="${f.n===v?"on":""}" aria-pressed="${f.n===v}" onclick="updN(${v||"''"})">${t}</button>`).join("")}<input type="number" id="updN" min="1" step="100" inputmode="numeric" placeholder="своє число" aria-label="Своє число товарів для всіх магазинів" value="${f.n&&!NLIM.some(x=>x[0]===f.n)?f.n:""}" oninput="updOwn(this.value)"></div>
 <p class="mut" id="updHint">${updHint()}</p>
 <details class="adv" id="updSt" ${f.open?"open":""} ontoggle="UF.open=this.open"><summary>Магазини: <b id="updCnt">${n===all.length?"усі "+n:n+" з "+all.length}</b></summary>
  <div class="ulinks"><button class="gray sm" onclick="updAll(true)">Вибрати всі</button><button class="gray sm" onclick="updAll(false)">Зняти всі</button></div>
  <div class="lgrid" id="updGrid">${all.map(s=>`<label class="lrow" style="--c:${s.color}"><input type="checkbox" value="${s.key}" ${f.stores.includes(s.key)?"checked":""} onchange="updStore(this)">${shopLogo(s.name)}<span class="lname">${esc(s.name)}</span><input type="number" class="lnum" min="1" step="100" inputmode="numeric" placeholder="усі" value="${f.limits[s.key]||""}" aria-label="Скільки товарів: ${esc(s.name)}" oninput="updOne('${s.key}',this.value)"></label>`).join("")}</div></details>
 <div class="ul">Коли</div>
 <div class="seg useg"><button class="${f.when==="now"?"on":""}" aria-pressed="${f.when==="now"}" onclick="updSet('when','now')">⚡ Зараз</button><button class="${f.when==="at"?"on":""}" aria-pressed="${f.when==="at"}" onclick="updSet('when','at')">📅 Дата й час</button></div>
 ${f.when==="at"?`<div class="udt"><label>Дата<input type="date" value="${f.date}" min="${UPD.now.slice(0,10)}" onchange="UF.date=this.value;updBtn()"></label><label>Час<input type="time" value="${f.time}" onchange="UF.time=this.value;updBtn()"></label></div>
 <div class="seg useg">${Object.entries(REP).map(([k,t])=>`<button class="${f.rep===k?"on":""}" aria-pressed="${f.rep===k}" onclick="updSet('rep','${k}')">${t}</button>`).join("")}</div>`:""}
 <label class="chkline ucmp"><input type="checkbox" ${f.cmp?"checked":""} onchange="UF.cmp=this.checked"><span>⚖️ Ще дознайти товари для порівняння<br><small class="mut">після оновлення шукає ці самі товари АТБ у Сільпо, Форі, Varus, Рукавичці, Ашані й Епіцентрі</small></span></label>
 <button class="bigb" id="updGo" onclick="updSave()">${updGoT()}</button>
 ${!UPD.here?`<p class="mut">🖥 Оновлення, запущене звідси, робить ця програма на Mac${f.cmp?", разом із дошуком для порівняння":""}, Vercel на нього не витрачається. Не закривай програму, доки не скінчиться. Заплановане за датою робить сервер Vercel.</p>`:mac.length?`<p class="mut">${w.online?"🟢":"⚪️"} ${mac.map(s=>esc(s.name)).join(", ")}: ці сайти не пускають сервер, їх оновить програма на Mac. ${w.online?"Вона зараз на зв'язку.":"Зараз вона вимкнена, тож вони оновляться, коли запустиш naradari.command."}</p>`:""}`}
const updHint=()=>UF.n===null?"Для магазинів задано різні числа.":UF.n?`У базі буде до ${fmtN(UF.n)} товарів кожного магазину. Решта його товарів із бази зникне.`:"Програма збере всі акційні товари, які є на сайтах.";
const updGoT=()=>UF.when==="now"?"🔄 Оновити зараз":UF.date&&UF.time?`🕒 Запланувати: ${wall(UF.date+"T"+UF.time)}`:"🕒 Вибери дату й час";
function updBtn(){const b=$("updGo");if(!b)return;b.textContent=updGoT();b.disabled=!UF.stores.length||UF.when==="now"&&!!(UPD.run&&UPD.run.live)||UF.when==="at"&&!(UF.date&&UF.time)}
const updDraw=()=>{$("updForm").innerHTML=updForm();updBtn()};
function updSet(k,v){UF[k]=v;updDraw()}
function updFill(v){UF.n=v;ready().forEach(s=>UF.limits[s.key]=v||null)}
function updN(v){updFill(v);updDraw()}
function updOwn(v){v=Math.floor(+v);updFill(v>0?v:"");$("updGrid").querySelectorAll(".lnum").forEach(i=>i.value=UF.n);$("updHint").textContent=updHint();
 $("updForm").querySelectorAll(".uchips button").forEach((b,i)=>{b.classList.toggle("on",NLIM[i][0]===UF.n);b.setAttribute("aria-pressed",NLIM[i][0]===UF.n)})}
function updOne(k,v){v=Math.floor(+v);UF.limits[k]=v>0?v:null;const s=[...new Set(UF.stores.map(x=>UF.limits[x]||""))];UF.n=s.length===1?s[0]:null;$("updHint").textContent=updHint();
 $("updN").value=UF.n&&!NLIM.some(x=>x[0]===UF.n)?UF.n:"";$("updForm").querySelectorAll(".uchips button").forEach((b,i)=>{b.classList.toggle("on",NLIM[i][0]===UF.n);b.setAttribute("aria-pressed",NLIM[i][0]===UF.n)})}
function updStore(c){UF.stores=ready().map(s=>s.key).filter(k=>k===c.value?c.checked:UF.stores.includes(k));$("updCnt").textContent=UF.stores.length===ready().length?"усі "+UF.stores.length:UF.stores.length+" з "+ready().length;updBtn()}
function updAll(on){UF.stores=on?ready().map(s=>s.key):[];updDraw()}
const updPlans=()=>UPD.plans.length?UPD.plans.map(p=>`<div class="hs upl"><span class="uic">${p.rep?"🔁":"📅"}</span><span class="grow"><b>${esc(kyiv(p.at))}</b><br><small class="mut">${REP[p.rep]} · ${updWhat(p.settings)}</small></span><button class="gray sm" onclick="updDel('${esc(p.id)}')" aria-label="Скасувати оновлення ${esc(kyiv(p.at))}">🗑</button></div>`).join(""):'<div class="empty">🕒<p>Поки нічого. Вибери дату й час, і база оновиться сама, навіть коли адмінка закрита.</p></div>';
// скільки товарів чекаємо від магазину: виставлений ліміт, а без ліміту — стільки, скільки його товарів було в базі
const updGoal=t=>+((UPD.run.settings||{}).limits||{})[t.store]||0;
function updProg(own){let a=0,b=0;own.forEach(t=>{const got=(t.result||{}).products||0,lim=updGoal(t),g=lim||((ADM.db||{}).stores||{})[(storeBy(t.store)||{}).name]||500;
  b+=g;a+=t.status==="done"||t.status==="error"?g:Math.min(got,g*(lim?1:.95))});return b?a/b:0}      // магазин завершив — його частина повна, навіть якщо товарів менше за ліміт
let updP=0;
function updSpin(){const c=document.querySelector("#updRun .ring circle+circle");if(!c)return;const to=c.getAttribute("stroke-dasharray"),L=2*Math.PI*42;
 if(!matchMedia("(prefers-reduced-motion:reduce)").matches&&updP<updSpin.p)c.animate([{strokeDasharray:`${updP*L} ${L}`},{strokeDasharray:to}],{duration:900,easing:"ease-out"});updP=updSpin.p}
function updRun(){const r=UPD.run;if(!r||!r.tasks||!r.tasks.length)return"";const T=[];
 r.tasks.forEach(t=>t.kind==="auto"?T.push(t):(t.stores||[]).forEach(k=>{const[n,s]=(t.per||{})[k]||[0];T.push({store:k,status:t.status==="taken"&&(s==="done"||s==="err")?(s==="done"?"done":"error"):t.status,mac:true,result:{products:n}})}));
 const own=T.filter(t=>!t.mac||t.status!=="queued"||!UPD.here),fin=own.filter(t=>!["queued","taken"].includes(t.status)).length,live=!!r.live,onMac=T.some(t=>t.mac&&t.status==="taken"),sum=own.reduce((s,t)=>s+((t.result||{}).products||0),0),ord=ready().map(s=>s.key);
 const lab=t=>t.mac?({queued:"чекає Mac",taken:"на Mac",done:"✅ на Mac"})[t.status]||"⚠️ на Mac":t.status==="queued"?((t.result||{}).products?"⏳ продовжить":"в черзі"):t.status==="taken"?"⏳ збирає":t.status==="done"?((t.result||{}).note?"⚠️ не все":"✅ готово"):t.status==="cancelled"?"⏹ зупинено":"⚠️ не вийшло";
 const pr=updSpin.p=updProg(own),goal=own.length===1?updGoal(own[0]):0,pc=live?Math.min(99,Math.floor(pr*100)):Math.round(pr*100),tov=n=>plural(n,"товар","товари","товарів");
 return `<div style="margin-bottom:16px">${card(live?"⏳ Йде оновлення":"📦 Останнє оновлення",`<div class="limr">${ring(pr,`<b>${pc}%</b><small>${fin} з ${own.length} маг.</small>`,"#16a34a",112)}<div><b class="usum">${fmtN(sum)} ${live&&goal?`з ${fmtN(goal)} товарів`:tov(sum)}</b><p class="mut">${live?(onMac?"Працює програма на Mac: не закривай її, доки не скінчиться. Сторінку можна закрити.":own.some(t=>t.mac)?"Чекає програму на Mac.":"Працює на сервері, сторінку можна закрити."):r.finished_at?`${esc(kyiv(r.started_at))}, тривало ${fmtDur((new Date(r.finished_at)-new Date(r.started_at))/1000)}`:esc(kyiv(r.started_at))}</p>${live?'<button class="gray sm" onclick="updStop()">⏹ Зупинити</button>':""}</div></div>
  <details class="adv" ${live||UPD.open?"open":""} ontoggle="UPD.open=this.open"><summary>По магазинах</summary><div class="ust">${T.sort((a,b)=>ord.indexOf(a.store)-ord.indexOf(b.store)).map(t=>{const s=storeBy(t.store)||{name:t.store},x=t.result||{};return `<div title="${esc(x.note||"")}">${shopLogo(s.name)}<span><b>${esc(s.name)}</b><small>${t.mac&&!x.products?"":fmtN(x.products||0)+(live&&updGoal(t)&&["queued","taken"].includes(t.status)?" з "+fmtN(updGoal(t)):"")+" · "}${lab(t)}</small>${x.note&&t.status!=="cancelled"?`<small class="mut">${esc(x.note)}</small>`:""}</span></div>`}).join("")}</div></details>`,{full:true})}</div>`}
async function updSave(){const f=UF,b=$("updGo");if(f.when==="now"&&!confirm("Почати оновлення бази зараз?"))return;b.disabled=true;
 const settings={stores:f.stores,limits:Object.fromEntries(f.stores.map(k=>[k,f.limits[k]||null])),cmp:!!f.cmp};
 const d=await post("/api/admin/upd",f.when==="now"?{action:"now",settings}:{action:"add",at:f.date+"T"+f.time,rep:f.rep,settings},f.when==="now"?"Почнеться протягом хвилини":"Заплановано");
 if(d)updGot(d);else updBtn()}
async function updDel(id){if(!confirm("Скасувати це оновлення?"))return;const d=await post("/api/admin/upd",{action:"del",id},"Скасовано");if(d)updGot(d)}
async function updStop(){if(!confirm("Зупинити оновлення? Магазини, які вже готові, лишаться оновленими."))return;const d=await post("/api/admin/upd",{action:"stop"},"Зупиняю");if(d)updGot(d)}
// ── база й сервер ──
PAGE.db=a=>{const s=a.supa||{},g=(a.site||{}).gh_token;
 return `${s.key?`<div id="updBox">${UPD?updHtml():'<div class="wait">Завантажую розклад…</div>'}</div>`:""}<div class="grid g2">${card("🗄 База в Supabase",`<div class="hero"><span class="big">${s.key?"🟢":"🔴"}</span><b>${s.key?"На зв'язку":s.url?"Немає секретного ключа":"Не налаштовано"}</b><small>${fmtN((a.db||{}).count)} товарів${s.last?" · перенесено "+fmtDate(s.last):""}</small></div>
   <div class="acts3"><button onclick="supaTest()">🔌 Перевірити</button><button class="gray" onclick="supaPush()">☁️ Перенести базу</button>${s.url?`<a class="btnlink" target="_blank" rel="noopener" href="https://supabase.com/dashboard/project/${esc(s.url.split("//")[1].split(".")[0])}/editor">Відкрити Supabase ↗</a>`:""}</div><div class="mut c" id="supaMsg"></div><div id="supaTest" class="stest"></div>
   ${s.key&&!a.public?"":`<details class="adv" ${s.key?"":"open"}><summary>Секретний ключ</summary>${a.public?'<p class="mut">На Vercel ключ додається в Settings → Environment Variables як SUPABASE_SERVICE_KEY.</p>':""}<div class="srow"><input id="supaKey" class="grow" type="password" autocomplete="off" placeholder="sb_secret_… або eyJ…" aria-label="Секретний ключ Supabase"><button onclick="saveSupa()">💾 Зберегти</button></div><span class="mut" id="supaSaved"></span></details>`}`)}
 ${card("📤 Файл бази на GitHub",`<div class="hero"><span class="big">${g?"🟢":"⚪️"}</span><b>${g?"Токен є":"Немає токена"}</b><small id="pubMsg">${g?"можна викласти базу файлом":"без нього файл не викладеться"}</small></div><div class="acts3"><button class="gray" onclick="publishDb()">📤 Викласти зараз</button></div>
   ${a.gh_env?"":`<details class="adv"><summary>GitHub-токен</summary><p class="mut">Fine-grained, репозиторій atb-loot-parser, Contents: Read and write.</p><div class="srow"><input id="ghTok" class="grow" type="password" autocomplete="off" placeholder="github_pat_…" aria-label="GitHub-токен"><button onclick="saveGh()">💾 Зберегти</button></div><span class="mut" id="ghSaved"></span></details>`}`)}</div>`};
async function clearDb(){const sc=$("clScope").value,st=$("clStore").value;
 const what=sc==="all"?"УСЮ базу":sc==="store"?`усі товари магазину «${st}»`:"товари без ціни або назви";
 const ok=prompt(`Буде видалено ${what} (і з Supabase теж). Резервна копія збережеться файлом.\n\nЩоб підтвердити, напиши: ОЧИСТИТИ`);
 if(ok!=="ОЧИСТИТИ"){$("clMsg").textContent="Скасовано";return}
 $("clMsg").textContent="Очищаю…";
 try{const r=await fetch("/api/admin/db/clear",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({scope:sc,store:st,confirm:ok})});
  const d=await r.json();$("clMsg").textContent=r.ok?"✅ "+d.msg:"⚠ "+d.error}catch(e){$("clMsg").textContent="⚠ "+e}}
async function supaTest(){const box=$("supaTest");box.innerHTML='<div class="info">Перевіряю…</div>';
 const rows=[];
 try{const t=performance.now(),r=await fetch("/api/db/showcase?v=test"+Date.now()),d=r.ok?await r.json():null;
  rows.push({name:"Сайт → сервер → база (як бачать покупці)",ok:r.ok,ms:Math.round(performance.now()-t),msg:r.ok?`вітрина відповідає, магазинів: ${new Set(d.rows.map(x=>x.store)).size}`:"помилка "+r.status})}
 catch(e){rows.push({name:"Сайт → сервер → база",ok:false,ms:0,msg:String(e)})}
 try{const d=await (await fetch("/api/admin/supabase/test")).json();rows.push(...d.checks.map(c=>({...c,name:"Сервер: "+c.name})))}
 catch(e){rows.push({name:"Сервер",ok:false,ms:0,msg:String(e)})}
 box.innerHTML=rows.map(c=>`<div class="${c.ok?"ok":"bad"}">${c.ok?"✅":"❌"} <b>${esc(c.name)}</b> — ${esc(c.msg)} <small>${c.ms} мс</small></div>`).join("")}
async function supaPush(){$("supaMsg").textContent="Переношу… (до хвилини)";
 try{const r=await fetch("/api/admin/supabase/push",{method:"POST"});const d=await r.json();$("supaMsg").textContent=r.ok?"✅ "+d.msg:"⚠ "+d.error}catch(e){$("supaMsg").textContent="⚠ "+e}}
async function saveSupa(){const k=$("supaKey").value.trim();if(!k){$("supaSaved").textContent="Встав ключ";return}
 try{const r=await fetch("/api/admin/supabase",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({key:k})});const d=await r.json();
  $("supaSaved").textContent=r.ok?"✓ "+d.msg:"⚠ "+d.error;$("supaKey").value="";if(r.ok)setTimeout(loadAdmin,1500)}catch(e){$("supaSaved").textContent="⚠ "+e}}
async function copySql(b){try{await navigator.clipboard.writeText(window.TGSQL||"");b.textContent="✅ Скопійовано"}catch(e){const t=document.createElement("textarea");t.value=window.TGSQL||"";document.body.appendChild(t);t.select();document.execCommand("copy");t.remove();b.textContent="✅ Скопійовано"}}
async function publishDb(){$("pubMsg").textContent="Викладаю… (до хвилини)";
 try{const r=await fetch("/api/admin/publish",{method:"POST"});const d=await r.json();$("pubMsg").textContent=r.ok?"✅ "+d.msg:"⚠ "+d.error}catch(e){$("pubMsg").textContent="⚠ "+e}}
async function saveGh(){const t=$("ghTok").value.trim();if(!t){$("ghSaved").textContent="Встав токен";return}
 await fetch("/api/admin/gh_token",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:t})});$("ghSaved").textContent="✓ Збережено";$("ghTok").value="";loadAdmin()}
async function delCustom(k,n){if(!confirm(`Видалити магазин «${n}»? Товари в базі лишаться.`))return;await fetch("/api/stores/custom/"+encodeURIComponent(k),{method:"DELETE"});loadAdmin();loadStores()}

// ── журнал ──
const LGI={info:"ℹ️",warn:"⚠️",error:"❌"};
PAGE.log=()=>card("",`<div class="lgb"><span class="seg" id="lgS">${[["","Усе"],["warn","⚠️ Попередження"],["error","❌ Помилки"]].map(([k,n])=>`<button class="${k===LGL?"on":""}" onclick="LGL='${k}';loadLogs()">${n}</button>`).join("")}</span>
  <input id="lgQ" type="search" placeholder="🔎 Пошук" aria-label="Пошук у журналі" onkeydown="if(event.key==='Enter')loadLogs()"><input id="lgJob" placeholder="ID задачі" aria-label="ID задачі" onkeydown="if(event.key==='Enter')loadLogs()" style="width:110px">
  <label class="chk"><input type="checkbox" id="lgAuto" onchange="logAuto()"> Наживо</label><button class="gray" onclick="clearLogs()" aria-label="Очистити журнал">🧹</button></div><div class="mut" id="lgInfo"></div><div id="logBox"><div class="wait">Завантажую…</div></div>`);
let LGL="";
AFTER.log=()=>loadLogs();
async function loadLogs(){const box=$("logBox");if(!box)return;$("lgS").querySelectorAll("button").forEach((b,i)=>b.classList.toggle("on",["","warn","error"][i]===LGL));
 try{const d=await getJ("/api/admin/logs?"+new URLSearchParams({level:LGL,q:$("lgQ").value.trim(),job:$("lgJob").value.trim(),limit:300})),L=d.items||[];if(!$("logBox"))return;
  $("lgInfo").textContent=`${L.length} ${plural(L.length,"запис","записи","записів")}`;
  box.innerHTML=L.length?L.map(r=>{const det=(r.ctx&&Object.keys(r.ctx).length?JSON.stringify(r.ctx,null,1):"")+(r.tb?"\n\n"+r.tb:"");
   return `<div class="lr lv-${esc(r.level)}"><span>${LGI[r.level]||"•"}</span><div>${esc(r.msg)}${det?`<details><summary>подробиці</summary><pre>${esc(det)}</pre></details>`:""}<small>${esc(new Date(r.t).toLocaleString("uk-UA",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"}))} · ${esc(r.src||"")}${r.job?` · <a href="#" onclick="$('lgJob').value='${esc(r.job)}';loadLogs();return false">задача ${esc(r.job)}</a>`:""}</small></div></div>`}).join(""):'<div class="empty">✨<p>Порожньо</p></div>'}
 catch(e){box.innerHTML=`<div class="err">Журнал не завантажився: ${esc(e.message)}</div>`}}
function logAuto(){clearInterval(lgT);if($("lgAuto").checked)lgT=setInterval(()=>{if(!$("logBox"))return clearInterval(lgT);loadLogs()},5000)}
async function clearLogs(){if(!confirm("Очистити весь журнал?"))return;if(await post("/api/admin/logs/clear",{},"Журнал очищено"))loadLogs()}

// ── очищення ──
let CLS="junk";
PAGE.clear=a=>{const o=(k,i,t,s)=>`<button class="ko ${CLS===k?"on":""}" role="radio" aria-checked="${CLS===k}" onclick="CLS='${k}';$('admin').innerHTML=PAGE.clear(ADM)"><span class="kp">${i}</span><b>${t}</b><small>${s}</small></button>`;
 return `<div class="grid">${card("🧹 Що очистити",`<div class="kos" role="radiogroup" aria-label="Що очистити">${o("junk","🧹","Сміття","товари без ціни або назви")}${o("store","🏪","Один магазин","усі його товари")}${o("all","💣","Уся база","сайт стане порожнім")}</div>
 <input type="hidden" id="clScope" value="${CLS}"><div class="${CLS==="store"?"":"hidden"}" style="margin-top:14px"><select id="clStore" aria-label="Магазин">${(a.stores||[]).map(s=>`<option>${esc(s.name)}</option>`).join("")}</select></div>
 <button class="bigb red" onclick="clearDb()">🗑 Очистити</button><div class="mut c" id="clMsg"></div><p class="mut c">Перед очищенням спитаю ще раз. ${a.public?"На сайті повернути товари можна лише новим оновленням.":"Копія бази збережеться файлом у папці проєкту."}</p>`,{full:true})}</div>`};

// ── старт ──
if(history.state&&history.state.menu)history.replaceState(null,"");
history.replaceState(null,"","#"+(location.hash.slice(1)||"main"));
dbInfo();
loadStores().catch(()=>{}).finally(()=>go(location.hash.slice(1),false));
