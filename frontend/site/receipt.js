// Сторінка «Аналіз чеку» (#receipt, кнопка tReceipt у доку). Файл вантажиться, лише коли її відкрили.
// Фото зменшуємо тут, сервер (receipt.py) читає чек через ШІ й шукає товари в магазинах, а суми рахує ця сторінка.
window.RCP=(()=>{
document.head.insertAdjacentHTML("beforeend",`<style id="rcCss">
.rcp{background:#F3F4F6}.rcp .cmp-in{max-width:760px}
.rc-c{background:#fff;border-radius:22px;padding:18px;margin-bottom:12px}
.rc-c h2{font-size:18px;font-weight:800;margin:0 0 4px}.rc-c .h{color:#666a72;font-size:14px;line-height:1.4;margin:0 0 12px}
.rc-b{display:flex;align-items:center;justify-content:center;gap:9px;width:100%;min-height:54px;border:0;border-radius:27px;background:#111;color:#fff;font:700 16px Inter,sans-serif;padding:0 20px;cursor:pointer;box-sizing:border-box}
.rc-b:active{transform:scale(.98)}.rc-b.l{background:#EEF0F2;color:#111;min-height:46px;font-size:15px}
.rc-up{text-align:center;padding:30px 18px 22px}.rc-up>svg{width:64px;height:64px;color:#111}.rc-up h2{font-size:21px;margin:12px 0 6px}
.rc-n{color:#666a72;font-size:13px;line-height:1.4;margin:12px 0 0}
.rc-er{background:#FFF0EE;color:#8f1a12;border-radius:16px;padding:13px 15px;font-size:15px;line-height:1.4;margin-bottom:12px}.rc-er button{display:block;margin-top:9px;height:42px;border:0;border-radius:21px;background:#8f1a12;color:#fff;font:600 14px Inter,sans-serif;padding:0 18px}
.rc-th{display:flex;gap:8px;overflow-x:auto;margin-bottom:14px;scrollbar-width:none}.rc-th img{height:120px;border-radius:12px;flex:none;border:1px solid #e6e7ea}
.rc-pr{height:8px;border-radius:4px;background:#EEF0F2;overflow:hidden;margin-top:12px}.rc-pr i{display:block;height:100%;border-radius:4px;background:#111;transition:width .4s}
.rc-pr.w i{width:35%;animation:rcw 1.2s ease-in-out infinite alternate}@keyframes rcw{to{transform:translateX(186%)}}
.rc-v{color:#fff;background:#3b3f46}.rc-v.good{background:#0f7a38}.rc-v.bad{background:#b3261e}
.rc-v small{display:block;font-size:14px;opacity:.92}.rc-v b{display:block;font-size:clamp(32px,10vw,46px);font-weight:800;letter-spacing:-.02em;line-height:1.1;margin:3px 0 8px}.rc-v p{margin:0;font-size:16px;line-height:1.4}
.rc-v div{display:flex;gap:8px;margin-top:14px}.rc-v div span{flex:1;background:rgba(255,255,255,.16);border-radius:14px;padding:10px 12px;font-size:13px;line-height:1.3}.rc-v div span i{display:block;font-style:normal;font-size:18px;font-weight:800}
.rc-sg{display:flex;background:#EEF0F2;border-radius:14px;padding:3px;margin-bottom:12px}.rc-sg button{flex:1;min-height:40px;border:0;border-radius:11px;background:none;font:600 14px Inter,sans-serif;color:#50545b;padding:4px 8px}.rc-sg button.on{background:#fff;color:#111;box-shadow:0 1px 3px rgba(0,0,0,.12)}
.rc-s{display:grid;grid-template-columns:34px 1fr auto;gap:2px 11px;align-items:center;padding:11px 0}
.rcp .slogo{position:static;border:0;width:34px;height:34px;flex:none}.rc-s .slogo{grid-row:1/3}
.rc-s b{font-size:16px}.rc-s .p{text-align:right;font-weight:800;font-size:17px;white-space:nowrap}.rc-s small{color:#666a72;font-size:13px;line-height:1.3}.rc-s small.d{text-align:right;font-weight:700;white-space:nowrap}
.rcp .lo{color:#0f7a38!important}.rcp .hi{color:#b3261e!important}
.rc-s.me{background:#F3F4F6;border-radius:14px;padding:11px;margin:0 -11px 4px;border:0}.rc-sd{border-top:1px solid #EEF0F2}.rc-s.me+.rc-sd,.rc-f>.rc-sd:first-of-type{border-top:0}
.rc-sd>summary{cursor:pointer;list-style:none}.rc-sd>summary::-webkit-details-marker{display:none}
.rc-sd>summary b::after,.rc-i .t::after{content:"";display:inline-block;flex:none;width:7px;height:7px;border:solid #8a8d93;border-width:0 2px 2px 0;transform:rotate(45deg);transition:transform .2s}.rc-sd>summary b::after{margin:0 0 3px 9px}.rc-sd[open]>summary b::after{transform:rotate(-135deg);margin-bottom:-1px}
.rc-sl{background:#F6F7F8;border-radius:16px;padding:2px 12px 12px;margin:0 -8px 12px}.rc-sl .rc-r:first-child{border-top:0}.rc-r.g{grid-template-columns:52px 1fr auto;align-items:start}.rc-r.g .rc-ph{grid-row:auto;width:52px;height:52px}.rc-r.g b{display:block;font-size:14px;line-height:1.3;overflow-wrap:anywhere}.rc-r.g em{display:inline-block;margin:4px 5px 0 0}
.rc-no{border-top:1px solid #e3e5e8;padding-top:10px;font-size:13.5px}.rc-no p{display:flex;justify-content:space-between;gap:12px;margin:6px 0 0;color:#50545b}.rc-no span:last-child{white-space:nowrap}
.rc-f{margin-top:6px}.rc-f>summary{color:#50545b;font-size:14px;font-weight:600;padding:10px 0 4px;cursor:pointer}
.rc-g{display:grid;grid-template-columns:1fr 1fr;gap:9px;grid-auto-flow:dense}
.rc-i{background:#fff;border-radius:20px;overflow:hidden;min-width:0}.rc-i[open]{grid-column:1/-1}
.rc-i:not([open])>summary{display:flex;flex-direction:column;align-items:stretch;height:100%;box-sizing:border-box;gap:6px;padding:12px}
.rc-i:not([open]) .rc-ph{width:100%;height:104px}.rc-i:not([open]) .q{order:1;font-size:19px}.rc-i:not([open]) .n{order:2;flex:1;font-size:14px}.rc-i:not([open]) .t{order:3;font-size:13px;line-height:1.3}
@media (min-width:600px){.rc-g{grid-template-columns:repeat(3,1fr)}}
.rc-i>summary{display:grid;grid-template-columns:58px 1fr auto;gap:3px 12px;align-items:center;padding:13px 15px;cursor:pointer;list-style:none}.rc-i>summary::-webkit-details-marker{display:none}
.rc-ph{grid-row:1/3;width:58px;height:58px;border-radius:13px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:26px}.rc-ph img{width:100%;height:100%;object-fit:contain}.rc-ph .ni{opacity:.35}
.rc-i .n{font-size:15px;font-weight:600;line-height:1.3;overflow-wrap:anywhere}.rc-i .n small{display:block;color:#666a72;font-weight:500;font-size:13px;margin-top:2px}.rc-i .q{font-size:17px;font-weight:800;white-space:nowrap;align-self:start}
.rc-i .t{grid-column:2/4;font-size:13.5px;font-weight:700;color:#50545b;display:flex;justify-content:space-between;gap:8px}.rc-i .t::after{margin:3px 3px 0 0}.rc-i[open] .t::after{transform:rotate(-135deg);margin-top:6px}
.rc-l{padding:0 15px 13px}.rc-r{display:grid;grid-template-columns:30px 1fr auto;gap:11px;align-items:center;width:100%;border:0;border-top:1px solid #EEF0F2;background:none;text-align:left;padding:10px 0;font:inherit;color:#111;cursor:pointer}.rc-r .slogo{width:30px;height:30px}
.rc-r b{font-size:14.5px}.rc-r em{font-style:normal;font-size:11.5px;font-weight:700;border-radius:7px;padding:2px 6px;margin-left:6px;background:#E3F4E9;color:#0f6b32;white-space:nowrap}.rc-r em.k{background:#FFF1D9;color:#7a4b00}
.rc-r small{display:block;color:#666a72;font-size:13px;line-height:1.3;margin-top:2px;overflow-wrap:anywhere}.rc-r span.p{text-align:right;font-weight:800;font-size:15px;white-space:nowrap}.rc-r span.p small{font-weight:700}
.rc-x{border:0;background:none;color:#666a72;font:600 13.5px Inter,sans-serif;padding:12px 0 2px;min-height:40px;text-decoration:underline;text-underline-offset:3px}
.rc-i.off>summary{opacity:.45}.rc-h2{font-size:20px;font-weight:800;margin:22px 0 10px}
.rc-o{display:flex;align-items:center;gap:12px;width:100%;border:0;border-top:1px solid #EEF0F2;background:none;text-align:left;font:inherit;color:#111;padding:12px 0;cursor:pointer}.rc-o:first-of-type{border-top:0}.rc-o span{flex:1;font-size:15px;font-weight:600}.rc-o small{display:block;color:#666a72;font-size:13px;font-weight:500;margin-top:2px}.rc-o b{font-size:16px;white-space:nowrap}
.rc-a{display:flex;gap:9px;margin-top:14px}
@media (prefers-reduced-motion:reduce){.rc-pr.w i{animation:none;width:100%;opacity:.4}}
</style>`);
const MAXT=8,BATCH=4;
let H=LS.get("receipts",[]),R=null,MODE="all",ERR="",KEY=false,BUSY="",RUN=0,TH=[];
if(!Array.isArray(H))H=[];
const box=()=>$("rcpIn"),rub=v=>money(Math.round(v*100)/100)+"\u00a0₴",shop=k=>SBY[k]||{l:k,c:"#888"};
const word=(n,a,b,c)=>{const x=n%100,y=n%10;return x>10&&x<20?c:y===1?a:y>1&&y<5?b:c};
const goods=n=>`${n} ${word(n,"товар","товари","товарів")}`;
const logo=k=>`<div class="slogo" style="--c:${shop(k).c}">${logoHtml(shop(k))}</div>`;
const amt=i=>{const f=x=>(+x.toFixed(3)).toString().replace(".",","),one=v=>i.unit==="шт"?f(v)+" шт":v>=1000?f(v/1000)+(i.unit==="г"?" кг":" л"):f(v)+" "+i.unit,n=i.amount/i.pack;
 return !i.loose&&i.unit!=="шт"&&n>1.01?`${f(n)} × ${one(i.pack)}`:one(i.amount)};
const when=r=>{const d=r.date?new Date(r.date+"T12:00"):new Date(r.at);return d.toLocaleDateString("uk-UA",{day:"numeric",month:"long"})};
const myName=()=>R.store?shop(R.store).l:R.store_name||"Твій магазин";

// ── фото: довгий знімок ріжемо на частини з нахлестом, щоб дрібний текст лишався читабельним ──
const load=f=>new Promise((ok,no)=>{const u=URL.createObjectURL(f),i=new Image();i.onload=()=>{ok(i);setTimeout(()=>URL.revokeObjectURL(u),5000)};i.onerror=()=>{URL.revokeObjectURL(u);no(new Error("Не вдалося відкрити фото. Спробуй знімок екрана або JPEG"))};i.src=u});
async function tiles(files){const P=[];
 for(const f of files){const i=await load(f),w=i.naturalWidth,h=i.naturalHeight,part=Math.min(h,Math.round(w*2.3));
  for(let y=0;;y+=Math.round(part*.9)){const t=Math.min(y,h-part);P.push([i,w,t,part]);if(t+part>=h)break}}
 if(P.length>MAXT)throw new Error(`Чек задовгий: вийшло ${P.length} частин, а можна до ${MAXT}. Додай його двома заходами`);
 for(const [W,q] of [[1100,.82],[900,.75],[720,.65]]){
  const out=P.map(([i,w,y,h])=>{const k=Math.min(1,W/Math.min(w,h),2300/Math.max(w,h)),c=document.createElement("canvas");c.width=Math.round(w*k);c.height=Math.round(h*k);
   const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(i,0,y,w,h,0,0,c.width,c.height);return c.toDataURL("image/jpeg",q)});
  if(out.reduce((s,x)=>s+x.length,0)<4.1e6)return out}
 throw new Error("Фото завеликі. Додай менше знімків за раз")}
async function post(u,b){const h={"Content-Type":"application/json"};if(AIKEY)h["X-AI-Key"]=AIKEY;let r;
 try{r=await fetch(u,{method:"POST",headers:h,body:JSON.stringify(b)})}catch(e){throw new Error("Немає зв'язку. Перевір інтернет і спробуй ще раз")}
 const d=await r.json().catch(()=>({}));if(!r.ok||d.error){const e=new Error(d.error||"Сервер не відповів, спробуй ще раз");e.key=!!d.need_key;throw e}return d}
function fail(e){ERR=e.message||"Щось пішло не так";KEY=!!e.key;BUSY=""}

async function add(files){files=[...files||[]].filter(f=>/^image\//.test(f.type)||/\.(jpe?g|png|webp|hei[cf])$/i.test(f.name));if(!files.length||BUSY)return;
 const my=++RUN;ERR="";KEY=false;R=null;TH=[];BUSY="read";draw();
 try{const T=await tiles(files);if(my!==RUN)return;TH=T;draw();
  const d=await post("/api/receipt/read",{images:T.map(x=>x.slice(x.indexOf(",")+1))});if(my!==RUN)return;
  R={id:Date.now().toString(36),at:Date.now(),store:d.store,store_name:d.store_name,date:d.date,total:d.total,kind:d.kind,items:d.items};TH=[];MODE="all";box().parentNode.parentNode.scrollTop=0;
 }catch(e){if(my===RUN){fail(e);draw()}return}
 await find()}
// товари йдуть на сервер по кілька, трьома потоками; готове з'являється одразу
async function find(){const my=RUN,r=R,all=r.items.filter(i=>!i.f),id=i=>[i.name,i.pack,i.unit,i.loose].join("|"),twin=new Map(),left=all.filter(i=>!twin.has(id(i))&&twin.set(id(i),i)),Q=[];if(!all.length)return;ERR="";KEY=false;BUSY="find";draw();
 for(let i=0;i<left.length;i+=BATCH)Q.push(left.slice(i,i+BATCH));
 const lane=async()=>{while(Q.length&&my===RUN&&!ERR){const b=Q.shift();
  try{const d=await post("/api/receipt/find",{kind:r.kind,items:b.map(({f,off,...x})=>x)});if(my!==RUN)return;b.forEach((x,i)=>{const f=d.items[i]||[];all.filter(y=>id(y)===id(x)).forEach(y=>{y.f=f.map(z=>({...z,cost:Math.round(z.cost*y.amount/x.amount*100)/100}))})})}
  catch(e){if(my===RUN&&!ERR)fail(e);return}
  if(my===RUN&&!ERR)draw()}};
 await Promise.all([lane(),lane(),lane()]);if(my!==RUN)return;BUSY="";save();draw();
 if(!ERR){const c=calc();track("receipt",{store:myName(),n:r.items.length,sum:Math.round(c.paid),best:c.best?shop(c.best.k).l:"",diff:c.best?Math.round(c.paid-c.best.est):0})}}
function save(){if(!R)return;H=[R,...H.filter(x=>x.id!==R.id)].slice(0,8);LS.set("receipts",H)}

// ── підрахунок: у кожному магазині знайдене за його цінами, решта за ціною з чека ──
const pick=(i,k)=>(i.f||[]).find(x=>x.s===k&&(MODE==="all"||x.same));
const others=i=>(i.f||[]).filter(x=>x.s!==R.store&&(MODE==="all"||x.same));
function calc(){const L=R.items.filter(i=>!i.off),paid=L.reduce((s,i)=>s+i.sum,0),K=[...new Set(L.flatMap(i=>others(i).map(x=>x.s)))];
 const shops=K.map(k=>{let n=0,cost=0,was=0,like=0;for(const i of L){const x=pick(i,k);if(x){n++;cost+=x.cost;was+=i.sum;if(!x.same)like++}}return {k,n,like,cost,was,est:paid-was+cost}});
 const enough=x=>x.n>=Math.max(1,L.length/2),good=shops.filter(enough).sort((a,b)=>a.est-b.est),few=shops.filter(x=>!enough(x)).sort((a,b)=>b.n-a.n);
 const mix=L.reduce((s,i)=>s+Math.min(i.sum,...others(i).map(x=>x.cost)),0);
 return {paid,n:L.length,good,few,best:good[0],mix}}
const diff=d=>Math.abs(d)<.01?["","так само"]:d<0?["lo","−"+rub(-d)]:["hi","+"+rub(d)];

function verdict(c){const b=c.best;
 if(!b)return `<section class="rc-c rc-v"><small>Поки без висновку</small><b>${rub(c.paid)}</b><p>${MODE==="same"?"Точно таких самих товарів в інших магазинах замало. Увімкни «Такі самі й схожі», щоб порівняти весь чек.":"У жодному з інших магазинів не знайшлося хоча б половини товарів із чека, тож чесно порівняти суму не вийде. Нижче видно ціни на те, що знайшлося."}</p></section>`;
 const d=c.paid-b.est,s=esc(shop(b.k).l),even=Math.abs(d)<Math.max(1,c.paid*.01);
 return `<section class="rc-c rc-v ${even?"":d>0?"bad":"good"}"><small>${even?"Ціна майже однакова":d>0?"Переплата":"Економія"}</small><b>${even?rub(c.paid):"≈ "+rub(Math.abs(d))}</b>
  <p>${even?`У магазині ${s} цей чек коштував би приблизно стільки ж.`:d>0?`У магазині ${s} ${b.like?"схожий":"такий самий"} кошик коштував би приблизно ${rub(b.est)}.`:`Дешевше за всі інші магазини. Найближчий ${s}: приблизно ${rub(b.est)}.`}</p>
  <div><span>Заплачено<i>${rub(c.paid)}</i></span><span>Якби кожен товар брати, де дешевше<i>${rub(c.mix)}</i></span></div></section>`}
const tag=x=>(x.same?"<em>такий самий</em>":'<em class="k">схожий</em>')+(isOnl(x)?'<em class="k">онлайн</em>':"");
const full=x=>esc(x.name)+(x.volume&&x.volume!=="1 шт"&&!x.name.replace(/\s/g,"").toLowerCase().includes(x.volume.replace(/\s/g,"").toLowerCase())?", "+esc(x.volume):"");
// магазин розкривається: що саме підібрано замість кожного товару з чека і за якою ціною пораховано
function shopRow(x,c,open){const [cl,t]=diff(x.est-c.paid),I=R.items.map((i,n)=>[i,n,pick(i,x.k)]).filter(([i])=>!i.off),no=I.filter(a=>!a[2]);
 return `<details class="rc-sd" data-k="${x.k}"${open?" open":""}><summary class="rc-s">${logo(x.k)}<b>${esc(shop(x.k).l)}</b><span class="p">≈ ${rub(x.est)}</span><small>Знайшлося ${x.n} з ${c.n}${x.like?`, з них ${x.like} ${word(x.like,"схожий","схожі","схожих")}`:""}</small><small class="d ${cl}">${t}</small></summary>
  <div class="rc-sl">${I.filter(a=>a[2]).map(([i,n,p])=>{const [q,d]=diff(p.cost-i.sum);return `<button class="rc-r g" onclick="RCP.open(${n},'${x.k}')"><span class="rc-ph">${imgT(p.image)}</span><span><b>${full(p)}</b>${tag(p)}<small>Замість: ${esc(i.name)}, ${amt(i)}</small></span><span class="p">${rub(p.cost)}<small>у чеку ${rub(i.sum)}</small><small class="${q}">${d}</small></span></button>`}).join("")}
  ${no.length?`<div class="rc-no"><b>Не знайшлося, взято ціну з чека</b>${no.map(([i])=>`<p><span>${esc(i.name)}</span><span>${rub(i.sum)}</span></p>`).join("")}</div>`:""}
  <p class="rc-n">Ціни перераховано на таку саму кількість, як у чеку.</p></div></details>`}
function shops(c,so,few){return `<section class="rc-c"><h2>Скільки коштував би цей чек</h2><p class="h">Натисни на магазин, щоб побачити, які товари пораховано.</p>
  <div class="rc-sg" role="group" aria-label="Які товари порівнювати"><button class="${MODE==="all"?"on":""}" aria-pressed="${MODE==="all"}" onclick="RCP.mode('all')">Такі самі й схожі</button><button class="${MODE==="same"?"on":""}" aria-pressed="${MODE==="same"}" onclick="RCP.mode('same')">Лише такі самі</button></div>
  <div class="rc-s me">${R.store?logo(R.store):'<div class="slogo" style="--c:#111">🧾</div>'}<b>${esc(myName())}</b><span class="p">${rub(c.paid)}</span><small>Твій чек, ${goods(c.n)}</small><small class="d"></small></div>
  ${c.good.map(x=>shopRow(x,c,so.has(x.k))).join("")||'<p class="h" style="margin:10px 0 0">Магазинів, де є хоча б половина товарів, не знайшлося.</p>'}
  ${c.few.length?`<details class="rc-f"${few?" open":""}><summary>Де знайшлося менше половини (${c.few.length})</summary>${c.few.map(x=>shopRow(x,c,so.has(x.k))).join("")}</details>`:""}</section>`}
function item(i,n,open){const L=others(i),own=pick(i,R.store)||(i.f||[]).find(x=>x.s===R.store),ph=[own,...L.filter(x=>x.same),...L].find(x=>x&&x.image&&!badImg(x.image)),b=L[0];
 let t="Шукаю в магазинах…",cl="";
 if(i.off)t="Не враховано в сумі";
 else if(i.f){if(!b)t=MODE==="same"&&i.f.some(x=>x.s!==R.store)?"Такого самого немає, є схожі":i.own?"Власна марка, заміни не знайшлося":"В інших магазинах не знайшлося";
  else{const d=i.sum-b.cost;t=d>=.01?`${esc(shop(b.s).l)}: дешевше на ${rub(d)}`:d>-.01?`${esc(shop(b.s).l)}: стільки ж`:"Дешевше ніде немає";cl=d>=.01?"hi":"lo"}}
 else if(ERR)t="Ще не перевірено";
 const row=x=>{const [c,s]=diff(x.cost-i.sum);return `<button class="rc-r" onclick="RCP.open(${n},'${x.s}')">${logo(x.s)}<span><b>${esc(shop(x.s).l)}</b>${x.s===R.store?'<em style="background:#EEF0F2;color:#50545b">ціна зараз</em>':tag(x)}<small>${full(x)}</small></span><span class="p">${rub(x.cost)}<small class="${c}">${s}</small></span></button>`};
 return `<details class="rc-i${i.off?" off":""}" data-n="${n}"${open?" open":""}><summary><div class="rc-ph">${ph?imgT(ph.image):'<span class="ni">🧾</span>'}</div><div class="n">${esc(i.name)}<small>${amt(i)}</small></div><div class="q">${rub(i.sum)}</div><div class="t"><span class="${cl}">${t}</span></div></summary>
  <div class="rc-l">${own?row(own):""}${L.map(row).join("")}${i.f&&(own||L.length)?`<p class="rc-n">Ціни за таку саму кількість: ${amt(i)}.</p>`:""}<button class="rc-x" onclick="RCP.off(${n})">${i.off?"Повернути в підрахунок":"Не враховувати цей товар"}</button></div></details>`}
const file=(t,l)=>`<label class="rc-b${l?" l":""}">${t}<input type="file" accept="image/*" multiple hidden onchange="RCP.add(this.files);this.value=''"></label>`;
const errBox=()=>ERR?`<div class="rc-er" role="alert">${esc(ERR)}${KEY?'<button onclick="RCP.key()">Підключити свій ключ</button>':R&&R.items.some(i=>!i.f)?'<button onclick="RCP.more()">Продовжити пошук</button>':""}</div>`:"";
function draw(){const el=box();if(!el)return;
 if(BUSY==="read"){el.innerHTML=`<section class="rc-c" aria-live="polite">${TH.length?`<div class="rc-th">${TH.map(x=>`<img src="${x}" alt="">`).join("")}</div>`:""}<h2>Читаю чек…</h2><p class="h" style="margin:0">ШІ розпізнає товари, вагу й ціни.</p><div class="rc-pr w"><i></i></div></section>`;return}
 if(!R){el.innerHTML=errBox()+`<section class="rc-c rc-up"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3.2 7 4.6l2-1.4 2 1.4 2-1.4 2 1.4 2-1.4 2 1.4v16.2l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4z"/><path d="M8.5 9.2h7M8.5 12.6h7M8.5 16h4"/></svg>
   <h2>Додай чек</h2><p class="h">Знімок екрана із застосунку магазину або фото паперового чека. Якщо чек довгий, зроби кілька знімків і вибери їх разом.</p>${file("Вибрати фото чека")}<p class="rc-n">Фото читає ШІ Google Gemini. Ми його не зберігаємо, а розібрані чеки лежать на цьому пристрої.</p></section>`
   +(H.length?`<section class="rc-c"><h2>Попередні чеки</h2>${H.map((r,n)=>`<button class="rc-o" onclick="RCP.old(${n})">${r.store?logo(r.store):""}<span>${esc(r.store?shop(r.store).l:r.store_name||"Чек")}<small>${when(r)}, ${goods(r.items.length)}</small></span><b>${rub(r.items.filter(i=>!i.off).reduce((s,i)=>s+i.sum,0))}</b></button>`).join("")}</section>`:"");return}
 const so=new Set([...el.querySelectorAll(".rc-sd[open]")].map(e=>e.dataset.k)),open=new Set([...el.querySelectorAll(".rc-i[open]")].map(e=>+e.dataset.n)),few=!!el.querySelector(".rc-f[open]"),done=R.items.filter(i=>i.f).length,c=calc(),all=R.items.reduce((s,i)=>s+i.sum,0);
 el.innerHTML=errBox()+(BUSY==="find"?`<section class="rc-c" aria-live="polite"><h2>Шукаю в інших магазинах</h2><p class="h" style="margin:0">Перевірено ${done} з ${goods(R.items.length).replace("товари","товарів")}. Це може тривати до хвилини.</p><div class="rc-pr"><i style="width:${Math.max(4,done/R.items.length*100)}%"></i></div></section>`
   :done===R.items.length?verdict(c)+shops(c,so,few):"")
  +(R.total>all*.6&&Math.abs(R.total-all)>Math.max(2,R.total*.01)?`<p class="rc-n" style="margin:0 4px 12px">У чеку підсумок ${rub(R.total)}, а розпізнані товари разом коштують ${rub(all)}. Можливо, не все потрапило на фото або була загальна знижка.</p>`:"")
  +`<h2 class="rc-h2">Товари з чека</h2><div class="rc-g">${R.items.map((i,n)=>item(i,n,open.has(n))).join("")}</div>`
  +(BUSY?"":`<p class="rc-n" style="margin:14px 4px">Ціни взято із сайтів магазинів. У твоєму магазині біля дому вони можуть трохи відрізнятися.</p><div class="rc-a">${file("Інший чек",1)}<button class="rc-b l" onclick="RCP.home()">Усі чеки</button></div>`);}
return {show(){draw()},add,
 mode(m){MODE=m;haptic();draw()},off(n){const i=R.items[n];i.off=!i.off;if(!BUSY)save();draw()},
 open(n,s){const x=(R.items[n].f||[]).find(x=>x.s===s);if(!x)return;if(!BYK.has(x.key))BYK.set(x.key,x);openProduct(x.key)},
 old(n){RUN++;R=H[n];MODE="all";ERR="";BUSY="";draw();$("rcp").scrollTop=0},home(){RUN++;R=null;ERR="";BUSY="";draw();$("rcp").scrollTop=0},
 more(){if(!BUSY)find()},key(){rcpLeave();AIKEYUI=true;openAi()}}})();
