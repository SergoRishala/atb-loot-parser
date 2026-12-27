// Теплова карта натискань. Відкривається лише адміну: /admin/heatmap → справжня головна (/?heat=1&notrack=1), а цей файл малює поверх неї цифри й зони.
// Ключі кнопок (HM.key, HM.zone) рахує той самий код у mobile.html, який записує натискання, тож цифра завжди стоїть на своїй кнопці.
(()=>{
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=n=>(+n||0).toLocaleString("uk-UA"),short=n=>n<1000?String(n):n<1e4?(n/1000).toFixed(1).replace(".",",").replace(",0","")+"к":Math.round(n/1000)+"к";
const pl=(n,a,b,c)=>{const x=n%100,y=n%10;return x>10&&x<20?c:y===1?a:y>1&&y<5?b:c};
const taps=n=>`${fmt(n)} ${pl(n,"натискання","натискання","натискань")}`,ppl=n=>`${fmt(n)} ${pl(n,"людина","людини","людей")}`;
const ago=t=>{const s=(Date.now()-new Date(t))/1000;return s<60?"щойно":s<3600?Math.round(s/60)+" хв тому":s<86400?Math.round(s/3600)+" год тому":Math.round(s/86400)+" дн тому"};
const store={get:(k,d)=>{try{const v=JSON.parse(localStorage.getItem("heat_"+k));return v??d}catch(e){return d}},set:(k,v)=>{try{localStorage.setItem("heat_"+k,JSON.stringify(v))}catch(e){}}};
const C={days:store.get("days",30),dev:store.get("dev",""),excl:store.get("excl",true),mode:store.get("mode","btn")};
const PER=[[0,"Сьогодні"],[1,"24 год"],[7,"7 днів"],[30,"30 днів"],[90,"90 днів"],[365,"Рік"]];
const I=(p,s=20)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const IC={fire:'<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3.500 2-4.500 0 2 1 3 2 3 1.500-2 .5-6 2-9.500z"/>',tap:'<path d="M9 11V5.500a1.750 1.750 0 0 1 3.500 0V11l5 1.300a2 2 0 0 1 1.500 2.300L18.200 19a2.500 2.500 0 0 1-2.500 2H12a3 3 0 0 1-2.500-1.300L6 15.200a1.600 1.600 0 0 1 2.400-2L9 13.800"/>',
 zone:'<rect x="3.500" y="3.500" width="17" height="6" rx="2"/><rect x="3.500" y="13" width="7.500" height="7.500" rx="2"/><rect x="14.500" y="13" width="6" height="7.500" rx="2"/>',ph:'<rect x="7" y="2.500" width="10" height="19" rx="2.500"/><path d="M11 18.500h2"/>',pc:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8.500 20h7M12 16v4"/>',
 all:'<rect x="2.500" y="5" width="13" height="10" rx="2"/><path d="M6 19h5"/><rect x="16" y="9" width="6" height="11" rx="1.500"/>',x:'<path d="M6 6l12 12M18 6 6 18"/>',back:'<path d="M15 5l-7 7 7 7"/>',up:'<path d="m6 15 6-6 6 6"/>',go:'<path d="m9 6 6 6-6 6"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500c1-4 4-6 7.500-6s6.500 2 7.500 6"/>',exit:'<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>'};
// шкала «холодно → гаряче»: логарифм, щоб одна дуже популярна кнопка не робила решту однаковими
const RAMP=[["#ffe08a","#2b2000"],["#ffc14d","#2b1a00"],["#ff9a3c","#2b1200"],["#f8632f","#fff"],["#dc2f2f","#fff"],["#9c1230","#fff"]];
let D=null,BY=new Map(),MAX=1,ERR="",CT=null;
// у зонах різниця менша, тому там проста частка від найпопулярнішої
const zheat=n=>RAMP[Math.min(RAMP.length-1,Math.floor(n/Math.max(1,...Object.values(D.zones).map(a=>a[0]))*RAMP.length))];
const heat=n=>RAMP[Math.min(RAMP.length-1,Math.floor(Math.log(n+1)/Math.log(MAX+1)*RAMP.length))];

// ── назви кнопок і частин сторінки ──
const ZN={dock:"Нижнє меню",stats:"Статистика магазинів",stories:"Кола магазинів",groups:"Кнопки категорій",top:"Пошук і сортування",list:"Список «Усі акції»",hero:"Шапка магазину",promo:"Акції магазинів",cmp:"Порівняння",cats:"Каталог",ai:"ШІ-помічник",radar:"Радар",shops:"Сторінка «Магазини»",sheet:"Вікно товару, кошик, каталог",story:"Сторіс",menu:"Меню магазину",other:"Інше"};
const zname=z=>!z?"Місце невідоме":ZN[z]||(z.startsWith("band:")?"Смуга «"+z.slice(5)+"»":z.startsWith("store:")?"Сторінка «"+z.slice(6)+"»":z);
const KN={"#tHome":"Головна","#tPromo":"Акції","#tAi":"ШІ","#tCmp":"Порівняння","#tCats":"Каталог","#tCart":"Кошик","#tRadar":"Радар","#tFav":"Обране","#tShops":"Магазини","#tStats":"Статистика","#q":"Поле пошуку","#qgo":"Кнопка «Пошук»","#qx":"Очистити пошук","#qex":"Точний пошук","#sortLbl":"Сортування над списком","on:openSort":"Сортування","#vbtn":"Вид карток","#pvbtn":"Вид банерів","on:openShops":"Магазини","on:openAlerts":"Сповіщення","st:radar":"Радар","st:tg":"Telegram","st:add":"Додати магазин","st:ct":"Контакти","#pdAdd":"У кошик (вікно товару)","on:closeSheet":"Закрити вікно"};
function kname(k,l){if(KN[k])return KN[k];const i=k.indexOf(":"),p=i>0?k.slice(0,i):"",v=k.slice(i+1);
 if(p==="card"){const m=/\/(\+|-|fav)$/.exec(v),key=m?v.slice(0,-m[0].length):v,r=typeof findRow==="function"&&findRow(key),n=(r&&r.name)||l||"Товар";return m?{"+":"«+» ","-":"«−» ",fav:"♡ "}[m[1]]+n:n}
 if(p==="st")return v;if(p==="logo")return `Лого «${v}»`;if(p==="all")return `Усі акції «${v}»`;if(p==="shop")return `${v} (сторінка «Магазини»)`;if(p==="rd")return `${v} на радарі`;if(p==="rdp")return `${v} на радарі`;
 if(p==="pp"){const [s,n]=v.split("|");return `Акція «${s}» №${+n+1}`}if(p==="a")return l||`Посилання ${v}`;
 return l||k}

// ── каркас: shadow DOM, щоб стилі сайту й карти не заважали одні одним ──
const host=document.createElement("div");host.style.cssText="position:absolute;left:0;top:0;width:0;height:0;z-index:2147483000";const R=host.attachShadow({mode:"open"});
R.innerHTML=`<style>
:host{font:14px/1.4 Inter,-apple-system,system-ui,"Segoe UI",sans-serif;color:#14161a;-webkit-text-size-adjust:100%}
*{box-sizing:border-box}button{font:inherit;color:inherit;border:0;background:none;padding:0;margin:0;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
button:focus-visible,a:focus-visible{outline:3px solid #2563eb;outline-offset:2px}
.pg{position:absolute;left:0;top:0;width:0;height:0}.fx{position:fixed;left:0;top:0;width:0;height:0}
.t{position:absolute;pointer-events:none;border:2px solid;left:0;top:0}
.n{position:absolute;left:0;top:0;min-width:24px;height:24px;padding:0 6px;border-radius:99px;font-weight:800;font-size:13px;line-height:20px;border:2px solid #fff;box-shadow:0 2px 7px rgba(0,0,0,.35);font-variant-numeric:tabular-nums;text-align:center;white-space:nowrap}
.n::after{content:"";position:absolute;inset:-5px}.n.b{min-width:30px;height:30px;font-size:15px;line-height:26px}
.zl{position:absolute;left:0;top:0;background:#14161a;color:#fff;border-radius:14px;padding:7px 12px;display:flex;align-items:center;gap:9px;box-shadow:0 4px 16px rgba(0,0,0,.35);white-space:nowrap;text-align:left}.zl b{font-size:19px;line-height:1}.zl small{font-size:12px;display:block;opacity:.8}.zl i{width:14px;height:14px;border-radius:50%;flex:none}.zl.z0{background:rgba(255,255,255,.92);color:#5b606a}
.bar{position:fixed;left:50%;transform:translateX(-50%);display:flex;gap:4px;background:#14161a;color:#fff;border-radius:99px;padding:5px;box-shadow:0 8px 28px rgba(0,0,0,.4);max-width:calc(100vw - 16px);transition:bottom .2s,top .2s}
.bar button{height:40px;border-radius:99px;display:flex;align-items:center;gap:6px;padding:0 12px;font-weight:700;white-space:nowrap;color:#c9cdd5}.bar .s{color:#fff;padding:0 8px 0 10px}.bar .s span{color:#ff9a3c;display:flex}.bar .on{background:#fff;color:#14161a}
.bg{position:fixed;inset:0;background:rgba(10,12,16,.45);opacity:0;pointer-events:none;transition:opacity .2s}.bg.on{opacity:1;pointer-events:auto}
.pn{position:fixed;left:0;right:0;bottom:0;max-height:82vh;max-height:82dvh;background:#f3f4f6;border-radius:24px 24px 0 0;transform:translateY(105%);visibility:hidden;transition:transform .26s cubic-bezier(.2,.8,.2,1),visibility 0s .26s;display:flex;flex-direction:column;box-shadow:0 -8px 40px rgba(0,0,0,.25)}.pn.on{transform:none;visibility:visible;transition:transform .26s cubic-bezier(.2,.8,.2,1)}
.hd{display:flex;align-items:center;gap:10px;padding:14px 16px 10px}.hd h2{margin:0;font-size:19px;line-height:1.25;flex:1;min-width:0;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.hd h2 small{display:block;font-size:13px;font-weight:500;color:#676c76}
.ib{width:42px;height:42px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;flex:none}
.bd{overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:2px 16px calc(20px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:12px}
.cd{background:#fff;border-radius:18px;padding:14px}.cd h3{margin:0 0 10px;font-size:14px;display:flex;justify-content:space-between;gap:8px}.cd h3 span{font-weight:500;color:#676c76;font-size:12.5px}
.kp{display:grid;grid-template-columns:1fr 1fr;gap:10px}.kp .cd{display:flex;align-items:center;gap:12px}.kp i{width:42px;height:42px;border-radius:13px;display:flex;align-items:center;justify-content:center;background:#fff0e6;color:#d9480f;flex:none}.kp i.u{background:#e5edff;color:#1d4ed8}.kp b{display:block;font-size:24px;line-height:1.1}.kp span{font-size:12.5px;color:#676c76}
.sg{display:flex;background:#f0f1f4;border-radius:13px;padding:3px}.sg button{flex:1;min-height:40px;border-radius:10px;font-weight:600;font-size:13px;color:#555b66;display:flex;align-items:center;justify-content:center;gap:6px;padding:0 4px}.sg .on{background:#fff;color:#111;box-shadow:0 1px 4px rgba(0,0,0,.14)}.sg+.sg,.sw{margin-top:9px}
.sw{display:flex;align-items:center;justify-content:space-between;width:100%;min-height:42px;font-weight:600;text-align:left}.sw i{width:46px;height:28px;border-radius:99px;background:#cfd3da;position:relative;flex:none;transition:.2s}.sw i::after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:.2s}.sw[aria-checked=true] i{background:#16a34a}.sw[aria-checked=true] i::after{left:21px}
.r{display:flex;align-items:center;gap:11px;width:100%;text-align:left;padding:8px 0;min-height:52px}.r+.r{border-top:1px solid #eef0f3}.r .m{flex:1;min-width:0}.r .m b,.r .m span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.r .m span{font-size:12.5px;color:#676c76}.r .g{color:#a4a9b3;flex:none;display:flex}
.q{min-width:42px;height:34px;padding:0 8px;border-radius:11px;display:flex;align-items:center;justify-content:center;font-weight:800;flex:none}
.av{width:40px;height:40px;border-radius:50%;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;flex:none;position:relative}.av u{position:absolute;right:-5px;bottom:-4px;width:21px;height:21px;border-radius:50%;background:#fff;color:#14161a;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,.25)}
.mb{height:6px;border-radius:9px;background:#eef0f3;margin-top:5px;overflow:hidden}.mb i{display:block;height:100%;border-radius:9px;background:#f8632f}
.dy{display:flex;align-items:flex-end;gap:3px;height:92px}.dy div{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;font-size:11px;color:#676c76}.dy b{color:#14161a}.dy i{width:100%;max-width:34px;background:#f8632f;border-radius:5px 5px 2px 2px;min-height:2px}.dy i.o{background:#e7e9ed}
.lg{display:flex;align-items:center;gap:8px;font-size:12px;color:#676c76}.lg i{flex:1;display:flex;height:10px;border-radius:9px;overflow:hidden}.lg u{flex:1}
.nt{font-size:13px;color:#4c515b;margin:0}.nt.w{background:#fff8e6;border-radius:14px;padding:11px 13px;color:#6b4e00}
.bt{display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px;border-radius:15px;background:#14161a;color:#fff;font-weight:700;text-decoration:none;flex:none}.bt.l{background:#fff;color:#14161a}
.em{text-align:center;color:#676c76;padding:22px 8px}
@media(min-width:900px){.pn{left:auto;right:18px;bottom:18px;top:18px;width:410px;max-height:none;border-radius:24px;transform:translateX(calc(100% + 30px))}.bg.on{background:rgba(10,12,16,.18)}.r:hover{background:#f7f8fa}}
@media(max-width:359px){.bar button{padding:0 9px}.bar .on svg,.bar .m svg{display:none}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style><div class="pg"></div><div class="fx"></div><div class="bar" role="toolbar" aria-label="Теплова карта"></div><div class="bg"></div><div class="pn" role="dialog" aria-label="Теплова карта"><div class="hd"></div><div class="bd"></div></div>`;
document.body.appendChild(host);
const q=s=>R.querySelector(s),PG=q(".pg"),FX=q(".fx"),BAR=q(".bar"),BG=q(".bg"),PN=q(".pn"),HD=q(".hd"),BD=q(".bd");

// ── дані ──
async function api(u){const r=await fetch(u);if(r.status===401){location.href="/admin/heatmap";throw new Error("Потрібен вхід")}const j=await r.json().catch(()=>({}));if(!r.ok||j.error)throw new Error(j.error||"Сервер не відповів");return j}
const args=()=>`days=${C.days}&excl=${C.excl?1:0}&dev=${C.dev}`;
let RQ=0;
async function load(){const my=++RQ;try{const d=await api("/api/admin/an/heat?"+args());if(my!==RQ)return;D=d;ERR="";BY=new Map();
  for(const [k,z,n,p,l] of d.rows||[]){let a=BY.get(k);if(!a)BY.set(k,a=[]);a.push({z,n,p,l})}
  MAX=Math.max(1,...[...BY.values()].map(a=>a.reduce((s,x)=>s+x.n,0)))}
 catch(e){if(my!==RQ)return;ERR=e.message}
 bar();wake();if(PN.classList.contains("on")&&VIEW==="top")top_()}
// цифра кнопки: натискання саме в цьому місці сторінки + старі записи, де місце невідоме
function num(k,z){const a=BY.get(k.slice(0,300));if(!a)return 0;let n=0;for(const x of a)if(!x.z||x.z===z)n+=x.n;return n}

// ── що видно на екрані ──
const scr=new WeakMap(),fixd=new WeakMap();
function clips(e){let L=scr.get(e);if(!L){L=[];for(let p=e.parentElement;p&&p!==document.body&&p!==document.documentElement;p=p.parentElement){const s=getComputedStyle(p);if(s.overflowX!=="visible"||s.overflowY!=="visible")L.push(p)}scr.set(e,L)}return L}
function isFx(e){let v=fixd.get(e);if(v===undefined){v=false;for(let p=e;p&&p!==document.body;p=p.parentElement)if(getComputedStyle(p).position==="fixed"){v=true;break}fixd.set(e,v)}return v}
function clip(e,r,occ){let l=Math.max(r.left,0),t=Math.max(r.top,0),x=Math.min(r.right,innerWidth),y=Math.min(r.bottom,innerHeight);
 for(const p of clips(e)){const c=p.getBoundingClientRect();l=Math.max(l,c.left);t=Math.max(t,c.top);x=Math.min(x,c.right);y=Math.min(y,c.bottom)}
 if(!isFx(e))for(const o of occ){if(o.el.contains(e)||x<=o.r.left||l>=o.r.right)continue;if(o.bot)y=Math.min(y,o.r.top);else t=Math.max(t,o.r.bottom)}
 return x-l<8||y-t<8?null:{l,t,w:x-l,h:y-t}}
// чи справді елемент зверху, а не під відкритим вікном
function seen(e,c,many){for(const [a,b] of many?[[.5,.5],[.2,.5],[.8,.5],[.5,.15],[.5,.85]]:[[.5,.5]]){const u=document.elementsFromPoint(c.l+c.w*a,c.t+c.h*b).find(x=>x!==host);
  if(u&&(e===u||e.contains(u)||e.matches(".biglogo")&&u.matches(".srail")&&u.parentElement===e.parentElement))return true}return false}
let cand=[],candT=0;
function items(){const now=performance.now();if(now-candT>300){candT=now;cand=C.mode==="zone"?ZE():[...document.querySelectorAll(HM.SEL)]}
 const occ=[];for(const [s,bot] of [[".tabs",1],[".top",0]]){const el=document.querySelector(s);if(!el)continue;const st=getComputedStyle(el);if(!/fixed|sticky/.test(st.position)||st.visibility==="hidden")continue;const r=el.getBoundingClientRect();if(r.height&&(bot||r.top<=1))occ.push({el,r,bot})}
 const out=[];
 for(const it of cand){const zm=C.mode==="zone",e=zm?it.e:it,box=zm?e:e.matches(".st")?e.querySelector(".ring")||e:e.matches(".rd-b")?e.querySelector(".rd-a")||e:e.id==="q"?e.closest("label")||e:e,r=box.getBoundingClientRect();
  if(r.width<8||r.height<8||r.right<=0||r.bottom<=0||r.left>=innerWidth||r.top>=innerHeight)continue;
  let k="",z,n;if(zm){z=it.z;n=(D.zones[z]||[0])[0]}else{if(e.matches("label"))continue;try{k=HM.key(e);z=HM.zone(e)}catch(x){continue}n=num(k,z);if(!n)continue}
  const c=clip(e,r,occ);if(!c||!seen(e,c,zm))continue;
  if(!zm&&c.w*c.h>innerWidth*innerHeight*.7)continue;
  out.push({e,box,r,c,k,z,n,fx:isFx(e)})}
 return out}
// частини сторінки для режиму «Зони»
function ZE(){const L=[];for(const [s,z] of [[".top","top"],["#stories","stories"],["#groups","groups"],[".tabs","dock"],["#hero","hero"],["#promoPage","promo"],["#cmp","cmp"],["#catp","cats"],["#statp","stats"],["#aip","ai"],["#rdp","radar"],["#shopsPage","shops"],["#sheet","sheet"],["#sv","story"]]){const e=document.querySelector(s);if(e)L.push({e,z})}
 document.querySelectorAll(".sband").forEach(e=>L.push({e,z:HM.zone(e)}));const g=document.getElementById("grid");if(g)L.push({e:g,z:HM.zone(g)});return L}

// ── малювання ──
const pool=new Map();let lastBar="";
function draw(){if(!D)return;const L=items(),po=PG.getBoundingClientRect(),fo=FX.getBoundingClientRect(),zm=C.mode==="zone",keep=new Set();
 const st=L.map(i=>zm?"14px":getComputedStyle(i.box).borderRadius).map((v,i)=>v==="0px"&&!L[i].k.startsWith("card:")?"12px":v);
 L.forEach((i,ix)=>{keep.add(i.e);let o=pool.get(i.e);const mk=(zm?"z":"b")+(i.fx?1:0);
  if(o&&o.mk!==mk){o.t.remove();o.b.remove();o=null}
  if(!o){o={mk,t:document.createElement("div"),b:document.createElement("button")};o.t.className="t";(i.fx?FX:PG).append(o.t,o.b);o.b.onclick=()=>zm?who("",o.i.z):who(o.i.k,o.i.z);pool.set(i.e,o)}
  o.i=i;const g=i.fx?fo:po,X=i.c.l-g.left,Y=i.c.t-g.top,[bg,fg]=i.n?(zm?zheat:heat)(i.n):["#c9cdd5","#14161a"],s=o.t.style;
  s.transform=`translate(${X}px,${Y}px)`;s.width=i.c.w+"px";s.height=i.c.h+"px";s.borderRadius=st[ix];s.borderColor=bg;s.background=zm?bg+(i.n?"59":"33"):bg+"4d";
  if(zm){const p=D.n?Math.round(i.n/D.n*100):0,h=`<i style="background:${bg}"></i><b>${fmt(i.n)}</b><span>${esc(zname(i.z))}<small>${p}% усіх натискань</small></span>`;if(o.h!==h){o.b.innerHTML=o.h=h;o.b.className="zl"+(i.n?"":" z0")}
   const w=o.b.offsetWidth,bh=o.b.offsetHeight;o.b.style.transform=`translate(${Math.max(4-g.left,Math.min(innerWidth-w-4-g.left,X+i.c.w/2-w/2))}px,${Y+(i.c.h<bh+8?(i.c.h-bh)/2:Math.min(i.c.h/2-bh/2,120))}px)`}
  else{const big=i.n>=MAX*.35&&i.n>9,txt=short(i.n);if(o.h!==txt+big){o.h=txt+big;o.b.textContent=txt;o.b.className="n"+(big?" b":"");o.w=0}
   if(o.lab!==i.k){o.lab=i.k;o.b.setAttribute("aria-label",`${kname(i.k,"")}: ${taps(i.n)}. Показати, хто натискав`)}
   o.b.style.background=bg;o.b.style.color=fg;const w=o.w||(o.w=o.b.offsetWidth),bh=big?30:24,card=i.k.startsWith("card:")&&i.c.w>90,sm=i.c.w<70;
   let bx=card?X+4:X+i.c.w-(sm?w*.62:w+2),by=card?Y+4:Y-(sm?bh*.38:bh*.3);
   bx=Math.max(2-g.left,Math.min(innerWidth-w-2-g.left,bx));by=Math.max(2-g.top,Math.min(innerHeight-bh-2-g.top,by));o.b.style.transform=`translate(${bx}px,${by}px)`}});
 for(const [e,o] of pool)if(!keep.has(e)){o.t.remove();o.b.remove();pool.delete(e)}
 // панель карти: над нижнім меню; коли знизу відкрите вікно — вгорі
 const d=document.querySelector(".tabs"),dr=d&&getComputedStyle(d).visibility!=="hidden"&&d.getBoundingClientRect(),up=document.querySelector("#sheet.show,#sv:not(.hidden)"),h=up?"top:max(8px,env(safe-area-inset-top))":`bottom:${dr&&dr.height&&!document.querySelector("#aip.on,#rdp.on")?Math.max(10,Math.round(innerHeight-dr.top+10)):96}px`;
 if(h!==lastBar)BAR.style.cssText=lastBar=h}
let hot=0,raf=0,quick=0,last=0;       // сторінку гортають — цифри їдуть разом із нею самі, досить оновити раз на 90 мс; гортають ряд карток — щокадру
function wake(e){if(!e||e.type!=="scroll"||e.target!==document)quick=performance.now()+(e&&e.type==="scroll"?120:0);hot=performance.now()+350;if(!raf)raf=requestAnimationFrame(tick)}
function tick(){raf=0;if(document.hidden)return;const now=performance.now();if(now<quick||now-last>90||now>=hot){last=now;try{draw()}catch(e){console.error("heat",e)}}if(performance.now()<hot)raf=requestAnimationFrame(tick)}
for(const t of ["scroll","touchmove","pointerup","wheel"])addEventListener(t,wake,{capture:true,passive:true});addEventListener("resize",wake);
setInterval(()=>{if(!raf&&!document.hidden)raf=requestAnimationFrame(tick)},400);
setInterval(()=>{if(!document.hidden)load()},60000);

// ── панель і списки ──
function bar(){BAR.innerHTML=`<button class="s" data-top aria-label="Усі натискання й налаштування"><span>${I(IC.fire)}</span>${D?fmt(D.n):ERR?"помилка":"…"}${I(IC.up,16)}</button><button class="m${C.mode==="btn"?" on":""}" data-m="btn" aria-pressed="${C.mode==="btn"}">${I(IC.tap,18)}Кнопки</button><button class="m${C.mode==="zone"?" on":""}" data-m="zone" aria-pressed="${C.mode==="zone"}">${I(IC.zone,18)}Зони</button>`}
BAR.onclick=e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.m){C.mode=b.dataset.m;store.set("mode",C.mode);candT=0;bar();wake()}else top_()};
let VIEW="",FROM=false,WQ=0;
function show(title,sub,html,back){HD.innerHTML=`${back?`<button class="ib" data-back aria-label="Назад">${I(IC.back)}</button>`:""}<h2>${esc(title)}${sub?`<small>${esc(sub)}</small>`:""}</h2><button class="ib" data-x aria-label="Закрити">${I(IC.x)}</button>`;BD.innerHTML=html;PN.classList.add("on");BG.classList.add("on")}
function close(){VIEW="";WQ++;PN.classList.remove("on");BG.classList.remove("on")}
BG.onclick=close;addEventListener("keydown",e=>{if(e.key==="Escape"&&VIEW){e.stopPropagation();close()}},true);
const period=()=>({0:"за сьогодні",1:"за 24 години",7:"за 7 днів",30:"за 30 днів",90:"за 90 днів",365:"за рік"})[C.days]||"";
const row=([k,z,n,p,l])=>{const [bg,fg]=heat(n);return `<button class="r" data-k="${esc(k)}" data-z="${esc(z||"")}"><span class="q" style="background:${bg};color:${fg}">${short(n)}</span><span class="m"><b>${esc(kname(k,l))}</b><span>${esc(z?zname(z):"До точного запису")} · ${ppl(p)}</span></span><span class="g">${I(IC.go,18)}</span></button>`};
const dt=t=>new Date(t).toLocaleString("uk-UA",{timeZone:"Europe/Kyiv",day:"numeric",month:"long",hour:"2-digit",minute:"2-digit"});
function top_(){const y=VIEW==="top"?BD.scrollTop:0;VIEW="top";
 const sg=(n,L)=>`<div class="sg">${L.map(([v,t,i])=>`<button data-set="${n}" data-v="${v}" class="${String(C[n])===String(v)?"on":""}" aria-pressed="${String(C[n])===String(v)}">${i?I(IC[i],18):""}${t}</button>`).join("")}</div>`;
 const Z=D?Object.entries(D.zones).sort((a,b)=>b[1][0]-a[1][0]):[],zm=Z.length?Z[0][1][0]:1;
 show("Теплова карта",period()+(C.excl?", без тебе":""),`${ERR?`<p class="nt w">Не вдалося завантажити: ${esc(ERR)}</p>`:""}
 <div class="kp"><div class="cd"><i>${I(IC.tap,24)}</i><div><b>${D?fmt(D.n):"…"}</b><span>${D?pl(D.n,"натискання","натискання","натискань"):""}</span></div></div><div class="cd"><i class="u">${I(IC.user,24)}</i><div><b>${D?fmt(D.people):"…"}</b><span>${D?pl(D.people,"людина","людини","людей"):""}</span></div></div></div>
 <div class="cd">${sg("days",PER)}${sg("dev",[["","Усі","all"],["ph","Телефони","ph"],["pc","Комп'ютери","pc"]])}<button class="sw" role="switch" aria-checked="${C.excl}" data-excl>Не рахувати мене<i></i></button><div class="lg">рідко<i>${RAMP.map(c=>`<u style="background:${c[0]}"></u>`).join("")}</i>часто</div></div>
 ${D&&(D.old||!D.since)?`<p class="nt w">${D.since?`Кожне натискання записується з ${esc(dt(D.since))}. Раніше записувались лише головні дії, тож ${fmt(D.old)} старіших натискань тут приблизні.`:"Точний запис кожного натискання щойно ввімкнено. Поки що показую головні дії, які записувались раніше."}</p>`:""}
 ${Z.length?`<div class="cd"><h3>Частини сайту<span>натисни, щоб побачити хто</span></h3>${Z.slice(0,12).map(([z,[n,p]])=>`<button class="r" data-k="" data-z="${esc(z)}"><span class="m"><b>${esc(zname(z))}</b><div class="mb"><i style="width:${Math.max(2,n/zm*100)}%"></i></div></span><b>${fmt(n)}</b><span class="g">${I(IC.go,18)}</span></button>`).join("")}</div>`:""}
 <div class="cd"><h3>Найпопулярніші кнопки<span>разом із тими, яких зараз не видно</span></h3>${D&&D.rows.length?D.rows.slice(0,60).map(row).join(""):`<div class="em">${D?"За цей період натискань немає":"Завантажую…"}</div>`}</div>
 <a class="bt" href="/admin/analytics">${I(IC.exit)}Закрити карту</a>`);BD.scrollTop=y}
function days(L){if(!L.length)return"";const m=new Map(L),n=Math.min(14,Math.max(7,Math.min(C.days,14))),end=new Date(new Date().toLocaleDateString("sv",{timeZone:"Europe/Kyiv"})+"T12:00:00Z"),A=[];for(let i=n-1;i>=0;i--){const d=new Date(end-i*864e5).toISOString().slice(0,10);A.push([d,m.get(d)||0])}
 const mx=Math.max(1,...A.map(a=>a[1]));return `<div class="cd"><h3>По днях<span>останні ${n} днів</span></h3><div class="dy">${A.map(([d,v])=>`<div><b>${v||""}</b><i class="${v?"":"o"}" style="height:${v/mx*56}px"></i>${+d.slice(8)}</div>`).join("")}</div></div>`}
const color=s=>{let h=0;for(const c of String(s))h=(h*31+c.charCodeAt(0))>>>0;return `hsl(${h%360} 55% 40%)`};
const city=n=>n?(CT&&CT[n]&&CT[n][3])||n:"";
async function who(k,z){const my=++WQ,back=VIEW==="top"||VIEW==="who"&&FROM;FROM=back;const L=(BY.get(k)||[]).find(x=>x.l),t=k?kname(k,L&&L.l):zname(z),sub=(k&&z?zname(z)+" · ":"")+period()+(C.excl?", без тебе":"");VIEW="who";
 show(t,sub,'<div class="em">Завантажую…</div>',back);
 try{const [d]=await Promise.all([api(`/api/admin/an/heat/who?${args()}&k=${encodeURIComponent(k)}&z=${encodeURIComponent(z||"")}`),CT?0:fetch("/icons/stats.json?v=2").then(r=>r.json()).then(j=>{CT=j.ct||{}}).catch(()=>{CT={}})]);if(my!==WQ)return;
  const P=d.persons||[],mx=Math.max(1,...P.map(p=>p.n));
  show(t,sub,`<div class="kp"><div class="cd"><i>${I(IC.tap,24)}</i><div><b>${fmt(d.n)}</b><span>${pl(d.n,"натискання","натискання","натискань")}</span></div></div><div class="cd"><i class="u">${I(IC.user,24)}</i><div><b>${fmt(d.people)}</b><span>${pl(d.people,"людина","людини","людей")}</span></div></div></div>
  <div class="cd"><h3>Хто натискав<span>натисни на гостя</span></h3>${P.map(p=>`<button class="r" data-vid="${esc(p.vid)}"><span class="av" style="background:${color(p.vid)}">${esc((p.name||"Г")[0].toUpperCase())}<u>${I(p.device==="комп'ютер"?IC.pc:IC.ph,13)}</u></span><span class="m"><b>${p.name?esc(p.name):"Гість "+esc(p.vid.slice(0,6))}${p.admin?" (адмін)":""}</b><span>${esc([city(p.city),p.os,p.browser,ago(p.last)].filter(Boolean).join(" · "))}</span><div class="mb"><i style="width:${p.n/mx*100}%"></i></div></span><b>${fmt(p.n)}</b><span class="g">${I(IC.go,18)}</span></button>`).join("")||'<div class="em">За цей період нікого</div>'}${d.people>P.length?`<p class="nt">Показано ${P.length} найактивніших</p>`:""}</div>
  ${days(d.days||[])}${!k&&(d.what||[]).length?`<div class="cd"><h3>Що тут натискали</h3>${d.what.map(row).join("")}</div>`:""}`,back)}
 catch(e){if(my===WQ)show(t,sub,`<p class="nt w">Не вдалося завантажити: ${esc(e.message)}</p>`,back)}}
PN.onclick=e=>{const b=e.target.closest("button");if(!b)return;const d=b.dataset;
 if("x" in d)close();else if("back" in d)top_();
 else if(d.set){C[d.set]=d.set==="days"?+d.v:d.v;store.set(d.set,C[d.set]);top_();load()}
 else if("excl" in d){C.excl=!C.excl;store.set("excl",C.excl);top_();load()}
 else if(d.vid)window.open("/admin/analytics#v="+encodeURIComponent(d.vid),"_blank");
 else if("k" in d)who(d.k,d.z)};
bar();load();
})();
