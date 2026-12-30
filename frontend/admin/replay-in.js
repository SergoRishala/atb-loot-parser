// Відтворення візиту, частина всередині сайту: сторінка /?replay=1&notrack=1 у рамці replay.html (лише адмін).
// Підключається найпершим рядком mobile.html. Спершу відрізає сторінку від усього справжнього: сховище браузера, cookie,
// запити, що щось змінюють, пошук на сайтах магазинів, посилання назовні. Потім дає програвачу RP: знайти кнопку, натиснути, погортати.
(()=>{
const H=(()=>{try{return parent!==window&&parent.RPH||null}catch(e){return null}})();
if(!H){location.replace("/admin/analytics");return}
const def=(o,k,v)=>Object.defineProperty(o,k,{configurable:true,...(typeof v==="object"&&v&&("get" in v)?v:{value:v,writable:true})});

// ── сховище: своє, лише в пам'яті програвача; кошик адміна в цьому ж браузері не чіпаємо ──
const box=m=>({getItem:k=>m.has(String(k))?m.get(String(k)):null,setItem:(k,v)=>{m.set(String(k),String(v))},removeItem:k=>{m.delete(String(k))},clear:()=>m.clear(),key:i=>[...m.keys()][i]??null,get length(){return m.size}});
const ls=box(H.ls),ss=box(new Map([["introSeen","1"]]));
def(window,"localStorage",{get:()=>ls});def(window,"sessionStorage",{get:()=>ss});
def(document,"cookie",{get:()=>"",set(){}});
if(window.localStorage!==ls||window.sessionStorage!==ss){H.fail("Цей браузер не дозволяє відокремити відтворення від сайту");window.stop();return}

// ── мережа: читати можна лише товари й налаштування; решта отримує порожню відповідь і нікуди не йде ──
const real=window.fetch.bind(window),READ=/^\/(api\/(site|stores|db(\/(info|showcase|parts|page))?|recs|shopstats(\/(goods|types))?|compare|promos|shops)$|icons\/|logos\/)/;
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{"Content-Type":"application/json"}});
window.fetch=async(u,o)=>{const x=new URL(typeof u==="string"?u:u.url||String(u),location.href),p=x.pathname,m=String(o&&o.method||"GET").toUpperCase();
 if(p==="/api/search1")return json({rows:H.found(x.searchParams.get("store"),x.searchParams.get("q")),error:null});
 if(p==="/api/shopstats/goods"){const L=H.goods(["s","m","t"].map(k=>x.searchParams.get(k)||"").join("|"));if(L)return json({rows:L})}
 if(p==="/api/watch")return json({watches:[],hits:[],stores:[],unread:0,tg:null,bot:"naradari_bot"});
 if(m!=="GET"||x.origin!==location.origin||!READ.test(p))return json({ok:true});
 const k=p+x.search;let c=H.cache.get(k);
 if(!c){c=real(x.href,{cache:"default"}).then(async r=>({s:r.status,b:p==="/api/site"?JSON.stringify({...await r.json(),admin:false,public:true,intro:false}):await r.arrayBuffer(),t:r.headers.get("Content-Type")||"application/json"}));H.cache.set(k,c);
  c.then(r=>{if(r.s>=400)H.cache.delete(k)},()=>H.cache.delete(k))}
 const r=await c;return new Response(r.b,{status:r.s,headers:{"Content-Type":r.t}})};
window.XMLHttpRequest=class{open(){}setRequestHeader(){}send(){}abort(){}addEventListener(){}};
def(window,"open",()=>null);def(window,"alert",()=>{});def(window,"prompt",()=>null);def(window,"confirm",()=>H.confirm());def(window,"AudioContext",undefined);def(window,"webkitAudioContext",undefined);def(window,"WebSocket",undefined);def(window,"EventSource",undefined);
for(const [k,v] of [["sendBeacon",()=>true],["vibrate",()=>true],["share",()=>Promise.resolve()],["serviceWorker",undefined],["clipboard",{writeText:()=>Promise.resolve()}],["getBattery",undefined]])try{def(navigator,k,v)}catch(e){}
try{def(window,"Notification",undefined)}catch(e){}
HTMLElement.prototype.focus=function(){};                       // щоб на телефоні адміна не вискакувала клавіатура
addEventListener("click",e=>{const a=e.target.closest&&e.target.closest("a[href]");if(a&&!/^(#|javascript:)/i.test(a.getAttribute("href")))e.preventDefault()},true);
addEventListener("submit",e=>e.preventDefault(),true);

// ── історія: своя, бо справжня в рамці спільна з програвачем і «Назад» закривав би його ──
const HP=History.prototype,put=HP.replaceState.bind(history),stack=[{s:null,u:location.href}];let cur=0;
def(history,"state",{get:()=>stack[cur].s});
def(history,"pushState",(s,t,u)=>{stack.length=cur+1;stack.push({s,u:u==null?stack[cur].u:new URL(u,location.href).href});cur++;put(null,"",stack[cur].u)});
def(history,"replaceState",(s,t,u)=>{stack[cur]={s,u:u==null?stack[cur].u:new URL(u,location.href).href};put(null,"",stack[cur].u)});
def(history,"back",()=>{setTimeout(()=>{if(!cur)return;cur--;put(null,"",stack[cur].u);dispatchEvent(new PopStateEvent("popstate",{state:stack[cur].s}))},0)});
def(history,"go",n=>{if(n<0)history.back()});

// ── швидке перемотування: без анімацій ──
let FF=false;const anim=Element.prototype.animate;
if(anim)Element.prototype.animate=function(...a){const x=anim.apply(this,a);if(FF)queueMicrotask(()=>{try{x.finish()}catch(e){x.cancel()}});return x};
const st=document.createElement("style");st.textContent="#sstat .sbox{display:none}html{scrollbar-width:none}::-webkit-scrollbar{display:none}html.rpff *,html.rpff *::before,html.rpff *::after{transition:none!important;animation-duration:.001s!important;animation-delay:0s!important}";document.head.appendChild(st);
for(const o of [window,Element.prototype])for(const k of ["scrollTo","scrollBy","scrollIntoView"]){const f=o[k];if(!f)continue;const g=function(...a){if(FF&&a[0]&&typeof a[0]==="object")a[0]={...a[0],behavior:"auto"};return f.apply(this,a)};o===window?window[k]=g:o[k]=g}

const sleep=ms=>new Promise(r=>setTimeout(r,ms)),q=s=>{try{return document.querySelector(s)}catch(e){return null}},cls=(id,c="on")=>{const e=document.getElementById(id);return !!e&&e.classList.contains(c)&&!e.dataset.out};
const J=JSON.stringify;
let E=[];                                                       // що сайт сам повідомив після наших натискань
const ID={tab:"tab",store_open:"store",story_open:"store",radar_store:"store",product_open:"key",cart_add:"key",cart_remove:"key",category:"cat",page_next:"page",search:"q"};
const id=(t,d)=>t+"|"+String((d||{})[ID[t]]??"").replace(/^\./,"");
addEventListener("DOMContentLoaded",()=>{window.track=(type,data)=>{if(type!=="tap")E.push(id(type,data))}});

// вікна поверх сторінки: літера стану → чи відкрите, як закрити, як відкрити
const LAY={s:["#sheet",()=>cls("sheet","show"),()=>closeSheet()],y:["#sv",()=>!!SV,()=>closeStory()],h:["#shopsPage",()=>cls("shopsPage"),()=>closeShops(),()=>openShops()],a:["#aip",()=>cls("aip"),()=>closeAi(),()=>openAi()],
 r:["#rdp",()=>cls("rdp"),()=>closeRadar(),()=>openRadar()],c:["#cmp",()=>cls("cmp"),()=>cmpLeave(),()=>openCmp()],k:["#catp",()=>cls("catp"),()=>catLeave(),()=>openCats()],t:["#statp",()=>cls("statp"),()=>statLeave(),()=>openStats()],e:["#rcp",()=>cls("rcp"),()=>rcpLeave(),()=>openRcp()]};
const ZL={sheet:"s",story:"y",shops:"h",ai:"a",radar:"r",cmp:"c",cats:"k",stats:"t",receipt:"e"};
const shut=async(keep="")=>{let n=0;for(const k in LAY)if(!keep.includes(k)&&LAY[k][1]()){LAY[k][2]();n++}if(!keep.includes("m")&&$("smenu")){closeStoreMenu();n++}if(n)await sleep(FF?20:320);return n};
const land=()=>{if(FF&&PNT)PNT()};
const vis=e=>{const r=e.getBoundingClientRect();return r.width>1&&r.height>1&&getComputedStyle(e).visibility!=="hidden"};

// ── кнопка за ключем теплової карти ──
// «Статистика»: у багатьох кнопок ключ однаковий, а числа в підписі щодня інші. Порівнюємо лише літери: назву магазину чи типу
const abc=s=>s.replace(/\P{L}+/gu,"").toLowerCase(),lcp=(a,b)=>{let i=0;while(i<a.length&&a[i]===b[i])i++;return i};
const blk=e=>{const s=e.closest(".sc");return s?s.id.slice(5):"sh"};
function findStat(k,z,l){const bar=/^button\.l?$/.test(k);let L=[...document.querySelectorAll(bar?"#stat-duel .du button":"#statIn [onclick],#sheetIn .st-s [onclick],#sheetIn .st-g [onclick]")].filter(e=>vis(e)&&(bar||HM.key(e)===k)&&HM.zone(e)===z);
 if(k==="on:STATS.bar"&&z==="stats"){const w=/: від /.test(l)?["range"]:/орівняли /.test(l)?["same"]:/: \d+%$/.test(l)?["nine"]:["race"],B=L.filter(e=>w.includes(blk(e)));if(B.length)L=B}
 if(L.length<2||!l)return L[0]||null;const same=/орівняли /.test(l),a=abc(same?l.replace(/^.*?орівняли/,"порівняли"):l),n=+l.replace(/\D/g,"")||0;
 const R=L.map((e,i)=>{const t=HM.label(e),b=abc(same?t.replace(/^.*?орівняли/,"порівняли"):t),c=lcp(a,b);return {e,i,d:Math.abs((+t.replace(/\D/g,"")||0)-n),s:t===l?1e3:c>=4||c&&c===Math.min(a.length,b.length)?c:0}}).filter(r=>r.s);
 return R.length?R.sort((x,y)=>y.s-x.s||x.d-y.d||x.i-y.i)[0].e:null}
// дочекатися, поки намалюється «Статистика» і товари під смужкою
async function settle(ms){for(const t=Date.now();Date.now()-t<ms;await sleep(50))if(!cls("statp")||q("#statIn .sc")&&!q(".stx .ld:not(.no)"))return}
function find(k,z,l){if((z==="stats"||z==="sheet")&&/^(on:STATS\.|button\.l?$)/.test(k)){const e=findStat(k,z,l);if(e||z==="stats")return e}let L=[];
 const m=/^card:(.*?)(\/(\+|-|fav))?$/s.exec(k);
 if(m){const s=m[3]==="+"?"[data-inc],.add,.tadd":m[3]==="-"?"[data-dec]":m[3]==="fav"?"[data-fav]":"";
  for(const c of document.querySelectorAll(`.card[data-k="${CSS.escape(m[1])}"],.aipc[data-k="${CSS.escape(m[1])}"],.sv-tile[data-k="${CSS.escape(m[1])}"]`)){if(!s)L.push(c);else{const b=c.querySelector(s);if(b)L.push(b)}}}
 else if(k[0]==="#"){const e=document.getElementById(k.slice(1));if(e)L.push(e)}
 if(!L.length)for(const e of document.querySelectorAll(HM.SEL)){try{if(!e.matches("label")&&HM.key(e).slice(0,300)===k)L.push(e)}catch(x){}}
 L=L.filter(vis);if(!L.length)return null;
 if(ZL[z]||z==="menu")L=L.filter(e=>HM.zone(e)===z);
 const sc=e=>{const r=e.getBoundingClientRect(),zz=HM.zone(e);return (zz===z?8:0)+(l&&HM.label(e)===l?4:0)+(r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth?2:0)};
 if(/^(button|a|input|select|summary|div|span)\./.test(k)&&L.length>1&&l)L=L.filter(e=>HM.label(e)===l);
 return L.map(e=>[sc(e),e]).sort((a,b)=>b[0]-a[0]).map(a=>a[1])[0]||null}

// показати елемент на екрані: сторінка й стрічки гортаються до нього. true — довелося гортати
async function show(e,ms){let moved=false;const go=(o,x,y)=>{if(Math.abs(x)<2&&Math.abs(y)<2)return;moved=true;o.scrollBy({left:x,top:y,behavior:FF?"auto":"smooth"})};
 let fixed=false,r=e.getBoundingClientRect();
 for(let p=e;p&&p!==document.body;p=p.parentElement){const s=getComputedStyle(p);if(s.position==="fixed"){fixed=true;}
  if(p!==e){const c=p.getBoundingClientRect(),dx=p.scrollWidth>p.clientWidth+2&&/auto|scroll/.test(s.overflowX)&&(r.left<c.left||r.right>c.right)?r.left+r.width/2-c.left-c.width/2:0,
   dy=p.scrollHeight>p.clientHeight+2&&/auto|scroll/.test(s.overflowY)&&(r.top<c.top||r.bottom>c.bottom)?r.top+r.height/2-c.top-c.height/2:0;go(p,dx,dy)}
  if(fixed)break}
 if(!fixed&&!e.closest(".top,.tabs")){const top=70,bot=innerHeight-90;if(r.height<bot-top?(r.top<top||r.bottom>bot):(r.top>bot-60||r.bottom<top+60))go(window,0,r.top+Math.min(r.height,bot-top)/2-(top+bot)/2)}
 if(moved)await sleep(FF?0:ms);return moved}

// чи не закриває елемент відкрите вікно; закриває — отже гість його вже закрив, просто це не записалося
async function clear(e,x,y){for(let i=0;i<3;i++){const u=document.elementFromPoint(x,y);if(!u||e===u||e.contains(u)||u.contains(e))return;let k=u.closest("#shade")?"s":Object.keys(LAY).find(k=>u.closest(LAY[k][0]));if(k&&e.closest(LAY[k][0]))return;
  if(k){if(LAY[k][1]())LAY[k][2]()}else if(u.closest("#smenu"))closeStoreMenu();else return;await sleep(FF?20:330)}}

const point=(e,x,y)=>{const b=e.matches(".st")?e.querySelector(".ring")||e:e,r=b.getBoundingClientRect(),c=(v,a,z)=>Math.min(z,Math.max(a,v));return [c(r.left+r.width*(x??.5),2,innerWidth-2),c(r.top+r.height*(y??.5),2,innerHeight-2)]};
// кнопки, які надсилали щось від гостя: показуємо натискання, але не виконуємо
// у вікні ШІ натискаємо лише те, що нічого не питає в помічника: товар, «що я робив», «показати всі результати»; решту показують записи розмови
const AIOK=/^(on:(closeAi|aiShowSearch)$|summary\.|card:)/,DEAD=/^(#(ai|sg|fbGo|fbText|fbCon)|on:(ai|sg|fbSend))/;
function press(e,k,z,x,y){if(z==="ai"?!AIOK.test(k):DEAD.test(k)||e.disabled||e.matches("select,input,textarea")&&!/checkbox/.test(e.type))return false;
 const o={bubbles:true,cancelable:true,composed:true,isPrimary:true,pointerId:1,pointerType:"touch",button:0,clientX:x,clientY:y};
 e.dispatchEvent(new PointerEvent("pointerdown",o));e.dispatchEvent(new PointerEvent("pointerup",o));if(e.isConnected)e.dispatchEvent(new MouseEvent("click",{...o,view:window,detail:1}));land();return true}

const key=n=>(SBY[n]||{}).k;
async function type(e,text,ms){const ff=FF||!ms;let c=0;const v=e.value;if(text.startsWith(v))c=v.length;      // дописує, а не починає спочатку
 if(ff)e.value=text;else for(let i=c+1;i<=text.length;i++){e.value=text.slice(0,i);await sleep(Math.min(140,ms/text.length))}}

// дія за подією статистики — коли натискання не записане або кнопки вже немає
const DO={
 tab:async d=>{const b={home:"tHome",promos:"tPromo",ai:"tAi",compare:"tCmp",catalog:"tCats",fav:"tFav",stats:"tStats",receipt:"tReceipt",radar:"tRadar",shops:"tShops"}[d.tab];
  if(d.tab==="alerts")openAlerts();else if(d.tab==="compare"&&cmpOff())return "Вкладка «Порівняння» зараз вимкнена";else if(b){await shut();$(b).click()}else return ""},
 store_open:async d=>{const k=key(d.store);if(!k)return "Цього магазину вже немає на сайті";if(THEME===k)return;const r=$("rdp"),b=d.from==="radar"&&cls("rdp")&&r.querySelector(".rd-b.mid");await shut(b?"r":"");b?enterStore(k,b,closeRadar):enterStore(k,q(`#stories .st[data-st="${k}"] .ring`))},
 story_open:async d=>{const k=key(d.store);if(!k)return "Цього магазину вже немає на сайті";await shut();openStory(k,0,q(`#stories .st[data-st="${k}"]`))},
 radar_store:async d=>{const s=SBY[d.store];if(!s)return "Цього магазину вже немає на сайті";if(!cls("rdp")){await shut();openRadar();await sleep(FF?60:700)}
  let b;for(let i=0;i<30&&!b;i++){b=[...document.querySelectorAll("#rdS .rd-b:not(.pr)")].find(e=>HM.key(e)==="rd:"+s.n);if(!b)await sleep(100)}if(b)b.click();else return "Магазину зараз немає на радарі"},
 product_open:async d=>{if(!findRow(d.key))return "Товару вже немає в базі";if(SV)closeStory();openProduct(d.key);if(findRow(d.key)._gone)return "Товару вже немає в базі, показую те, що збереглося"},
 cart_add:async d=>{addCart(d.key,1);after(d.key)},cart_remove:async d=>{addCart(d.key,-1);after(d.key)},
 cart_open:async d=>{if(d.items===0&&Object.keys(CART).length){CART={};LS.set("cart",CART);badges()}openCart()},
 search:async d=>{if(d.from==="compare"){if(cmpOff())return "Вкладка «Порівняння» зараз вимкнена";if(!cls("cmp")){await shut();openCmp()}const e=q("#cmp .cmp-q");e.value=d.q;CMP.q=d.q;cmpLoad(0);return}
  if(!d.q||d.q.toLowerCase()==="admin")return;await shut();if(TAB!=="home")goTab("home");$("q").value=d.q;$("qx").classList.remove("hidden");doSearch();
  // старі візити: магазин уже закрили, але це не записалося — видно з того, скільки товарів тоді знайшлося
  if(THEME&&d.db>VIEW.length*1.5+5)exitStore(()=>doSearch())},
 category:async d=>{if(d.type){const k=key(d.store);if(!k||!TYPES[d.type]&&d.type!=="-")return "Цієї категорії вже немає";await shut();if(THEME!==k)enterStore(k,null);for(let i=0;i<30&&!(THEME===k&&SCT[k] instanceof Map);i++)await sleep(100);if(THEME===k&&SCAT!==d.type)setSCat(d.type);return}if(d.cat==="Рекомендації"){await shut();openRecs();return}const i=CATS.findIndex(c=>c.n===d.cat||c.name===d.cat);if(i<0)return "Цієї категорії вже немає";await shut();pickCat(i,d.sub)},
 promo_open:async d=>{const k=key(d.store);if(TAB!=="promo"){await shut();openPromos()}for(let i=0;i<30&&!(window._PL&&_PL[k]);i++)await sleep(100);if(!k||!window._PL||!_PL[k]||!_PL[k][d.i])return "Цієї акції вже немає";pickPromo(k,d.i);return "Акції магазину могли змінитися"},
 suggest_open:async()=>openSuggest(),contacts_open:async()=>openContacts(),sort_open:async()=>openSort(),page_next:async d=>goPage(d.page),
 store_menu:async d=>{const k=key(d.store),b=k?q(`#stories .st[data-st="${k}"]`):q("#stories .st[data-add]");if(b){await shut();openStoreMenu(b)}else return "Кнопки магазину зараз немає"},
 a2h:async()=>openA2H()};
function after(k){refreshCard(k);if(q("#sheetIn .cst, #sheetIn .empty")&&cls("sheet","show")&&!q("#sheetIn .pd"))openCart();const b=$("pdAdd");if(b&&CART[k]&&String(b.getAttribute("onclick")).includes(k))b.textContent=`✓ У кошику (${CART[k].q})`}

// ── товари, які гість бачив: W.b і W.s — смуги магазинів (головна і пошук), W.g — список. {ключ смуги: {місце: ключ товару}} ──
let W={b:{},s:{},g:{}};
const mix=(L,m)=>{if(!m)return L;const ks=Object.keys(m);if(!ks.length)return L;const at=new Map();for(const i of ks){const r=BYK.get(m[i])||findRow(m[i]);if(r)at.set(+i,r)}
 const used=new Set([...at.values()].map(r=>r.key)),rest=L.filter(r=>!used.has(r.key)),out=[];let j=0;
 for(let i=0;at.size||j<rest.length;i++){if(at.has(i)){out.push(at.get(i));at.delete(i)}else if(j<rest.length)out.push(rest[j++]);else{const n=Math.min(...at.keys());out.push(at.get(n));at.delete(n)}}return out};
addEventListener("DOMContentLoaded",()=>{const f0=window.filtered,b0=window.renderBands;
 window.filtered=function(){return mix(f0.apply(this,arguments),W.g)};
 window.renderBands=function(el){b0.apply(this,arguments);const w=el.id==="bands"?W.b:el.id==="sbands"?W.s:null;if(w)bands(el,w)}});
function bands(el,w){for(const b of el.querySelectorAll(":scope>.sband")){const m=w[b.dataset.k];if(!m)continue;const rail=b.querySelector(".srail"),L=[...rail.children].map(c=>c.dataset.k&&findRow(c.dataset.k)).filter(Boolean);
 patchKids(rail,mix(L,m),r=>fcard(r),rail.querySelector(".allc"));for(const c of rail.children)c.style.setProperty("--i",0)}}

// перемалювати розмову, не збиваючи відгорнуті стрічки товарів
const keepAi=f=>{const b=$("aiMsgs"),S=[...b.querySelectorAll(".aiprods[id]")].map(e=>[e.id,e.scrollLeft]),D=[...b.querySelectorAll("[data-ai] details[open]")].map(e=>e.closest("[data-ai]").dataset.ai);f();
 for(const [i,x] of S){const e=$(i);if(e&&x)e.scrollLeft=x}for(const i of D){const e=b.querySelector(`[data-ai="${i}"] details`);if(e)e.open=true}};
window.RP={
 // товари наступного екрана; якщо він уже намальований інакше — перемалювати на місці
 want(w){W=w},
 seen(g,L){const c=g[0];if(c==="t")return;if(c==="a"){const i=+g.slice(2),m=AIM[i];if(!m||m.ask||m.role!=="ai"||m.only)return;const P=m.products||(m.products=[]);let ch=false;
   for(const [n,k] of L){const r=findRow(k);if(!r||(P[n]||{}).key===k)continue;const j=P.findIndex(x=>x.key===k);if(j>=0)P.splice(j,1);n<P.length?P.splice(n,j<0?1:0,r):P.push(r);ch=true}if(ch)keepAi(()=>aiRender());return}
  const box=c==="g"?$("grid"):q(`#${c==="b"?"bands":"sbands"}>.sband[data-k="${CSS.escape(g.slice(2))}"] .srail`);if(!box)return;const off=c==="g"&&$("pager").innerHTML?CPAGE*CP:0;
  if(L.every(([i,k])=>{const e=box.children[i-off];return !e||e.dataset.k===k||!findRow(k)}))return;
  if(c==="g"){const y=scrollY;renderList(true);scrollTo(0,y)}else bands($(c==="b"?"bands":"sbands"),c==="b"?W.b:W.s)},
 // розмова з ШІ: повідомлення під номером i, як його бачив гість. Сам помічник тут нічого не питає й не шукає
 ai(i,m){const b=$("aiMsgs"),low=!m||!AIM[i]||m.role==="user"||b.scrollHeight-b.scrollTop-b.clientHeight<160;if(m&&AIM[i]&&AIM[i].only)m.only=AIM[i].only;if(m&&m.run)m.t0=Date.now()-(m.el||0);
  if(!m)AIM.length=Math.min(AIM.length,i);else{AIM[i]=m;for(let n=0;n<i;n++)AIM[n]??={role:"ai",text:"…"};if(m.role==="user"){$("aiText").value="";$("aiText").style.height=""}}if(!AIKEYUI)AIKEY="-";AIHIST=false;keepAi(()=>aiRender());if(low)b.scrollTo({top:b.scrollHeight,behavior:FF?"auto":"smooth"})},
 // магазин, за яким гість відфільтрував знайдене, і вікно з ключем ШІ (сам ключ не записується)
 aiOnly(i,k){const m=AIM[i];if(m&&(m.only||"")!==k){m.only=k||null;keepAi(()=>aiRender());const p=$("aip"+i);if(p)p.scrollLeft=0}},
 aiKey(v){AIKEYUI=!!v;AIKEY=v?"":"-";aiRender();if(v){const b=$("aiMsgs");b.scrollTop=b.scrollHeight}},
 settle,
 // «Статистика»: те саме вибране й ті самі відкриті ряди товарів, що були в гостя
 async stats(v){if(!cls("statp"))return;await settle(6000);if(window.STATS&&STATS.put)STATS.put(v)},
 // набір у пошуку літера за літерою
 input(cmp,text){if(cmp===2){const e=$("aiText");e.value=text;e.style.height="";e.style.height=Math.min(120,e.scrollHeight)+"px";return point(e,.4,.5)}const e=cmp?q("#cmp .cmp-q"):$("q");if(!e||text.trim().toLowerCase()==="admin")return null;e.value=text;e.dispatchEvent(new Event("input",{bubbles:true}));return point(e,.4,.5)},
 ready:async()=>{const t=Date.now();for(;;){try{if(READY&&(FULL||Date.now()-t>20000||!DBV&&Date.now()-t>3000))break}catch(e){}if(Date.now()-t>40000)throw new Error("Сайт не завантажився");await sleep(60)}await sleep(80)},
 // ціни на той момент, товари, яких уже немає, кошик і обране на початок візиту
 prep({prod,cart,fav}){let ch=0,gone=0;const old=(p,d)=>d>0&&d<100?Math.round(p/(1-d/100)*100)/100:null;
  for(const [k,p] of Object.entries(prod)){const r=findRow(k);
   if(!r){gone++;BYK.set(k,{key:k,name:p.name||"Товар",store:p.store||"",new_price:p.price??null,old_price:p.old||old(p.price,p.disc),discount:p.disc||0,image:p.image||"",volume:p.volume||"",url:"",promo:"",category:"",unit_price:null,_gone:1});continue}
   if(p.price!=null&&Math.abs(r.new_price-p.price)>.009){ch++;r.new_price=p.price;r.old_price=p.old||old(p.price,p.disc);r.discount=p.disc||0;r.unit_price=null}}
  CART={};for(const [k,n] of Object.entries(cart)){const r=findRow(k);if(r&&n>0)CART[k]={q:n,r:cartSnap(r),p0:r.new_price,t:Date.now(),db:1}}
  FAV={};for(const k of fav)FAV[k]=1;LS.set("cart",CART);LS.set("fav",FAV);badges();renderAll();scrollTo(0,0);return {ch,gone}},
 ff(v){FF=v;document.documentElement.classList.toggle("rpff",v);if(v)land()},
 // натискання: знайти, показати, повернути точку; саме натискання — окремо, щоб програвач устиг підвести палець
 async aim(k,z,l,x,y,ms){if(z==="stats"){if(!cls("statp")){await shut();openStats()}await settle(FF?2500:6000)}let e=find(k,z,l);
  if(!e&&!ZL[z]&&z!=="menu"){if(await shut())e=find(k,z,l)}
  for(let i=0;!e&&i<(FF?4:8);i++){await sleep(60);e=find(k,z,l)}
  if(!e)return null;const moved=await show(e,ms);let p=point(e,x,y);await clear(e,...p);if(!e.isConnected)e=find(k,z,l);if(!e)return null;p=point(e,x,y);return {e,p,moved,k,z}},
 hit(a){E=[];if(!a.e.isConnected){const e=find(a.k,a.z,"");if(!e)return false;a.e=e}return press(a.e,a.k,a.z,...a.p)},
 // подія: якщо сайт уже зробив це сам після натискання — нічого не робимо; інакше виконуємо напряму
 async event(t,d,tapped){const w=id(t,d);for(let i=0,n=tapped?(FF?10:14):0;;i++){const j=E.indexOf(w);if(j>=0){E.splice(0,j+1);return {self:true}}if(i>=n)break;await sleep(50);land()}
  if(!DO[t])return {};const note=await DO[t](d);land();E=[];return {note}},
 type:async(cmp,text,ms)=>{const e=cmp?q("#cmp .cmp-q"):$("q");if(!e)return null;if(!cmp&&(!vis(e)||Object.keys(LAY).some(k=>LAY[k][1]())))await shut();const p=point(e,.4,.5);return {p,go:async()=>{await type(e,text,ms);if(text.trim().toLowerCase()!=="admin")e.dispatchEvent(new Event("input",{bubbles:true}));if(!cmp)$("qx").classList.remove("hidden")}}},
 // гортання: до позиції; на головній прив'язуємось до смуги магазину, бо її місце могло змінитися
 scroll(k,top,left,an,ms){let e;if(k==="w")e=window;else{const i=k.lastIndexOf("|"),s=i<0||k[0]!=="#"?k:k.slice(0,i),n=i<0?0:+k.slice(i+1);try{e=document.querySelectorAll(s)[n]}catch(x){}}
  if(!e)return false;const gx=()=>e===window?scrollX:e.scrollLeft,gy=()=>e===window?scrollY:e.scrollTop,set=(x,y)=>e.scrollTo({left:x,top:y,behavior:"auto"});
  let ty=top;if(an&&an.length>=3){const a=an[0]==="t"?/^stat-\w+$/.test(an[1])&&$(an[1]):document.querySelector(an[0]==="b"?`#homeTop:not(.hidden) .sband[data-k="${CSS.escape(an[1])}"],#sbands .sband[data-k="${CSS.escape(an[1])}"]`:`#grid .card[data-k="${CSS.escape(an[1])}"]`);if(a&&vis(a))ty=a.getBoundingClientRect().top+gy()-an[2]}
  const x0=gx(),y0=gy();if(FF||!ms){set(left,ty);return true}
  const t0=performance.now(),my=e.__rp=(e.__rp||0)+1;const f=()=>{if(e.__rp!==my)return;const p=Math.min(1,(performance.now()-t0)/ms);set(x0+(left-x0)*p,y0+(ty-y0)*p);if(p<1)requestAnimationFrame(f)};f();return true},
 // звірити зі станом, який записав телефон гостя: зайве закрити, магазин і вкладку вирівняти
 async sync(s){const [o,theme,tab,cat,sub]=String(s).split("|");let n=await shut(o+(o.includes("s")?"m":""));land();
  for(const k of "rckth")if(o.includes(k)&&!LAY[k][1]()){LAY[k][3]();n++}
  if(theme!==THEME&&!PNT){if(theme&&SBY[theme]){enterStore(theme,null);n++}else if(!theme){exitStore();n++}}
  else if(!theme&&tab!==TAB&&["home","fav","promo"].includes(tab)){tab==="promo"?openPromos():goTab(tab);n++}
  else if(!theme&&tab==="home"&&cat!==String(CAT??"")&&CATS){if(cat===""?true:CATS[+cat]){pickCat(cat===""?null:+cat,sub===""?null:+sub);n++}}
  land();E=[];return n},
 set(k,v){const e=find(k,"","")||[...document.querySelectorAll("select,input")].find(x=>{try{return HM.key(x)===k}catch(y){return false}});if(!e)return false;
  if(e.type==="checkbox"){if(e.checked!==v)e.click()}else{e.value=v;e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}))}return true},
 name:k=>{const r=findRow(k);return r&&r.name},
 cart:()=>Object.fromEntries(Object.entries(CART).map(([k,c])=>[k,c.q])),
 // відкрити екран за літерою стану, якщо він закритий; true — уже був відкритий
 open(k){if(LAY[k][1]())return true;LAY[k][3]();land();return false},
 size:()=>dispatchEvent(new Event("resize"))};
})();
