// Редактор реклами (/admin/studio), частина 2: інструменти, товари, проєкти, музика й збереження.
// Малювання — у studio-draw.js. P — проєкт (сцени, формат, звук), S() — сцена, яку зараз редагуємо.

const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const cp=o=>JSON.parse(JSON.stringify(o)),uid=()=>Math.random().toString(36).slice(2,9),wait=ms=>new Promise(r=>setTimeout(r,ms));
function toast(m,ms=3200){const t=$("toast");t.textContent=m;t.classList.add("on");clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove("on"),ms)}
const svg=d=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const U={up:'<path d="M12 19V5M6 11l6-6 6 6"/>',dn:'<path d="M12 5v14M6 13l6 6 6-6"/>',x:'<path d="M6 6l12 12M18 6 6 18"/>',copy:'<rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',play:'<path d="M7 4.500v15l12.5-7.500z"/>',pause:'<path d="M6 4.500h4v15H6zM14 4.500h4v15h-4z"/>',l:'<path d="M15 5l-7 7 7 7"/>',r:'<path d="m9 5 7 7-7 7"/>',plus:'<path d="M12 5v14M5 12h14"/>'};

// ── кольорові теми ──
const TH={
 "Макет":{bg:"#ffffff",bg2:"#e9ebf2",title:"#000000",sub:"#8a8a8e",ac:"#e30713",ac2:"#ff7a18",frame:"#000000",screen:"#ffffff",card:"#f0f1f5",photo:"#ffffff",ctext:"#111111",price:"#d90b17",badge:"#e30713",dock:"#f0f1f5",dic:"#8a8a8e",don:"#000000"},
 "Чорний":{bg:"#000000",bg2:"#1d1f27",title:"#ffffff",sub:"#8d8f98",ac:"#38e08a",ac2:"#b6ff6b",frame:"#2b2c31",screen:"#0b0b0d",card:"#1b1c21",photo:"#ffffff",ctext:"#ffffff",price:"#38e08a",badge:"#e30713",dock:"#1b1c21",dic:"#8d8f98",don:"#ffffff"},
 "Смарагд":{bg:"#03130d",bg2:"#0c8f5a",title:"#ffffff",sub:"#9ed8bf",ac:"#4df0a4",ac2:"#d5ff8a",frame:"#04281b",screen:"#ffffff",card:"#eef6f2",photo:"#ffffff",ctext:"#06281c",price:"#078a52",badge:"#ff3b30",dock:"#eef6f2",dic:"#7f9c90",don:"#078a52"},
 "Червоний":{bg:"#e30713",bg2:"#8f0009",title:"#ffffff",sub:"#ffd0d2",ac:"#ffd93b",ac2:"#fff3a8",frame:"#000000",screen:"#ffffff",card:"#f6eff0",photo:"#ffffff",ctext:"#1b0506",price:"#d90b17",badge:"#e30713",dock:"#f6eff0",dic:"#a08688",don:"#e30713"},
 "Жовтий":{bg:"#ffd93b",bg2:"#ffb300",title:"#111111",sub:"#6d5600",ac:"#e30713",ac2:"#c2185b",frame:"#111111",screen:"#fffdf3",card:"#fff3c4",photo:"#ffffff",ctext:"#1d1700",price:"#d90b17",badge:"#e30713",dock:"#fff3c4",dic:"#9a8640",don:"#111111"},
 "Захід":{bg:"#ff7a3d",bg2:"#c21e7c",title:"#ffffff",sub:"#ffe1ea",ac:"#ffe45c",ac2:"#ffffff",frame:"#210313",screen:"#ffffff",card:"#fcf0f4",photo:"#ffffff",ctext:"#2a0718",price:"#c21e7c",badge:"#ff3b30",dock:"#fcf0f4",dic:"#a48492",don:"#c21e7c"},
 "Синій":{bg:"#2f6bff",bg2:"#0b1f8c",title:"#ffffff",sub:"#c9d8ff",ac:"#ffe45c",ac2:"#ffffff",frame:"#050d33",screen:"#ffffff",card:"#eef2ff",photo:"#ffffff",ctext:"#0a1440",price:"#2050e0",badge:"#ff3b30",dock:"#eef2ff",dic:"#8590b8",don:"#2f6bff"},
 "М'ята":{bg:"#d8f5e6",bg2:"#a4e8c9",title:"#06281c",sub:"#4b7a66",ac:"#078a52",ac2:"#00a7a0",frame:"#06281c",screen:"#ffffff",card:"#eef8f3",photo:"#ffffff",ctext:"#06281c",price:"#078a52",badge:"#e30713",dock:"#eef8f3",dic:"#86a598",don:"#06281c"},
 "Бузок":{bg:"#ece6ff",bg2:"#c5b2ff",title:"#1d1040",sub:"#73659c",ac:"#7c3aed",ac2:"#e0409b",frame:"#1d1040",screen:"#ffffff",card:"#f4f0ff",photo:"#ffffff",ctext:"#1d1040",price:"#7c3aed",badge:"#e0409b",dock:"#f4f0ff",dic:"#988cba",don:"#7c3aed"},
 "Зима":{bg:"#0d2b52",bg2:"#3f8fd6",title:"#ffffff",sub:"#c4def5",ac:"#ff5a5f",ac2:"#ffd1d3",frame:"#061730",screen:"#ffffff",card:"#eaf3fb",photo:"#ffffff",ctext:"#0b2240",price:"#d3202b",badge:"#d3202b",dock:"#eaf3fb",dic:"#7f98b3",don:"#0d2b52"}};
const base=()=>({id:uid(),view:"phone",title:"Карта з кур’єром",sub:"і більше нічого",foot:"",font:"Google Sans",wt:700,ts:100,ss:100,fs:100,al:"center",logo:true,pos:{},c:cp(TH["Макет"]),bg:{k:"solid",ang:160,pat:"none",dim:30},fx:"none",
 phone:{shot:"",on:true,cut:"top",scale:100,fade:100,bar:true,head:true,frame:50,rot:0,sh:true,qr:true,q:"Пошук знижок"},cards:{cols:2,r:86,name:true,price:true,old:true,disc:true,store:true,plus:false,sh:false,tint:false,cut:false,bare:false},
 dock:{on:true,items:["home","promo","cats","cart"],act:0,lab:false,st:"flat",size:100,pill:false,badge:false},products:[],st:[],
 tc:{st:"ring",c:"#8f909f",s:100,still:false,link:true,list:[]},say:"",
 an:{title:"blur",out:"blur",phone:"up",cards:"pop",dock:"tour",scroll:0,tap:false,count:true,pulse:true,float:false,spd:1},dur:6,tr:"fade"});
function ext(a,b){for(const k in b)if(b[k]&&typeof b[k]==="object"&&!Array.isArray(b[k]))ext(a[k]=a[k]||{},b[k]);else a[k]=b[k];return a}
const TPL=[
 ["Макет",{}],
 ["Чорний екран",{c:TH["Чорний"],title:"Один пошук,\n*усі ціни*",sub:"знижки магазинів поруч",dock:{st:"glass",lab:true}}],
 ["Скляний док",{c:TH["Смарагд"],bg:{k:"glow"},title:"Знижки\n*на радарі*",sub:"відкрий і порівняй",dock:{st:"sh",pill:true,lab:true},cards:{plus:true},an:{tap:true}}],
 ["Стрічка їде",{c:TH["Синій"],bg:{k:"grad"},title:"Гортай *знижки*",sub:"а не десять сайтів",an:{scroll:45,title:"up"},cards:{plus:true}}],
 ["Весь телефон",{c:TH["Бузок"],bg:{k:"blobs"},phone:{cut:"none"},title:"Усе під рукою",sub:"без завантажень",an:{phone:"swing",float:true},dock:{lab:true}}],
 ["Один товар",{view:"hero",c:TH["Жовтий"],bg:{pat:"rings"},title:"Ціна *дня*",sub:"поки діє акція",foot:"naradari.vercel.app",cards:{sh:true}}],
 ["Сітка",{view:"grid",c:TH["Червоний"],bg:{k:"grad"},title:"Топ *знижок*",sub:"сьогодні в магазинах",foot:"naradari.vercel.app",cards:{sh:true}}],
 ["Список цін",{view:"list",c:TH["М'ята"],title:"Кошик *вигідно*",sub:"ціни зі знижкою",foot:"naradari.vercel.app",cards:{sh:true,tint:false},an:{cards:"side"}}],
 ["Радар",{view:"radar",c:TH["Чорний"],bg:{k:"glow"},title:"Радар *знижок*",sub:"показує, де дешевше",foot:"naradari.vercel.app",cards:{cut:true}}],
 ["Зимовий",{c:TH["Зима"],bg:{k:"grad"},fx:"snow",title:"До *свят* готові",sub:"зі знижками",an:{title:"drop"}}],
 ["Захід сонця",{view:"grid",c:TH["Захід"],bg:{k:"grad",ang:145},title:"*Гарячі* ціни",sub:"встигни до кінця акції",font:"Unbounded",wt:800,ts:84,ss:80,fx:"conf",cards:{sh:true},an:{cards:"flip"}}],
 ["Фінал",{view:"logo",c:TH["Чорний"],bg:{k:"glow"},title:"*На радарі*",sub:"просто заходь на сайт",foot:"naradari.vercel.app",logo:false,an:{title:"zoom"},dur:4}]];
const mkT=i=>{const s=ext(base(),cp(TPL[i][1]));return s};
const SLOG=[["Один пошук,\n*усі ціни*","магазини поруч на одному екрані"],["Не купуй\n*за повну*","спершу глянь на радар"],["Переплачувати\nбільше *не в тренді*","порівнюй перед покупкою"],["Де *дешевше?*","радар підкаже"],["Знижки знайшлись *самі*","тобі лишилось обрати"],["Менше *чек,*\nбільше *смаку*","акції на продукти поруч"],["Спершу *радар,*\nпотім магазин","так вигідніше"],["Той самий товар.\n*Менша ціна*","порівняй магазини"],["Список є?\n*Знижки теж*","збери кошик наперед"],["Твій гаманець\n*скаже дякую*","порівнюй ціни щодня"],["Акції без *біганини*","усі магазини в телефоні"],["Відкрив. Глянув.\n*Зекономив*","без завантажень"],["Полюй на *знижки*","ціль уже на радарі"],["Ціни *впали*","радар помітив"],["Продукти, побут,\n*аптека*","усе порівняєш тут"]];

// ── проєкт, історія змін, збереження в браузері ──
let P=null,AUD={music:null,voice:null},PID=null,cur=0,tab="ai",sel=null,slot=-1,HI=[],HP=-1,T=null,playing=false;
const S=()=>P.scenes[cur];
const newP=()=>({name:"Моя реклама",fmt:"story",scenes:[mkT(0)],music:"none",mv:70,voice:false,vv:100,sfx:true,sv:80,sm:{}});
function snap(){const j=JSON.stringify(P);if(HI[HP]===j)return;HI=HI.slice(0,HP+1);HI.push(j);if(HI.length>50)HI.shift();HP=HI.length-1;hist();saveSoon()}
let snapT=0;const snapSoon=()=>{clearTimeout(snapT);snapT=setTimeout(snap,350)};
const hist=()=>{$("bUndo").disabled=HP<=0;$("bRedo").disabled=HP>=HI.length-1};
function jump(d){clearTimeout(snapT);snap();const i=HP+d;if(i<0||i>=HI.length)return;HP=i;P=JSON.parse(HI[i]);cur=Math.min(cur,P.scenes.length-1);sel=null;slot=-1;hist();saveSoon();all()}
const idb=()=>idb.p||(idb.p=new Promise((ok,no)=>{const r=indexedDB.open("studio",2);r.onupgradeneeded=()=>["p","r"].forEach(n=>r.result.objectStoreNames.contains(n)||r.result.createObjectStore(n,{keyPath:"id"}));r.onblocked=()=>toast("Закрий інші вкладки з редактором, щоб проєкти відкрилися",7000);r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();ok(r.result)};r.onerror=()=>no(r.error)}));
const db=async(m,f,n="p")=>{const d=await idb();return new Promise((ok,no)=>{const t=d.transaction(n,m),q=f(t.objectStore(n));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)})};
let saveT=0;const saveSoon=()=>{clearTimeout(saveT);saveT=setTimeout(save,700)};
async function save(){clearTimeout(saveT);try{const c=mk(240,Math.round(240*FMT[P.fmt].h/FMT[P.fmt].w));paint(c,P,0,null,5);let th="";try{th=c.toDataURL("image/jpeg",.8)}catch(e){}
  await db("readwrite",s=>s.put({id:PID,name:P.name,json:JSON.stringify(P),thumb:th,upd:Date.now(),music:AUD.music,voice:AUD.voice}));localStorage.setItem("studio",PID)}
 catch(e){if(!save.w){save.w=1;toast("Браузер не дає зберігати проєкт. Збережи його файлом у «Мої проєкти»",7000)}}}
// проєкти, збережені до появи дотиків і зникнення тексту, доповнюємо новими полями без зміни вигляду
const fresher=p=>({...newP(),...p,scenes:p.scenes.map(s=>{const o=ext(base(),s);if(!s.an?.out)o.an.out="none";return o})});
function open_(r){PID=r.id;P=fresher(JSON.parse(r.json));P.name=r.name;AUD={music:r.music||null,voice:r.voice||null};reset()}
function fresh(){PID=uid()+Date.now().toString(36);P=newP();AUD={music:null,voice:null};reset();if(ROWS.length)autofill()}
function reset(){stop();cur=0;sel=null;slot=-1;T=null;HI=[];HP=-1;snap();all()}

// ── полотно ──
const cv=$("cv"),stage=$("stage");let HIT=[],dirty=true,fitW=0;
function fit(){const F=FMT[P.fmt],r=stage.getBoundingClientRect(),m=innerWidth<=800?14:26,k=Math.min((r.width-m*2)/F.w,(r.height-m*2)/F.h),w=F.w*k,h=F.h*k;$("wrap").style.cssText=`width:${w}px;height:${h}px;left:${(r.width-w)/2}px;top:${(r.height-h)/2}px`;fitW=w;
 const d=Math.min(devicePixelRatio||1,2),cw=Math.round(Math.min(w*d,1400)),ch=Math.round(cw*F.h/F.w);if(cv.width!==cw||cv.height!==ch){cv.width=cw;cv.height=ch}dirty=true}
function draw(){dirty=true}
let last=0,thT=0;
function loop(now){requestAnimationFrame(loop);if(!P)return;
 if(playing){const D=total(P);T=SND.ac&&SND.on?SND.t0+(SND.ac.currentTime-SND.a0):T+Math.min(.1,(now-last)/1000);if(T>=D){T=0;stop(true);play()}dirty=true}
 last=now;if(!dirty)return;dirty=false;
 if(T===null)HIT=paint(cv,P,cur,null,0,tab==="tc");else{frame(cv,P,T);const i=sceneAt(P,T).i;if(i!==loop.i){loop.i=i;markSc(i)}$("seek").value=T/total(P)*1000;tm()}
 box();if(!playing){clearTimeout(thT);thT=setTimeout(thumbs,160)}}
const mmss=s=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,"0")}`;
const tm=()=>$("tm").textContent=mmss(T||0)+" / "+mmss(total(P));
const hitOf=id=>HIT.find(h=>h.id===id);
function box(){const e=$("sel"),h=T===null&&sel&&hitOf(sel);e.hidden=!h;if(!h)return;const k=fitW/FMT[P.fmt].w,p=/^(phone|dock|card:|tc:)/.test(sel)?0:8;e.style.cssText=`left:${h.x*k-p}px;top:${h.y*k-p}px;width:${h.w*k+2*p}px;height:${h.h*k+2*p}px;transform:rotate(${h.r||0}deg)`;$("hd").hidden=/^(dock|card:|tc:)/.test(sel)}
const toTab={title:"text",sub:"text",foot:"text",phone:"phone",dock:"dock"};
function pick(id){sel=id;if(id&&id.startsWith("card:")){slot=+id.slice(5);tab="goods"}else{if(id)tab=id.startsWith("st:")?"st":id.startsWith("tc:")?"tc":toTab[id];if(id?.startsWith("tc:"))TCI=+id.split(":")[1]}rail();panel();draw()}
{let g=null;const pt=e=>{const r=$("wrap").getBoundingClientRect(),F=FMT[P.fmt];return {x:(e.clientX-r.left)/r.width*F.w,y:(e.clientY-r.top)/r.height*F.h}};
 const sizeRef=id=>id.startsWith("st:")?[S().st[+id.slice(3)],"s"]:{title:[S(),"ts"],sub:[S(),"ss"],foot:[S(),"fs"],phone:[S().phone,"scale"]}[id];
 stage.addEventListener("pointerdown",e=>{if(e.button)return;if(playing){stop();return}if(T!==null){T=null;cur=Math.max(0,loop.i||0);loop.i=-1;all();return}
  const p=pt(e),F=FMT[P.fmt];stage.setPointerCapture(e.pointerId);
  if(e.target.id==="hd"){const h=hitOf(sel),[o,k]=sizeRef(sel);if(!h||!o)return;const cx=h.x+h.w/2,cy=h.y+h.h/2;g={z:1,o,k,v:o[k]||100,cx,cy,d:Math.hypot(p.x-cx,p.y-cy)};return}
  const pad=F.w*.012,L=[...HIT].reverse().filter(h=>p.x>h.x-pad&&p.x<h.x+h.w+pad&&p.y>h.y-pad&&p.y<h.y+h.h+pad),tc=tab==="tc"&&L.find(h=>h.id.startsWith("tc:")),st=L.find(h=>h.id.startsWith("st:")),tx=L.find(h=>/^(title|sub|foot)$/.test(h.id));
  const h=tc||st||tx||L.find(h=>h.id==="dock")||L.find(h=>h.id.startsWith("card:"))||L.find(h=>h.id==="phone");
  // телефон рухаємо, тягнучи за картку; натискання без руху обирає місце для товару
  const mv=h&&(h.id.startsWith("card:")||h.id==="dock"?"phone":h.id);let o=null;if(mv){if(mv.startsWith("st:")){const s=S().st[+mv.slice(3)];o=[s.x,s.y]}else if(mv.startsWith("tc:")){const [,i,e]=mv.split(":"),q=S().tc.list[i];o=e==="1"?[q.x2,q.y2]:[q.x,q.y]}else o=S().pos[mv]||[0,0]}
  g={id:h&&h.id,mv,o,p,m:false,h:mv&&hitOf(mv)}});
 stage.addEventListener("pointermove",e=>{if(!g)return;const p=pt(e),F=FMT[P.fmt];
  if(g.z){g.o[g.k]=Math.round(clamp(g.v*Math.hypot(p.x-g.cx,p.y-g.cy)/Math.max(1,g.d),20,400));draw();return}
  if(!g.mv)return;const dx=p.x-g.p.x,dy=p.y-g.p.y;if(!g.m&&Math.hypot(dx,dy)<F.w*.012)return;if(!g.m){g.m=true;sel=g.mv}
  let nx=g.o[0]+dx/F.w,ny=g.o[1]+dy/F.h;const c=g.h.x+g.h.w/2+dx,sn=Math.abs(c-F.w/2)<F.w*.014;if(sn)nx-=(c-F.w/2)/F.w;$("gx").style.display=sn?"block":"none";
  if(g.mv.startsWith("st:")){const s=S().st[+g.mv.slice(3)];s.x=nx;s.y=ny}else if(g.mv.startsWith("tc:")){const [,i,e]=g.mv.split(":"),q=S().tc.list[i];delete q.to;TCI=+i;if(e==="1"){q.x2=nx;q.y2=ny}else{q.x2+=nx-q.x;q.y2+=ny-q.y;q.x=nx;q.y=ny}}else S().pos[g.mv]=[nx,ny];draw()});
 const end=()=>{if(!g)return;const q=g;g=null;$("gx").style.display="none";if(q.z||q.m){if(!q.z&&toTab[sel]!==tab&&!(sel.startsWith("st:")&&tab==="st")&&!sel.startsWith("tc:"))pick(sel);else panel();snap()}else pick(q.id||null)};
 stage.addEventListener("pointerup",end);stage.addEventListener("pointercancel",end)}

// ── сцени внизу ──
function strip(){$("scs").innerHTML=P.scenes.map((s,i)=>`<button class="sc${i===cur?" on":""}" data-sc="${i}" aria-label="Сцена ${i+1}"><canvas></canvas><i>${s.dur} с</i></button>`).join("")+`<button class="sc add" data-a="addSc" aria-label="Додати сцену">+</button>`;thumbs();$("play").innerHTML=`<svg viewBox="0 0 24 24">${playing?U.pause:U.play}</svg>`;tm()}
function markSc(i){[...$("scs").querySelectorAll("[data-sc]")].forEach((b,j)=>{b.classList.toggle("on",j===i);if(j===i&&playing)$("scs").scrollTo({left:b.offsetLeft-80,behavior:"smooth"})})}
function thumbs(){const F=FMT[P.fmt],h=144,w=Math.round(h*F.w/F.h);$("scs").querySelectorAll("[data-sc]").forEach(b=>{const c=b.firstChild,i=+b.dataset.sc;if(!P.scenes[i])return;c.width=w;c.height=h;paint(c,P,i,null,6)})}

// ── поля інструментів ──
const get=(o,p)=>p.split(".").reduce((a,k)=>a?.[k],o);
function put(o,p,v){const k=p.split("."),l=k.pop();k.reduce((a,x)=>a[x]=a[x]||{},o)[l]=v}
const root=p=>p[0]==="@"?[P,p.slice(1)]:p[0]==="^"?[S().st[+sel?.slice(3)],p.slice(1)]:p[0]==="&"?[S().tc.list[TCI],p.slice(1)]:[S(),p];
const val=p=>{const [o,k]=root(p);return get(o,k)};
const rng=(p,l,a,b,st=1,u="")=>`<label class="f"><span>${l}<output>${val(p)??0}${u}</output></span><input type="range" data-p="${p}" data-u="${u}" min="${a}" max="${b}" step="${st}" value="${val(p)??0}"></label>`;
const tog=(p,l)=>`<label class="t">${l}<input type="checkbox" role="switch" data-p="${p}" ${val(p)?"checked":""}></label>`;
const seg=(p,L)=>`<div class="sg">${L.map(([v,n])=>`<button data-v="${p}" data-x="${esc(JSON.stringify(v))}" class="${val(p)===v?"on":""}" aria-pressed="${val(p)===v}">${n}</button>`).join("")}</div>`;
const txt=(p,l,r=1)=>`<label class="f"><span>${l}</span>${r>1?`<textarea data-p="${p}" rows="${r}">${esc(val(p))}</textarea>`:`<input type="text" data-p="${p}" value="${esc(val(p))}">`}</label>`;
const col=(p,l)=>`<label><input type="color" data-p="${p}" value="${val(p)||"#000000"}">${l}</label>`;
const btn=(a,n,c="",x="")=>`<button class="b ${c}" data-a="${a}" ${x}>${n}</button>`;
const TABS=[["ai","ШІ",'<path d="M11 3.500l1.900 5.600 5.600 1.900-5.600 1.900L11 18.500l-1.900-5.600L3.500 11l5.600-1.900zM18.500 15.500l.8 2.200 2.200.8-2.200.8-.8 2.200-.8-2.200-2.200-.8 2.200-.8z"/>'],["tpl","Шаблони",'<rect x="4" y="4" width="7" height="16" rx="2"/><rect x="14" y="4" width="6" height="7" rx="2"/><rect x="14" y="14" width="6" height="6" rx="2"/>'],["goods","Товари",ICO.cart[1]],["text","Текст",'<path d="M5 7V5h14v2M12 5v14M9 19h6"/>'],["phone","Екран",'<rect x="6.5" y="2.5" width="11" height="19" rx="3"/><path d="M11 18.500h2"/>'],["dock","Док",'<rect x="2.5" y="8" width="19" height="8.5" rx="4.2"/><path d="M7 12.200h.01M12 12.200h.01M17 12.200h.01" stroke-width="3"/>'],["bg","Кольори",'<path d="M12 3.500s6.5 6.5 6.5 11a6.5 6.5 0 0 1-13 0c0-4.5 6.5-11 6.5-11z"/>'],["st","Наліпки",'<path d="M20 12.500V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6.500zM20 12.500h-5.500a2 2 0 0 0-2 2V20"/>'],["tc","Дотики",'<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="3.500"/>'],["an","Рух",'<path d="M13 2.5 5 13.500h6l-1 8 8-11h-6z"/>'],["snd","Звук",'<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>']];
const rail=()=>$("rail").innerHTML=TABS.map(([k,n,d])=>`<button data-tab="${k}" class="${k===tab?"on":""}" ${k===tab?'aria-current="page"':""}>${svg(d)}${n}</button>`).join("");
let EDIT=-1,TCI=0;
const TCN={tap:"Натиск",dbl:"Подвійний",hold:"Утримання",swipe:"Свайп"};
const PAN={
ai:()=>aiPanel(),
tc:()=>{const C=S().tc,g=C.list[TCI],sw=g?.k==="swipe",D=Math.max(1,S().dur-.4);return `<h2>Дотики</h2><p class="mut">Кільце показує, куди натискає або веде палець. Синій кружечок тягни по макету.</p><div class="row">${Object.entries(TCN).map(([k,n])=>btn("tcAdd",n,"",`data-k="${k}"`)).join("")}</div>
 ${C.list.map((q,i)=>`<div class="li${i===TCI?" on":""}"><button class="lb" data-a="tcSel" data-i="${i}">${i+1}. ${TCN[q.k]}, ${String(q.t).replace(".",",")} с</button><button class="ib" data-a="tcDel" data-i="${i}" aria-label="Видалити дотик ${i+1}">${svg(U.x)}</button></div>`).join("")}
 ${g?`<h3>Дотик ${TCI+1}</h3>${rng("&t","Коли",0,D,.1," с")}${/swipe|hold/.test(g.k)?rng("&d","Скільки триває",.2,2,.05," с"):""}<h3>${sw?"Напрям":"Куди"}</h3><div class="sg">${(sw?[["up","Угору"],["down","Униз"],["left","Ліворуч"],["right","Праворуч"]]:[...Array.from({length:Math.min(4,S().products.length)},(_,i)=>["card"+(i+1),"Картка "+(i+1)]),...(S().view==="phone"&&S().dock.on?S().dock.items.slice(0,7).map((k,i)=>["dock"+(i+1),ICO[k][0]]):[]),["center","Центр"]]).map(([k,n])=>`<button data-a="tcTo" data-k="${k}" class="${g.to===k?"on":""}" aria-pressed="${g.to===k}">${n}</button>`).join("")}</div>`:""}
 <h3>Вигляд</h3>${seg("tc.st",[["ring","Кільце"],["dot","Кружок"],["hand","Палець"]])}${rng("tc.s","Розмір",40,220,5,"%")}<div class="cl">${col("tc.c","Колір")}</div><div style="height:8px"></div>${tog("tc.link","Екран реагує на дотики")}${tog("tc.still","Показувати й на картинці")}<div class="row">${btn("tcAll","Цей вигляд для всіх сцен","w")}</div><p class="mut">Свайп гортає картки, натиск на док перемикає кнопку, натиск на картку з «+» додає в кошик. Якщо наступна сцена відкривається переходом «Коло», воно росте з місця останнього дотику.</p>`},
tpl:()=>`<h2>Шаблони</h2><div class="tp">${TPL.map((t,i)=>`<button data-tpl="${i}"><canvas></canvas>${t[0]}</button>`).join("")}</div><p class="mut">Шаблон міняє вигляд цієї сцени. Обрані товари лишаються.</p>
 <h3>Готовий ролик</h3><div class="row">${btn("reel","Скласти ролик із 5 сцен","w")}</div><h3>Ця сцена</h3>${rng("dur","Тривалість",1,20,.5," с")}<div class="row">${btn("scL","Лівіше")}${btn("scR","Правіше")}${btn("scC","Копія")}${btn("scD","Видалити")}</div><div class="row">${btn("styleAll","Цей вигляд для всіх сцен","w")}</div>`,
goods:()=>`<h2>Товари на картках</h2><div class="slots">${slotsH()}</div>${EDIT>=0&&S().products[EDIT]?editH():""}
 <div class="row">${btn("auto","Топ знижок")}${btn("cheap","Найдешевші")}${btn("rand","Навмання")}${btn("own","Своє фото")}${S().products.length?btn("clr","Очистити"):""}</div>
 <details><summary class="t">Що показувати на картці</summary>${tog("cards.name","Назва")}${tog("cards.price","Ціна")}${tog("cards.old","Стара ціна")}${tog("cards.disc","Відсоток знижки")}${tog("cards.store","Лого магазину")}${tog("cards.plus","Кнопка «+»")}${tog("cards.cut","Вирізати білий фон фото")}${tog("cards.tint","Картка кольору магазину")}${tog("cards.sh","Тінь")}${S().view==="hero"?tog("cards.bare","Без рамки навколо фото"):""}${rng("cards.r","Заокруглення",0,200)}${/phone|grid/.test(S().view)?`<h3>Карток у рядку</h3>${seg("cards.cols",[[1,"1"],[2,"2"],[3,"3"],[4,"4"]])}`:""}</details>
 <h3>${slot>=0?`Обери товар для місця ${slot+1}`:"База сайту"}</h3><div class="se"><input id="gq" type="search" placeholder="Пошук товару" value="${esc(GQ.q)}" aria-label="Пошук товару"></div><div class="hs" id="gsh"></div><div class="hs">${[["disc","Більша знижка"],["save","Більша економія"],["cheap","Дешевші"],["exp","Дорожчі"]].map(([k,n])=>`<button data-gs="${k}" class="${GQ.s===k?"on":""}">${n}</button>`).join("")}</div><div class="gs" id="gl"></div><div id="gm"></div>`,
text:()=>`<h2>Текст</h2>${txt("title","Заголовок (*слово* буде кольоровим)",2)}${txt("sub","Підзаголовок",2)}${txt("foot","Підпис унизу")}<div class="row">${btn("slog","Інший слоган")}${btn("site","Адреса сайту")}</div>${tog("logo","Лого біля підпису")}
 <h3>Шрифт</h3>${seg("font",FONTS.map(f=>[f,`<span style="font-family:'${f}'">${f}</span>`]))}${seg("wt",[[500,"Середній"],[600,"Напівжирний"],[700,"Жирний"],[800,"Найжирніший"]])}${rng("ts","Розмір заголовка",30,250,1,"%")}${rng("ss","Розмір підзаголовка",30,250,1,"%")}${S().foot?rng("fs","Розмір підпису",30,250,1,"%"):""}${seg("al",[["left","Ліворуч"],["center","По центру"],["right","Праворуч"]])}<div class="cl">${col("c.title","Заголовок")}${col("c.sub","Підзаголовок")}${col("c.ac","Виділене")}${col("c.ac2","Кінець градієнта")}</div><div class="row" style="margin-top:8px">${btn("pos0","Повернути на місце","w")}</div>`,
phone:()=>`<h2>Що в кадрі</h2>${seg("view",[["phone","Телефон"],["grid","Картки"],["hero","Один товар"],["list","Список цін"],["radar","Радар"],["logo","Лого і QR"],["none","Лише текст"]])}${S().view==="none"?"":rng("phone.scale","Розмір",30,200,1,"%")}
 ${S().view==="phone"?`<h3>Телефон</h3>${seg("phone.cut",[["top","Тане вгорі"],["bottom","Тане внизу"],["none","Цілий"]])}${tog("phone.on","Контур телефона")}${tog("phone.bar","Смужка внизу")}${S().phone.cut!=="top"?tog("phone.head","Лого й пошук угорі")+txt("phone.q","Текст у пошуку"):rng("phone.fade","Градієнт",0,200,1,"%")}<h3>Свій скриншот на екрані</h3><div class="row">${btn("shotF",S().phone.shot?"Інший скриншот":"Додати скриншот")}${S().phone.shot?btn("shotX","Прибрати"):""}</div>${rng("phone.frame","Товщина контуру",10,90)}${rng("phone.rot","Нахил",-30,30,1,"°")}<div class="cl">${col("c.frame","Контур")}${col("c.screen","Екран")}</div><h3>Карток у рядку</h3>${seg("cards.cols",[[1,"1"],[2,"2"],[3,"3"]])}`:""}${S().view==="logo"?tog("phone.qr","QR-код на сайт"):""}`,
dock:()=>{const D=S().dock;return `<h2>Док</h2>${S().view==="phone"?"":`<p class="mut">Док видно, коли в кадрі телефон.</p>`}${tog("dock.on","Показувати док")}<div class="row">${btn("siteDock","Узяти док із сайту","w")}</div><h3>У доку зараз</h3>${D.items.map((k,i)=>`<div class="li">${svg(ICO[k][i===D.act?2:1])}<span>${ICO[k][0]}</span><button class="ib" data-a="dAct" data-i="${i}" aria-label="Зробити активною" title="Зробити активною">${svg(i===D.act?'<circle cx="12" cy="12" r="6" fill="currentColor"/>':'<circle cx="12" cy="12" r="6"/>')}</button><button class="ib" data-a="dUp" data-i="${i}" aria-label="Лівіше" ${i?"":"disabled"}>${svg(U.up)}</button><button class="ib" data-a="dDn" data-i="${i}" aria-label="Правіше" ${i<D.items.length-1?"":"disabled"}>${svg(U.dn)}</button><button class="ib" data-a="dDel" data-i="${i}" aria-label="Прибрати">${svg(U.x)}</button></div>`).join("")}
 <h3>Іконки</h3><div class="ic">${Object.keys(ICO).map(k=>`<button data-ico="${k}" class="${D.items.includes(k)?"on":""}" aria-pressed="${D.items.includes(k)}">${svg(ICO[k][1])}${ICO[k][0]}</button>`).join("")}</div>
 <h3>Вигляд</h3>${seg("dock.st",[["flat","Рівний"],["sh","З тінню"],["glass","Скло"]])}${tog("dock.lab","Підписи")}${tog("dock.pill","Підсвітка активної")}${tog("dock.badge","Лічильник на кошику")}${rng("dock.size","Розмір іконок",50,150,1,"%")}<div class="cl">${col("c.dock","Док")}${col("c.dic","Іконки")}${col("c.don","Активна")}${col("c.badge","Лічильник")}</div>`},
bg:()=>`<h2>Кольори й тло</h2><div class="th">${Object.entries(TH).map(([n,c])=>`<button data-th="${esc(n)}" style="background:linear-gradient(135deg,${c.bg} 55%,${c.bg2});color:${c.title}">${n}</button>`).join("")}</div>
 <h3>Тло</h3>${seg("bg.k",[["solid","Рівне"],["grad","Градієнт"],["glow","Сяйво"],["blobs","Живі плями"],["img","Своє фото"]])}${S().bg.k==="grad"?rng("bg.ang","Кут градієнта",0,360,5,"°"):""}${S().bg.k==="img"?`<div class="row">${btn("bgImg","Обрати фото","w")}</div>`+rng("bg.dim","Приглушити фото",0,95,1,"%"):""}
 <h3>Візерунок</h3>${seg("bg.pat",[["none","Без"],["dots","Крапки"],["grid","Сітка"],["lines","Смуги"],["rings","Кола радара"]])}<h3>Ефект поверх</h3>${seg("fx",[["none","Без"],["snow","Сніг"],["conf","Конфеті"],["spark","Блиск"]])}
 <h3>Кожен колір окремо</h3><div class="cl">${col("c.bg","Тло")}${col("c.bg2","Другий колір тла")}${col("c.card","Картка")}${col("c.photo","Під фото")}${col("c.ctext","Текст картки")}${col("c.price","Ціна")}${col("c.badge","Знижка")}${col("c.screen","Екран")}</div><div class="row" style="margin-top:8px">${btn("colAll","Ці кольори для всіх сцен","w")}</div>`,
st:()=>{const L=S().st,e=sel?.startsWith("st:")?L[+sel.slice(3)]:null;return `<h2>Наліпки</h2>${e?`<div class="row">${btn("stUp","Наперед")}${btn("stCopy","Копія")}${btn("stDel","Видалити")}</div>${/text|pill|burst/.test(e.k)?txt("^txt","Напис"):""}${rng("^s","Розмір",20,400,1,"%")}${rng("^r","Поворот",-180,180,1,"°")}${/img|emoji|qr|shop/.test(e.k)?"":`<div class="cl">${col("^c","Колір")}${/text|arrow/.test(e.k)?"":col("^tc","Напис")}</div>`}${e.k==="img"?rng("^rad","Заокруглення",0,350):""}<h3>Рух у відео</h3>${seg("^an",[["none","Без"],["pulse","Пульс"],["swing","Гойдається"],["float","Плаває"],["spin","Крутиться"]])}`:`<p class="mut">Додай наліпку і тягни її по макету. Кружечок у кутку міняє розмір.</p>`}
 <h3>Додати</h3><div class="row">${[["text","Напис"],["pill","Плашка"],["burst","Знижка"],["site","Адреса сайту"],["arrow","Стрілка"],["qr","QR-код"],["img","Своє фото"]].map(([k,n])=>btn("stAdd",n,"",`data-k="${k}"`)).join("")}</div>
 <h3>Емодзі</h3><div class="em">${[..."🔥💸🛒🎁⚡😍🤑👀✅❗⭐💚🎯📡🏷🥳🍎🥐🧀🥑🍫☕🧃🥩🧴💊🧦🛋🎄❄🎅👇"].map(x=>`<button data-a="stEm" data-k="${x}">${x}</button>`).join("")}</div>
 <h3>Лого магазинів</h3><div class="hs">${Object.keys(SH).map(n=>`<button data-a="stShop" data-k="${esc(n)}">${esc(shop(n)[0])}</button>`).join("")}</div>`},
an:()=>`<h2>Рух у відео</h2><p class="mut">Діє у відео. Картинка завжди показує готовий кадр.</p><h3>Поява тексту</h3>${seg("an.title",[["blur","З розмиття"],["words","За словами"],["up","Знизу"],["type","Друкується"],["drop","Падає"],["wave","Хвиля"],["zoom","Наближення"],["flip","Розкриття"],["none","Без"]])}<h3>Зникнення тексту</h3>${seg("an.out",[["blur","У розмиття"],["fade","Тане"],["up","Угору"],["down","Униз"],["none","Лишається"]])}${cur===P.scenes.length-1?`<p class="mut">В останній сцені текст лишається до кінця.</p>`:""}
 <h3>Картки</h3>${seg("an.cards",[["pop","Вистрибують"],["up","Знизу"],["side","Збоку"],["flip","Гортаються"],["spin","З обертом"],["none","Без"]])}
 ${S().view==="phone"?`<h3>Телефон</h3>${seg("an.phone",[["up","Виїжджає"],["swing","З розгоном"],["zoom","Наближення"],["turn","Поворот"],["fade","Проявляється"],["none","Без"]])}<h3>Док</h3>${seg("an.dock",[["tour","Перемикається"],["pop","Вистрибує"],["up","Виїжджає"],["wave","Хвиля"],["none","Без"]])}${rng("an.scroll","Гортання карток",0,100)}${tog("an.tap","Палець додає в кошик")}`:""}
 ${tog("an.count","Ціна спадає від старої")}${tog("an.pulse","Знижка пульсує")}${tog("an.float","Легке плавання")}${rng("an.spd","Швидкість появи",.5,2,.1,"×")}
 ${cur?`<h3>Перехід від попередньої сцени</h3>${seg("tr",[["fade","Розчинення"],["slide","Збоку"],["up","Знизу"],["cover","Накриває"],["zoom","Наближення"],["circle","Коло"],["blur","Розмиття"],["bars","Смуги"],["none","Без"]])}`:""}${rng("dur","Тривалість сцени",1,20,.5," с")}`,
snd:()=>`<h2>Звук</h2><h3>Музика</h3>${seg("@music",[["none","Без"],["pop","Бадьорий поп"],["lofi","Спокійний біт"],["synth","Синтвейв"],["house","Хаус"],["final","Мій фінал"],...(AUD.music?[["file","Мій файл"]]:[])])}<p class="mut">Перші чотири мелодії редактор складає сам, тож чужих авторських прав на них немає. «Мій фінал» зі твоєї папки «звуки».</p><div class="row">${btn("musF",AUD.music?"Інший файл":"Додати свій файл","w")}</div>${P.music!=="none"?rng("@mv","Гучність музики",0,100,1,"%"):""}
 <h3>Озвучка</h3><div class="row">${btn("rec",REC?"Зупинити запис":"Записати голос",REC?"k":"")}${btn("voiF","Файл із голосом")}</div>${AUD.voice?tog("@voice","Додати озвучку")+rng("@vv","Гучність голосу",0,150,1,"%"):""}<h3>Ефекти</h3>${tog("@sfx","Звуки появи, дотиків і переходів")}${P.sfx?rng("@sv","Гучність ефектів",0,150,1,"%")+SEV.map(([k,n,d])=>{const v=P.sm[k]??d;return `<div class="sr"><label><span>${n}</span><select data-sm="${k}">${k==="tr"?`<option value="auto" ${v==="auto"?"selected":""}>За переходом</option>`:""}${Object.entries(SFN).map(([f,l])=>`<option value="${f}" ${v===f?"selected":""}>${l}</option>`).join("")}<option value="" ${v===""?"selected":""}>Без звуку</option></select></label><button class="ib" data-a="sPlay" data-k="${k}" aria-label="Послухати: ${n}">${svg(U.play)}</button></div>`}).join(""):""}${P.scenes.some(s=>s.say)?`<h3>Текст для голосу</h3><p class="mut" style="font-size:16px;color:#000">${P.scenes.map(s=>esc(s.say)).filter(Boolean).join("<br>")}</p>`:""}`};
function panel(){const p=$("panel"),y=p.dataset.t===tab?p.scrollTop:0,dt=p.dataset.t===tab?[...p.querySelectorAll("details")].map(d=>d.open):[];p.innerHTML=PAN[tab]();p.dataset.t=tab;[...p.querySelectorAll("details")].forEach((d,i)=>d.open=!!dt[i]);p.scrollTop=y;
 if(tab==="tpl")tplPrev();if(tab==="ai")aiPrev();if(tab==="goods"){shopsRow();goods();loadAll()}}
function tplPrev(){const F=FMT[P.fmt],pr_=S().products.length?S().products:best(8);$("panel").querySelectorAll("[data-tpl]").forEach(b=>{const s=mkT(+b.dataset.tpl);s.products=topUp(pr_,s);const c=b.firstChild;c.width=220;c.height=Math.round(220*F.h/F.w);paint(c,{...P,scenes:[s]},0,null,4)})}
function all(){fit();$("name").value=P.name;$("bFmt").textContent=FMT[P.fmt].s;$("bFmt").setAttribute("aria-label","Формат "+FMT[P.fmt].s);rail();panel();strip();draw()}
function changed(re){T=null;loop.i=-1;draw();if(re)panel();snapSoon()}

$("panel").addEventListener("input",e=>{const i=e.target,p=i.dataset.p;if(i.id==="gq"){GQ.q=i.value;GQ.n=40;clearTimeout(goods.t);goods.t=setTimeout(goods,160);return}
 if(i.id==="aiB"){aiP().brief=i.value;snapSoon();return}if(i.id==="aiW"){AI.wish=i.value;return}
 if(i.dataset.as){P.scenes[+i.dataset.as][i.dataset.k]=i.value;if(+i.dataset.as===cur)draw();snapSoon();return}
 if(i.dataset.sm){P.sm[i.dataset.sm]=i.value;SND.key="";snapSoon();preview(i.dataset.sm);return}
 if(i.dataset.e){const o=S().products[EDIT];if(!o)return;o[i.dataset.e]=i.type==="number"?(i.value===""?null:+i.value):i.value;if(/price/.test(i.dataset.e))o.discount=o.old_price>o.new_price?Math.round((1-o.new_price/o.old_price)*100):null;changed();return}
 if(!p)return;const [o,k]=root(p);if(!o)return;put(o,k,i.type==="checkbox"?i.checked:i.type==="range"?+i.value:i.value);const out=i.closest(".f")?.querySelector("output");if(out)out.textContent=i.value+(i.dataset.u||"");
 if(p==="dur"){strip()}if(p==="&t"){const e=$("panel").querySelector(".li.on .lb");if(e)e.textContent=`${TCI+1}. ${TCN[o.k]}, ${String(o.t).replace(".",",")} с`}if(p==="@sfx"||p==="phone.head"||p==="dock.on"||p==="@voice")return changed(true);changed()});
$("rail").addEventListener("click",e=>{const b=e.target.closest("[data-tab]");if(!b)return;tab=b.dataset.tab;if(tab!=="goods"){slot=-1;EDIT=-1}if(tab==="tc")TCI=0;if(sel&&!(toTab[sel]===tab||sel.startsWith("st:")&&tab==="st"))sel=null;rail();panel();draw();b.scrollIntoView?.({block:"nearest",inline:"nearest"})});
$("scs").addEventListener("click",e=>{const b=e.target.closest("[data-sc]");if(b){stop();T=null;loop.i=-1;cur=+b.dataset.sc;sel=null;slot=EDIT=-1;all()}else if(e.target.closest("[data-a=addSc]"))ACT.addSc()});
$("panel").addEventListener("click",e=>{const q=s=>e.target.closest(s);let b;
 if(b=q("[data-v]")){const [o,k]=root(b.dataset.v);if(!o)return;const v=JSON.parse(b.dataset.x);put(o,k,v);if(b.dataset.v==="view"){sel=null;S().pos.phone=[0,0]}if(b.dataset.v==="bg.k"&&v==="img"&&!S().bg.src)ACT.bgImg();if(b.dataset.v==="font")fonts(v);changed(true)}
 else if(b=q("[data-tpl]")){const o=S(),n=mkT(+b.dataset.tpl);n.id=o.id;n.products=topUp(o.products,n);n.st=o.st;P.scenes[cur]=n;sel=null;fonts(n.font);strip();changed(true)}
 else if(b=q("[data-th]")){S().c=cp(TH[b.dataset.th]);changed(true)}
 else if(b=q("[data-ico]")){const D=S().dock,k=b.dataset.ico,i=D.items.indexOf(k);if(i>=0){D.items.splice(i,1);if(D.act>=D.items.length)D.act=Math.max(0,D.items.length-1)}else if(D.items.length>=7)return toast("У док вміщається до 7 іконок");else D.items.push(k);changed(true)}
 else if(b=q("[data-sl]")){const i=+b.dataset.sl;slot=slot===i&&EDIT===i?-1:i;EDIT=S().products[i]&&slot>=0?i:-1;panel()}
 else if(b=q("[data-g]")){addGood(+b.dataset.g)}
 else if(b=q("[data-gs]")){GQ.s=b.dataset.gs;GQ.n=40;panel()}
 else if(b=q("[data-gh]")){GQ.h=b.dataset.gh;GQ.n=40;shopsRow();goods()}
 else if(b=q("[data-a]"))ACT[b.dataset.a](b)});

const move=(L,i,d)=>{const j=i+d;if(j<0||j>=L.length)return i;[L[i],L[j]]=[L[j],L[i]];return j};
const ACT={
 aiGo:()=>AI.go(),aiPart:b=>AI.part(b.dataset.k),aiOne:b=>AI.one(+b.dataset.i),aiSt1:b=>AI.st1(+b.dataset.i),aiSc(b){stop();T=null;loop.i=-1;cur=+b.dataset.i;sel=null;all()},
 aiStyle(b){stop();wear(+b.dataset.i);aiDone()},aiLocal(){const A=aiP();A.styles=LOOKS();A.on=-1;changed(true)},
 refAdd:()=>refAdd(),refOn(b){const r=AI.refs[+b.dataset.i];if(!r.on&&AI.refs.filter(q=>q.on).length>=6)return toast("ШІ бере до 6 референсів за раз");r.on=!r.on;refPut(r);panel()},refKind(b){const r=AI.refs[+b.dataset.i];r.kind=r.kind==="shot"?"style":"shot";refPut(r);panel()},
 async refX(b){const [r]=AI.refs.splice(+b.dataset.i,1);panel();await db("readwrite",s=>s.delete(r.id),"r")},
 tcAdd(b){const k=b.dataset.k,L=S().tc.list;if(L.length>=8)return toast("В одній сцені до 8 дотиків");const t=Math.min(Math.max(0,S().dur-.7),Math.round(((L.length?Math.max(...L.map(tcEnd)):.6)+.8)*10)/10);L.push({k,t,d:k==="hold"?.8:.45,to:k==="swipe"?"up":S().products.length&&S().view!=="logo"?"card"+(L.length%Math.min(4,S().products.length)+1):"center",x:.5,y:.6,x2:.5,y2:.4});if(k==="swipe")S().an.scroll=0;S().an.tap=false;TCI=L.length-1;aimAll(cur);changed(true)},
 tcSel(b){TCI=+b.dataset.i;sel=`tc:${TCI}:0`;panel();draw()},tcDel(b){S().tc.list.splice(+b.dataset.i,1);TCI=Math.max(0,TCI-1);sel=null;changed(true)},tcTo(b){S().tc.list[TCI].to=b.dataset.k;aimAll(cur);changed(true)},
 tcAll(){const {list,...v}=S().tc;P.scenes.forEach(s=>Object.assign(s.tc,v));snap();toast("Вигляд дотиків перенесено на всі сцени")},
 async shotF(){const d=await pickImg(1600);if(d){S().phone.shot=d;if(S().phone.cut==="top")S().phone.cut="bottom";changed(true)}},shotX(){S().phone.shot="";changed(true)},sPlay:b=>preview(b.dataset.k),
 addSc(){stop();const s=cp(S());s.id=uid();s.st=[];const n=best(60).slice(P.scenes.length*8%48),k=s.products.length||4;s.products=n.length>=k?n.slice(0,k):s.products;P.scenes.splice(cur+1,0,s);cur++;tab="tpl";sel=null;slot=EDIT=-1;T=null;snap();all()},
 scC(){const s=cp(S());s.id=uid();P.scenes.splice(++cur,0,s);snap();all()},
 scD(){if(P.scenes.length<2)return toast("У ролику має лишитись хоча б одна сцена");P.scenes.splice(cur,1);cur=Math.max(0,cur-1);sel=null;snap();all()},
 scL(){cur=move(P.scenes,cur,-1);snap();all()},scR(){cur=move(P.scenes,cur,1);snap();all()},
 styleAll(){const o=S();P.scenes=P.scenes.map(s=>s===o?s:{...cp(o),id:s.id,title:s.title,sub:s.sub,foot:s.foot,products:s.products,st:s.st,dur:s.dur,tr:s.tr,view:s.view,tc:s.tc,say:s.say,ai:s.ai,phone:{...cp(o.phone),shot:s.phone.shot}});snap();all();toast("Вигляд перенесено на всі сцени")},
 colAll(){P.scenes.forEach(s=>s.c=cp(S().c));snap();all();toast("Кольори перенесено на всі сцени")},
 reel(){const g=best(40),take=(a,n)=>g.slice(a,a+n);const mkS=(i,o)=>ext(mkT(i),o);
  P.scenes=[mkS(1,{title:"Ціни *впали*",sub:"радар помітив",products:take(0,4),dur:4,an:{phone:"swing"}}),mkS(5,{products:take(4,3),dur:6,tr:"up",c:cp(TH["Жовтий"])}),mkS(3,{products:take(7,12),dur:5,tr:"slide",an:{scroll:60}}),mkS(8,{products:take(19,8),dur:5,tr:"circle"}),mkS(11,{tr:"zoom",dur:4})];if(P.music==="none")P.music="pop";cur=0;sel=null;SND.key="";snap();all();toast("Ролик готовий. Натисни ▶, щоб подивитись")},
 auto(){fill(best(60))},cheap(){fill(pool().sort((a,b)=>a.new_price-b.new_price).slice(0,60))},rand(){const L=pool().sort((a,b)=>(b.discount||0)-(a.discount||0)).slice(0,600);for(let i=L.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[L[i],L[j]]=[L[j],L[i]]}fill(L)},
 clr(){S().products=[];slot=EDIT=-1;changed(true)},
 async own(){const d=await pickImg();if(!d)return;setGood({key:uid(),name:"Мій товар",store:"",new_price:99,old_price:149,discount:34,image:d})},
 edL(){EDIT=slot=move(S().products,EDIT,-1);changed(true)},edR(){EDIT=slot=move(S().products,EDIT,1);changed(true)},edX(){S().products.splice(EDIT,1);EDIT=slot=-1;changed(true)},
 async edF(){const d=await pickImg();if(d){S().products[EDIT].image=d;changed(true)}},
 slog(){let i;do i=Math.floor(Math.random()*SLOG.length);while(SLOG[i][0]===S().title);[S().title,S().sub]=SLOG[i];changed(true)},site(){S().foot="naradari.vercel.app";changed(true)},pos0(){S().pos={};changed(true)},
 async siteDock(){try{const d=(await (await fetch("/api/site")).json()).dock;S().dock.items=d.order.filter(k=>d.on.includes(k)&&ICO[k]).slice(0,5);S().dock.act=0;S().dock.on=true;changed(true);toast("Док узято із сайту")}catch(e){toast("Сайт зараз не відповів")}},
 dAct(b){S().dock.act=+b.dataset.i;changed(true)},dUp(b){dmv(+b.dataset.i,-1)},dDn(b){dmv(+b.dataset.i,1)},dDel(b){const D=S().dock,i=+b.dataset.i;D.items.splice(i,1);if(D.act>i||D.act>=D.items.length)D.act=Math.max(0,D.act-1);changed(true)},
 async bgImg(){const d=await pickImg(1800);if(d){S().bg.src=d;S().bg.k="img";changed(true)}},
 async stAdd(b){const k=b.dataset.k,o={k,x:.5,y:.5,s:100,r:0,an:"none"};if(k==="img"){o.src=await pickImg();if(!o.src)return}if(k==="text")o.txt="Напис",o.c=S().c.title;if(k==="pill")o.txt="Лише сьогодні";if(k==="burst"){o.txt="−50%";o.r=12;o.an="pulse"}if(k==="site"){o.c=S().c.don;o.y=.94}if(k==="arrow")o.c=S().c.ac;if(!o.c)o.c=S().c.badge;o.tc=onC(o.c);addSt(o)},
 stEm(b){addSt({k:"emoji",txt:b.dataset.k,x:.5,y:.5,s:100,r:0,an:"float"})},stShop(b){addSt({k:"shop",txt:b.dataset.k,x:.5,y:.5,s:130,r:0,an:"none"})},
 stDel(){S().st.splice(+sel.slice(3),1);sel=null;changed(true)},stCopy(){const e=cp(S().st[+sel.slice(3)]);e.x+=.05;e.y+=.03;addSt(e)},stUp(){const L=S().st,i=+sel.slice(3);L.push(L.splice(i,1)[0]);sel="st:"+(L.length-1);changed(true)},
 async musF(){const f=await pickFile("audio/*,video/mp4");if(f){AUD.music=f;P.music="file";SND.key="";changed(true)}},async voiF(){const f=await pickFile("audio/*");if(f){AUD.voice=f;P.voice=true;SND.key="";changed(true)}},rec:()=>record()};
const dmv=(i,d)=>{const D=S().dock,a=D.items[D.act];move(D.items,i,d);D.act=D.items.indexOf(a);changed(true)};
function addSt(o){S().st.push(o);sel="st:"+(S().st.length-1);tab="st";changed(true);rail()}

// ── файли з пристрою ──
function pickFile(acc,many=false){return new Promise(ok=>{const f=$("file");f.value="";f.accept=acc;f.multiple=many;f.onchange=()=>ok(many?[...f.files]:f.files[0]||null);f.oncancel=()=>ok(null);f.click()})}
async function pickImg(m=1100){const f=await pickFile("image/*");if(!f)return null;const u=URL.createObjectURL(f);try{const im=new Image();im.src=u;await im.decode();const k=Math.min(1,m/Math.max(im.naturalWidth,im.naturalHeight)),c=mk(Math.round(im.naturalWidth*k),Math.round(im.naturalHeight*k));c.getContext("2d").drawImage(im,0,0,c.width,c.height);const w=c.toDataURL("image/webp",.88);return w.startsWith("data:image/webp")?w:c.toDataURL("image/png")}catch(e){toast("Не вдалося відкрити це фото. Спробуй JPG або PNG");return null}finally{URL.revokeObjectURL(u)}}

// ── товари з бази сайту: спершу вітрина, потім уся база частинами, як на самому сайті ──
let ROWS=[],DBST="load",FULL=false;const GQ={q:"",h:"",s:"disc",n:40},KEYS=new Set();
const okRow=r=>r.image&&r.name&&r.new_price>0&&!/\/rx\/q_\d+$|iRLogo/.test(r.image);
const addRows=L=>{for(const r of L)if(okRow(r)&&!KEYS.has(r.key||r.url)){KEYS.add(r.key||r.url);r._n=(r.name+" "+r.store).toLowerCase();ROWS.push(r)}};
const jget=async u=>{const r=await fetch(u);if(!r.ok)throw new Error(r.status);return r.json()};
async function loadDb(){DBST="load";try{addRows((await jget("/api/db/showcase")).rows);DBST="ok"}catch(e){try{addRows((await jget("/api/db")).products);FULL=true;DBST=ROWS.length?"ok":"bad"}catch(e){DBST="bad"}}
 if(ROWS.length&&!P.scenes.some(s=>s.products.length)&&HI.length<2)autofill();if(tab==="goods"||tab==="tpl")panel()}
async function loadAll(){if(FULL||loadAll.on||DBST!=="ok")return;loadAll.on=true;try{const {parts}=await jget("/api/db/parts");let i=0;const one=async()=>{while(i<parts.length){const k=i++;addRows((await jget(`/api/db/page?a=${encodeURIComponent(parts[k])}&b=${encodeURIComponent(parts[k+1]||"")}`)).rows);if(tab==="goods"&&(k%2||k>=parts.length-2)){shopsRow();goods()}}};await Promise.all([one(),one(),one()]);FULL=true}catch(e){}loadAll.on=false;if(tab==="goods"){shopsRow();goods()}}
// шукаємо за початком слова («чай» не має знаходити «звичайний»); якщо нічого, то будь-де в назві
function pool(){const L=ROWS.filter(r=>!GQ.h||r.store===GQ.h),q=tab==="goods"&&GQ.q.trim().toLowerCase();if(!q)return L;const W=q.split(/\s+/),X=W.map(w=>new RegExp("(^|[^\\p{L}\\p{N}])"+w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"u")),A=L.filter(r=>X.every(x=>x.test(r._n)));return A.length?A:L.filter(r=>W.every(w=>r._n.includes(w)))}
// найбільші знижки, але по черзі з різних магазинів, щоб реклама не була з одного
function best(n){const by={};[...ROWS].sort((a,b)=>(b.discount||0)-(a.discount||0)).forEach(r=>{if((r.discount||0)<=85&&!/уцінка|вітрина/i.test(r.name)&&imgState(r.image)!=="bad")(by[r.store]=by[r.store]||[]).push(r)});const L=Object.values(by),out=[];for(let i=0;out.length<n&&i<40;i++)for(const s of L)if(s[i]&&out.length<n)out.push({...clean(s[i]),auto:1});return out}
// шаблону може бути треба більше товарів, ніж уже обрано: додаємо найкращі знижки
const topUp=(L,s)=>{const o=L.slice(),n=need(s);if(o.length<n)for(const p of best(60)){if(o.length>=n)break;if(!o.some(q=>q&&q.key===p.key))o.push(p)}return o};
const clean=r=>({key:r.key||r.url,name:r.name,store:r.store,new_price:r.new_price,old_price:r.old_price||null,discount:r.discount||null,image:r.image});
const need=s=>s.view==="phone"?(s.cards.cols||2)*(s.an.scroll?6:s.phone.cut==="none"?3:2):s.view==="hero"?1:s.view==="radar"?8:s.view==="list"?6:s.view==="grid"?(s.cards.cols||2)*2:4;
function fill(L){if(tab==="goods"&&(GQ.h||GQ.q))L=L.length&&L[0]._n!==undefined?L:pool().sort((a,b)=>(b.discount||0)-(a.discount||0));if(!L.length)return toast(DBST==="load"?"База ще завантажується":"Таких товарів немає");S().products=L.slice(0,Math.max(need(S()),S().products.length)).map(clean);slot=EDIT=-1;changed(true)}
function autofill(){P.scenes.forEach((s,i)=>s.products=best(need(s)*(i+1)).slice(-need(s)));HI=[];HP=-1;snap();draw();strip()}
function setGood(p){const L=S().products;if(slot>=0){while(L.length<slot)L.push(null);L[slot]=p;EDIT=slot}else L.push(p);changed(true)}
function addGood(i){const r=goods.L[i];if(!r)return;const L=S().products,j=L.findIndex(p=>p&&p.key===(r.key||r.url));if(j>=0&&slot<0){L.splice(j,1);EDIT=-1;changed(true)}else{const s=slot;setGood(clean(r));if(s>=0){const n=need(S());slot=s+1<Math.max(n,S().products.length)?s+1:-1;EDIT=-1;panel()}}}
const slotsH=()=>{const L=S().products,n=Math.max(need(S()),L.length)+(L.length>=need(S())?1:0);return Array.from({length:Math.min(n,40)},(_,i)=>{const p=L[i];return `<button class="sl${i===slot?" on":""}" data-sl="${i}" aria-label="${p?esc(p.name):"Порожнє місце "+(i+1)}">${p?`<img src="${esc(th(p.image))}" alt="" data-o="${esc(p.image)}" onerror="ph0(this)">`:"+"}<em>${i+1}</em></button>`}).join("")};
const ph0=e=>{if(e.dataset.o&&e.src!==e.dataset.o){e.src=e.dataset.o;delete e.dataset.o}else e.remove()};
const th=u=>/^https?:/.test(u)?"https://wsrv.nl/?url="+encodeURIComponent(u)+"&w=240&h=240&fit=inside&we&output=webp&q=80":u;
const editH=()=>{const p=S().products[EDIT],f=(k,l,t="text")=>`<label class="f"><span>${l}</span><input type="${t}" ${t==="number"?'step="0.01" inputmode="decimal"':""} data-e="${k}" value="${esc(p[k]??"")}"></label>`;return `<h3>Місце ${EDIT+1}</h3>${f("name","Назва")}<div class="gs">${f("new_price","Ціна, ₴","number")}${f("old_price","Стара ціна, ₴","number")}</div><div class="row">${btn("edL","Раніше")}${btn("edR","Далі")}${btn("edF","Інше фото")}${btn("edX","Прибрати")}</div>`};
function shopsRow(){const e=$("gsh");if(!e)return;const n={};ROWS.forEach(r=>n[r.store]=(n[r.store]||0)+1);const x=e.scrollLeft;e.innerHTML=[["","Усі магазини"],...Object.keys(n).sort((a,b)=>n[b]-n[a]).map(s=>[s,esc(shop(s)[0])])].map(([k,l])=>`<button data-gh="${esc(k)}" class="${GQ.h===k?"on":""}">${l}</button>`).join("");e.scrollLeft=x}
function goods(){const e=$("gl");if(!e)return;const by={disc:(a,b)=>(b.discount||0)-(a.discount||0),save:(a,b)=>((b.old_price||b.new_price)-b.new_price)-((a.old_price||a.new_price)-a.new_price),cheap:(a,b)=>a.new_price-b.new_price,exp:(a,b)=>b.new_price-a.new_price}[GQ.s];
 const L=pool().sort(by),on=new Set(S().products.filter(Boolean).map(p=>p.key));goods.L=L.slice(0,GQ.n);
 e.innerHTML=goods.L.map((r,i)=>`<button class="g${on.has(r.key||r.url)?" in":""}" data-g="${i}"><span class="ph"><img src="${esc(th(r.image))}" loading="lazy" alt="" data-o="${esc(r.image)}" onerror="ph0(this)"></span>${r.discount?`<span class="d">−${r.discount}%</span>`:""}<b>${esc(r.name)}</b><p>${uah(r.new_price)} ₴${r.old_price?`<s>${uah(r.old_price)} ₴</s>`:""}</p><small>${esc(shop(r.store)[0])}</small></button>`).join("");
 $("gm").innerHTML=DBST==="load"?'<p class="mut">Завантажую товари…</p>':DBST==="bad"?`<p class="mut">База не відповіла.</p>${btn("reDb","Спробувати ще раз","w")}`:!L.length?`<p class="mut">${FULL?"Нічого не знайшлось. Спробуй інше слово.":"Шукаю в усій базі…"}</p>`:(L.length>GQ.n?btn("more","Показати ще","w",'style="margin-top:12px"'):"")+`<p class="mut">Знайдено ${L.length}${FULL?"":", решта бази ще завантажується"}</p>`}
ACT.more=()=>{GQ.n+=60;goods()};ACT.reDb=loadDb;

// ── звук: музику складаємо самі, далі голос і ефекти в одну доріжку ──
const SND={ac:null,on:false,buf:null,key:"",src:null,t0:0,a0:0};let REC=null;
const STY={pop:{b:118,ch:[[57,60,64],[53,57,60],[60,64,67],[55,59,62]],k:"x...x...x...x...",s:"....x.......x...",h:"x.x.x.x.x.x.x.x.",ar:"x..x..x.x..x..x.",w:"triangle"},lofi:{b:78,ch:[[57,60,64,67],[62,65,69,72],[55,59,62,65],[60,64,67,71]],k:"x.....x..x......",s:"....x.......x...",h:"x.x.x.x.x.x.x.xx",ar:"x.....x...x.....",w:"sine"},synth:{b:100,ch:[[57,60,64],[60,64,67],[55,59,62],[53,57,60]],k:"x...x...x...x...",s:"....x.......x...",h:"..x...x...x...x.",ar:"xxxxxxxxxxxxxxxx",w:"sawtooth"},house:{b:124,ch:[[57,60,64,67],[57,60,64,67],[53,57,60,64],[55,59,62,65]],k:"x...x...x...x...",s:"....x.......x...",h:"..x...x...x...x.",ar:"..x..x..x..x..x.",w:"square"}};
function synth(c,out,st,D){const q=STY[st],s=60/q.b/4,hz=n=>440*2**((n-69)/12),nb=c.createBuffer(1,c.sampleRate*.3,c.sampleRate),nd=nb.getChannelData(0);for(let i=0;i<nd.length;i++)nd[i]=Math.random()*2-1;
 const tone=(t,f,l,v,w,cut)=>{const o=c.createOscillator(),g=c.createGain(),z=c.createBiquadFilter();o.type=w;o.frequency.value=f;z.type="lowpass";z.frequency.value=cut;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.008);g.gain.exponentialRampToValueAtTime(.0008,t+l);o.connect(z).connect(g).connect(out);o.start(t);o.stop(t+l+.02);return o};
 const ns=(t,l,v,f)=>{const b=c.createBufferSource(),g=c.createGain(),z=c.createBiquadFilter();b.buffer=nb;z.type="highpass";z.frequency.value=f;g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.0008,t+l);b.connect(z).connect(g).connect(out);b.start(t);b.stop(t+l)};
 for(let i=0,t=0;t<D;i++,t=i*s){const p=i%16,bar=Math.floor(i/16),C=q.ch[bar%4],full=bar>0||D<8;if(full&&q.k[p]==="x"){const o=tone(t,140,.28,.75,"sine",900);o.frequency.setValueAtTime(140,t);o.frequency.exponentialRampToValueAtTime(44,t+.12)}
  if(full&&q.s[p]==="x")ns(t,.16,.28,1400);if(q.h[p]==="x")ns(t,.045,.1,7000);if(p%4===2||st==="synth"&&p%2===0)tone(t,hz(C[0]-24),s*2.4,.34,st==="lofi"?"sine":"sawtooth",420);
  if(p===0)C.forEach(n=>tone(t,hz(n),s*15,.055,"sawtooth",st==="lofi"?700:1300));if(q.ar[p]==="x")tone(t,hz(C[(i*5+bar)%C.length]+12+(p%8===6?12:0)),s*2.6,st==="synth"?.05:.1,q.w,2600)}}
// твої звуки (public/sounds/ad-*): яка подія чим звучить. Третє поле — типовий звук
const SFN={pop:"Поп",dotyk:"Дотик",klats:"Клац",tik:"Тік",zmakh:"Змах",hup:"Гуп",udar:"Удар",svyst1:"Свист 1",svyst2:"Свист 2",svyst3:"Свист 3",nablyzhennia:"Наближення",viddalennia:"Віддалення",rozhin:"Розгін",blysk:"Блиск",kasa:"Каса",hotovo:"Готово",spovishchennia:"Сповіщення",radar:"Радар",klavisha1:"Клавіша 1",klavisha2:"Клавіша 2",klavisha3:"Клавіша 3",klavisha4:"Клавіша 4"};
const SEV=[["tr","Перехід між сценами","auto"],["card","Поява картки","pop"],["tap","Натиск","dotyk"],["swipe","Свайп","zmakh"],["dock","Перемикання дока","tik"],["type","Друк тексту","klavisha1"],["price","Ціна","kasa"],["st","Наліпка","blysk"],["radar","Радар","radar"],["end","Фінал","hotovo"]];
const STR={fade:"viddalennia",slide:"svyst1",up:"svyst2",cover:"svyst3",zoom:"nablyzhennia",circle:"nablyzhennia",blur:"viddalennia",bars:"zmakh"},SWAV=/^(pop|dotyk|klats|tik|zmakh|klavisha\d)$/;
// де у звуці найгучніше місце: переходи ставимо так, щоб воно припало на середину руху
const SPK={svyst1:.34,svyst2:.2,svyst3:.4,nablyzhennia:.64,viddalennia:.18,zmakh:.14,rozhin:1.24,kasa:.12};
const sUrl=f=>`/sounds/ad-${f}.${SWAV.test(f)?"wav":"mp3"}`;
const sGet=f=>sGet[f]||(sGet[f]=fetch(sUrl(f)).then(r=>{if(!r.ok)throw 0;return r.arrayBuffer()}).catch(e=>{delete sGet[f];throw e}));
// усі звуки ролика: [секунда, звук, гучність]
function sEvents(P){const E=[],m=k=>P.sm?.[k]??SEV.find(s=>s[0]===k)[2],add=(t,f,v)=>{if(f)E.push([Math.max(0,Math.round((t-(SPK[f]||0))*1000)/1000),f,v])};let a=0;
 P.scenes.forEach((s,i)=>{const sp=s.an.spd||1,cards=!/logo|none/.test(s.view)&&!s.phone.shot,n=s.products.filter(Boolean).length;
  if(i&&s.tr!=="none"){const f=m("tr");add(a+.28,f==="auto"?STR[s.tr]:f,.8)}
  if(s.an.title==="type"){const L=(s.title||"").replace(/[*\s]/g,"").length,f=m("type");for(let j=0;j<Math.min(L,40);j+=2)add(a+.1+j*.035/sp,/^klavisha/.test(f)?"klavisha"+(j/2%4+1):f,.5)}
  if(cards&&s.an.cards!=="none")for(let j=0;j<Math.min(s.view==="hero"?1:6,n,need(s));j++){const t=(.5+j*.13)/sp;if(t<s.dur-.3)add(a+t,m("card"),.45-.04*j)}
  if(s.view==="hero"&&s.an.count&&s.dur>2.4)add(a+1.5/sp,m("price"),.6);
  if(s.view==="radar")add(a+.25,m("radar"),.6);if(s.st.length)add(a+.9,m("st"),.4);
  if(s.view==="phone"&&s.dock.on&&s.an.dock==="tour"&&!s.phone.shot&&!s.tc.list.some(g=>/^dock/.test(g.to||""))&&s.dur>3)add(a+2,m("dock"),.5);
  for(const g of s.tc.list){if(g.t>s.dur)continue;add(a+g.t+(g.k==="swipe"?.12:0),m(g.k==="swipe"?"swipe":"tap"),.9);if(g.k==="dbl")add(a+g.t+.33,m("tap"),.9)}
  if(i&&i===P.scenes.length-1)add(a+.7,m("end"),.7);a+=s.dur});return E}
async function preview(k){let f=P.sm[k]??SEV.find(s=>s[0]===k)[2];if(f==="auto")f=STR[S().tr]||"svyst1";if(!f)return;try{if(preview.a)preview.a.pause();preview.a=new Audio(sUrl(f));preview.a.volume=Math.min(1,P.sv/100);await preview.a.play()}catch(e){}}
async function mixAudio(){const D=total(P),k=JSON.stringify([D,P.music,P.mv,P.voice,P.vv,P.sfx,P.sfx&&[P.sv,sEvents(P)]]);if(SND.key===k)return SND.buf;
 const has=P.music!=="none"||P.voice&&AUD.voice||P.sfx;if(!has){SND.key=k;return SND.buf=null}
 const c=new OfflineAudioContext(2,Math.ceil(D*48000),48000),lim=c.createDynamicsCompressor();lim.threshold.value=-8;lim.ratio.value=8;lim.connect(c.destination);const dec=async b=>c.decodeAudioData(await b.arrayBuffer());
 let vb=null;if(P.voice&&AUD.voice)try{vb=await dec(AUD.voice)}catch(e){toast("Не вдалося прочитати озвучку")}
 if(P.music!=="none"){const g=c.createGain(),v=P.mv/100;g.connect(lim);g.gain.setValueAtTime(v,0);if(vb){const e=Math.min(D,vb.duration);g.gain.setValueAtTime(v*.3,0);g.gain.setValueAtTime(v*.3,Math.max(0,e-.1));g.gain.linearRampToValueAtTime(v,Math.max(.1,e+.4))}
  const f=c.createGain();f.connect(g);f.gain.setValueAtTime(1,Math.max(0,D-1.2));f.gain.linearRampToValueAtTime(0,D);
  if(P.music==="file"&&AUD.music){try{const b=c.createBufferSource();b.buffer=await dec(AUD.music);b.loop=true;b.connect(f);b.start(0)}catch(e){toast("Не вдалося прочитати файл із музикою")}}else if(P.music==="final"){try{const b=c.createBufferSource();b.buffer=await c.decodeAudioData((await sGet("muzyka-final")).slice(0));b.loop=true;b.loopEnd=12;f.gain.setValueAtTime(1.6,0);f.gain.setValueAtTime(1.6,Math.max(0,D-1.2));b.connect(f);b.start(0)}catch(e){toast("Музика не завантажилась")}}else if(STY[P.music])synth(c,f,P.music,D)}
 if(vb){const b=c.createBufferSource(),g=c.createGain();g.gain.value=P.vv/100;b.buffer=vb;b.connect(g).connect(lim);b.start(.15)}
 if(P.sfx){const E=sEvents(P),B={};let miss=0;await Promise.all([...new Set(E.map(e=>e[1]))].map(async f=>{try{B[f]=await c.decodeAudioData((await sGet(f)).slice(0))}catch(e){miss++}}));if(miss)toast("Частина звуків не завантажилась");
  for(const [t,f,v] of E){if(!B[f]||t>=D)continue;const b=c.createBufferSource(),g=c.createGain();b.buffer=B[f];g.gain.value=v*(P.sv??80)/100;b.connect(g).connect(lim);b.start(t)}}
 SND.buf=await c.startRendering();SND.key=k;return SND.buf}
async function play(){if(play.b)return;play.b=true;clearTimeout(snapT);snap();const AC=window.AudioContext||window.webkitAudioContext;SND.ac=SND.ac||new AC();SND.ac.resume().catch(()=>{});let b=null;try{b=await mixAudio()}catch(e){}play.b=false;
 if(T===null)T=P.scenes.slice(0,cur).reduce((a,s)=>a+s.dur,0);if(T>=total(P)-.05)T=0;SND.on=false;if(b&&SND.ac.state==="running"){const s=SND.src=SND.ac.createBufferSource();s.buffer=b;s.connect(SND.ac.destination);s.start(0,T);SND.t0=T;SND.a0=SND.ac.currentTime;SND.on=true}
 sel=null;playing=true;last=performance.now();$("play").innerHTML=`<svg viewBox="0 0 24 24">${U.pause}</svg>`;$("play").setAttribute("aria-label","Пауза")}
function stop(){try{SND.src&&SND.src.stop()}catch(e){}SND.src=null;SND.on=false;if(!playing)return;playing=false;$("play").innerHTML=`<svg viewBox="0 0 24 24">${U.play}</svg>`;$("play").setAttribute("aria-label","Відтворити")}
$("play").onclick=()=>playing?stop():play();
$("seek").oninput=e=>{stop();T=e.target.value/1000*total(P)*.9999;draw()};
async function record(){if(REC){REC.stop();return}try{const st=await navigator.mediaDevices.getUserMedia({audio:true}),r=REC=new MediaRecorder(st),L=[];r.ondataavailable=e=>L.push(e.data);r.onstop=()=>{st.getTracks().forEach(t=>t.stop());REC=null;stop();AUD.voice=new Blob(L,{type:r.mimeType});P.voice=true;SND.key="";T=null;changed(true)};const v=P.voice;P.voice=false;T=0;cur=0;await play();P.voice=v;r.start();panel();toast("Говори. Ролик іде на екрані")}catch(e){REC=null;panel();toast("Немає доступу до мікрофона. Дозволь його в налаштуваннях браузера",5000)}}

// ── збереження картинок і відео ──
const dlg=$("dlg"),fname=(x="")=>(P.name||"Реклама").replace(/[\\/:*?"<>|]+/g," ").trim()+x;
function modal(h){dlg.innerHTML=`<button class="ib x" data-close aria-label="Закрити">${svg(U.x)}</button>`+h;if(!dlg.open)dlg.showModal()}
dlg.addEventListener("click",e=>{if(e.target===dlg&&!EXP||e.target.closest("[data-close]"))dlg.close()});
dlg.addEventListener("cancel",e=>{if(EXP)e.preventDefault()});dlg.addEventListener("close",()=>{if(EXP)EXP.stop=true;dlg.innerHTML=""});
let EXP=null;const EX={k:"png",r:0,fps:30};
function expUI(){stop();const F=FMT[P.fmt],o=F.o,V_=EX.k==="mp4",big=F.w+"×"+F.h,n=P.scenes.length,b=(k,v,l)=>`<button data-ex="${k}" data-x="${v}" class="${String(EX[k])===String(v)?"on":""}">${l}</button>`;
 modal(`<h2>Зберегти</h2><div class="sg">${b("k","png","Картинка PNG")}${b("k","jpg","Картинка JPG")}${b("k","mp4","Відео MP4")}</div><h3>Розмір</h3><div class="sg">${b("r",0,o.join("×"))}${V_?b("r",2,Math.round(o[0]*2/3/2)*2+"×"+Math.round(o[1]*2/3/2)*2):""}${b("r",1,big+(P.fmt==="story"?", як у Figma":""))}</div>${V_?`<h3>Плавність</h3><div class="sg">${b("fps",30,"30 кадрів")}${b("fps",60,"60 кадрів")}</div><p class="mut">Ролик на ${total(P)} с, сцен: ${n}. Не закривай сторінку, поки він складається.</p><button class="b k w" data-go="mp4">Створити відео</button>`:
 `<button class="b k w" data-go="one">Зберегти ${n>1?`сцену ${cur+1}`:"картинку"}</button><div class="row" style="margin-top:8px">${n>1?'<button class="b" data-go="all">Усі сцени</button>':""}<button class="b" data-go="fmts">Усі 5 форматів</button>${S().products.length>1?'<button class="b" data-go="each">По банеру на товар</button>':""}</div><p class="mut">Кілька картинок зберігаються одним архівом ZIP.</p>`}`)}
$("bExp").onclick=()=>{clearTimeout(snapT);snap();expUI()};
dlg.addEventListener("click",async e=>{let b=e.target.closest("[data-ex]");if(b){EX[b.dataset.ex]=b.dataset.ex==="k"?b.dataset.x:+b.dataset.x;if(EX.k!=="mp4"&&EX.r===2)EX.r=0;expUI();return}
 b=e.target.closest("[data-go]");if(b&&!EXP){const go=b.dataset.go;EXP={stop:false};modal(`<h2>${go==="mp4"?"Складаю відео":"Готую картинку"}</h2><progress id="pg" max="1" value="0"></progress><p class="mut" id="pt">Завантажую фото</p><button class="b w" data-close>Скасувати</button>`);
  const my=EXP;try{await fontsReady();const r=go==="mp4"?await video(my):await images(go);if(!my.stop){EXP=null;done(r)}}catch(x){EXP=null;if(!my.stop){console.error(x);modal(`<h2>Не вийшло</h2><p>${esc(x.message||x)}</p><button class="b w" data-close>Зрозуміло</button>`)}}finally{if(EXP===my)EXP=null}}});
const prog=(v,t)=>{const p=$("pg");if(p){p.value=v;$("pt").textContent=t}};
function outSize(F){if(EX.r===1)return [Math.floor(F.w/2)*2,F.h];const k=EX.r===2?2/3:1;return F.o.map(v=>Math.round(v*k/2)*2)}
async function still(p,i){const F=FMT[p.fmt],[w,h]=EX.r===1?[F.w,F.h]:F.o,c=mk(w,h);paint(c,p,i,null,7);await imgsReady();paint(c,p,i,null,7);SCR[7]=null;return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error("Браузер не зміг зберегти картинку. Обери менший розмір")),EX.k==="jpg"?"image/jpeg":"image/png",.94))}
async function images(go){const x="."+EX.k,L=[];if(go==="one")return {b:await still(P,cur),n:fname(x)};
 const J=go==="all"?P.scenes.map((s,i)=>[P,i,`${i+1}`]):go==="fmts"?Object.keys(FMT).map(f=>[{...P,fmt:f},cur,FMT[f].n.replace(/, /g," ")+" "+FMT[f].s.replace(":","x")]):S().products.filter(Boolean).map((p,i)=>{const s=cp(S());s.products=[p];s.hero=0;if(s.view!=="hero"){s.view="hero";s.pos.phone=[0,0]}return [{...P,scenes:[s]},0,`${i+1} ${p.name}`]});
 for(const [p,i,n] of J){if(EXP?.stop)return;prog(L.length/J.length,`Картинка ${L.length+1} з ${J.length}`);L.push([n.replace(/[\\/:*?"<>|]+/g," ").slice(0,70)+x,new Uint8Array(await (await still(p,i)).arrayBuffer())]);await wait(0)}
 return {b:zip(L),n:fname(".zip"),c:L.length}}
// архів без стиснення: картинки й так стиснуті
function zip(L){const T_=zip.t||(zip.t=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^n>>>1:n>>>1;return n>>>0})),crc=d=>{let c=~0;for(let i=0;i<d.length;i++)c=T_[(c^d[i])&255]^c>>>8;return ~c>>>0},E=new TextEncoder(),out=[],cd=[];let off=0;
 const hd=(sig,f,ex)=>{const v=new DataView(new ArrayBuffer(sig===0x04034b50?30:46));let o=0;const w2=x=>{v.setUint16(o,x,true);o+=2},w4=x=>{v.setUint32(o,x,true);o+=4};w4(sig);if(ex!=null)w2(20);w2(20);w2(0x800);w2(0);w2(0);w2(0x5c21);w4(f.crc);w4(f.d.length);w4(f.d.length);w2(f.n.length);w2(0);if(ex!=null){w2(0);w2(0);w2(0);w4(0);w4(ex)}return new Uint8Array(v.buffer)};
 for(const [n,d] of L){const f={n:E.encode(n),d,crc:crc(d)};out.push(hd(0x04034b50,f),f.n,d);cd.push(hd(0x02014b50,f,off),f.n);off+=30+f.n.length+d.length}
 const cl=cd.reduce((a,x)=>a+x.length,0),v=new DataView(new ArrayBuffer(22));v.setUint32(0,0x06054b50,true);v.setUint16(8,L.length,true);v.setUint16(10,L.length,true);v.setUint32(12,cl,true);v.setUint32(16,off,true);return new Blob([...out,...cd,v.buffer],{type:"application/zip"})}
async function video(my){const F=FMT[P.fmt],[w,h]=outSize(F),fps=EX.fps,D=total(P),N=Math.round(D*fps),c=mk(w,h);prog(0,"Завантажую фото");
 // тричі, бо замість недоступних фото редактор підбирає інші товари, і їх теж треба дочекатися
 for(let k=0;k<3;k++){P.scenes.forEach((s,i)=>{if(s.phone.shot)img(s.phone.shot);s.products.forEach(q=>q&&img(q.image))});P.scenes.forEach((s,i)=>paint(c,P,i,null,7));await imgsReady();badPhotos()}SCR[7]=null;const p=cp(P);
 const au=await mixAudio();let cfg=null,ac=null;const br=Math.round(Math.min(40e6,w*h*fps*.16));
 if(window.VideoEncoder)for(const codec of ["avc1.640028","avc1.64002a","avc1.640033","avc1.4d0028","avc1.42e028","avc1.42e033"]){const q={codec,width:w,height:h,bitrate:br,framerate:fps,avc:{format:"avc"}};try{if((await VideoEncoder.isConfigSupported(q)).supported){cfg=q;break}}catch(e){}}
 if(au&&window.AudioEncoder)for(const codec of ["mp4a.40.2","opus"]){const q={codec,sampleRate:48000,numberOfChannels:2,bitrate:codec==="opus"?128000:192000};try{if((await AudioEncoder.isConfigSupported(q)).supported){ac=q;break}}catch(e){}}
 if(!cfg||au&&(!ac||ac.codec==="opus"&&/Safari/.test(navigator.userAgent)&&!/Chrome/.test(navigator.userAgent)))return live(my,p,c,D,fps,au,br);
 let err=null;const tg=new Mp4Muxer.ArrayBufferTarget(),mx=new Mp4Muxer.Muxer({target:tg,fastStart:"in-memory",video:{codec:"avc",width:w,height:h,frameRate:fps},...(au?{audio:{codec:ac.codec==="opus"?"opus":"aac",numberOfChannels:2,sampleRate:48000}}:{})});
 const ve=new VideoEncoder({output:(a,m)=>mx.addVideoChunk(a,m),error:e=>err=e});ve.configure(cfg);const t0=performance.now();
 for(let i=0;i<N;i++){if(my.stop||err)break;frame(c,p,i/fps);const f=new VideoFrame(c,{timestamp:Math.round(i*1e6/fps),duration:Math.round(1e6/fps)});ve.encode(f,{keyFrame:i%(fps*2)===0});f.close();while(ve.encodeQueueSize>6&&!err)await wait(2);
  if(i%5===0){const l=(performance.now()-t0)/(i+1)*(N-i-1)/1000;prog(i/N*.96,`Кадр ${i+1} з ${N}`+(i>20?`, лишилось приблизно ${Math.max(1,Math.round(l))} с`:""));await wait(0)}}
 if(my.stop){ve.close();return}if(err)throw new Error("Браузер не зміг скласти відео: "+err.message);await ve.flush();ve.close();
 if(au){const ae=new AudioEncoder({output:(a,m)=>mx.addAudioChunk(a,m),error:e=>err=e});ae.configure(ac);const L=au.getChannelData(0),R=au.numberOfChannels>1?au.getChannelData(1):L,n=4800;for(let i=0;i<L.length;i+=n){const k=Math.min(n,L.length-i),d=new Float32Array(k*2);d.set(L.subarray(i,i+k),0);d.set(R.subarray(i,i+k),k);const a=new AudioData({format:"f32-planar",sampleRate:48000,numberOfFrames:k,numberOfChannels:2,timestamp:Math.round(i/48000*1e6),data:d});ae.encode(a);a.close()}await ae.flush();ae.close();if(err)throw new Error("Не вдалося додати звук: "+err.message)}
 mx.finalize();return {b:new Blob([tg.buffer],{type:"video/mp4"}),n:fname(".mp4"),v:1,opus:au&&ac.codec==="opus"}}
// запасний шлях для браузерів без швидкого кодувальника: записуємо ролик у реальному часі
async function live(my,p,c,D,fps,au,br){if(!window.MediaRecorder||!c.captureStream)throw new Error("Цей браузер не вміє складати відео. Відкрий редактор у свіжому Chrome або Safari.");
 const type=["video/mp4;codecs=avc1.640028,mp4a.40.2","video/mp4","video/webm;codecs=vp9,opus","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));if(!type)throw new Error("Цей браузер не вміє складати відео. Відкрий редактор у Chrome.");
 const st=c.captureStream(fps);let src=null;if(au){SND.ac=SND.ac||new (window.AudioContext||window.webkitAudioContext)();await SND.ac.resume();const d=SND.ac.createMediaStreamDestination();src=SND.ac.createBufferSource();src.buffer=au;src.connect(d);d.stream.getAudioTracks().forEach(t=>st.addTrack(t))}
 frame(c,p,0);const r=new MediaRecorder(st,{mimeType:type,videoBitsPerSecond:br}),L=[];r.ondataavailable=e=>e.data.size&&L.push(e.data);const end=new Promise(ok=>r.onstop=ok);r.start(500);if(src)src.start();const t0=performance.now();
 await new Promise(ok=>{const f=()=>{const t=(performance.now()-t0)/1000;if(t>=D||my.stop)return ok();frame(c,p,t);prog(t/D,`Записую ${mmss(t)} з ${mmss(D)}. Лиши цю вкладку відкритою`);requestAnimationFrame(f)};f()});r.stop();try{src&&src.stop()}catch(e){}await end;st.getTracks().forEach(t=>t.stop());const x=type.includes("mp4")?"mp4":"webm";return {b:new Blob(L,{type:"video/"+x}),n:fname("."+x),v:1,webm:x==="webm"}}
let OUT=null;
function done(r){if(!r)return;if(OUT)URL.revokeObjectURL(OUT.u);OUT={...r,u:URL.createObjectURL(r.b)};const f=new File([r.b],r.n,{type:r.b.type}),sh=navigator.canShare&&navigator.canShare({files:[f]});OUT.f=f;
 modal(`<h2>Готово</h2>${r.v?`<video src="${OUT.u}#t=0.9" controls playsinline loop></video>`:r.c?"":`<img class="im" src="${OUT.u}" alt="Готова картинка">`}<p class="mut">${esc(r.n)}, ${(r.b.size/1048576).toFixed(1).replace(".",",")} МБ${r.c?`, картинок: ${r.c}`:""}${r.opus?". Звук у форматі Opus: якщо якийсь застосунок його не відтворить, збережи відео в Chrome на Mac":""}${r.webm?". Цей браузер зберігає лише WebM. Для MP4 відкрий редактор у Chrome":""}</p><div class="row"><a class="b k" style="color:#fff;text-decoration:none" href="${OUT.u}" download="${esc(r.n)}">Завантажити</a>${sh?'<button class="b" id="shr">Поділитися</button>':""}</div>`);
 if(sh)$("shr").onclick=()=>navigator.share({files:[f]}).catch(()=>{})}

// ── формат, проєкти ──
$("bFmt").onclick=()=>{stop();modal(`<h2>Формат</h2>${Object.entries(FMT).map(([k,f])=>`<button class="b w ${k===P.fmt?"on":""}" style="justify-content:space-between;margin-bottom:8px;min-height:54px" data-fm="${k}"><span>${f.n}</span><span>${f.s}, ${f.o.join("×")}</span></button>`).join("")}`)};
$("bProj").onclick=async()=>{stop();await save();let L=[];try{L=(await db("readonly",s=>s.getAll())).sort((a,b)=>b.upd-a.upd)}catch(e){}
 modal(`<h2>Мої проєкти</h2><div class="row"><button class="b k" data-pj="new">Новий</button><button class="b" data-pj="copy">Копія цього</button><button class="b" data-pj="exp">У файл</button><button class="b" data-pj="imp">З файла</button></div><div class="pj">${L.map(r=>`<div><button class="o" data-op="${r.id}"><img src="${r.thumb}" alt="">${esc(r.name)}${r.id===PID?" (відкрито)":""}</button>${r.id===PID?"":`<button class="ib" data-rm="${r.id}" aria-label="Видалити ${esc(r.name)}">${svg(U.x)}</button>`}</div>`).join("")}</div><p class="mut">Проєкти лежать у цьому браузері. Щоб перенести на інший пристрій, збережи проєкт у файл.</p>`)};
dlg.addEventListener("click",async e=>{const q=(s,k)=>{const b=e.target.closest(`[data-${s}]`);return b&&b.dataset[s]};let v;
 if(v=q("fm")){P.fmt=v;sel=null;T=null;dlg.close();snap();all()}
 else if(v=q("op")){const r=await db("readonly",s=>s.get(v));dlg.close();if(r&&v!==PID)open_(r)}
 else if(v=q("rm")){const b=e.target.closest("[data-rm]");if(!b.dataset.sure){b.dataset.sure=1;b.style.cssText="background:var(--red);color:#fff";toast("Натисни ще раз, щоб видалити назавжди");return}await db("readwrite",s=>s.delete(v));b.parentNode.remove()}
 else if(v=q("pj")){if(v==="new"){dlg.close();fresh()}else if(v==="copy"){PID=uid()+Date.now().toString(36);P.name+=" (копія)";dlg.close();snap();all()}
  else if(v==="exp"){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify({naradari:1,p:P})],{type:"application/json"}));a.download=fname(".json");a.click();if(AUD.music||AUD.voice)toast("Свою музику й голос на іншому пристрої додай ще раз",5000)}
  else{const f=await pickFile(".json,application/json");if(!f)return;try{const j=JSON.parse(await f.text());if(!j.naradari||!j.p.scenes.length||!FMT[j.p.fmt])throw 0;const p=fresher(j.p);if(p.music==="file")p.music="none";p.voice=false;PID=uid()+Date.now().toString(36);P=p;AUD={music:null,voice:null};dlg.close();reset()}catch(x){toast("Це не файл проєкту")}}}});
$("name").onchange=e=>{P.name=e.target.value.trim()||"Моя реклама";e.target.value=P.name;snap()};
$("bUndo").onclick=()=>jump(-1);$("bRedo").onclick=()=>jump(1);
addEventListener("keydown",e=>{if(dlg.open||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)&&e.target.type!=="range"&&e.target.type!=="checkbox")return;const m=e.metaKey||e.ctrlKey;
 if(m&&e.code==="KeyZ"){e.preventDefault();jump(e.shiftKey?1:-1)}else if(m&&e.code==="KeyS"){e.preventDefault();$("bExp").click()}else if(e.code==="Space"&&e.target.tagName!=="BUTTON"){e.preventDefault();playing?stop():play()}
 else if((e.key==="Delete"||e.key==="Backspace")&&sel?.startsWith("st:")){e.preventDefault();ACT.stDel()}
 else if((e.key==="Delete"||e.key==="Backspace")&&sel?.startsWith("tc:")){e.preventDefault();ACT.tcDel({dataset:{i:TCI}})}
 else if(/^Arrow/.test(e.key)&&sel&&!/^(card|dock|tc)/.test(sel)&&e.target.type!=="range"){e.preventDefault();const k=(e.shiftKey?.02:.003),d={ArrowLeft:[-k,0],ArrowRight:[k,0],ArrowUp:[0,-k],ArrowDown:[0,k]}[e.key];if(sel.startsWith("st:")){const s=S().st[+sel.slice(3)];s.x+=d[0];s.y+=d[1]}else{const o=S().pos[sel]||[0,0];S().pos[sel]=[o[0]+d[0],o[1]+d[1]]}changed()}});

// ── шрифти, лого магазинів, запуск ──
const fonts=f=>Promise.all([500,600,700,800].map(w=>document.fonts.load(`${w} 40px "${f}"`,"Абвїґ Abc 123 ₴%"))).then(draw).catch(()=>{});
const fontsReady=()=>Promise.all([...new Set(P.scenes.flatMap(s=>[s.font,...s.st.map(e=>e.f)]).filter(Boolean))].map(fonts));
// деякі магазини не дають копіювати свої фото: товар, який підібрав редактор, міняємо на інший, про обраний людиною кажемо
const BADT=new Set();
function badPhotos(){let ch=false;P.scenes.forEach(s=>s.products.forEach((p,i)=>{if(!p||!p.image||imgState(p.image)!=="bad")return;
  if(p.auto){const n=best(90).find(q=>!s.products.some(z=>z&&z.key===q.key));if(n){s.products[i]=n;ch=true}}else if(!BADT.has(p.key)){BADT.add(p.key);toast(`${shop(p.store)[0]} не дає взяти це фото. Обери інший товар або «Інше фото»`,6000)}}));
 if(ch){if(HI.length===1){HI=[JSON.stringify(P)];saveSoon()}else snapSoon();if(tab==="goods"){clearTimeout(badPhotos.t);badPhotos.t=setTimeout(panel,300)}}}
onImg=()=>{badPhotos();draw();if(tab==="tpl"||tab==="ai"){clearTimeout(onImg.t);onImg.t=setTimeout(()=>{if(playing)return;if(tab==="tpl")tplPrev();if(tab==="ai")aiPrev()},400)}};
new ResizeObserver(()=>P&&fit()).observe(stage);
addEventListener("visibilitychange",()=>{if(document.hidden&&P&&!EXP){stop();clearTimeout(snapT);snap();save()}});
(async()=>{let r=null;try{const id=localStorage.getItem("studio");if(id)r=await db("readonly",s=>s.get(id))}catch(e){}
 if(r)try{open_(r)}catch(e){r=null}if(!r)fresh();requestAnimationFrame(loop);fontsReady();img("/icons/icon-512.png");
 fetch("/api/shops").then(r=>r.json()).then(v=>{(v.stores||[]).forEach(s=>{const n=SHK[s.k]||s.name;if(!SH[n])return;if(s.name&&!/^(ATB|Mackup)$/.test(s.name))SH[n][0]=s.name;if(s.rc)SH[n][1]=s.rc;if(s.img)SH[n][2]=s.img});draw()}).catch(()=>{});loadDb()})();
