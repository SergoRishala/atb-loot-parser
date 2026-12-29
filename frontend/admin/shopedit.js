// Редактор магазинів і категорій. Адмінка відкриває його в рамці: /?edit=shops (розділ «Магазини»).
// Працює поверх mobile.html (STORES, GROUPS, shAv, logoHtml…). Сервер віддає файл лише адміну.
const SP_PLUS='<svg viewBox="0 0 24 24"><path d="M12 4v16M4 12h16" stroke="#c4c6ca" stroke-width="2.4" stroke-linecap="round"/></svg>';
function shopsCfg(){return {cats:GROUPS.filter(g=>g.k).map(g=>({k:g.k,n:g.t||g.n.replace(/^\S+\s/,""),e:g.e||(g.n.match(/^\S+/)||[""])[0]})),
 stores:STORES.map(s=>({k:s.k,name:s.t||s.l||s.n,g:s.g,rc:s.rc||s.c,bc:s.bcx||null,c:s.c,img:/^data:/.test(s.logo||"")?s.logo:null,url:s.url||"",soon:!!s.soon,new:!!s.shop}))
  .concat((SHOPS&&SHOPS.stores||[]).filter(x=>x.hidden))}}
async function saveShops(msg){try{const r=await fetch("/api/admin/shops",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(shopsCfg())});
 const d=await r.json();if(!r.ok)throw new Error(d.error||r.status);SHOPS=d.cfg;toast(msg||"Збережено")}catch(e){toast("⚠ Не збереглось: "+(e.message||e))}
 renderShops()}
function renderShops(){const box=$("spSecs");if(!box)return;
 const none=STORES.filter(s=>!GROUPS.some(g=>g.k&&g.k===s.g)),cs=GROUPS.filter(g=>g.k);
 box.innerHTML=cs.map((c,ci)=>{const L=STORES.filter(s=>s.g===c.k);
  return `<section class="sp-sec" data-c="${c.k}"><div class="sp-sh"><h2>${esc(c.n)}</h2><span class="n">${L.length}</span>
   <div class="sp-tools"><button ${ci?"":"disabled"} onclick="spMove(${ci},-1)" aria-label="Вище">↑</button><button ${ci<cs.length-1?"":"disabled"} onclick="spMove(${ci},1)" aria-label="Нижче">↓</button><button onclick="spCat('${c.k}')" aria-label="Змінити категорію">✎</button></div></div>
   <div class="sp-grid">${L.map(s=>shAv(s)).join("")}<div class="sp-av sp-add" data-add="${c.k}"><div class="r"><div class="lg">${SP_PLUS}</div></div><b>Додати</b></div></div></section>`}).join("")+
  (none.length?`<section class="sp-sec"><div class="sp-sh"><h2>Без категорії</h2></div><div class="sp-grid">${none.map(s=>shAv(s)).join("")}</div></section>`:"")}
document.addEventListener("click",e=>{const a=e.target.closest("#shopsPage .sp-av");if(a)a.dataset.add?spStore(null,a.dataset.add):SBY[a.dataset.k]&&spStore(SBY[a.dataset.k])});
function spMove(i,d){const c=GROUPS.filter(g=>g.k),j=i+d;if(j<0||j>=c.length)return;[c[i],c[j]]=[c[j],c[i]];GROUPS.splice(1,GROUPS.length-1,...c);saveShops("Порядок змінено")}
// ── шторка сторінки «Магазини» ──
function spSh(html){let s=$("spSh");if(!s){s=document.createElement("div");s.id="spSh";s.className="sp-sht";s.innerHTML='<div class="bg" onclick="spClose()"></div><div class="bx" id="spBx"></div>';document.body.appendChild(s)}
 $("spBx").innerHTML='<div class="grab"></div>'+html;requestAnimationFrame(()=>s.classList.add("on"))}
function spClose(){const s=$("spSh");s&&s.classList.remove("on")}
const SP_PAL=["#E30713","#FF7908","#FDD501","#73BF43","#448E99","#143c8a","#6C4594","#111111"];
let SD=null,SD_NEW=false;
function spStore(s,cat,keep){
 if(!keep){SD=s?{k:s.k,name:s.t||s.l,g:s.g,rc:s.rc||s.c,bc:s.bcx||null,c:s.c,logo:s.logo,svg:s.svg,url:s.url||"",soon:!!s.soon,shop:!!s.shop}
  :{k:"s"+Date.now().toString(36),name:"",g:cat,rc:"#D9D9DB",c:"#EFF1F3",soon:true,shop:true,url:""};SD_NEW=!s}
 spSh(`<h3>${SD_NEW?"Новий магазин":"Магазин"}<button class="sp-ic" onclick="spClose()">✕</button></h3>
  <div class="sp-up"><div id="spPrev"></div><div class="col"><label>📷 ${SD.logo||SD.svg?"Інше фото":"Завантажити фото"}<input type="file" accept="image/*" onchange="spPick(this)"></label>
   ${SD.src?`<label class="ghost" onclick="spCrop(SD.src)">✂️ Обрізати / наблизити</label>`:""}</div></div>
  <div class="sp-f"><span>Назва</span><input type="text" id="spN" value="${esc(SD.name)}" placeholder="Напр. Подорожник" oninput="SD.name=this.value;spPrevD()"></div>
  ${SD.shop?`<div class="sp-f"><span>Сайт акцій</span><input type="url" value="${esc(SD.url)}" placeholder="https://…/akcii" oninput="SD.url=this.value"></div>`:""}
  <div class="sp-f"><span>Категорія</span><select onchange="SD.g=this.value">${GROUPS.filter(g=>g.k).map(c=>`<option value="${c.k}" ${c.k===SD.g?"selected":""}>${esc(c.n)}</option>`).join("")}</select></div>
  <div class="sp-f"><span>Стан</span><div class="sp-seg"><button class="${SD.soon?"on":""}" onclick="spSoon(1,this)">🕓 Скоро</button><button class="${SD.soon?"":"on"}" onclick="spSoon(0,this)">✅ Показувати</button></div></div>
  <div class="sp-f"><span>Колір обводки</span><div class="sp-cols" id="spCols"></div></div>
  <div class="sp-act">${SD_NEW?"":`<button class="del" onclick="spDel()">🗑</button>`}<button class="sec2" onclick="spClose()">Скасувати</button><button class="pri" onclick="spSave()">${SD_NEW?"Додати":"Зберегти"}</button></div>`);
 spPrevD();spCols()}
function spSoon(v,b){SD.soon=!!v;b.parentNode.querySelectorAll("button").forEach(x=>x.classList.toggle("on",x===b));spPrevD()}
function spPrevD(){const o=SBY[SD.k]||{},s={...o,k:SD.k,t:SD.name||"Назва",c:SD.c,rc:SD.rc,logo:SD.logo,svg:SD.svg,soon:SD.soon,n:o.n||"__"};$("spPrev").innerHTML=shAv(s,1)}
function spCols(){$("spCols").innerHTML=SP_PAL.map(c=>`<button style="background:${c}" class="${c===SD.rc?"on":""}" onclick="SD.rc='${c}';spCols();spPrevD()"></button>`).join("")+
 `<input type="color" value="${/^#[0-9a-f]{6}$/i.test(SD.rc)?SD.rc:"#cccccc"}" oninput="SD.rc=this.value;$('spHex').value=this.value.toUpperCase();spPrevD()"><small>${SD.auto?"підібрано з лого":""}</small>`+
 `<div class="sp-hexr"><span>Точний колір</span><input type="text" id="spHex" class="sp-hex" maxlength="12" autocomplete="off" spellcheck="false" value="${esc((SD.rc||"").toUpperCase())}" placeholder="#009F76" oninput="spHexIn(this,'rc')"></div>`+
 `<div class="sp-hexr"><span>Колір фону</span><input type="color" value="${/^#[0-9a-f]{6}$/i.test(SD.bc||"")?SD.bc:(/^#[0-9a-f]{6}$/i.test(SD.rc)?SD.rc:"#cccccc")}" oninput="SD.bc=this.value;$('spHexB').value=this.value.toUpperCase()"><input type="text" id="spHexB" class="sp-hex" maxlength="12" autocomplete="off" spellcheck="false" value="${esc((SD.bc||"").toUpperCase())}" placeholder="як обводка" oninput="spHexIn(this,'bc')"></div><small class="sp-note">Фон стрічки й сторінки магазину. Порожньо — такий самий, як обводка.</small>`}
function spHexIn(inp,f){let v=inp.value.replace(/[\s#]/g,"");if(v)v="#"+v;
 const ok=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);inp.classList.toggle("bad",!!v&&!ok);
 if(!v&&f==="bc"){SD.bc=null;return}if(!ok)return;
 if(v.length===4)v="#"+[...v.slice(1)].map(c=>c+c).join("");SD[f]=v.toUpperCase();
 const cw=inp.parentNode.querySelector("input[type=color]")||(f==="rc"&&$("spCols").querySelector("input[type=color]"));if(cw)cw.value=SD[f].toLowerCase();
 if(f==="rc"){$("spCols").querySelectorAll("button").forEach(b=>b.classList.toggle("on",b.style.background&&b.getAttribute("onclick").includes("'"+SD.rc+"'")));spPrevD()}}
function spPick(inp){const f=inp.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{
  const m=Math.min(1,1200/Math.max(im.width,im.height)),c=document.createElement("canvas");c.width=im.width*m;c.height=im.height*m;
  c.getContext("2d").drawImage(im,0,0,c.width,c.height);SD.src=c.toDataURL("image/jpeg",.9);SD.crop=null;spCrop(SD.src)};im.src=r.result};r.readAsDataURL(f)}
// ── редактор фото: перетягнути, наблизити (повзунок / колесо / двома пальцями), повернути ──
let CR=null;
function spCrop(src){
 spSh(`<h3>Аватарка<button class="sp-ic" onclick="spStore(null,null,1)">✕</button></h3>
  <div class="sp-crop" id="spCropB"><img id="spCimg" src="${src}" alt=""><div class="mask"></div><div class="ring"></div></div>
  <div class="sp-zoom"><span>－</span><input type="range" id="spZ" min="1" max="4" step="0.01" value="1"><span>＋</span></div>
  <div class="sp-ctools"><button onclick="crRot()">↻ Повернути</button><button onclick="crReset()">По центру</button></div>
  <div class="sp-act"><button class="sec2" onclick="spStore(null,null,1)">Назад</button><button class="pri" onclick="crDone()">Готово</button></div>`);
 const img=$("spCimg"),box=$("spCropB");
 img.onload=()=>{CR={W:box.clientWidth,iw:img.naturalWidth,ih:img.naturalHeight,rot:0,z:1,x:0,y:0};
  if(SD.crop&&SD.crop.src===src)Object.assign(CR,SD.crop,{W:box.clientWidth});else crReset();crApply()};
 if(img.complete&&img.naturalWidth)img.onload();
 $("spZ").oninput=e=>crZoom(+e.target.value);
 const pts=new Map();let last=null,pinch=null;
 box.onpointerdown=e=>{box.setPointerCapture(e.pointerId);pts.set(e.pointerId,{x:e.clientX,y:e.clientY});last={x:e.clientX,y:e.clientY};
  if(pts.size===2){const[a,b]=[...pts.values()];pinch={d:Math.hypot(a.x-b.x,a.y-b.y),z:CR.z}}};
 box.onpointermove=e=>{if(!pts.has(e.pointerId))return;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pts.size===2&&pinch){const[a,b]=[...pts.values()];crZoom(pinch.z*Math.hypot(a.x-b.x,a.y-b.y)/pinch.d);return}
  if(last){CR.x+=e.clientX-last.x;CR.y+=e.clientY-last.y;last={x:e.clientX,y:e.clientY};crApply()}};
 box.onpointerup=box.onpointercancel=e=>{pts.delete(e.pointerId);pinch=null;last=pts.size?[...pts.values()][0]:null};
 box.onwheel=e=>{e.preventDefault();crZoom(CR.z*(e.deltaY<0?1.08:1/1.08))}}
const crDims=()=>{const r=CR.rot%180!==0;return {w:r?CR.ih:CR.iw,h:r?CR.iw:CR.ih}};
const crBase=()=>{const d=crDims();return CR.W/Math.min(d.w,d.h)};
function crZoom(z){const o=CR.z;CR.z=Math.max(1,Math.min(4,z));const k=CR.z/o,c=CR.W/2;CR.x=c-(c-CR.x)*k;CR.y=c-(c-CR.y)*k;$("spZ").value=CR.z;crApply()}
function crReset(){const d=crDims(),s=crBase();CR.z=1;CR.x=(CR.W-d.w*s)/2;CR.y=(CR.W-d.h*s)/2;if($("spZ"))$("spZ").value=1;crApply()}
function crRot(){CR.rot=(CR.rot+90)%360;crReset()}
function crApply(){if(!CR)return;const d=crDims(),s=crBase()*CR.z,w=d.w*s,h=d.h*s;
 CR.x=Math.min(0,Math.max(CR.W-w,CR.x));CR.y=Math.min(0,Math.max(CR.W-h,CR.y));
 const img=$("spCimg");if(!img)return;img.style.width=CR.iw+"px";img.style.height=CR.ih+"px";
 img.style.transform=`translate(${CR.x+w/2}px,${CR.y+h/2}px) scale(${s}) rotate(${CR.rot}deg) translate(${-CR.iw/2}px,${-CR.ih/2}px)`}
function crDone(){const z=320,c=document.createElement("canvas");c.width=c.height=z;const x=c.getContext("2d"),k=z/CR.W,d=crDims(),s=crBase()*CR.z;
 x.fillStyle="#fff";x.fillRect(0,0,z,z);x.translate((CR.x+d.w*s/2)*k,(CR.y+d.h*s/2)*k);x.scale(s*k,s*k);x.rotate(CR.rot*Math.PI/180);
 x.drawImage($("spCimg"),-CR.iw/2,-CR.ih/2);SD.logo=c.toDataURL("image/jpeg",.86);delete SD.svg;SD.crop={...CR,src:SD.src};
 const px=x.getImageData(0,0,z,z).data,b={};for(let i=0;i<px.length;i+=16){const r=px[i],g=px[i+1],bb=px[i+2],mx=Math.max(r,g,bb),mn=Math.min(r,g,bb);
  if((mx>235&&mn>225)||mx<25)continue;const key=[r,g,bb].map(v=>v>>5).join();b[key]=(b[key]||0)+1+(mx-mn)/40}
 const top=Object.entries(b).sort((p,q)=>q[1]-p[1])[0];if(top){SD.rc="#"+top[0].split(",").map(v=>((+v<<5)+16).toString(16).padStart(2,"0")).join("");SD.auto=1}
 SD.c="#fff";spStore(null,null,1)}
function spSave(){const name=(SD.name||"").trim();if(!name){$("spN").focus();toast("Впиши назву");return}
 let s=SBY[SD.k];
 if(!s){s={k:SD.k,n:name,l:name,t:name,shop:1};STORES.push(s);SBY[SD.k]=s;SBY[name]=s}
 s.t=name;if(s.shop){s.l=name;s.n=name;SBY[name]=s;s.url=SD.url}
 s.g=SD.g;s.rc=SD.rc;s.c=SD.c;s.soon=SD.soon;
 if(SD.bc){if(!("bc0" in s))s.bc0=s.bc||null;s.bc=s.bcx=SD.bc}else if(s.bcx){s.bc=s.bc0||undefined;delete s.bcx}if(SD.logo){s.logo=SD.logo;if(!SD.svg)delete s.svg}
 spClose();saveShops(SD_NEW?(SD.soon?"Додано — поки сірий, у кінці рядка":"Додано"):"Збережено")}
function spDel(){const s=SBY[SD.k];if(!s||!confirm(`Прибрати «${SD.name}» зі списку?`))return;
 const i=STORES.indexOf(s);if(i>=0)STORES.splice(i,1);
 if(!s.shop){SHOPS=SHOPS||{stores:[]};SHOPS.stores=(SHOPS.stores||[]).filter(x=>x.k!==s.k).concat([{k:s.k,hidden:true,name:s.t||s.l}])}
 spClose();saveShops("Прибрано")}
const SP_EMO=["🥦","🧽","💄","🛋","👕","💊","🐾","🍼","🔌","📚","🎁","🏠","⚽️","🍷","🧸","🌿"];
function spCat(k){const g=k?GROUPS.find(x=>x.k===k):null,c=g?{k,n:g.t||g.n.replace(/^\S+\s/,""),e:g.e||(g.n.match(/^\S+/)||[""])[0]}:{k:"c"+Date.now().toString(36),n:"",e:"🎁"};
 spSh(`<h3>${k?"Категорія":"Нова категорія"}<button class="sp-ic" onclick="spClose()">✕</button></h3>
  <div class="sp-f"><span>Назва</span><input type="text" id="spCn" value="${esc(c.n)}" placeholder="Напр. Зоотовари"></div>
  <div class="sp-f"><span>Значок</span><div class="sp-emo">${SP_EMO.map(e=>`<button class="${e===c.e?"on":""}" onclick="this.parentNode.querySelectorAll('button').forEach(b=>b.classList.remove('on'));this.classList.add('on')">${e}</button>`).join("")}</div></div>
  <div class="sp-act">${k?`<button class="del" onclick="spCatDel('${k}')">🗑</button>`:""}<button class="sec2" onclick="spClose()">Скасувати</button><button class="pri" onclick="spCatSave('${c.k}',${!k})">${k?"Зберегти":"Створити"}</button></div>`);
 setTimeout(()=>$("spCn")&&$("spCn").focus(),300)}
function spCatSave(k,isNew){const n=$("spCn").value.trim();if(!n){toast("Впиши назву");return}const e=($("spBx").querySelector(".sp-emo .on")||{}).textContent||"🎁";
 const g={k,n:e+" "+n,e,t:n};if(isNew)GROUPS.push(g);else Object.assign(GROUPS.find(x=>x.k===k),g);spClose();saveShops(isNew?"Категорію створено":"Збережено")}
function spCatDel(k){const n=STORES.filter(s=>s.g===k).length;if(n){toast(`Спершу перенеси ${n} магазин(и) в іншу категорію`);return}
 GROUPS.splice(GROUPS.findIndex(x=>x.k===k),1);spClose();saveShops("Категорію видалено")}
// ── відкриття: спершу точно читаємо збережене. Якщо база не відповіла, редагувати не даємо, щоб не записати поверх порожнє ──
let EDREADY=false;
async function shEditOpen(){if(EDREADY)return;
 const el=document.createElement("div");el.id="shopsPage";el.className="sp on editing";document.body.classList.add("shopson","edshops");document.body.appendChild(el);el.innerHTML='<p class="sp-sg" style="padding-top:30px">Завантажую магазини…</p>';
 try{const r=await fetch("/api/admin/shops",{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.error||r.status);
  if(d.cfg.cats||d.cfg.stores){SHOPS=d.cfg;applyShops(d.cfg)}
  try{SHN=(await (await fetch("/api/db/info",{cache:"no-store"})).json()).stores||null}catch(e){}
  el.innerHTML=`<div id="spSecs"></div><button class="sp-newcat" onclick="spCat()">＋ Нова категорія</button><button class="sp-new" onclick="openAddStore()">🔎 Підключити магазин з акціями за посиланням</button>
   <div class="sp-leg"><span><i style="background:#111"></i>є акції</span><span><i style="background:#ff9f0a"></i>скоро — ще без товарів</span></div>`;renderShops();EDREADY=true}
 catch(e){el.innerHTML=`<p class="sp-sg" style="padding-top:30px">Не вдалося завантажити магазини: ${esc(e.message||e)}</p><button class="sp-new" onclick="location.reload()">Спробувати ще раз</button>`}}
if(READY)shEditOpen();
