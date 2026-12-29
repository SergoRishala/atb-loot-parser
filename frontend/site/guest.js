// Повідомлення від адміна, блокування і спільний кошик двох пристроїв (сервер: guest.py, база: supabase_guest.sql)
(()=>{
 if(!/^https?:/.test(location.protocol)||/[?&](preview=1|notrack=1|heat=1|edit=)/.test(location.search))return;
 const css=document.createElement("style");css.textContent=`
.gm{position:fixed;inset:0;z-index:9500;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto}
.gm.blk{z-index:9400;background:#fff}
.gm-c{background:#fff;color:#111;border-radius:24px;padding:24px;width:min(420px,100%);margin:auto;font:500 16px/1.45 Inter,-apple-system,system-ui,sans-serif}
.gm-c:focus{outline:none}.gm-f{font-size:13px;color:#6b7078;font-weight:600;margin:0 0 8px}.gm-c h2{font-size:21px;line-height:1.25;margin:0 0 10px;letter-spacing:-.3px}
.gm-t{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 18px;max-height:46vh;overflow:auto}
.gm-c textarea{width:100%;box-sizing:border-box;min-height:92px;border:1.5px solid #d5d8dd;border-radius:14px;padding:12px;font:inherit;font-size:16px;margin:0 0 12px;resize:vertical}.gm-c textarea:focus{outline:none;border-color:#111}
.gm-b{display:flex;gap:10px;flex-wrap:wrap}.gm-b button{flex:1 1 130px;min-height:50px;border-radius:25px;background:#111;color:#fff;font-weight:700;font-size:16px;border:0;cursor:pointer;padding:0 14px}
.gm-b button.lt{background:#EFF1F3;color:#111}.gm-b button:disabled{opacity:.5}.gm-l{display:block;margin:12px auto 0;background:none;border:0;color:#6b7078;font:600 15px Inter,sans-serif;cursor:pointer;min-height:40px;padding:0 14px}
.gm-e{color:#c1121f;font-size:14px;margin:0 0 10px}.gm-e:empty{display:none}.gm.blk .gm-c{text-align:center}.gm-a{color:#111;font-weight:700;display:inline-block;padding:10px;text-underline-offset:3px}
.gshare{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:14px;color:#6b7078;padding:12px 4px}.gshare button{color:#111;font-weight:700;min-height:40px;text-decoration:underline;text-underline-offset:3px}`;
 document.head.appendChild(css);
 const post=async b=>{const r=await fetch("/api/guest",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({vid:TRK.vid,...b})}),d=await r.json();if(!r.ok||d.error)throw new Error(d.error||"Не вийшло");return d};
 const later=(()=>{try{return new Set(JSON.parse(sessionStorage.getItem("gLater")||"[]"))}catch(e){return new Set()}})();
 let Q=[],open=null,last=0,blocked=false,shown=0;

 // ── повідомлення й запитання: показуємо по одному, після заставки ──
 function dlg(html){const w=document.createElement("div");w.className="gm";w.innerHTML=`<div class="gm-c" role="dialog" aria-modal="true" aria-labelledby="gmH" tabindex="-1">${html}</div>`;document.body.appendChild(w);
  const was=document.activeElement,box=w.firstChild;box.focus({preventScroll:true});
  w.addEventListener("keydown",e=>{if(e.key!=="Tab")return;const F=[...w.querySelectorAll("button:not(:disabled),textarea")],a=document.activeElement;if(!F.length)return;
   if(e.shiftKey&&(a===F[0]||a===box)){e.preventDefault();F[F.length-1].focus()}else if(!e.shiftKey&&a===F[F.length-1]){e.preventDefault();F[0].focus()}});
  return {w,close(){w.remove();open=null;try{was&&was.focus({preventScroll:true})}catch(e){}setTimeout(next,250)}}}
 function next(){if(open||!Q.length)return;if((document.getElementById("intro")||{hidden:true}).hidden===false){setTimeout(next,400);return}
  const m=Q.shift();shown=m.id;const link=m.kind==="link",yn=link||m.yn,ask=m.kind!=="msg";
  open=dlg(`<p class="gm-f">На радарі</p><h2 id="gmH">${link?"Це теж були ви?":m.re?"Відповідь на ваше повідомлення":ask?"Запитання до вас":"Повідомлення для вас"}</h2>
   <p class="gm-t">${link?"Схоже, ви заходили на сайт ще з одного пристрою або браузера. Якщо це так, можемо зробити кошик і обране спільними: їх буде видно на обох пристроях.\n\nДля цього треба натиснути «Так, це я» на обох. Якщо сумніваєтесь, натисніть «Ні»: тоді нічого не зміниться.":esc(m.text)}</p>
   ${ask&&!yn?'<textarea aria-label="Ваша відповідь" placeholder="Ваша відповідь" maxlength="1000"></textarea>':""}<p class="gm-e" role="alert"></p>
   <div class="gm-b">${yn?`<button class="lt" data-v="no">${link?"Ні, не я":"Ні"}</button><button data-v="yes">${link?"Так, це я":"Так"}</button>`:ask?'<button data-v="">Надіслати</button>':"<button data-ok>Зрозуміло</button>"}</div>${ask?'<button class="gm-l">Пізніше</button>':""}`);
  const o=open,W=o.w,err=t=>W.querySelector(".gm-e").textContent=t;
  const skip=()=>{later.add(m.id);try{sessionStorage.setItem("gLater",JSON.stringify([...later]))}catch(e){}o.close()};
  const seen=()=>{later.add(m.id);post({act:"seen",id:m.id}).catch(()=>{});o.close()};
  W.addEventListener("keydown",e=>{if(e.key==="Escape"){e.stopPropagation();ask?skip():seen()}});
  if(!ask){W.querySelector("[data-ok]").onclick=seen;return}
  post({act:"seen",id:m.id}).catch(()=>{});                                // запитання прочитано, щойно його показали; відповіді чекаємо далі
  W.querySelector(".gm-l").onclick=skip;
  W.querySelectorAll("[data-v]").forEach(b=>b.onclick=async()=>{const v=b.dataset.v||W.querySelector("textarea").value.trim();if(!v){err("Напишіть відповідь");W.querySelector("textarea").focus();return}
   const B=W.querySelectorAll("button");B.forEach(x=>x.disabled=true);err("");
   try{const d=await post({act:"answer",id:m.id,answer:v});later.add(m.id);
    W.firstChild.innerHTML=`<h2 id="gmH">${d.res?"Дякуємо!":"Це запитання вже неактуальне"}</h2><p class="gm-t">${d.res==="wait"?"Тепер відкрийте сайт на другому пристрої та підтвердьте там. Після цього кошик стане спільним.":d.res==="joined"?"Готово, кошик і обране тепер спільні на обох пристроях.":link&&d.res?"Нічого не змінюємо.":d.res?"Відповідь надіслано.":""}</p><div class="gm-b"><button>Закрити</button></div>`;
    const c=W.querySelector("button");c.onclick=()=>o.close();c.focus();if(d.res==="joined")check(true)
   }catch(e){err("Не вдалося надіслати. Перевірте інтернет і спробуйте ще раз.");B.forEach(x=>x.disabled=false)}})}

 // ── блокування: сторінку закрито повідомленням адміна; запитання адміна показуються поверх ──
 function block(b){let w=document.getElementById("gBlk");blocked=!!b;try{b?localStorage.setItem("gblk",JSON.stringify(b)):localStorage.removeItem("gblk")}catch(e){}
  const app=document.getElementById("app");
  if(!b){if(w){w.remove();document.documentElement.style.overflow="";if(app)app.inert=false}return}
  if(!w){w=document.createElement("div");w.id="gBlk";w.className="gm blk";document.body.appendChild(w)}
  w.innerHTML=`<div class="gm-c" role="alert"><h2>Доступ до сайту закрито</h2><p class="gm-t">${esc(b.text||"Адміністратор обмежив доступ із цього пристрою.")}</p>${b.admin?`<a class="gm-a" href="/admin/analytics#v=${TRK.vid}">Зняти блокування в адмінці</a>`:""}</div>`;
  document.documentElement.style.overflow="hidden";if(app)app.inert=true}

 // ── спільний кошик: надсилаємо лише те, що змінилось відтоді, як востаннє звіряли (base) ──
 let G=LS.get("ggid",0),base=LS.get("gbase",{}),fbase=LS.get("gfbase",{}),busy=false,again=false,T=0;
 const qty=()=>Object.fromEntries(Object.entries(CART).map(([k,c])=>[k,c.q]));
 const set0=LS.set;LS.set=(k,v)=>{set0(k,v);if(G&&(k==="cart"||k==="fav")){clearTimeout(T);T=setTimeout(sync,1500)}};
 function off(){G=0;base={};fbase={};set0("ggid",0);set0("gbase",{});set0("gfbase",{})}
 function group(g){if(!g){if(G)off();return}
  if(g.gid!==G||!g.synced){base={};fbase={};if(g.gid!==G){G=g.gid;set0("ggid",G)}}
  sync()}
 async function sync(){if(!G||blocked)return;if(busy){again=true;return}busy=true;clearTimeout(T);
  const g0=G,sent=qty(),fsent={...FAV},b0=base,f0=fbase,set={},fset={};
  for(const k in sent)if(sent[k]!==b0[k])set[k]=CART[k];
  for(const k in fsent)if(!f0[k])fset[k]=1;
  try{const d=await post({act:"sync",set,del:Object.keys(b0).filter(k=>!(k in sent)),fset,fdel:Object.keys(f0).filter(k=>!(k in fsent))});
   if(g0!==G)return;
   if(d.off){off();return}
   if(!d.cart)return;
   const now=qty(),out={},fout={};
   for(const [k,c] of Object.entries(d.cart)){if(k in sent&&!(k in now))continue;                 // прибрали, поки чекали відповідь
    out[k]=CART[k]?{...CART[k],q:now[k]!==sent[k]?now[k]:c.q}:c}
   for(const k in now)if(!(k in out)&&(now[k]!==sent[k]||k in set))out[k]=CART[k];                // щойно додане або те, що сервер не прийняв, не губимо
   for(const k in d.fav)if(!(k in fsent&&!(k in FAV)))fout[k]=1;
   for(const k in FAV)if(!(k in fsent)||k in fset)fout[k]=1;
   base=Object.fromEntries(Object.entries(d.cart).map(([k,c])=>[k,c.q]));fbase=d.fav;
   const K=new Set([...Object.keys(now),...Object.keys(out)].filter(k=>now[k]!==(out[k]||{}).q)),FK=[...Object.keys(FAV),...Object.keys(fout)].filter(k=>!FAV[k]!==!fout[k]);
   CART=out;FAV=fout;set0("cart",CART);set0("fav",FAV);set0("gbase",base);set0("gfbase",fbase);
   if(K.size||FK.length){badges();new Set([...K,...FK]).forEach(refreshCard);if(FK.length&&TAB==="fav")renderList(true);if(document.querySelector("#sheet.show .ctot,#sheet.show .sh-b>.empty"))cartView()}
  }catch(e){}finally{busy=false;if(again){again=false;T=setTimeout(sync,300)}}}
 async function leave(){if(!confirm("Роз'єднати кошики? Товари на цьому пристрої залишаться, але далі кошики будуть окремі."))return;
  try{await post({act:"leave"});off();cartView();toast("Кошики роз'єднано")}catch(e){toast("Не вийшло, спробуй ще раз")}}
 const cv=window.cartView;window.cartView=function(...a){const r=cv.apply(this,a);const b=G&&document.querySelector("#sheetIn .sh-b");
  if(b){const x=document.createElement("div");x.className="gshare";x.innerHTML='<span>Кошик спільний з іншим вашим пристроєм</span><button>Роз\'єднати</button>';x.lastChild.onclick=leave;b.appendChild(x)}return r};

 let late=false;
 async function check(force){if(!force&&Date.now()-last<60000)return;last=Date.now();
  try{const d=await post({act:"get"});if(!d.msgs)return;block(d.block);group(d.group);
   Q=d.msgs.filter(m=>!later.has(m.id)&&m.id!==shown);next();
   if(d.open&&!late){late=true;setTimeout(()=>check(true),25000)}}catch(e){}}   // є розсилка для нових гостей: статистика першого візиту ще могла не записатись
 try{const b=JSON.parse(localStorage.getItem("gblk")||"null");if(b)block(b)}catch(e){}
 // ── сповіщення застосунку: лише коли сайт відкрито як застосунок і людина сама погодилась (сервер: cast.py, приймає sw.js) ──
 const canPush=()=>inApp()&&"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window,pushIs=()=>Notification.permission==="granted"&&!LS.get("pushOff",0);
 const pushPost=async b=>{const r=await fetch("/api/push",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({vid:TRK.vid,...b})}),d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"Не вийшло")};
 async function pushSub(){const reg=await navigator.serviceWorker.register("/sw.js");await navigator.serviceWorker.ready;
  const k=await (await fetch("/api/push")).json();if(!k.key)throw new Error(k.error||"Не вийшло");
  const key=Uint8Array.from(atob(k.key.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-k.key.length%4)%4)),c=>c.charCodeAt(0));
  let s=await reg.pushManager.getSubscription();const old=s&&s.options&&s.options.applicationServerKey;
  if(old&&String(new Uint8Array(old))!==String(key)){await s.unsubscribe();s=null}
  s=s||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});await pushPost({sub:s.toJSON()})}
 window.pushTurn=async on=>{try{
   if(on){if(await Notification.requestPermission()!=="granted"){toast("Сповіщення не дозволено");a2hDraw();return false}LS.set("pushOff",0);await pushSub();toast("Сповіщення ввімкнено")}
   else{LS.set("pushOff",1);await pushPost({off:1});const r=await navigator.serviceWorker.getRegistration(),s=r&&await r.pushManager.getSubscription();if(s)await s.unsubscribe();toast("Сповіщення вимкнено")}
   a2hDraw();return true}catch(e){if(on)LS.set("pushOff",1);toast("Не вийшло, спробуй ще раз");a2hDraw();return false}};
 // рядок у картці застосунку (a2hCard у mobile.html)
 window.pushRow=()=>!canPush()?"":Notification.permission==="denied"?'<div class="gshare"><span>Сповіщення заборонено в налаштуваннях телефону</span></div>'
  :`<div class="gshare"><span>Сповіщення від «На радарі»</span><button onclick="pushTurn(${!pushIs()})">${pushIs()?"Вимкнути":"Увімкнути"}</button></div>`;
 function pushAsk(){if(!canPush()||Notification.permission!=="default"||LS.get("pushAsk",0)||blocked)return;
  if(open||Q.length||(document.getElementById("intro")||{hidden:true}).hidden===false){setTimeout(pushAsk,3000);return}
  LS.set("pushAsk",1);open=dlg(`<p class="gm-f">На радарі</p><h2 id="gmH">Увімкнути сповіщення?</h2><p class="gm-t">Повідомлення від «На радарі» приходитимуть, навіть коли застосунок закрито. Вимкнути можна будь-коли у вкладці Telegram.</p><div class="gm-b"><button class="lt">Не зараз</button><button>Увімкнути</button></div>`);
  const o=open,[no,yes]=o.w.querySelectorAll("button");no.onclick=()=>o.close();yes.onclick=async()=>{yes.disabled=true;await pushTurn(true);o.close()};
  o.w.addEventListener("keydown",e=>{if(e.key==="Escape"){e.stopPropagation();o.close()}})}
 if(canPush()){navigator.serviceWorker.addEventListener("message",()=>check(true));if(pushIs())pushSub().catch(()=>{});setTimeout(pushAsk,4000)}
 check(true);
 addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")check()});
})();
