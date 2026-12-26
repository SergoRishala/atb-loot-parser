let rows=[],byKey=new Map(),sortKey=null,sortDir=1,current=null,token=0,curJob=null,siteCats=[];
let STORES=[],promosBy={},storeSel="atb";
try{storeSel=localStorage.getItem("store")||"atb"}catch(e){}
const cols=[["image","Фото"],["name","Назва товару"],["old_price","Стара ціна"],["new_price","Нова ціна"],
 ["discount","% знижки"],["volume","Об'єм"],["unit_price","Ціна за од."],["subcategory","Категорія"],
 ["promo","Акція"],["store","Магазин"],["cart","🛒"]];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=v=>v==null?"—":v.toFixed(2);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const $=id=>document.getElementById(id);
const setHH=()=>document.documentElement.style.setProperty("--hh",$("hdr").offsetHeight+"px");
addEventListener("resize",setHH);setHH();

async function api(url,body){
 const r=await fetch(url,body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{});
 const d=await r.json();if(d.error)throw new Error(d.error);return d;
}
const ready=()=>STORES.filter(s=>s.ready);
const storeBy=k=>STORES.find(s=>s.key===k);
const storeColor=name=>(STORES.find(s=>s.name===name)||{color:"#666"}).color;

// ── головна (без лічильників — щоб не вантажити процесор) ──
function plural(n,a,b,c){n=Math.abs(n)%100;const m=n%10;return n>10&&n<20?c:m===1?a:m>=2&&m<=4?b:c}
const fmtN=n=>Number(n||0).toLocaleString("uk-UA");
async function loadStores(){
 STORES=await api("/api/stores");
 $("sqs").innerHTML='<option value="all">🛒 Усі магазини</option>'+GROUPS.map(g=>`<option value="g:${g.k}">${g.e} ${g.n}</option>`).join("")+ready().filter(s=>s.key!=="simi").map(s=>`<option value="${s.key}">${s.emoji} ${esc(s.name)}</option>`).join("");
 if(storeSel!=="all"&&!storeBy(storeSel))storeSel="atb";
 selectStore(storeSel);
}
// які групи показувати на головній (можна кілька: напр. Продукти + Товари)
let HG=["food","goods","beauty"];try{const v=JSON.parse(localStorage.getItem("homeGroups")||"null");if(Array.isArray(v)&&v.length)HG=v}catch(e){}
const inHG=k=>HG.includes(groupOfKey(k));
function toggleHG(k){
 const i=HG.indexOf(k);if(i<0)HG.push(k);else if(HG.length>1)HG.splice(i,1);
 HG=GROUPS.map(g=>g.k).filter(x=>HG.includes(x));
 try{localStorage.setItem("homeGroups",JSON.stringify(HG))}catch(e){}
 if(storeSel!=="all"&&!inHG(storeSel))storeSel="all";
 renderTabs();renderHome();
}
function renderTabs(){
 $("groups").innerHTML='<span class="gl">Показувати:</span>'+GROUPS.map(g=>`<button class="${HG.includes(g.k)?"on":""}" onclick="toggleHG('${g.k}')">${g.e} ${g.n}<small>${g.keys.map(k=>(storeBy(k)||{}).name).filter(Boolean).join(", ")}</small></button>`).join("")+
  '<span class="info gh">можна обрати кілька</span>';
 $("stores").innerHTML=STORES.filter(s=>inHG(s.key)).map(s=>`<button data-s="${s.key}" class="${s.ready?"":"soon"} ${storeSel===s.key?"on":""}"><span class="t">${s.emoji} ${esc(s.name)}</span>${s.ready?"":"<small>скоро</small>"}</button>`).join("")+
  `<button data-s="all" class="${storeSel==="all"?"on":""}"><span class="t">🛒 Всі</span></button>`;
 $("stores").querySelectorAll("button").forEach(b=>b.onclick=()=>selectStore(b.dataset.s));
}
function selectStore(k){
 if(k!=="all"&&STORES.length&&!inHG(k))k="all";
 storeSel=k;try{localStorage.setItem("store",k)}catch(e){}
 if(k!=="all"){const s=storeBy(k);if(s&&s.ready&&promosBy[k]===undefined)loadStorePromos(k)}
 renderTabs();renderHome();
}
async function loadStorePromos(k){
 promosBy[k]=null;renderHome();
 try{promosBy[k]=await api(`/api/promos?store=${k}`)}catch(e){promosBy[k]={error:e.message}}
 if(storeSel===k)renderHome();
}
function bigCard(keys,title,sub,bg){
 return `<div class="promo big" style="background:${bg}" data-all="${keys.join(",")}"><b>${esc(title)}</b>${sub?`<small>${sub}</small>`:""}</div>`;
}
function promoCard(s,x,i){
 return `<div class="promo" data-store="${s.key}" data-i="${i}">
  ${x.image?`<img src="${esc(x.image)}" loading="lazy" alt="">`:`<div class="ph" style="background:linear-gradient(135deg,${s.color},${s.color}cc)"><span>${s.emoji}</span>${esc(x.title)}</div>`}
  <div class="pbody"><div class="ptitle">${esc(x.title)}</div>${x.dates?`<div class="pdates">${esc(x.dates)}</div>`:""}</div></div>`;
}
function storeBlock(s){
 const p=promosBy[s.key];
 let h=bigCard([s.key],`Усі товари з усіх акцій ${s.name}`,"",s.color);
 if(p===null||p===undefined)h+='<div class="wait">Завантажую акції…</div>';
 else if(p.error)h+=`<div class="err">${esc(s.name)}: ${esc(p.error)}</div>`;
 else h+=p.map((x,i)=>promoCard(s,x,i)).join("");
 return `<div class="grid">${h}</div>`;
}
function storeCard(s){
 return `<div class="promo scard" data-goto="${s.key}">
  <div class="ph" style="background:linear-gradient(135deg,${s.color},${s.color}bb)"><span>${s.emoji}</span>${esc(s.name)}</div>
  <div class="pbody"><div class="ptitle">${esc(s.name)}</div><div class="pdates">відкрити акції →</div></div></div>`;
}
function renderHome(){
 const box=$("promos");
 if(!STORES.length){box.innerHTML='<div class="wait">Завантаження…</div>';return}
 let h="";
 if(storeSel==="all"){
  const r=ready().filter(s=>inHG(s.key)),gs=GROUPS.filter(g=>HG.includes(g.k));
  const gn=gs.map(g=>g.n).join(" + ");
  h=`<div class="grid">${bigCard(r.map(s=>s.key),gs.length===GROUPS.length?"Усі товари з усіх магазинів":`Усі: ${gn}`,'<span class="chip light">⚡ паралельно</span>',
   `linear-gradient(135deg,${r.map(s=>s.color).join(",")})`)}`+
   (gs.length>1?gs.map(g=>{const rs=r.filter(s=>g.keys.includes(s.key));return rs.length?bigCard(rs.map(s=>s.key),`${g.e} Усі ${g.n.toLowerCase()}`,
    `<span class="chip light">${rs.map(s=>esc(s.name)).join(" · ")}</span>`,`linear-gradient(135deg,${rs.map(s=>s.color).join(",")}${rs.length<2?",#333":""})`):""}).join(""):"")+
   `${r.map(storeCard).join("")}</div>`;
 }else{
  const s=storeBy(storeSel);
  if(!s.ready)h=`<div class="note"><b>${s.emoji} ${esc(s.name)}</b> ще не підключено.<br>
   Можеш уже зараз вставити посилання на сторінку з товарами ${esc(s.name)} у «Пошук 3» — спрацює універсальний парсер.</div>`;
  else h=storeBlock(s);
 }
 box.innerHTML=h;
 box.querySelectorAll(".promo[data-store]").forEach(el=>el.onclick=()=>{
  const s=storeBy(el.dataset.store),p=promosBy[s.key][+el.dataset.i];openPromo(s,p)});
 box.querySelectorAll(".promo[data-all]").forEach(el=>el.onclick=()=>openStores(el.dataset.all.split(",")));
 box.querySelectorAll(".promo[data-goto]").forEach(el=>el.onclick=()=>selectStore(el.dataset.goto));
}

// ── експорт / імпорт JSON ──
function download(name,text,type){
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
const safeName=()=>($("ptitle").textContent||"tovary").replace(/[^\wа-яіїєґ]+/gi,"_").slice(0,60);
function exportJson(){
 if(!rows.length){alert("Немає товарів для експорту");return}
 const data={app:"atb_parser",version:1,exported:new Date().toISOString(),title:$("ptitle").textContent,count:rows.length,products:rows};
 download(`${safeName()}.json`,JSON.stringify(data,null,1),"application/json");
}
function pickImport(){$("importFile").value="";$("importFile").click()}
function normRow(r){
 r.key=r.key||r.url||((r.store||"")+r.name);
 ["promo","store","category","subcategory","category_url","subcategory_url","volume","unit_label","image","url"].forEach(k=>{if(r[k]==null)r[k]=""});
 return r;
}
// показати готовий список товарів (з файлу або з бази) у таблиці
function showRows(list,{title,stage,log,merge=false,kind="import",src=null}){
 token++;cancelJob();current={params:{type:kind},title,src};
 $("reparse").classList.toggle("hidden",!src);
 showSec("view");
 if(!merge){rows=[];VIEW=[];byKey=new Map();sortKey=null;$("log").innerHTML="";resetDataFilters();$("out").innerHTML="";scrollTo(0,0)}
 let added=0;
 for(const r of list){
  if(!r||!r.name)continue;
  normRow(r);
  if(byKey.has(r.key))continue;
  rows.push(r);byKey.set(r.key,r);added++;
 }
 $("ptitle").textContent=merge?$("ptitle").textContent+" + "+title:title;
 showStats({status:"done",stats:{products:rows.length,products_raw:rows.length,products_total:rows.length},per:[]},Date.now());
 $("stage").textContent=stage;
 if(log)addLog([{t:new Date().toLocaleTimeString("uk-UA"),m:log.replace("{added}",added).replace("{skipped}",list.length-added)}]);
 buildCatFilter();buildStoreFilter();fillCatList();renderStop({status:"done"});updateLive({status:"done"});
 if(rows.length)render();else $("out").innerHTML=`<div class="note">${kind==="db"?"База поки порожня. Натисни «🔄 Оновити всі товари» — програма збере товари з усіх магазинів і збереже їх у базі (Supabase).":"У файлі немає товарів."}</div>`;
 return added;
}
async function importJson(file){
 if(!file)return;
 let data;
 try{data=JSON.parse(await file.text())}catch(e){alert("Це не схоже на JSON-файл: "+e.message);return}
 const list=Array.isArray(data)?data:(data&&Array.isArray(data.products)?data.products:null);
 if(!list){alert("У файлі немає списку товарів (очікується поле products)");return}
 const merge=!$("view").classList.contains("hidden")&&rows.length&&confirm(`Додати ${list.length} товарів до вже відкритих (${rows.length})?\nСкасувати — відкрити тільки файл.`);
 const when=data.exported||data.updated;
 showRows(list,{merge,title:data.title?`${data.title} (з файлу)`:file.name,
  stage:`📂 Імпортовано з файлу ${file.name}`+(when?` (збережено ${fmtDate(when)})`:""),
  log:`Імпорт: ${file.name} — додано {added}, пропущено {skipped}`});
}

// ── база товарів tovars.json ──
const fmtDate=d=>d?new Date(d).toLocaleString("uk-UA",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}):"ще ніколи";
let DB={},dbTimer=0;
async function dbInfo(){
 clearTimeout(dbTimer);
 try{DB=await api("/api/db/info")}catch(e){DB={}}
 const b=$("dbBadge");
 if(DB.update_job)b.innerHTML=`<b>⏳ Оновлення бази…</b> зібрано ${fmtN(DB.update_products)} тов.`;
 else b.innerHTML=`<b>🗂 База:</b> ${fmtN(DB.count)} тов. · ${fmtDate(DB.updated)}`+(DB.next_auto?`<br><span>авто: ${fmtDate(DB.next_auto)}</span>`:"");
 b.title=`Файл ${DB.file||"tovars.json"}${DB.size?` · ${(DB.size/1048576).toFixed(1)} МБ`:""}\nНатисни, щоб відкрити базу`;
 dbTimer=setTimeout(dbInfo,DB.update_job?5000:60000);
 return DB;
}
// ── товари з бази тримаємо в пам'яті сторінки: переходи між вкладками нічого не парсять ──
let DBP=null,DBP_STAMP=null,dbLoading=null;
async function getDb(){
 await dbInfo();
 if(DBP&&DBP_STAMP===DB.mtime)return DBP;
 if(!dbLoading)dbLoading=api("/api/db").then(d=>{DBP=(d.products||[]).map(normRow);DBP_STAMP=DB.mtime;DBP.meta=d;return DBP}).finally(()=>dbLoading=null);
 return dbLoading;
}
function dbStage(n,what){return `🗂 З бази: ${fmtN(n)} ${plural(n,"товар","товари","товарів")}${what?" · "+what:""} · оновлено ${fmtDate(DB.updated)}. Сайт не парсився — для свіжих цін натисни «🔄 Завантажити з сайту»`}
// показати з бази, а якщо там нічого нема — парсити сайт
async function fromDbOr(filter,params,title,what){
 const my=++token;cancelJob();showSec("view");$("reparse").classList.add("hidden");
 $("ptitle").textContent=title;$("out").innerHTML='<div class="wait">Відкриваю з бази…</div>';
 let list=[];
 try{list=(await getDb()).filter(filter)}catch(e){}
 if(my!==token)return;
 if(!list.length){runListing(params,title);return}
 showRows(list,{kind:"db",title,src:{params,title},stage:dbStage(list.length,what),log:`Відкрито з бази: ${title} — {added} товарів (без парсингу)`});
}
function reparse(){if(current&&current.src)runListing(current.src.params,current.src.title)}
async function openDb(file){
 showSec("view");
 $("ptitle").textContent="База товарів";$("out").innerHTML='<div class="wait">Відкриваю базу товарів…</div>';
 let data;
 try{data=file?await api(`/api/db?file=${encodeURIComponent(file)}`):(await getDb()).meta}catch(e){$("out").innerHTML=`<div class="err">${esc(e.message)}</div>`;return}
 const name=file||"tovars.json";
 showRows(data.products||[],{kind:"db",title:`🗂 База товарів (${name})`,
  stage:`🗂 ${name}: ${fmtN(data.count||0)} товарів · оновлено ${fmtDate(data.updated)}`+
   (data.stores?" · "+Object.entries(data.stores).map(([k,v])=>`${k} ${fmtN(v)}`).join(", "):""),
  log:`Відкрито базу ${name}: {added} товарів`});
}
// ── розділи сторінки ──
function showSec(id){["home","view","admin"].forEach(s=>$(s).classList.toggle("hidden",s!==id));setHH()}

// ── форма «які магазини і скільки товарів» (і в оновленні, і в адмінці) ──
function limitsForm(st,prefix){
 const sel=new Set(st.stores||ready().map(s=>s.key)),lim=st.limits||{};
 return `<div class="mlabel">Магазини і ліміт товарів для кожного <a href="#" onclick="toggleAllStores(event,'${prefix}')">усі / жодного</a></div>
 <div class="lgrid">${ready().map(s=>`<label class="lrow" style="--c:${s.color}">
   <input type="checkbox" name="${prefix}st" value="${s.key}" ${sel.has(s.key)?"checked":""}>
   <span class="lname">${s.emoji} ${esc(s.name)}</span>
   <input type="number" class="lnum" data-k="${s.key}" min="1" step="100" placeholder="без ліміту" value="${lim[s.key]||""}">
  </label>`).join("")}</div>
 <label class="ltotal"><span>Макс. товарів усього <small>(необов'язково)</small></span>
  <input type="number" id="${prefix}Total" min="1" step="500" placeholder="без обмежень" value="${st.total||""}"></label>`;
}
function readLimits(prefix){
 const stores=[...document.querySelectorAll(`input[name="${prefix}st"]:checked`)].map(x=>x.value),limits={};
 document.querySelectorAll(`#${prefix}Box .lnum`).forEach(i=>{limits[i.dataset.k]=+i.value||null});
 return {stores,limits,total:+$(prefix+"Total").value||null};
}
function toggleAllStores(e,prefix){
 e.preventDefault();const b=[...document.querySelectorAll(`input[name="${prefix}st"]`)],on=!b.every(x=>x.checked);b.forEach(x=>x.checked=on);
}

async function openUpdateDialog(){
 let ad={},wk=null;try{ad=await api("/api/admin")}catch(e){}
 if(ad.public){try{wk=await (await fetch("/api/worker")).json()}catch(e){}}
 const busy=DB.update_job||ad.running,st=ad.auto_settings||{};
 $("modal").innerHTML=`<div class="mbox" id="uBox">
  <h3>🔄 Оновити товари</h3>
  ${busy?'<p class="warn">Оновлення вже йде — можна відкрити його прогрес.</p>':`
  ${limitsForm(st,"u")}
  <p class="info small">Порожнє поле — без ліміту (скільки знайде). Коли магазин набере свій ліміт, програма перестає його парсити.</p>
  <label class="chkline"><input type="checkbox" id="uDefault" checked> Зберегти як налаштування <b>щоденного оновлення о 00:01</b></label>
  ${ad.public?`<div class="mlabel">Де виконати</div>
  <label class="opt"><input type="radio" name="where" value="mac" ${wk&&wk.online?"checked":""}><span><b>🖥 На Mac</b> ${wk&&wk.online?'<span class="okc">● онлайн</span>':wk&&wk.nokey?'<span class="badc">немає ключа Supabase</span>':`<span class="badc">● офлайн${wk&&wk.age!=null?` (востаннє ${fmtAgo(wk.age)})`:""}</span>`}<br><small>програма start.command на твоєму Mac візьме задачу з черги. Ева, Аврора й JYSK працюють тільки так</small></span></label>
  <label class="opt"><input type="radio" name="where" value="here" ${wk&&wk.online?"":"checked"}><span><b>☁️ Тут, на сервері Vercel</b><br><small>до ~4,5 хв на задачу; Ева, Аврора й JYSK звідси заблоковані</small></span></label>`:""}
  <div class="mlabel">Куди зберегти</div>
  <label class="opt"><input type="radio" name="tgt" value="main" checked><span><b>Оновити базу (Supabase)</b><br><small>основна база — її бачать усі, хто заходить на сайт</small></span></label>
  <label class="opt"><input type="radio" name="tgt" value="append"><span><b>➕ Доповнити базу</b><br><small>старі товари лишаються, додаються нові (напр. ще один магазин). Продовжує з тієї сторінки, де зупинилось минулого разу: перевіряє її і попередні — чи все є в базі, — і йде далі до ліміту</small></span></label>
  <label class="opt"><input type="radio" name="tgt" value="new"><span><b>У новий файл</b><br><small>tovars_${new Date().toISOString().slice(0,10)}_ГГ-ХХ.json — основна база не зміниться</small></span></label>`}
  <div class="mbtns"><button class="gray" onclick="closeModal()">Скасувати</button>
  <button onclick="startUpdate()">${busy?"Показати прогрес":"Почати оновлення"}</button></div></div>`;
 $("modal").classList.remove("hidden");
}
function closeModal(){$("modal").classList.add("hidden")}
const fmtAgo=s=>s<90?s+" с тому":s<5400?Math.round(s/60)+" хв тому":Math.round(s/3600)+" год тому";
const MAC_ONLY=["eva","avrora","jysk"];
function startUpdate(){
 if(!$("uTotal")){closeModal();runListing({type:"update"},"Оновлення товарів");return}
 const settings=readLimits("u");
 if(!settings.stores.length){alert("Обери хоча б один магазин");return}
 const target=(document.querySelector('input[name="tgt"]:checked')||{}).value||"main";
 const save_default=$("uDefault").checked;
 const where=(document.querySelector('input[name="where"]:checked')||{}).value||"here";
 const names=settings.stores.map(k=>storeBy(k).name).join(", ");
 if(where==="mac"){if(target==="new"){alert("На Mac можна оновити або доповнити основну базу");return}
  closeModal();runListing({type:"queue",target,settings},`🖥 На Mac: ${names}`);return}
 const blocked=settings.stores.filter(k=>MAC_ONLY.includes(k));
 if(blocked.length&&document.querySelector('input[name="where"]')&&!confirm(`${blocked.map(k=>storeBy(k).name).join(", ")} сервер Vercel не пускає — ці магазини краще оновити «На Mac». Все одно запустити тут?`))return;
 closeModal();
 runListing({type:"update",target,settings,save_default},`${target==="append"?"Доповнення":"Оновлення"}: ${names} → ${target==="new"?"новий файл":"базу"}`);
 setTimeout(dbInfo,1500);
}

// ── адмін-панель ──
const fmtDur=s=>{if(s!=null&&s<10)return String(Math.round(s*10)/10).replace(".",",")+" с";s=Math.round(s||0);const h=Math.floor(s/3600),m=Math.floor(s%3600/60),c=s%60;return h?`${h} год ${m} хв`:m?`${m} хв ${c} с`:`${c} с`};
const fmtSpeed=v=>v==null?"—":v>=10?fmtN(Math.round(v)):v.toFixed(2).replace(".",",");
const ST_LABEL={done:"✅ готово",stopped:"⏹ зупинено",error:"⚠ помилка"};
let ADM=null,admTimer=0;
async function openAdmin(){
 token++;cancelJob();showSec("admin");scrollTo(0,0);
 $("admin").innerHTML='<div class="wait">Завантаження адмін-панелі…</div>';
 await loadAdmin();
}
async function loadAdmin(){
 clearTimeout(admTimer);
 try{ADM=await api("/api/admin")}catch(e){$("admin").innerHTML=`<div class="err">${esc(e.message)}</div>`;return}
 renderAdmin();loadTg();loadCmp();
 if(ADM.running&&!$("admin").classList.contains("hidden"))admTimer=setTimeout(loadAdmin,5000);
}
function storeColorByKey(k){return (storeBy(k)||{color:"#666"}).color}
function renderAdmin(){
 const a=ADM,runs=a.runs||[],last=runs[0],db=a.db||{};
 const okRuns=runs.filter(r=>r.status==="done");
 // середня швидкість кожного магазину за останні 10 повних оновлень
 const avg={};
 okRuns.slice(0,10).forEach(r=>r.stores.forEach(s=>{if(s.per_sec==null)return;(avg[s.key]=avg[s.key]||[]).push(s.per_sec)}));
 const cards=[
  ["🗂","База (Supabase)",`${fmtN(db.count||0)} тов.`,`оновлено ${fmtDate(db.updated)}${db.size?` · ${(db.size/1048576).toFixed(1)} МБ`:""}`],
  ["🕛","Наступне автооновлення",a.next_auto?fmtDate(a.next_auto):"—",a.running?"⏳ зараз іде оновлення":"щодня о 00:01"],
  ["📦","Останнє оновлення",last?`${fmtN(last.products)} тов.`:"ще не було",last?`${fmtDate(last.finished)} · ${ST_LABEL[last.status]||last.status}`:""],
  ["⏱","Тривалість",last?fmtDur(last.duration_s):"—",last?`${fmtSpeed(last.per_sec)} тов/с у середньому`:""],
 ];
 const maxSpeed=last?Math.max(...last.stores.map(s=>s.per_sec||0),0.0001):1;
 const storesTable=last?`<table class="atable"><thead><tr><th>Магазин</th><th>Товарів</th><th>Ліміт</th><th>Акцій</th><th>Сторінок</th><th>Помилок</th><th>Час</th><th>Товарів/сек</th><th class="wbar">Швидкість</th><th>Сер. за 10 оновлень</th></tr></thead><tbody>
  ${[...last.stores].sort((x,y)=>(y.per_sec||0)-(x.per_sec||0)).map(s=>{const c=storeColorByKey(s.key),av=avg[s.key];return `<tr>
   <td><span class="dot" style="background:${c}"></span><b>${esc(s.name)}</b></td>
   <td class="num"><b>${fmtN(s.products)}</b></td>
   <td class="num">${s.limit?fmtN(s.limit)+(s.limit_hit?' <span class="hit">ліміт ✓</span>':""):"∞"}</td>
   <td class="num">${s.promos}/${s.promos_total}</td><td class="num">${fmtN(s.pages)}</td>
   <td class="num ${s.errors?"bad":""}">${s.errors||"—"}</td>
   <td class="num">${fmtDur(s.duration_s)}</td>
   <td class="num"><b>${fmtSpeed(s.per_sec)}</b></td>
   <td class="wbar"><div class="sbar"><i style="width:${Math.max(2,(s.per_sec||0)/maxSpeed*100)}%;background:${c}"></i></div></td>
   <td class="num">${av?fmtSpeed(av.reduce((p,v)=>p+v,0)/av.length)+" тов/с":"—"}</td></tr>`}).join("")}
  </tbody></table>`:'<div class="note">Ще не було жодного оновлення бази. Натисни «🔄 Оновити всі товари» або дочекайся 00:01.</div>';
 const hist=runs.length?`<table class="atable hist"><thead><tr><th>Коли</th><th>Тип</th><th>Файл</th><th>Статус</th><th>Товарів</th><th>Час</th><th>Тов/сек</th><th>По магазинах</th></tr></thead><tbody>
  ${runs.map((r,i)=>`<tr class="hrow" data-i="${i}">
   <td>${fmtDate(r.started)}</td><td>${r.auto?"⏰ авто":r.mode==="append"?"➕ доповнення":"🔄 вручну"}</td><td>${esc(r.file)}${r.saved?"":' <small class="info">(не збережено)</small>'}</td>
   <td>${ST_LABEL[r.status]||r.status}</td><td class="num"><b>${fmtN(r.products)}</b></td><td class="num">${fmtDur(r.duration_s)}</td><td class="num">${fmtSpeed(r.per_sec)}</td>
   <td class="mini">${r.stores.map(s=>`<span style="--c:${storeColorByKey(s.key)}" title="${esc(s.name)}: ${fmtN(s.products)} тов. за ${fmtDur(s.duration_s)} (${fmtSpeed(s.per_sec)} тов/с)">${esc(s.name)} ${fmtN(s.products)}</span>`).join("")}</td></tr>
   <tr class="hdet hidden" id="hdet${i}"><td colspan="8">${r.stores.map(s=>`<div class="hd"><span class="dot" style="background:${storeColorByKey(s.key)}"></span><b>${esc(s.name)}</b>
     ${fmtN(s.products)} тов.${s.limit?` (ліміт ${fmtN(s.limit)}${s.limit_hit?" — досягнуто":""})`:""} · акцій ${s.promos}/${s.promos_total} · сторінок ${fmtN(s.pages)} · ${fmtDur(s.duration_s)} · <b>${fmtSpeed(s.per_sec)} тов/с</b>${s.errors?` · <span class="bad">помилок ${s.errors}</span>`:""}</div>`).join("")}
     ${r.error?`<div class="bad">Помилка: ${esc(r.error)}</div>`:""}</td></tr>`).join("")}
  </tbody></table>`:'<div class="note">Історія порожня.</div>';
 $("admin").innerHTML=`
  <div class="bar"><button class="gray" onclick="goHome()">← Головна</button><h2>⚙️ Адмін-панель</h2>
   <div class="sp"></div><button class="gray" onclick="loadAdmin()">⟳ Оновити дані</button><button onclick="openUpdateDialog()">🔄 Оновити всі товари</button></div>
  <div class="acards">${cards.map(([i,t,v,sub])=>`<div class="acard"><span>${i} ${t}</span><b>${v}</b><small>${sub}</small></div>`).join("")}</div>
  <div class="apanel"><h3>Останнє оновлення по магазинах ${last?`<small class="info">${fmtDate(last.started)} → ${fmtDate(last.finished)}</small>`:""}</h3>${storesTable}</div>
  <div class="apanel"><h3>🎬 Заставка на головній</h3>
   <div class="srow"><label class="sw"><input type="checkbox" id="introOn" ${(a.intro||{}).on!==false?"checked":""} onchange="saveIntro()"> <b id="introLbl">${(a.intro||{}).on!==false?"Увімкнена — бачать усі відвідувачі":"Вимкнена — нікому не показується"}</b></label>
    <a class="btnlink" href="/m?intro=1" target="_blank">▶ Переглянути</a><span class="info" id="introMsg"></span></div>
   <div class="srow" style="margin-top:10px"><label>Налаштування анімації (встав те, що скопіював кнопкою «Копіювати налаштування»):</label>
    <input id="introCfg" style="width:420px" value='${esc(JSON.stringify((a.intro||{}).cfg||{}))}'><button onclick="saveIntro(true)">💾 Зберегти</button></div>
   <div class="info" style="margin-top:6px">Заставка показується один раз за відкриття сайту, тап по ній — пропустити.${a.public&&!a.kv&&!a.gh_env?" ⚠ Щоб перемикач діяв назавжди, додай GITHUB_TOKEN у Vercel (або підключи Vercel KV).":""}</div></div>
  <div class="apanel"><h3>📡 Telegram-бот і сповіщення</h3><div id="tgBox" class="info">Перевіряю…</div></div>
  <div class="apanel"><h3>🤖 Вкладка ШІ на сайті <small class="info">бета</small></h3>
   <div class="srow"><label class="sw"><input type="checkbox" id="aiTabOn" ${a.ai_tab!==false?"checked":""} onchange="saveAiTab()"> <b id="aiTabLbl">${AI_TAB_LBL(a.ai_tab!==false)}</b></label><span class="info" id="aiTabMsg"></span></div></div>
  <div class="apanel"><h3>⚖️ Вкладка «Порівняння» на сайті <small class="info">бета</small></h3>
   <div class="srow"><label class="sw"><input type="checkbox" id="cmpOn" ${a.cmp_tab?"checked":""} onchange="saveCmp({on:this.checked})"> <b id="cmpLbl">${CMP_LBL(a.cmp_tab)}</b></label>
    <button onclick="saveCmp({rebuild:true})">🔄 Знайти однакові товари зараз</button><span class="info" id="cmpMsg"></span></div>
   <div class="info" style="margin-top:6px">Однакові товари шукаються самі після кожного оновлення бази. <span id="cmpInfo"></span></div></div>
  <div class="apanel"><h3>🔊 Звуки на сайті</h3><div class="info" style="margin-bottom:8px">Вибери звук, і він одразу збережеться та зіграє. Кнопка ▶ лише програє.</div>
   ${(a.ui_acts||[]).map(x=>`<div class="srow" style="margin-top:6px"><label for="snd_${x.k}" style="min-width:290px">${esc(x.n)}</label>
    <select id="snd_${x.k}" data-v="${esc(a.ui.snd[x.k])}" onchange="saveSnd('${x.k}')">${x.opts.map(([f,t])=>`<option value="${f}"${f===a.ui.snd[x.k]?" selected":""}>${esc(t)}</option>`).join("")}</select>
    <button class="gray sm" onclick="playSnd('${x.k}')" aria-label="Прослухати: ${esc(x.n)}">▶</button><span class="info" id="sndMsg_${x.k}"></span></div>`).join("")}</div>
  <div class="apanel"><h3>🎨 Колір сторінки магазину</h3>
   <div class="srow"><label class="sw"><input type="checkbox" id="paintOn" ${(a.ui||{}).paint!==false?"checked":""} onchange="savePaint()"> <b id="paintLbl">${PAINT_LBL((a.ui||{}).paint!==false)}</b></label><span class="info" id="paintMsg"></span></div></div>
  <div class="apanel"><h3>🛍 Сайт для покупців</h3>
   <div class="srow"><label>Швидкість руху категорій (рядок «Молоко · Хліб · Напої…»):</label>
    <input type="range" id="mqSpeed" min="0" max="120" step="1" value="${(a.site||{}).marquee_speed??25}" oninput="$('mqVal').textContent=this.value==0?'стоїть':this.value+' px/с'">
    <b id="mqVal">${((a.site||{}).marquee_speed??25)==0?"стоїть":((a.site||{}).marquee_speed??25)+" px/с"}</b>
    <button onclick="saveSite()">💾 Зберегти</button><span class="info" id="mqSaved"></span></div>
   <div class="srow" style="margin-top:12px"><label>🤖 ШІ для додавання магазинів (Google Gemini, ключ з aistudio.google.com):</label>
    <input id="aiKey" type="password" placeholder="${(a.site||{}).ai_key?"збережено "+esc(a.site.ai_key)+" — встав новий, щоб замінити":"API-ключ Gemini"}" style="width:280px">
    <input id="aiModel" value="${esc((a.site||{}).ai_model||"gemini-2.5-flash")}" style="width:160px" title="Модель">
    <button onclick="saveAi()">💾 Зберегти ключ</button>${(a.site||{}).ai_key?'<button class="gray" onclick="saveAi(true)">Видалити ключ</button>':""}<span class="info" id="aiSaved"></span></div>
   <div class="info" style="margin-top:6px">Без ключа магазини теж додаються — тоді сторінку акцій і товари шукає автоаналіз (без ШІ).</div>
   <h4 style="margin:16px 0 6px">Магазини, додані користувачами (${(a.custom||[]).length})</h4>
   ${(a.custom||[]).length?`<table class="atable"><thead><tr><th>Магазин</th><th>Сторінка акцій</th><th>Група</th><th>Як парситься</th><th>Додано</th><th></th></tr></thead><tbody>
    ${a.custom.map(c=>`<tr><td><b style="color:${esc(c.color||"#444")}">●</b> ${esc(c.name)}</td><td><a href="${esc(c.promo_url)}" target="_blank">${esc(c.promo_url)}</a></td><td>${esc(c.group||"")}</td>
     <td>${c.selectors?"🤖 селектори ШІ":"🔎 автоаналіз"}${c.js?" · браузер":""}${c.param?` · ?${esc(c.param)}=`:""}</td><td>${fmtDate(c.added)}</td>
     <td><button class="gray sm" onclick="delCustom('${esc(c.key)}','${esc(c.name)}')">🗑</button></td></tr>`).join("")}</tbody></table>`:'<div class="info">Ще немає. Додаються на сайті кнопкою «＋ Додати» в кінці рядка магазинів.</div>'}
  </div>
  <div class="apanel"><h3>📊 Аналітика</h3><div class="srow"><a class="btn" href="/admin/analytics" target="_blank" style="background:#111;color:#fff;padding:10px 16px;border-radius:12px;text-decoration:none;font-weight:700">Відкрити велику аналітику ↗</a> <a class="btn" href="/admin/analytics#ai" target="_blank" style="background:#7c3aed;color:#fff;padding:10px 16px;border-radius:12px;text-decoration:none;font-weight:700">🤖 ШІ: переписки й промти ↗</a>
    <span class="info">гості та що вони робили, пошук, магазини, товари, база даних, оновлення, помилки, дії адміна</span></div></div>
  <div class="apanel"><h3>📊 Відвідувачі сайту (коротко)</h3>
   <div class="srow"><span class="seg" id="anSeg">${[[1,"Сьогодні"],[7,"7 днів"],[30,"30 днів"],[365,"Рік"]].map(([d,t])=>`<button class="${d===7?"on":""}" onclick="loadAnalytics(${d},this)">${t}</button>`).join("")}</span>
    <button class="gray" onclick="loadAnalytics()">⟳</button><span class="info" id="anInfo"></span></div>
   <div id="anBox"><div class="info">Завантажую…</div></div></div>
  <div class="apanel"><h3>📜 Журнал подій і помилок</h3>
   <div class="srow"><select id="lgLevel" onchange="loadLogs()"><option value="">Усе</option><option value="warn">Попередження й помилки</option><option value="error">Лише помилки</option></select>
    <input id="lgQ" placeholder="Пошук у журналі…" style="width:200px" onkeydown="if(event.key==='Enter')loadLogs()">
    <input id="lgJob" placeholder="ID задачі" style="width:110px" onkeydown="if(event.key==='Enter')loadLogs()">
    <button onclick="loadLogs()">⟳ Показати</button><label class="sw"><input type="checkbox" id="lgAuto" onchange="logAuto()"> оновлювати кожні 5 с</label>
    <button class="gray" onclick="clearLogs()">🧹 Очистити журнал</button><span class="info" id="lgInfo"></span></div>
   <div id="logBox" class="logbox"><div class="info">Натисни «Показати».</div></div></div>
  <div class="apanel danger"><h3>🗑 Очищення бази</h3>
   <div class="srow"><select id="clScope" onchange="$('clStore').classList.toggle('hidden',this.value!=='store')">
     <option value="junk">Тільки сміття (товари без ціни або назви)</option><option value="store">Один магазин</option><option value="all">Уся база повністю</option></select>
    <select id="clStore" class="hidden">${(a.stores||[]).map(s=>`<option>${esc(s.name)}</option>`).join("")}</select>
    <button class="red" onclick="clearDb()">🗑 Очистити</button><span class="info" id="clMsg"></span></div>
   <div class="info" style="margin-top:6px">Перед очищенням робиться резервна копія файлом (tovars_backup_…json у папці проєкту). Зміни одразу йдуть і в Supabase, якщо є секретний ключ.</div></div>
  <div class="apanel"><h3>☁️ База в Supabase</h3>
   <div class="srow"><span class="info">${(a.supa||{}).url?`Проєкт: <b>${esc(a.supa.url)}</b> · читання й запис ${a.supa.key?"✅":"⚠ немає секретного ключа"}${a.supa.last?" · останнє перенесення "+fmtDate(a.supa.last):""}`:"⚠ Supabase не налаштовано"}</span></div>
   <div class="srow" style="margin-top:8px"><button onclick="supaTest()">🔌 Перевірити зв'язок</button><button onclick="supaPush()">☁️ Перенести базу в Supabase зараз</button>
    ${(a.supa||{}).url?`<a class="btnlink" target="_blank" rel="noopener" href="https://supabase.com/dashboard/project/${esc(a.supa.url.split("//")[1].split(".")[0])}/editor">🗄 Відкрити базу в Supabase</a>`:""}<span class="info" id="supaMsg"></span></div>
   <div id="supaTest" class="stest"></div>
   ${(a.supa||{}).key&&!a.public?"":`<div class="srow" style="margin-top:10px"><label>Секретний ключ (Supabase → Project Settings → API Keys → secret / service_role):</label>
    <input id="supaKey" type="password" placeholder="sb_secret_… або eyJ…" style="width:320px"><button onclick="saveSupa()">💾 Зберегти</button><span class="info" id="supaSaved"></span></div>`}
   <div class="info" style="margin-top:6px">Сайт бере товари через наш сервер (браузер до бази напряму не звертається): спершу найкращі знижки кожного магазину (миттєво), а всю базу довантажує у фоні. Після кожного оновлення товарів база сама переноситься в Supabase, якщо є секретний ключ.${a.public?" На Vercel ключ додається в Settings → Environment Variables як SUPABASE_SERVICE_KEY.":" Ключ зберігається лише в admin.json на цьому Mac і на GitHub не потрапляє."}</div></div>
  <div class="apanel"><h3>📤 Публікація бази на сайт (GitHub → Vercel)</h3>
   <div class="srow"><button onclick="publishDb()">📤 Викласти базу на сайт зараз</button><span class="info" id="pubMsg">${(a.site||{}).gh_token?"Токен є ("+esc(a.site.gh_token)+")"+(a.gh_env?" — з налаштувань Vercel":""):"⚠ Немає GitHub-токена — публікація не працюватиме"}</span></div>
   ${a.gh_env?"":`<div class="srow" style="margin-top:10px"><label>GitHub-токен (Fine-grained, доступ до репозиторію atb-loot-parser, Contents: Read and write):</label>
    <input id="ghTok" type="password" placeholder="github_pat_…" style="width:320px"><button onclick="saveGh()">💾 Зберегти</button><span class="info" id="ghSaved"></span></div>`}
   <div class="info" style="margin-top:6px">${a.public?"На Vercel база після оновлення живе лише до перезапуску сервера, тому після кожного оновлення вона сама викладається на GitHub, якщо в Vercel → Settings → Environment Variables додано GITHUB_TOKEN.":"Після оновлення натисни «Викласти базу на сайт» — і через 1–2 хвилини товари з'являться на atb-loot-parser.vercel.app."}</div></div>
  <div class="apanel"><h3>💌 Пропозиції магазинів від відвідувачів <span id="sugN" class="info"></span></h3><div id="sugBox" class="info">Завантажую…</div></div>
  <div class="apanel" id="aBox"><h3>Налаштування щоденного оновлення (00:01) ${a.auto_saved?"":'<small class="info">— ще не збережені, зараз: усі магазини без лімітів</small>'}</h3>
   ${limitsForm(a.auto_settings||{},"a")}
   <div class="mbtns"><span class="info" id="aSaved"></span><button onclick="saveAutoSettings()">💾 Зберегти налаштування</button></div></div>
  <div class="apanel"><h3>Історія пошуку товарів <small class="info">(усе знайдене автоматично додається в базу)</small></h3>${searchHist(a.searches||[])}</div>
  <div class="apanel"><h3>Історія оновлень <small class="info">(натисни на рядок — деталі по магазинах)</small></h3>${hist}</div>`;
 $("admin").querySelectorAll(".hrow").forEach(tr=>tr.onclick=()=>$("hdet"+tr.dataset.i).classList.toggle("hidden"));
 loadSuggestions();loadLogs();loadAnalytics();
}
let AND=7;
const T_LABEL={visit:"🚪 Зайшов на сайт",page:"↻ Повернувся на вкладку",leave:"👋 Пішов",search:"🔎 Шукав",search_done:"✅ Результати пошуку",store_open:"🏬 Відкрив магазин",
 story_open:"📖 Сторіс магазину",product_open:"🛍 Відкрив товар",cart_add:"➕ У кошик",cart_remove:"➖ З кошика",cart_open:"🛒 Відкрив кошик",tab:"📑 Вкладка",
 category:"🗂 Категорія",promo_open:"🏷 Акція",suggest_open:"💌 Пропозиція магазину",sort_open:"↕️ Сортування",page_next:"📄 Сторінка",store_menu:"☰ Меню магазину",out_click:"↗️ Перейшов на сайт"};
const anT=(rows,cols)=>rows&&rows.length?`<table class="atable an"><thead><tr>${cols.map(c=>`<th>${c[0]}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${cols.map(c=>`<td>${c[1](r)}</td>`).join("")}</tr>`).join("")}</tbody></table>`:'<div class="info">Поки немає даних</div>';
const anDt=t=>t?new Date(t).toLocaleString("uk-UA",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}):"";
async function loadAnalytics(d,btn){if(d)AND=d;if(btn){btn.parentNode.querySelectorAll("button").forEach(b=>b.classList.toggle("on",b===btn))}
 const box=$("anBox");if(!box)return;$("anInfo").textContent="Завантажую…";
 try{const a=await (await fetch("/api/admin/analytics?days="+AND)).json();if(a.error)throw a.error;$("anInfo").textContent="";
  const mx=Math.max(1,...(a.by_hour||[]).map(x=>x.n)),hours=Array.from({length:24},(_,h)=>((a.by_hour||[]).find(x=>x.h===h)||{n:0}).n);
  const mxd=Math.max(1,...(a.by_day||[]).map(x=>x.visitors));
  box.innerHTML=`<div class="acards">${[["👥","Відвідувачів",a.visitors,`нових: ${a.new_visitors||0}`],["🚪","Візитів",a.sessions,""],["🔎","Пошуків",a.searches,""],["⚡","Дій усього",a.events,""]]
   .map(([i,t,v,sub])=>`<div class="acard"><span>${i} ${t}</span><b>${(v||0).toLocaleString("uk")}</b><small>${sub}</small></div>`).join("")}</div>
  <div class="angrid">
   <div><h4>По днях</h4><div class="bars">${(a.by_day||[]).map(x=>`<div title="${x.d}: ${x.visitors} відвідувачів, ${x.sessions} візитів"><i style="height:${Math.round(x.visitors/mxd*100)}%"></i><small>${x.d.slice(8)}</small></div>`).join("")||'<span class="info">—</span>'}</div></div>
   <div><h4>Коли заходять (година)</h4><div class="bars">${hours.map((n,h)=>`<div title="${h}:00 — ${n} візитів"><i style="height:${Math.round(n/mx*100)}%"></i><small>${h%3?"":h}</small></div>`).join("")}</div></div>
   <div><h4>🔎 Що шукали</h4>${anT(a.top_searches,[["Запит",r=>`<a href="#" onclick="anEvents('search','${esc(r.q).replace(/'/g,"")}');return false">${esc(r.q)}</a>`],["Разів",r=>r.n],["Людей",r=>r.people],["У базі",r=>r.db??"—"],["На сайтах",r=>r.live??"—"],["Показано",r=>r.shown??"—"]])}</div>
   <div><h4>😶 Шукали, але нічого не знайшли</h4>${anT(a.zero_searches,[["Запит",r=>esc(r.q)],["Разів",r=>r.n]])}</div>
   <div><h4>🏬 Які магазини відкривали</h4>${anT(a.stores,[["Магазин",r=>esc(r.store||"?")],["Разів",r=>r.n],["Людей",r=>r.people]])}</div>
   <div><h4>🛍 Які товари відкривали</h4>${anT(a.products,[["Товар",r=>esc(r.name||"?")],["Магазин",r=>esc(r.store||"")],["Разів",r=>r.n]])}</div>
   <div><h4>🛒 Що клали в кошик</h4>${anT(a.cart,[["Товар",r=>esc(r.name||"?")],["Магазин",r=>esc(r.store||"")],["Разів",r=>r.n]])}</div>
   <div><h4>↗️ Куди переходили</h4>${anT(a.out,[["Сайт",r=>esc(r.host||"?")],["Переходів",r=>r.n]])}</div>
   <div><h4>🧭 Звідки приходять</h4>${anT(a.sources,[["Джерело",r=>esc(r.src)],["Візитів",r=>r.n]])}</div>
   <div><h4>📱 Пристрої</h4>${anT(a.devices,[["Пристрій",r=>esc(r.device)],["Система",r=>esc(r.os)],["Браузер",r=>esc(r.browser)],["Людей",r=>r.n]])}</div>
   <div><h4>📍 Звідки (місто)</h4>${anT(a.places,[["Країна",r=>esc(r.country)],["Місто",r=>esc(r.city)],["Людей",r=>r.n]])}</div>
   <div><h4>⚡ Усі дії</h4>${anT(a.actions,[["Дія",r=>esc(T_LABEL[r.type]||r.type)],["Разів",r=>r.n]])}</div>
  </div>
  <h4>👤 Останні відвідувачі <small class="info">натисни, щоб побачити все, що людина робила</small></h4>
  ${anT(a.recent,[["Хто",r=>`<a href="#" onclick="anVisitor('${esc(r.vid)}');return false">#${esc(r.vid.slice(0,6))}</a>`],["Перший раз",r=>anDt(r.first)],["Останній раз",r=>anDt(r.last)],
   ["Заходів",r=>r.visits||r.sessions],["Дій",r=>r.events],["Пошуків",r=>r.searches],["Пристрій",r=>esc(`${r.device||""} · ${r.os||""} · ${r.browser||""}`)],["Місто",r=>esc(r.city||r.country||"")]])}
  <div class="srow" style="margin-top:12px"><button class="gray" onclick="anEvents('search','')">🔎 Усі пошукові запити</button><button class="gray" onclick="anEvents('out_click','')">↗️ Усі переходи</button><button class="gray" onclick="anEvents('','')">⚡ Усі події</button></div>`}
 catch(e){box.innerHTML=`<div class="bad">Статистика не завантажилась: ${esc(String(e))}</div>`;$("anInfo").textContent=""}}
function anDetail(it){const d=it.data||{};
 if(it.type==="search"||it.type==="search_done")return `«${esc(d.q||"")}»`+(d.db!=null?` · у базі ${d.db}`:"")+(d.live!=null?` · на сайтах ${d.live}`:"")+(d.shown!=null?` · показано ${d.shown}`:"");
 if(d.name)return esc(d.name)+(d.store?` <small>(${esc(d.store)}${d.price?`, ${d.price} ₴`:""})</small>`:"");
 if(d.store)return esc(d.store);if(d.tab)return esc(d.tab);if(d.cat!=null)return esc(String(d.cat));
 if(d.url)return `<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.host||d.url)}</a>`;
 if(it.type==="visit")return `${d.returning?"повторний, "+d.n+"-й раз":"вперше"}${d.ref?` · з ${esc(d.ref)}`:""}`;
 if(it.type==="leave")return `пробув ${d.secs} с`;return esc(JSON.stringify(d)).slice(0,160)}
async function anVisitor(vid){const d=await (await fetch("/api/admin/analytics/visitor?vid="+encodeURIComponent(vid))).json();const L=d.items||[];
 const f=L[L.length-1]||{};
 $("modal").innerHTML=`<div class="mbox wide"><h3>👤 Відвідувач #${esc(vid.slice(0,6))}</h3>
  <p class="info">${esc([f.device,f.os,f.browser].filter(Boolean).join(" · "))}${f.city?" · "+esc(f.city):""}${f.ref_host?" · прийшов з "+esc(f.ref_host):""} · ${L.length} дій · ${new Set(L.map(x=>x.sid)).size} візитів</p>
  <div class="logbox">${anT(L,[["Коли",r=>anDt(r.t)],["Дія",r=>esc(T_LABEL[r.type]||r.type)],["Що саме",r=>anDetail(r)]])}</div>
  <div class="mbtns"><button onclick="closeModal()">Закрити</button></div></div>`;$("modal").classList.remove("hidden")}
async function anEvents(type,q){const d=await (await fetch(`/api/admin/analytics/events?type=${type}&q=${encodeURIComponent(q||"")}`)).json();const L=d.items||[];
 $("modal").innerHTML=`<div class="mbox wide"><h3>${type?esc(T_LABEL[type]||type):"⚡ Усі події"}${q?` «${esc(q)}»`:""} <small class="info">${L.length} останніх</small></h3>
  <div class="logbox">${anT(L,[["Коли",r=>anDt(r.t)],["Хто",r=>`<a href="#" onclick="anVisitor('${esc(r.vid)}');return false">#${esc(r.vid.slice(0,6))}</a>`],["Дія",r=>esc(T_LABEL[r.type]||r.type)],["Що саме",r=>anDetail(r)],["Пристрій",r=>esc(`${r.device||""} ${r.os||""}`)],["Місто",r=>esc(r.city||"")]])}</div>
  <div class="mbtns"><button onclick="closeModal()">Закрити</button></div></div>`;$("modal").classList.remove("hidden")}
let lgT=0;
const LGI={info:"ℹ️",warn:"⚠️",error:"❌"};
async function loadLogs(){const box=$("logBox");if(!box)return;
 const qs=new URLSearchParams({level:$("lgLevel").value,q:$("lgQ").value.trim(),job:$("lgJob").value.trim(),limit:300});
 try{const d=await (await fetch("/api/admin/logs?"+qs)).json();const L=d.items||[];
  $("lgInfo").textContent=`${L.length} записів · джерело: ${d.from} · цей сервер: ${d.src} ${d.inst}`;
  box.innerHTML=L.length?`<table class="atable logt"><thead><tr><th>Час</th><th></th><th>Де</th><th>Задача</th><th>Подія</th></tr></thead><tbody>${L.map(r=>{
   const det=(r.ctx&&Object.keys(r.ctx).length?JSON.stringify(r.ctx,null,1):"")+(r.tb?"\n\n"+r.tb:"");
   return `<tr class="lv-${esc(r.level)}"><td class="mini">${esc(new Date(r.t).toLocaleString("uk-UA",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"}))}</td>
    <td>${LGI[r.level]||""}</td><td class="mini">${esc(r.src||"")}<br><small>${esc(r.inst||"")}</small></td>
    <td class="mini">${r.job?`<a href="#" onclick="$('lgJob').value='${esc(r.job)}';loadLogs();return false">${esc(r.job)}</a>`:""}</td>
    <td>${esc(r.msg)}${det?`<details><summary>подробиці</summary><pre>${esc(det)}</pre></details>`:""}</td></tr>`}).join("")}</tbody></table>`:'<div class="info">Порожньо.</div>'}
 catch(e){box.innerHTML=`<div class="bad">Журнал не завантажився: ${esc(String(e))}</div>`}}
function logAuto(){clearInterval(lgT);if($("lgAuto").checked)lgT=setInterval(()=>{if(!$("logBox"))return clearInterval(lgT);loadLogs()},5000)}
async function clearLogs(){if(!confirm("Очистити весь журнал?"))return;await fetch("/api/admin/logs/clear",{method:"POST"});loadLogs()}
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
async function loadTg(action,extra){const b=$("tgBox");if(!b)return;if(action)b.style.opacity=.5;
 try{const r=await fetch("/api/admin/tg",action?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...extra})}:{cache:"no-store"});const d=await r.json();b.style.opacity=1;
  if(!r.ok){alert(d.error||"Не вдалося");return}
  const li=(ok,t)=>`<div style="margin:6px 0">${ok?"✅":"⬜️"} ${t}</div>`;
  b.innerHTML=li(d.db,d.db?`Таблиці сповіщень є · людей у боті: <b>${d.users}</b>, сповіщень: <b>${d.watches}</b>`:"<b>Таблиць сповіщень ще немає.</b> 1) Скопіюй SQL, 2) відкрий SQL Editor, встав і натисни <b>Run</b>, 3) онови цю сторінку"+`<div class="srow" style="margin:8px 0"><button onclick="copySql(this)">📋 Скопіювати SQL</button><a class="btnlink" href="${esc(d.sql_url||"")}" target="_blank">Відкрити SQL Editor ↗</a></div>`)
   +li(d.token,d.token?"Токен бота заданий у Vercel":a_public()?"Додай у Vercel змінну <b>TELEGRAM_BOT_TOKEN</b> і зроби Redeploy":"Токен потрібен лише на Vercel: відкрий адмінку на сайті")
   +(d.token?li(d.hook_ok&&!d.hook_err,d.hook_ok?`Бот <a href="https://t.me/${esc(d.bot)}" target="_blank">@${esc(d.bot)}</a> підключений${d.hook_err?" · остання помилка: "+esc(d.hook_err):""}`:"Бот ще не підключений до сайту"+(d.hook_err?": "+esc(d.hook_err):"")):"")
   +li(d.new_ok,d.new_ok?`Новий домен працює: <a href="${esc(d.new_site)}" target="_blank">${esc(d.new_site.replace("https://",""))}</a>. Стара адреса показує радар «ми переїхали»`:`Новий домен ${esc(d.new_site.replace("https://",""))} ще не доданий у Vercel (Settings → Domains)`)
   +`<div class="srow" style="margin-top:10px">${d.token?`<button onclick="loadTg('setup')">${d.hook_ok?"⟳ Підключити заново":"🔌 Підключити бота"}</button>`:""}${d.adm_link&&d.hook_ok?`<a class="btnlink" href="${esc(d.adm_link)}" target="_blank">🛠 Стати адміном бота (діє 10 хв)</a>`:""}<a class="btnlink" href="/moved" target="_blank">📡 Сторінка переїзду</a></div>`
   +(d.db&&d.token?`<div class="srow" style="margin-top:12px"><label>Додати адміна за Telegram ID:</label><input id="tgAdm" inputmode="numeric" placeholder="123456789" style="width:150px"><button onclick="loadTg('addadmin',{chat:$('tgAdm').value})">Додати</button></div>
     <div class="srow" style="margin-top:8px"><textarea id="tgBc" rows="2" placeholder="Текст розсилки всім у боті" style="flex:1;min-width:240px;padding:10px;border-radius:12px;border:1px solid #ddd;font:inherit"></textarea><button onclick="$('tgBc').value.trim()&&confirm('Надіслати це всім у боті ('+${+d.users||0}+')?')&&loadTg('broadcast',{text:$('tgBc').value})">📣 Розіслати</button></div>`:"")
   +((d.people||[]).length?`<h4 style="margin:16px 0 6px;color:#111">Люди в боті (${d.people.length})</h4><div style="overflow-x:auto"><table class="atable"><thead><tr><th>Хто</th><th>Telegram ID</th><th>За чим стежить</th><th>Магазини</th><th>Знахідок</th><th>Був</th><th></th></tr></thead><tbody>${d.people.map(x=>`<tr><td>${x.is_admin||x.owner?"🛠 ":""}<b>${esc(x.name||"ще не заходив")}</b>${x.blocked?" 🚫":x.paused?" ⏸":""}</td><td>${esc(String(x.chat_id))}</td><td>${x.watches.map(w=>`${esc(w.emoji||"🔎")} ${esc(w.title)} <small class="info">від ${w.min_discount}%</small>`).join("<br>")||"—"}</td><td>${(x.stores||[]).map(esc).join(", ")||"усі"}</td><td class="num">${((x.watch_hits||[])[0]||{}).count||0}</td><td>${fmtDate(x.last_seen)}</td>
     <td class="acts"><button class="gray sm" title="Надіслати тестове сповіщення" onclick="loadTg('test',{id:'${esc(x.id)}'})">🧪</button>${x.owner?"":`<button class="gray sm" onclick="loadTg('${x.is_admin?"unadmin":"admin"}',{id:'${esc(x.id)}'})">${x.is_admin?"Зняти адміна":"Зробити адміном"}</button><button class="gray sm" onclick="confirm('Видалити людину і всі її сповіщення?')&&loadTg('deluser',{id:'${esc(x.id)}'})">🗑</button>`}</td></tr>`).join("")}</tbody></table></div>`:"");
  window.TGSQL=d.sql||"";if(d.msg)alert(d.msg)}
 catch(e){b.style.opacity=1;b.textContent="⚠ Не вдалося перевірити бота"}}
const a_public=()=>/vercel\.app$/.test(location.hostname);
function CMP_LBL(on){return on?"Увімкнена — кнопка «Порівняння» є в нижній панелі":"Вимкнена — кнопки «Порівняння» на сайті немає"}
function cmpInfo(i){const e=$("cmpInfo");if(e)e.textContent=i&&i.at?`Зараз знайдено ${i.n} товарів, які є щонайменше у двох магазинах (${new Date(i.at).toLocaleString("uk-UA")}).`:"Ще не рахувалось."}
async function loadCmp(){try{const r=await fetch("/api/admin/compare");if(r.ok)cmpInfo((await r.json()).info)}catch(e){}}
async function saveCmp(b){const c=$("cmpOn");c.disabled=true;$("cmpMsg").textContent=b.rebuild?"Шукаю, це займе до хвилини…":"Зберігаю…";
 try{const r=await fetch("/api/admin/compare",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)});const d=await r.json();if(!r.ok)throw d.error||r.status;
  c.checked=d.on;$("cmpLbl").textContent=CMP_LBL(d.on);cmpInfo(d.info);$("cmpMsg").textContent=b.rebuild?"✅ Готово":"✅ Збережено, на сайті зміниться за хвилину"}
 catch(e){if("on" in b)c.checked=!b.on;$("cmpMsg").textContent="⚠ "+e}c.disabled=false}
function AI_TAB_LBL(on){return on?"Увімкнена — кнопка ШІ є в нижній панелі":"Вимкнена — кнопки ШІ на сайті немає"}
async function saveAiTab(){const c=$("aiTabOn"),on=c.checked;c.disabled=true;$("aiTabMsg").textContent="Зберігаю…";
 try{const r=await fetch("/api/admin/ai_tab",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({on})});const d=await r.json();
  if(!r.ok)throw d.error||r.status;$("aiTabLbl").textContent=AI_TAB_LBL(on);$("aiTabMsg").textContent="✅ Збережено, на сайті зміниться за хвилину"}catch(e){c.checked=!on;$("aiTabMsg").textContent="⚠ "+e}c.disabled=false}
// звуки кнопок і колір сторінки магазину: зберігається одразу після вибору
const SND_VOL={"click.wav":.5,"tick.wav":.5,"close.mp3":.5,"hover.wav":1,"ambient.mp3":.3};let sndA=null,sndT=0;
function playSnd(k){const v=$("snd_"+k).value;clearTimeout(sndT);if(sndA){sndA.pause();if(k==="bg"&&sndA.k===k){sndA=null;return}sndA=null}
 const go=f=>{const s=sndA=new Audio("/sounds/"+f);s.k=k;s.volume=SND_VOL[f]||(/^smiley/.test(f)?.45:.4);s.onended=()=>{if(sndA===s)sndA=null};s.play().catch(e=>{if(e.name!=="AbortError")$("sndMsg_"+k).textContent="⚠ Не вдалося програти"})};
 if(v==="alt"){go("list.mp3");sndT=setTimeout(()=>go("spiral.mp3"),900)}else if(v)go(v)}
async function saveUi(body,msg){msg.textContent="Зберігаю…";
 try{const r=await fetch("/api/admin/ui",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw d.error||r.status;msg.textContent="✅ Збережено, на сайті зміниться за хвилину";return true}
 catch(e){msg.textContent="⚠ "+e;return false}}
async function saveSnd(k){const s=$("snd_"+k);playSnd(k);s.disabled=true;if(await saveUi({snd:{[k]:s.value}},$("sndMsg_"+k)))s.dataset.v=s.value;else s.value=s.dataset.v;s.disabled=false}
function PAINT_LBL(on){return on?"Увімкнено: сторінка плавно фарбується в колір магазину":"Вимкнено: кольорова лише нижня частина, верх білий"}
async function savePaint(){const c=$("paintOn"),on=c.checked;c.disabled=true;if(!await saveUi({paint:on},$("paintMsg")))c.checked=!on;$("paintLbl").textContent=PAINT_LBL(c.checked);c.disabled=false}
async function saveIntro(withCfg){const on=$("introOn").checked,body={on};
 if(withCfg){try{body.cfg=JSON.parse($("introCfg").value)}catch(e){$("introMsg").textContent="⚠ Налаштування — не JSON";return}}
 $("introLbl").textContent=on?"Увімкнена — бачать усі відвідувачі":"Вимкнена — нікому не показується";$("introMsg").textContent="Зберігаю…";
 try{const r=await fetch("/api/admin/intro",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const d=await r.json();
  if(!r.ok)throw d.error||r.status;$("introMsg").textContent="✅ "+d.msg;$("introCfg").value=JSON.stringify(d.cfg)}catch(e){$("introMsg").textContent="⚠ "+e}}
async function publishDb(){$("pubMsg").textContent="Викладаю… (до хвилини)";
 try{const r=await fetch("/api/admin/publish",{method:"POST"});const d=await r.json();$("pubMsg").textContent=r.ok?"✅ "+d.msg:"⚠ "+d.error}catch(e){$("pubMsg").textContent="⚠ "+e}}
async function saveGh(){const t=$("ghTok").value.trim();if(!t){$("ghSaved").textContent="Встав токен";return}
 await fetch("/api/admin/gh_token",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:t})});$("ghSaved").textContent="✓ Збережено";$("ghTok").value="";loadAdmin()}
async function loadSuggestions(){
 try{const d=await (await fetch("/api/admin/suggestions")).json();const L=d.items||[];
  $("sugN").textContent=`(${L.length})`;
  $("sugBox").innerHTML=(L.length?`<table class="atable"><thead><tr><th>Коли</th><th>Магазин</th><th>Що пишуть</th></tr></thead><tbody>${L.map(x=>`<tr><td style="white-space:nowrap">${fmtDate(x.at)}</td><td><b>${esc(x.name)}</b></td><td style="white-space:pre-wrap">${esc(x.text||"")}</td></tr>`).join("")}</tbody></table>`:"Ще немає. Відвідувачі пропонують магазини кнопкою «＋ Додати» в кінці рядка магазинів.")
   +(d.persistent?"":'<div class="note" style="margin-top:8px">⚠ На Vercel пропозиції зберігаються лише тимчасово. Щоб вони не губилися, підключи в проєкті Vercel сховище Upstash Redis (Storage → KV) — сайт підхопить його сам.</div>')}
 catch(e){$("sugBox").textContent="Не вдалося завантажити: "+e}
}
const KIND={search:"🔎 Пошук 2",url:"🔗 Посилання",catalog:"📁 Категорія"};
function searchHist(list){
 if(!list.length)return '<div class="note">Ще нічого не шукали. Пошук 2 (на сайтах), Пошук 3 (за посиланням) і категорії АТБ записуються сюди.</div>';
 const stores=new Set(list.flatMap(x=>x.stores)),tot=list.reduce((p,x)=>p+x.products,0),added=list.reduce((p,x)=>p+x.added,0);
 return `<div class="sstat">Пошуків: <b>${fmtN(list.length)}</b> · знайдено товарів: <b>${fmtN(tot)}</b> · нових у базі: <b>${fmtN(added)}</b></div>
 <table class="atable hist"><thead><tr><th>Коли</th><th>Тип</th><th>Запит</th><th>Магазини</th><th>Статус</th><th>Знайдено</th><th>Нових у базі</th><th>Час</th><th>Тов/сек</th><th></th></tr></thead><tbody>
 ${list.map((x,i)=>`<tr class="srow2" data-i="${i}">
  <td>${fmtDate(x.t)}</td><td>${KIND[x.kind]||x.kind}</td>
  <td class="q" title="${esc(x.query)}"><b>${esc(x.kind==="url"?x.query.replace(/^https?:\/\/(www\.)?/,""):x.kind==="catalog"?x.title:x.query)}</b></td>
  <td class="mini">${(x.per.length?x.per:x.stores.map(n=>({name:n}))).map(p=>`<span style="--c:${storeColor(p.name)}" title="${esc(p.name)}${p.products!=null?`: ${fmtN(p.products)} тов. за ${fmtDur(p.duration_s)}`:""}">${esc(p.name)}${p.products!=null?" "+fmtN(p.products):""}</span>`).join("")}</td>
  <td>${ST_LABEL[x.status]||x.status}</td><td class="num"><b>${fmtN(x.products)}</b></td>
  <td class="num">${x.added?"+"+fmtN(x.added):"—"}${x.updated?` <small class="info">онов. ${fmtN(x.updated)}</small>`:""}</td>
  <td class="num">${fmtDur(x.duration_s)}</td><td class="num">${fmtSpeed(x.per_sec)}</td>
  <td class="acts">${x.products?`<button class="gray sm" onclick="openSearchFromDb(${i})" title="Показати знайдені товари з бази — без парсингу">📂 Показати</button>`:""}<button class="gray sm" onclick="repeatSearch(${i})" title="Шукати знову на сайтах">🔄</button></td></tr>`).join("")}
 </tbody></table>`;
}
async function saveAi(clear){
 const k=clear?"":$("aiKey").value.trim();if(!clear&&!k){$("aiSaved").textContent="Встав ключ";return}
 try{await api("/api/admin/site",{ai_key:k,ai_model:$("aiModel").value.trim()});$("aiSaved").textContent=clear?"Ключ видалено":"✅ Збережено";loadAdmin()}catch(e){$("aiSaved").textContent="⚠ "+e.message}
}
async function delCustom(k,n){if(!confirm(`Видалити магазин «${n}»? Товари в базі лишаться.`))return;await fetch("/api/stores/custom/"+encodeURIComponent(k),{method:"DELETE"});loadAdmin();loadStores()}
async function saveSite(){
 try{await api("/api/admin/site",{marquee_speed:+$("mqSpeed").value});$("mqSaved").textContent="✅ Збережено — онови сайт, щоб побачити"}catch(e){$("mqSaved").textContent="⚠ "+e.message}
}
async function saveAutoSettings(){
 const st=readLimits("a");
 if(!st.stores.length){alert("Обери хоча б один магазин");return}
 try{await api("/api/admin/settings",st);$("aSaved").textContent="✅ Збережено — так оновлюватиметься кожної ночі"}catch(e){$("aSaved").textContent="⚠ "+e.message}
}
async function loadCategories(){try{siteCats=await api("/api/categories")}catch(e){siteCats=[]}fillCatList()}
function fillCatList(){
 const m=new Map();
 siteCats.forEach(c=>m.set(c.name,c.url));
 rows.forEach(r=>{if(r.category_url){m.set(r.category,r.category_url);if(r.subcategory)m.set(r.subcategory,r.subcategory_url)}});
 $("catlist").innerHTML=[...m.keys()].map(n=>`<option value="${esc(n)}">`).join("");
 window._catMap=m;
}
function cancelJob(){if(curJob){fetch(`/api/job/${curJob}/cancel`,{method:"POST"});curJob=null}$("stopBox").classList.add("hidden");$("stopBox").innerHTML=""}
function goHome(){token++;cancelJob();showSec("home");renderTabs();renderHome()}

// ── що відкрити ──
const hasPromo=(r,t)=>r.promo===t||(r.promo||"").split(", ").includes(t);
function openPromo(s,p){
 const one=Array.isArray(promosBy[s.key])&&promosBy[s.key].length===1;   // один список на весь магазин (Сільпо, Сімі, Аврора)
 fromDbOr(r=>r.store===s.name&&(one||hasPromo(r,p.title)),{type:"promo",store:s.key,url:p.url,title:p.title},`${s.name} — ${p.title}`);
}
function openStores(keys){
 const names=new Set(keys.map(k=>storeBy(k).name)),n=[...names].join(", ");
 fromDbOr(r=>names.has(r.store),{type:"stores",stores:keys},keys.length>1?`Усі товари: ${n}`:`Усі акції ${n}`);
}
// товари, знайдені певним пошуком (з історії в адмін-панелі)
function openSearchFromDb(i){
 const x=(ADM&&ADM.searches||[])[i];if(!x)return;
 fromDbOr(r=>r.q&&r.q.includes(x.query),searchParams(x),searchTitle(x),"знайдені цим пошуком");
}
function searchParams(x){
 if(x.params)return x.params;
 if(x.kind==="url")return {type:"url",url:x.query};
 if(x.kind==="catalog")return {type:"catalog",url:(window._catMap&&window._catMap.get(x.title))||"",title:x.title};
 return {type:"search",query:x.query,stores:STORES.filter(s=>x.stores.includes(s.name)).map(s=>s.key)};
}
const searchTitle=x=>x.kind==="search"?`Пошук «${x.query}»`:x.kind==="url"?x.query:x.title||x.query;
function repeatSearch(i){const x=(ADM&&ADM.searches||[])[i];if(x)runListing(searchParams(x),searchTitle(x))}
function openUrl(e){e.preventDefault();const u=$("uq").value.trim();if(u)runListing({type:"url",url:u},u)}
function siteSearch(e){
 e.preventDefault();const q=$("sq").value.trim();if(!q)return;
 const v=$("sqs").value,keys=v==="all"?ready().map(s=>s.key):v.startsWith("g:")?ready().filter(s=>groupOfKey(s.key)===v.slice(2)).map(s=>s.key):[v];
 runListing({type:"search",query:q,stores:keys},`Пошук «${q}»`);
}
function openCategory(e){
 e&&e.preventDefault();
 const v=$("cq").value.trim();if(!v)return;
 let url=null,name=v;const m=window._catMap||new Map();
 if(/\/catalog\//.test(v))url=v;
 else if(m.has(v))url=m.get(v);
 else{const k=[...m.keys()].find(n=>n.toLowerCase().includes(v.toLowerCase()));if(k){url=m.get(k);name=k}}
 if(!url){alert("Не знайшов такої категорії АТБ. Почни вводити назву і обери зі списку, або встав посилання /catalog/...");return}
 openCatalog(url,name);
}
function openCatalog(url,name){runListing({type:"catalog",url,title:name},`АТБ — ${name}`)}

// ── потокове завантаження ──
async function runListing(params,title){
 const my=++token;cancelJob();current={params,title};
 showSec("view");$("reparse").classList.add("hidden");
 $("ptitle").textContent=title;$("pinfo").textContent="";resetDataFilters();
 rows=[];VIEW=[];byKey=new Map();sortKey=null;$("log").innerHTML="";scrollTo(0,0);
 $("out").innerHTML='<div class="wait">Чекаю першу сторінку…</div>';
 showStats({status:"running",stats:{}},Date.now());
 const t0=Date.now();
 try{
  // ID задачі задаємо самі й не чекаємо відповіді на запуск: на Vercel цей запит тримає сервер «живим»,
  // поки задача працює, а стан ми опитуємо окремо (з будь-якого екземпляра сервера — через Supabase)
  let id=[...crypto.getRandomValues(new Uint8Array(5))].map(b=>b.toString(16).padStart(2,"0")).join("");curJob=id;
  let startErr=null;
  api("/api/job",{...params,jid:id,hold:true}).then(r=>{if(r&&r.id&&r.id!==id){id=r.id;curJob=id}}).catch(er=>{startErr=er});
  let e=0,l=0,lastRender=0,lastFilt=0,dirty=false,tries=0;
  while(true){
   if(startErr)throw startErr;
   let d;
   try{d=await api(`/api/job/${id}?e=${e}&l=${l}`)}
   catch(er){if(++tries<25&&!startErr){await new Promise(r=>setTimeout(r,400));continue}throw er}
   tries=0;
   if(d.remote&&!$("remoteNote")){$("out").insertAdjacentHTML("afterbegin",'<div class="note" id="remoteNote">ℹ️ Стан задачі береться з Supabase (запит потрапив на інший екземпляр сервера Vercel). Товари вже записуються в базу, таблиця тут оновиться після завершення.</div>')}
   if(my!==token)return;
   e+=d.events.length;l+=d.log.length;
   for(const ev of d.events){
    if(ev.add_promo){
     const r=byKey.get(ev.url);
     if(r&&!r.promo.split(", ").includes(ev.add_promo)){r.promo=r.promo?r.promo+", "+ev.add_promo:ev.add_promo;dirty=true}
    }else{rows.push(ev);byKey.set(ev.key,ev);dirty=true}
   }
   addLog(d.log);showStats(d,t0);renderStop(d);updateLive(d);
   if(d.is_update&&d.status==="running")$("dbBadge").innerHTML=`<b>⏳ Оновлення бази…</b> зібрано ${fmtN(d.stats.products)} тов.`;
   if(d.title)$("ptitle").textContent=d.title;
   const fin=d.status!=="running";
   if(dirty&&(fin||!lastRender||Date.now()-lastRender>1500)){
    lastRender=Date.now();dirty=false;
    if(fin||Date.now()-lastFilt>4000){lastFilt=Date.now();buildCatFilter();buildStoreFilter()}
    render();
   }
   if(d.status==="error")throw new Error(d.error);
   if(fin)break;
   await sleep(700);
  }
  curJob=null;fillCatList();renderStop({status:"done"});updateLive(lastJob||{status:"done"});dbInfo();
  if(!rows.length)$("out").innerHTML='<div class="err">Товарів не знайдено — подивись лог праворуч.</div>';
 }catch(err){if(my===token){
  if(!rows.length)$("out").innerHTML=`<div class="err">${esc(err.message)}</div>`;
  $("stage").className="stage bad";$("stage").textContent="Помилка: "+err.message}}
}

// ── зупинка ──
let lastJob=null;
function renderStop(d){
 const box=$("stopBox"),run=d.status==="running"&&curJob;
 box.classList.toggle("hidden",!run);
 if(!run){box.innerHTML="";return}
 if(d.stopping){box.innerHTML='<span class="info">⏹ Зупиняю…</span>';return}
 if(box.dataset.kind===(d.is_update?"u":"j")&&box.innerHTML)return;
 box.dataset.kind=d.is_update?"u":"j";
 box.innerHTML=d.is_update
  ?`<button class="stop" onclick="stopJob(false)" title="Зупинити, база не зміниться">⏹ Зупинити</button><button class="stop soft" onclick="stopJob(true)" title="Зупинити і зберегти вже зібрані товари">⏹ Зупинити і зберегти</button>`
  :`<button class="stop" onclick="stopJob(false)">⏹ Зупинити пошук</button>`;
}
async function stopJob(save){
 if(!curJob)return;
 $("stopBox").innerHTML='<span class="info">⏹ Зупиняю…</span>';
 try{await api(`/api/job/${curJob}/stop`,{save})}catch(e){}
}

// ── статистика в реальному часі ──
const fmtTime=sec=>{sec=Math.round(sec||0);const m=Math.floor(sec/60),s=sec%60;return m?`${m} хв ${String(s).padStart(2,"0")} с`:`${s} с`};
function updateLive(d){
 if(d&&d.status)lastJob=d;
 let disc=0,sum=0,max=0,low=null;
 for(const r of rows){
  if(r.discount!=null){disc++;sum+=r.discount;if(r.discount>max)max=r.discount}
  if(r.new_price!=null&&(low==null||r.new_price<low))low=r.new_price;
 }
 const run=d&&d.status==="running",el=d&&d.elapsed,prod=rows.length;
 const speed=run&&el>=3?Math.round(((d.stats&&d.stats.products)||prod)/(el/60)):null;
 const lim=d&&d.limits&&(d.limits.total||d.limits.store);
 const tiles=[
  ["📦","Товарів зараз",fmtN(prod)+(lim&&d.limits.total?` <small>/ ${fmtN(d.limits.total)}</small>`:"")],
  ["🏷","Зі знижкою",fmtN(disc)+(prod?` <small>${Math.round(disc/prod*100)}%</small>`:"")],
  ["📉","Середня знижка",disc?Math.round(sum/disc)+"%":"—"],
  ["🔥","Макс. знижка",max?"-"+max+"%":"—"],
 ];
 if(run||el)tiles.push(["⏱","Час",fmtTime(el)],["⚡","Швидкість",speed!=null?fmtN(speed)+" <small>тов/хв</small>":"—"]);
 $("live").innerHTML=tiles.map(([i,l,v])=>`<div class="tile"><span>${i} ${l}</span><b>${v}</b></div>`).join("");
}

function setBar(n,a,b,suffix){
 $("v"+n).textContent=b?`${fmtN(a)} / ${fmtN(b)}${suffix||""}`:(a?fmtN(a):"—");
 $("b"+n).style.width=b?Math.min(100,a/b*100)+"%":"0";
}
function showStats(d,t0){
 const s=d.stats||{},run=d.status==="running",st=$("stage"),cur=d.current||[];
 st.className="stage"+(run?" run":d.status==="error"?" bad":"");
 if(run)st.innerHTML=cur.length?cur.map(c=>`<div>⏳ ${esc(c)}</div>`).join(""):"Підготовка…";
 else st.textContent=d.status==="done"?`Готово ✓ за ${fmtTime(d.elapsed??(Date.now()-t0)/1000)}`:d.status==="cancelled"?`⏹ Зупинено · зібрано ${fmtN(s.products||rows.length)} товарів`:"Помилка";
 if(run&&d.stopping)st.innerHTML=`<div>⏹ Зупиняю… дочекаюсь сторінок, які вже вантажаться</div>`+st.innerHTML;
 const more=run&&s.promos_total&&s.promos_done<s.promos_total;
 const isSearch=current&&current.params.type==="search";
 $("stPromos").classList.toggle("hidden",!(s.promos_total>1)||isSearch);
 setBar("Promos",s.promos_done||0,s.promos_total||0);
 setBar("Pages",s.pages_done||0,s.pages_total||0,more?"+":"");
 setBar("Products",s.products_raw||0,s.products_total||0,more?"+":(run&&s.approx?" (≈)":""));
 $("vUnique").textContent=s.products_raw&&s.products!==s.products_raw?`унікальних у таблиці: ${fmtN(s.products)} (решта — ті самі товари в кількох акціях)`:"";
 // по магазинах
 const per=d.per||[];
 $("perHead").classList.toggle("hidden",!per.length);
 $("per").innerHTML=per.map(p=>{
  const ic=p.status==="done"?"✅":p.status==="err"?"⚠️":"⏳";
  const pct=p.pages_total?Math.min(100,p.pages_done/p.pages_total*100):(p.status==="done"?100:5);
  const parts=[];
  if(p.promos_total>1||(p.promos_total&&!isSearch))parts.push(`🏷 ${p.promos_done}/${p.promos_total} ${isSearch?"":"акц."}`);
  parts.push(`📄 ${p.pages_done}/${p.pages_total||"?"} стор.`);
  parts.push(`📦 ${fmtN(p.products)} тов.`);
  return `<div class="pst" style="--c:${p.color}"><div class="pst-h"><span class="dot"></span><b>${esc(p.name)}</b><span class="sp"></span>${ic}</div>
   <div class="pst-n">${parts.join(" · ")}</div>
   ${p.current?`<div class="pst-c">${esc(p.current)}</div>`:""}
   ${p.more?`<div class="pst-c warn">лише перша порція — встанови Playwright</div>`:""}
   <div class="pbar"><i style="width:${pct}%;background:${p.color}"></i></div></div>`;
 }).join("");
}
function addLog(lines){
 if(!lines.length)return;
 const box=$("log"),stick=box.scrollTop+box.clientHeight>=box.scrollHeight-20;
 box.insertAdjacentHTML("beforeend",lines.map(x=>`<div class="${x.m.startsWith("⚠")?"w":x.m.startsWith("Готово")?"ok":""}"><span>${esc(x.t)}</span>${esc(x.m)}</div>`).join(""));
 while(box.children.length>800)box.firstChild.remove();
 if(stick)box.scrollTop=box.scrollHeight;
}

// ── фільтри ──
// ── групи магазинів: Продукти / Товари / Бюті ──
const GROUPS=[{k:"food",e:"🥦",n:"Продукти",keys:["atb","silpo","simi"]},
 {k:"goods",e:"🏠",n:"Товари",keys:["avrora","kopiyochka","jysk"]},
 {k:"beauty",e:"💄",n:"Бюті",keys:["eva","makeup","brocard"]}];
const groupOfKey=k=>(GROUPS.find(g=>g.keys.includes(k))||{}).k;
const groupOfName=n=>{const s=STORES.find(x=>x.name===n);return s?groupOfKey(s.key):null};

// ── фільтри (20 штук) ──
const F0={groups:[],stores:[],cat:"",promo:"",pmin:"",pmax:"",dmin:"",dmax:"",save:"",umin:"",umax:"",unit:"",
 inc:"",exc:"",disc:false,old:false,photo:false,vol:false,incart:false,nocart:false};
let F={...F0};try{F={...F0,...JSON.parse(localStorage.getItem("filters")||"{}")}}catch(e){}
const saveF=()=>{try{localStorage.setItem("filters",JSON.stringify(F))}catch(e){}};
function resetDataFilters(){F.stores=[];F.cat="";F.promo="";saveF();$("cf").value="";$("pf").value=""}
function activeFilters(){return Object.keys(F0).filter(k=>Array.isArray(F0[k])?F[k].length:F[k]!==F0[k]&&F[k]!=="").length}
function updateFCount(){const n=activeFilters();$("fCnt").textContent=n?n:"";$("fBtn").classList.toggle("on",!!n)}
function buildFilterPanel(){
 const inp=(f,ph,w)=>`<input type="number" data-f="${f}" placeholder="${ph}" step="any" min="0" value="${esc(F[f])}"${w?` style="width:${w}"`:""}>`;
 const chk=(f,t)=>`<label class="fchk"><input type="checkbox" data-f="${f}" ${F[f]?"checked":""}> ${t}</label>`;
 $("fpanel").innerHTML=`
 <div class="frow"><span class="fl">Тип</span><div class="chips" id="fGroups"></div></div>
 <div class="frow"><span class="fl">Магазини</span><div class="chips" id="fStores"></div></div>
 <div class="fgrid">
  <label><span>Категорія</span><select id="cf" data-f="cat"><option value="">Усі категорії</option></select></label>
  <label><span>Акція</span><select id="pf" data-f="promo"><option value="">Усі акції</option></select></label>
  <label><span>Ціна, грн</span><div class="r2">${inp("pmin","від")}${inp("pmax","до")}</div></label>
  <label><span>Знижка, % <i class="pre" data-d="20">20+</i><i class="pre" data-d="30">30+</i><i class="pre" data-d="50">50+</i></span><div class="r2">${inp("dmin","від")}${inp("dmax","до")}</div></label>
  <label><span>Економія, грн</span>${inp("save","від")}</label>
  <label><span>Ціна за одиницю, грн</span><div class="r2">${inp("umin","від")}${inp("umax","до")}</div></label>
  <label><span>Одиниця</span><select data-f="unit"><option value="">Будь-яка</option><option value="за 100 г">⚖️ вага (за 100 г)</option><option value="за 1 л">💧 об'єм (за 1 л)</option><option value="за 1 шт">🔢 штуки</option></select></label>
  <label><span>Містить слова</span><input data-f="inc" placeholder="напр. молоко 2.5" value="${esc(F.inc)}"></label>
  <label><span>Без слів</span><input data-f="exc" placeholder="напр. дитяч, безлакт" value="${esc(F.exc)}"></label>
 </div>
 <div class="frow chkrow">${chk("disc","лише зі знижкою")}${chk("old","лише з перекресленою ціною")}${chk("photo","лише з фото")}${chk("vol","лише з вагою/об'ємом")}${chk("incart","лише в кошику")}${chk("nocart","сховати те, що в кошику")}
  <div class="sp"></div><button class="gray sm" onclick="resetFilters()">✖ Скинути всі фільтри</button></div>`;
 $("fpanel").querySelector('[data-f="unit"]').value=F.unit;
 const on=e=>{const el=e.target.closest("[data-f]");if(!el)return;F[el.dataset.f]=el.type==="checkbox"?el.checked:el.value;
  if(el.dataset.f==="incart"&&F.incart){F.nocart=false;$("fpanel").querySelector('[data-f="nocart"]').checked=false}
  if(el.dataset.f==="nocart"&&F.nocart){F.incart=false;$("fpanel").querySelector('[data-f="incart"]').checked=false}
  saveF();updateFCount();renderSoon()};
 $("fpanel").addEventListener("input",on);$("fpanel").addEventListener("change",on);
 $("fpanel").addEventListener("click",e=>{
  const p=e.target.closest(".pre");if(p){e.preventDefault();F.dmin=p.dataset.d;$("fpanel").querySelector('[data-f="dmin"]').value=F.dmin;saveF();updateFCount();render();return}
  const c=e.target.closest("[data-chip]");if(!c)return;
  const arr=F[c.dataset.chip],v=c.dataset.v,i=arr.indexOf(v);i<0?arr.push(v):arr.splice(i,1);
  saveF();updateFCount();buildStoreFilter();render();
 });
 updateFCount();
}
function toggleFilters(){$("fpanel").classList.toggle("hidden")}
function resetFilters(){F={...F0,groups:[],stores:[]};saveF();buildFilterPanel();buildCatFilter();buildStoreFilter();render()}
function buildStoreFilter(){
 const cnt=new Map(),gc=new Map(),pc=new Map();
 rows.forEach(r=>{cnt.set(r.store,(cnt.get(r.store)||0)+1);const g=groupOfName(r.store);if(g)gc.set(g,(gc.get(g)||0)+1);
  if(r.promo)r.promo.split(", ").forEach(p=>pc.set(p,(pc.get(p)||0)+1))});
 $("fGroups").innerHTML=GROUPS.map(g=>`<button class="chip2 ${F.groups.includes(g.k)?"on":""}" data-chip="groups" data-v="${g.k}">${g.e} ${g.n} <small>${fmtN(gc.get(g.k)||0)}</small></button>`).join("");
 $("fStores").innerHTML=[...cnt].sort((a,b)=>b[1]-a[1]).map(([k,n])=>`<button class="chip2 ${F.stores.includes(k)?"on":""}" data-chip="stores" data-v="${esc(k)}" style="--c:${storeColor(k)}"><i></i>${esc(k)} <small>${fmtN(n)}</small></button>`).join("")||'<span class="info">—</span>';
 const sel=$("pf");
 sel.innerHTML='<option value="">Усі акції</option>'+[...pc].sort((a,b)=>b[1]-a[1]).slice(0,400).map(([p,n])=>`<option value="${esc(p)}">${esc(p.length>60?p.slice(0,60)+"…":p)} (${fmtN(n)})</option>`).join("");
 sel.value=F.promo;if(sel.value!==F.promo)sel.value="";
}
function buildCatFilter(){
 const sel=$("cf"),tree=new Map(),catN=new Map();
 rows.forEach(r=>{if(!r.category)return;catN.set(r.category,(catN.get(r.category)||0)+1);if(!tree.has(r.category))tree.set(r.category,new Map());
  if(r.subcategory){const m=tree.get(r.category);m.set(r.subcategory,(m.get(r.subcategory)||0)+1)}});
 let h='<option value="">Усі категорії</option>';
 [...tree.keys()].sort((a,b)=>a.localeCompare(b,"uk")).forEach(c=>{
  h+=`<option value="c:${esc(c)}">${esc(c)} (${catN.get(c)||0})</option>`;
  [...tree.get(c).entries()].sort((a,b)=>a[0].localeCompare(b[0],"uk")).forEach(([s,k])=>{
   if(s!==c)h+=`<option value="s:${esc(s)}">&nbsp;&nbsp;&nbsp;└ ${esc(s)} (${k})</option>`});
 });
 sel.innerHTML=h;sel.value=F.cat;
}
function pickCat(kind,name){buildCatFilter();F.cat=kind+":"+name;$("cf").value=F.cat;saveF();updateFCount();$("fpanel").classList.remove("hidden");render()}

// ── сортування ──
const SORTS={price_asc:["new_price",1],price_desc:["new_price",-1],disc_desc:["discount",-1],disc_asc:["discount",1],
 unit_asc:["unit_price",1],unit_desc:["unit_price",-1],save_desc:["_save",-1],old_desc:["old_price",-1],
 name_asc:["name",1],name_desc:["name",-1],store_asc:["store",1],promo_asc:["promo",1]};
let SORT="";try{SORT=localStorage.getItem("sort")||""}catch(e){}
function setSort(){SORT=$("sortSel").value;sortKey=null;try{localStorage.setItem("sort",SORT)}catch(e){}render()}
const saving=r=>r.old_price!=null&&r.new_price!=null?Math.round((r.old_price-r.new_price)*100)/100:null;

// ── кошик ──
let CART={};try{CART=JSON.parse(localStorage.getItem("cart")||"{}")}catch(e){}
const inCart=r=>CART[r.key];
function saveCart(){try{localStorage.setItem("cart",JSON.stringify(CART))}catch(e){}cartBadge()}
function cartBadge(){const n=Object.values(CART).reduce((p,c)=>p+c.qty,0);$("cartN").textContent=n?fmtN(n):"";$("cartBtn").classList.toggle("has",!!n)}
function cartChange(k,act){
 if(act==="add"){const r=byKey.get(k);if(!r)return;
  if(CART[k])CART[k].qty++;else CART[k]={qty:1,added:Date.now(),r:Object.fromEntries(["key","name","url","image","store","new_price","old_price","discount","volume","unit_price","unit_label","promo"].map(f=>[f,r[f]]))}}
 else if(CART[k]){if(act==="inc")CART[k].qty++;else if(act==="dec")CART[k].qty--;if(act==="del"||CART[k].qty<=0)delete CART[k]}
 saveCart();
 if(F.incart||F.nocart)render();else redraw();
 if(!$("modal").classList.contains("hidden")&&$("cartBox"))openCart();
}
function cartCtl(r,small){
 const c=inCart(r),k=esc(r.key);
 if(!c)return `<button class="addc${small?" sm":""}" data-cart="add" data-k="${k}" title="Додати в кошик">${small?"🛒＋":"🛒 У кошик"}</button>`;
 return `<span class="qty"><button data-cart="dec" data-k="${k}">−</button><b>${c.qty}</b><button data-cart="inc" data-k="${k}">+</button></span>`;
}
function cartLines(){return Object.entries(CART).map(([k,c])=>({k,...c})).sort((a,b)=>a.added-b.added)}
function openCart(){
 const L=cartLines(),by=new Map();
 L.forEach(x=>{if(!by.has(x.r.store))by.set(x.r.store,[]);by.get(x.r.store).push(x)});
 let total=0,save=0,qty=0;
 const blocks=[...by].map(([st,items])=>{let sub=0;
  const lines=items.map(x=>{const r=x.r,s=(r.new_price||0)*x.qty;sub+=s;qty+=x.qty;save+=(saving(r)||0)*x.qty;
   return `<div class="cline">${r.image?`<img src="${esc(r.image)}" alt="">`:'<div class="noimg">📦</div>'}
    <div class="cn">${r.url?`<a href="${esc(r.url)}" target="_blank">${esc(r.name)}</a>`:esc(r.name)}<small>${esc(r.volume||"")}${r.promo?" · "+esc(r.promo):""}</small></div>
    <div class="cp"><b>${money(r.new_price)}</b>${r.old_price!=null?`<s>${money(r.old_price)}</s>`:""}</div>
    <span class="qty"><button data-cart="dec" data-k="${esc(x.k)}">−</button><b>${x.qty}</b><button data-cart="inc" data-k="${esc(x.k)}">+</button></span>
    <div class="cs">${money(s)} грн</div><button class="cdel" data-cart="del" data-k="${esc(x.k)}" title="Прибрати">✕</button></div>`}).join("");
  total+=sub;
  return `<div class="cstore"><div class="csh"><span class="dot" style="background:${storeColor(st)}"></span><b>${esc(st)}</b><span class="sp"></span>${fmtN(items.length)} поз. · <b>${money(sub)} грн</b></div>${lines}</div>`}).join("");
 $("modal").innerHTML=`<div class="mbox cartbox" id="cartBox"><div class="ch"><h3>🛒 Кошик</h3><span class="sp"></span><button class="gray sm" onclick="closeModal()">✕</button></div>
  ${L.length?blocks+`<div class="ctotal"><span>${fmtN(qty)} шт · ${by.size} ${plural(by.size,"магазин","магазини","магазинів")}</span><span class="sp"></span>
   ${save>0?`<span class="csave">економія ${money(save)} грн</span>`:""}<b>Разом: ${money(total)} грн</b></div>
   <div class="mbtns"><button class="gray" onclick="if(confirm('Очистити кошик?')){CART={};saveCart();openCart();redraw()}">🗑 Очистити</button>
    <button class="gray" onclick="copyCart()">📋 Копіювати список</button><button class="gray" onclick="cartCsv()">⬇ CSV</button>
    <button onclick="cartTable()">📋 Відкрити як таблицю</button></div>`
  :'<div class="note">Кошик порожній. Натискай «🛒 У кошик» біля товарів.</div>'}</div>`;
 $("modal").classList.remove("hidden");
}
function cartText(){
 const by=new Map();cartLines().forEach(x=>{if(!by.has(x.r.store))by.set(x.r.store,[]);by.get(x.r.store).push(x)});
 let t="",tot=0;
 by.forEach((items,st)=>{t+=`${st}:\n`;items.forEach(x=>{const s=(x.r.new_price||0)*x.qty;tot+=s;t+=`  • ${x.r.name} — ${x.qty} × ${money(x.r.new_price)} = ${money(s)} грн\n`});t+="\n"});
 return t+`Разом: ${money(tot)} грн`;
}
function copyCart(){const t=cartText();(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(()=>alert("Список скопійовано"),()=>prompt("Скопіюй список:",t))}
function cartCsv(){
 const q=v=>`"${String(v??"").replace(/"/g,'""')}"`,n=v=>typeof v==="number"?String(v).replace(".",","):v;
 const lines=[["Магазин","Назва","Об'єм","Ціна","Стара ціна","Кількість","Сума","Акція","Посилання"].map(q).join(";")]
  .concat(cartLines().map(x=>[x.r.store,x.r.name,x.r.volume,n(x.r.new_price),n(x.r.old_price),x.qty,n(Math.round((x.r.new_price||0)*x.qty*100)/100),x.r.promo,x.r.url].map(q).join(";")));
 download("koshyk.csv","\ufeff"+lines.join("\n"),"text/csv;charset=utf-8");
}
function cartTable(){closeModal();showRows(cartLines().map(x=>({...x.r})),{kind:"cart",title:"🛒 Кошик",stage:`🛒 Товари з кошика: ${cartLines().length} поз.`,log:"Відкрито кошик: {added} товарів"})}

// ── відображення: таблиця / картки / великі фото ──
let MODE="table";try{MODE=localStorage.getItem("mode")||"table"}catch(e){}
const MODES={cards:{w:205,h:430,ih:185},photos:{w:300,h:610,ih:340}},GAP=14;
function setMode(m){MODE=m;try{localStorage.setItem("mode",m)}catch(e){}
 document.querySelectorAll("#modeSeg button").forEach(b=>b.classList.toggle("on",b.dataset.m===m));$("out").innerHTML="";render()}
const ROWH=84,BUF=8;let VIEW=[],vtRange=[-1,-1],vgRange=[-1,-1,-1],rafP=0;
const COLW=["72px","","78px","78px","66px","76px","112px","110px","140px","80px","106px"];
function sortBy(k){if(k==="image"||k==="cart")return;sortDir=sortKey===k?-sortDir:1;sortKey=k;$("sortSel").value="";SORT="";render()}
const LC=new WeakMap();
function lname(r){let v=LC.get(r);if(v===undefined){v=(r.name||"").toLowerCase();LC.set(r,v)}return v}
function filtered(){
 const q=$("q").value.toLowerCase().trim().replace(/^\.\s*/,"").replace(/^["«„“](.*)["»”“]$/,"$1"),num=v=>v===""||v==null?null:+v;
 const pmin=num(F.pmin),pmax=num(F.pmax),dmin=num(F.dmin),dmax=num(F.dmax),smin=num(F.save),umin=num(F.umin),umax=num(F.umax);
 const inc=F.inc.toLowerCase().split(/\s+/).filter(Boolean),exc=F.exc.toLowerCase().split(/[,\s]+/).filter(Boolean);
 const gs=F.groups.length?new Set(F.groups):null,ss=F.stores.length?new Set(F.stores):null,cf=F.cat,pf=F.promo;
 const any=q||pmin!=null||pmax!=null||dmin!=null||dmax!=null||smin!=null||umin!=null||umax!=null||F.unit||inc.length||exc.length||gs||ss||cf||pf||F.disc||F.old||F.photo||F.vol||F.incart||F.nocart;
 let list=!any?rows.slice():rows.filter(r=>{
  if(ss&&!ss.has(r.store))return false;
  if(gs&&!gs.has(groupOfName(r.store)))return false;
  if(cf&&(cf.startsWith("c:")?r.category!==cf.slice(2):r.subcategory!==cf.slice(2)))return false;
  if(pf&&!hasPromo(r,pf))return false;
  const p=r.new_price;
  if(pmin!=null&&!(p>=pmin))return false;if(pmax!=null&&!(p<=pmax))return false;
  if(dmin!=null&&!((r.discount||0)>=dmin))return false;if(dmax!=null&&!((r.discount||0)<=dmax))return false;
  if(smin!=null&&!((saving(r)||0)>=smin))return false;
  if(umin!=null&&!(r.unit_price>=umin))return false;if(umax!=null&&!(r.unit_price!=null&&r.unit_price<=umax))return false;
  if(F.unit&&r.unit_label!==F.unit)return false;
  if(F.disc&&r.discount==null)return false;if(F.old&&r.old_price==null)return false;
  if(F.photo&&!r.image)return false;if(F.vol&&(!r.volume||r.volume==="1 шт"))return false;
  if(F.incart&&!inCart(r))return false;if(F.nocart&&inCart(r))return false;
  if(q||inc.length||exc.length){const n=lname(r);
   if(q&&!n.includes(q))return false;if(inc.some(w=>!n.includes(w)))return false;if(exc.some(w=>n.includes(w)))return false}
  return true;
 });
 let k=sortKey,d=sortDir;
 if(!k&&SORTS[SORT])[k,d]=SORTS[SORT];
 if(k){const get=k==="_save"?saving:r=>r[k];
  list.sort((a,b)=>{const x=get(a),y=get(b);
   if(x==null||x==="")return (y==null||y==="")?0:1;if(y==null||y==="")return -1;
   return (typeof x==="number"?x-y:String(x).localeCompare(String(y),"uk"))*d})}
 return list;
}
function catCell(r){
 if(!r.category)return '<span class="info">—</span>';
 const sub=r.subcategory&&r.subcategory!==r.category;
 return (sub?`<span class="cat" data-k="s" data-n="${esc(r.subcategory)}">${esc(r.subcategory)}</span>`+
   (r.subcategory_url?`<span class="ext" title="Усі товари категорії на сайті" data-u="${esc(r.subcategory_url)}" data-n="${esc(r.subcategory)}">↗</span>`:"")+"<br>":"")+
  `<span class="${sub?"catsub cat":"cat"}" data-k="c" data-n="${esc(r.category)}">${esc(r.category)}</span>`+
  (sub||!r.category_url?"":`<span class="ext" title="Усі товари категорії на сайті" data-u="${esc(r.category_url)}" data-n="${esc(r.category)}">↗</span>`);
}
function rowHtml(r){
 const c=storeColor(r.store);
 return `<tr class="r${inCart(r)?" incart":""}">
  <td>${r.image?`<img src="${esc(r.image)}" alt="" decoding="async">`:""}</td>
  <td><div class="cl">${r.url?`<a href="${esc(r.url)}" target="_blank">${esc(r.name)}</a>`:esc(r.name)}</div></td>
  <td class="num old">${r.old_price==null?"—":money(r.old_price)}</td>
  <td class="num new">${money(r.new_price)}</td>
  <td class="num">${r.discount==null?"—":`<span class="disc">-${r.discount}%</span>`}</td>
  <td class="num">${esc(r.volume)}</td>
  <td><div class="cl">${r.unit_price==null?"—":money(r.unit_price)+" грн "+esc(r.unit_label)}</div></td>
  <td><div class="cl">${catCell(r)}</div></td>
  <td><div class="cl">${esc(r.promo)||'<span class="info">—</span>'}</div></td>
  <td><span class="tag" style="background:${c}22;color:${c}">${esc(r.store)}</span></td>
  <td class="cc">${cartCtl(r,true)}</td></tr>`;
}
function cardHtml(r){
 const c=storeColor(r.store),sv=saving(r),u=r.url?` href="${esc(r.url)}" target="_blank"`:"";
 return `<div class="pc${inCart(r)?" incart":""}">
  <a class="pimg"${u}>${r.image?`<img src="${esc(r.image)}" alt="" loading="lazy" decoding="async">`:'<div class="noimg">📦</div>'}
   ${r.discount!=null?`<span class="pdisc">-${r.discount}%</span>`:""}</a>
  <div class="pb"><span class="tag" style="background:${c}22;color:${c}">${esc(r.store)}</span>
   <a class="pname"${u} title="${esc(r.name)}">${esc(r.name)}</a>
   <div class="pmeta">${esc(r.volume||"")}${r.unit_price!=null?` · ${money(r.unit_price)} грн ${esc(r.unit_label)}`:""}</div>
   <div class="pprice"><b>${money(r.new_price)} ₴</b>${r.old_price!=null?`<s>${money(r.old_price)}</s>`:""}${sv>0?`<span class="psave">−${money(sv)} ₴</span>`:""}</div>
   <div class="ppromo" title="${esc(r.promo)}">${esc(r.promo)}</div>
   <div class="pcart">${cartCtl(r)}</div></div></div>`;
}
function ensureTable(){
 if($("vtb"))return;
 $("out").innerHTML=`<div class="tablewrap"><table class="vt"><colgroup>${COLW.map(w=>`<col${w?` style="width:${w}"`:""}>`).join("")}</colgroup>
  <thead><tr id="vth"></tr></thead><tbody id="vtb"></tbody></table></div>`;
 vtRange=[-1,-1];
}
function drawHead(){
 $("vth").innerHTML=cols.map(([k,t])=>`<th data-sort="${k}">${t}${sortKey===k?(sortDir>0?" ▲":" ▼"):""}</th>`).join("");
}
function drawRows(force){
 const tb=$("vtb");if(!tb)return;
 const hh=$("hdr").offsetHeight,top=tb.getBoundingClientRect().top+scrollY;
 const from=Math.max(0,Math.floor((scrollY+hh-top)/ROWH)-BUF);
 const to=Math.min(VIEW.length,from+Math.ceil(innerHeight/ROWH)+BUF*2);
 if(!force&&from===vtRange[0]&&to===vtRange[1])return;
 vtRange=[from,to];
 let h=from?`<tr class="spacer" style="height:${from*ROWH}px"><td colspan="11"></td></tr>`:"";
 for(let i=from;i<to;i++)h+=rowHtml(VIEW[i]);
 const rest=(VIEW.length-to)*ROWH;
 if(rest>0)h+=`<tr class="spacer" style="height:${rest}px"><td colspan="11"></td></tr>`;
 tb.innerHTML=h;
}
function ensureGrid(){
 if($("vg")&&$("vg").dataset.m===MODE)return;
 const m=MODES[MODE];
 $("out").innerHTML=`<div id="vg" class="vg" data-m="${MODE}" style="--ch:${m.h}px;--ih:${m.ih}px"><div id="vgi" class="vgi"></div></div>`;
 vgRange=[-1,-1,-1];
}
function drawGrid(force){
 const g=$("vg");if(!g)return;
 const m=MODES[MODE],cols=Math.max(1,Math.floor((g.clientWidth+GAP)/(m.w+GAP))),rh=m.h+GAP,nr=Math.ceil(VIEW.length/cols);
 const hh=$("hdr").offsetHeight,top=g.getBoundingClientRect().top+scrollY;
 const from=Math.max(0,Math.floor((scrollY+hh-top)/rh)-2),to=Math.min(nr,from+Math.ceil(innerHeight/rh)+4);
 if(!force&&from===vgRange[0]&&to===vgRange[1]&&cols===vgRange[2])return;
 vgRange=[from,to,cols];
 g.style.height=Math.max(0,nr*rh-GAP)+"px";
 const inner=$("vgi");inner.style.transform=`translateY(${from*rh}px)`;inner.style.gridTemplateColumns=`repeat(${cols},minmax(0,1fr))`;
 let h="";for(let i=from*cols,e=Math.min(VIEW.length,to*cols);i<e;i++)h+=cardHtml(VIEW[i]);
 inner.innerHTML=h;
}
function redraw(force=true){MODE==="table"?drawRows(force):drawGrid(force)}
function render(){
 if(!rows.length)return;
 VIEW=filtered();
 $("pinfo").textContent=`${fmtN(VIEW.length)} з ${fmtN(rows.length)} товарів`;
 if(!VIEW.length){$("out").innerHTML=`<div class="note">За цими фільтрами нічого не знайдено. <a href="#" onclick="event.preventDefault();resetFilters()">Скинути фільтри</a></div>`;return}
 if(MODE==="table"){if($("vg"))$("out").innerHTML="";ensureTable();drawHead();drawRows(true)}
 else{if($("vtb"))$("out").innerHTML="";ensureGrid();drawGrid(true)}
}
addEventListener("scroll",()=>{if(!rafP)rafP=requestAnimationFrame(()=>{rafP=0;redraw(false)})},{passive:true});
addEventListener("resize",()=>redraw(true));
$("out").addEventListener("click",e=>{
 const cb=e.target.closest("[data-cart]");if(cb){e.preventDefault();cartChange(cb.dataset.k,cb.dataset.cart);return}
 const th=e.target.closest("th[data-sort]");if(th){sortBy(th.dataset.sort);return}
 const ex=e.target.closest(".ext");if(ex){openCatalog(ex.dataset.u,ex.dataset.n);return}
 const ct=e.target.closest(".cat");if(ct)pickCat(ct.dataset.k,ct.dataset.n);
});
$("modal").addEventListener("click",e=>{const cb=e.target.closest("[data-cart]");if(cb)cartChange(cb.dataset.k,cb.dataset.cart)});
let qTimer=0;function renderSoon(){clearTimeout(qTimer);qTimer=setTimeout(render,200)}



function csv(){
 const h=["Фото","Назва товару","Стара ціна","Нова ціна","% знижки","Об'єм","Ціна за од.","Од.","Категорія","Підкатегорія","Акція","Магазин","Посилання"];
 const q=v=>`"${String(v??"").replace(/"/g,'""')}"`;
 const lines=[h.map(q).join(";")].concat(filtered().map(r=>[r.image,r.name,r.old_price,r.new_price,r.discount,r.volume,
  r.unit_price,r.unit_label,r.category,r.subcategory,r.promo,r.store,r.url].map(v=>q(typeof v==="number"?String(v).replace(".",","):v)).join(";")));
 const blob=new Blob(["﻿"+lines.join("\n")],{type:"text/csv;charset=utf-8"});
 const a=document.createElement("a");a.href=URL.createObjectURL(blob);
 a.download=`${($("ptitle").textContent||"tovary").replace(/[^\wа-яіїєґ]+/gi,"_").slice(0,60)}.csv`;a.click();
}

async function refresh(){await fetch("/api/refresh",{method:"POST"});promosBy={};
 if(current&&!$("view").classList.contains("hidden")){
  if(current.src)runListing(current.src.params,current.src.title);
  else if(!["db","import","cart"].includes(current.params.type))runListing(current.params,current.title);
 }
 selectStore(storeSel);loadCategories()}

buildFilterPanel();cartBadge();setModeButtons();
loadStores().catch(e=>$("promos").innerHTML=`<div class="err">${esc(e.message)}</div>`);loadCategories();
// при відкритті сайту одразу показуємо товари з бази (або прогрес, якщо база саме оновлюється)
dbInfo().then(d=>{
 if(d.update_job)runListing({type:"update"},"Оновлення всіх товарів");
 else if(d.count)openDb();
});

function setModeButtons(){document.querySelectorAll("#modeSeg button").forEach(b=>b.classList.toggle("on",b.dataset.m===MODE));$("sortSel").value=SORT}
