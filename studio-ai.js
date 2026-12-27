// Редактор реклами (/admin/studio), вкладка «ШІ»: сценарій, 10 стилів у картинках, референси й перегенерування частин.
// Думає Gemini через /api/admin/studio/ai (studio_ai.py), ключ на сервері. Картинки стилів малює сам редактор (studio-draw.js).
// Завантажується перед studio.js, тому на верхньому рівні тут лише функції й дані.

const AI={busy:"",err:"",refs:null,wish:"",prev:0};
const aiP=()=>P.ai=P.ai||{brief:"",kind:"video",len:30,styles:[],on:-1};
const AIC=[["text","Тексти"],["styles","Усі стилі"],["trans","Переходи"],["motion","Рух"],["touch","Дотики"],["sound","Звук"],["goods","Товари"],["refs","Референси"]];
const RI='<path d="M20 11a8 8 0 0 0-14.500-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14.500 4l1.500-2M20 20v-5h-5"/>';

function aiPanel(){const A=aiP(),V=A.kind==="video",dis=AI.busy?"disabled":"";if(!AI.refs)refLoad();
 const ref=(AI.refs||[]).map((r,i)=>`<div class="rf${r.on?" on":""}"><button data-a="refOn" data-i="${i}" aria-pressed="${!!r.on}" aria-label="Референс ${i+1}${r.on?", береться":""}"><img src="${r.img}" alt=""></button><button class="rk" data-a="refKind" data-i="${i}">${r.kind==="shot"?"У кадр":"Стиль"}</button><button class="rx" data-a="refX" data-i="${i}" aria-label="Прибрати референс">${svg(U.x)}</button></div>`).join("");
 return `<h2>ШІ</h2><label class="f"><span>Що рекламуємо</span><textarea id="aiB" rows="3" placeholder="Наприклад: це має бути відео про нові фішки сайту">${esc(A.brief)}</textarea></label>
 ${seg("@ai.kind",[["video","Відео"],["banner","Банер"]])}${V?seg("@ai.len",[[15,"15 с"],[30,"30 с"],[60,"60 с"]]):""}
 <h3>Референси</h3>${ref?`<div class="rfs">${ref}</div>`:""}<div class="row">${btn("refAdd","Додати фото чи відео","w")}</div><p class="mut">${ref?"Обведені ШІ бере в роботу. «Стиль»: переймає вигляд. «У кадр»: показує цей скриншот на екрані телефона.":"Приклади реклами, яка подобається, або скриншоти сайту. Можна й без них."}</p>
 <button class="b k w" data-a="aiGo" ${dis}>${P.scenes.some(s=>s.ai)?"Придумати наново":"Придумати"}</button>
 ${AI.busy?`<p class="aib" role="status"><i></i>${esc(AI.busy)}</p>`:AI.err?`<p class="aie" role="alert">${esc(AI.err)}</p>`:""}
 ${P.scenes.some(s=>s.ai)||A.styles.length?`<h3>Перегенерувати окремо</h3><label class="f"><span>Побажання, якщо є</span><input type="text" id="aiW" placeholder="коротше, веселіше, без телефона" value="${esc(AI.wish)}"></label><div class="row rg">${AIC.map(([k,n])=>`<button class="b" data-a="aiPart" data-k="${k}" ${dis}>${svg(RI)}${n}</button>`).join("")}</div>`:""}
 <h3>Стилі${A.styles.length?"":" без ШІ"}</h3>${A.styles.length?`<div class="stl">${A.styles.map((s,i)=>`<div class="${i===A.on?"on":""}"><button data-a="aiStyle" data-i="${i}" aria-pressed="${i===A.on}"><canvas data-ps="${i}"></canvas>${esc(s.name)}</button><button class="ib" data-a="aiSt1" data-i="${i}" ${dis} aria-label="Інший стиль замість «${esc(s.name)}»" title="Інший стиль сюди">${svg(RI)}</button></div>`).join("")}</div><p class="mut">Натисни на картинку, і вся реклама стане такою. Тексти й товари лишаться.</p>`:`<div class="row">${btn("aiLocal","Показати 10 готових стилів","w")}</div>`}
 ${P.scenes.some(s=>s.ai)||A.styles.length?`<h3>Сценарій</h3>${P.scenes.map((s,i)=>`<div class="ss${i===cur?" on":""}"><div class="sh"><button data-a="aiSc" data-i="${i}">Сцена ${i+1}, ${s.dur} с</button><button class="ib" data-a="aiOne" data-i="${i}" ${dis} aria-label="Інша сцена ${i+1}" title="Придумати цю сцену наново">${svg(RI)}</button></div><textarea data-as="${i}" data-k="title" rows="${Math.min(3,(s.title||"").split("\n").length)}" aria-label="Заголовок сцени ${i+1}">${esc(s.title)}</textarea><input data-as="${i}" data-k="sub" value="${esc(s.sub)}" aria-label="Підзаголовок сцени ${i+1}">${s.say?`<textarea class="sy" data-as="${i}" data-k="say" rows="2" aria-label="Текст для голосу, сцена ${i+1}">${esc(s.say)}</textarea>`:""}</div>`).join("")}${P.scenes.some(s=>s.say)?`<p class="mut">Сірим: текст для озвучки. Записати голос можна у вкладці «Звук».</p>`:""}`:""}`}

// ── картинки стилів: три кадри твоєї ж реклами в кожному стилі ──
function aiPrev(){const A=aiP(),F=FMT[P.fmt],my=++AI.prev,h=300,w=Math.round(h*F.w/F.h),g=6,n=P.scenes.length,I=n>2?[n>3?1:0,Math.floor(n/2),n-1]:n===2?[0,1,0]:[0];
 const L=[...$("panel").querySelectorAll("[data-ps]")];let k=0;
 const step=()=>{if(my!==AI.prev||tab!=="ai"||!L[k])return;const c=L[k],st=A.styles[+c.dataset.ps];k++;if(!st||!c.isConnected)return step();
  const one=I.length===1,sw=Math.round((h-g)/2*F.w/F.h);c.width=one?w:w+g+sw;c.height=h;const x=c.getContext("2d");
  I.forEach((i,j)=>{if(!P.scenes[i])return;const s=look(cp(P.scenes[i]),st),W=j?sw:w,H=j?(h-g)/2:h,t=mk(W,Math.round(H));if(!s.products.length)s.products=best(need(s));paint(t,{...P,scenes:[s]},0,null,4);x.drawImage(t,j?w+g:0,j===2?H+g:0)});
  setTimeout(step,playing?200:0)};
 step()}

// стиль на сцену: кольори, шрифт, тло, рух. Тексти, товари, розставлене руками й тривалість не чіпаємо
function look(s,st){s.c=cp(st.c);s.bg={...s.bg,k:s.bg.k==="img"&&s.bg.src&&!s.ai?"img":st.bgk,ang:st.ang,pat:st.pat};s.fx=st.fx;s.font=st.font;s.wt=st.font==="Caveat"||st.font==="Google Sans"?Math.min(700,st.wt):st.wt;
 const wide={Unbounded:80,Montserrat:92,Caveat:125}[st.font]||100;s.ts=wide;s.ss=st.font==="Unbounded"?78:st.font==="Caveat"?118:100;Object.assign(s.an,{title:st.title,out:st.out,cards:st.cards,phone:st.phone});
 s.cards.r=st.r;s.cards.sh=st.sh||s.view!=="phone";s.dock.st=st.dock;if(s.ai)s.phone.cut=s.phone.shot&&st.cut==="top"?"bottom":st.cut;return s}
// переходи стилю: основний скрізь, а кожен третій лишаємо зі сценарію, щоб монтаж не був одноманітним
function wear(i){const A=aiP(),st=A.styles[i];if(!st)return;A.on=i;P.scenes.forEach((s,j)=>{look(s,st);if(j%3!==2)s.tr=st.tr});P.scenes.forEach((s,j)=>aimAll(j));fonts(st.font)}

// ── дотики, прив'язані до картки чи кнопки: шукаємо, де вона зараз намальована ──
function aimAll(i){const s=P.scenes[i],L=s.tc.list.filter(g=>g.to);if(!L.length)return;const F=FMT[P.fmt],c=mk(108,Math.round(108*F.h/F.w)),H=paint(c,P,i,null,6),hit=id=>H.find(h=>h.id===id);
 for(const g of L){let p=null;const m=/^(card|dock)(\d)$/.exec(g.to);
  if(m&&m[1]==="card"){const V=H.filter(q=>q.id.startsWith("card:")&&q.y+q.h*.5<F.h*.97&&q.y+q.h*.5>0),h=hit("card:"+(m[2]-1))||V[0];const z=V.includes(h)?h:V[0];if(z)p=s.cards.plus&&s.view==="phone"?[z.x+z.w*.87,z.y+z.h*.9]:[z.x+z.w/2,z.y+z.h/2]}
  else if(m){const h=hit("dock"),n=s.dock.items.length;if(h&&n){const k=Math.min(n,+m[2])-1;p=[h.x+h.w*(40+1479*(k+.5)/n)/1559,h.y+h.h/2]}}
  const ph=hit("phone"),R=ph||{x:F.w*.15,y:F.h*.3,w:F.w*.7,h:F.h*.6},cx=R.x+R.w/2,y0=Math.max(R.y,F.h*.05),y1=Math.min(R.y+R.h,F.h*.93),mid=(y0+y1)/2;
  if(!p)p=[cx,mid];
  if(g.k==="swipe"){const dx=R.w*.27,dy=(y1-y0)*.22,[a,b]=g.to==="left"?[1,0]:g.to==="right"?[-1,0]:[0,g.to==="down"?-1:1];g.x=(cx+a*dx)/F.w;g.x2=(cx-a*dx)/F.w;g.y=(mid+b*dy)/F.h;g.y2=(mid-b*dy)/F.h}
  else{g.x=p[0]/F.w;g.y=p[1]/F.h}}}

// ── товари за підказкою ШІ, без повторів між сценами ──
function aiGoods(s,used,rnd){const n=need(s),W=(s.ai?.q||"").toLowerCase().split(/\s+/).filter(Boolean),X=W.map(w=>new RegExp("(^|[^\\p{L}\\p{N}])"+w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"u"));
 let L=X.length||s.ai?.store?ROWS.filter(r=>(!s.ai.store||r.store===s.ai.store)&&X.every(x=>x.test(r._n))&&(r.discount||0)<=85&&imgState(r.image)!=="bad").sort((a,b)=>(b.discount||0)-(a.discount||0)).slice(0,60).map(r=>({...clean(r),auto:1})):[];
 L=L.concat(best(rnd?160:90));if(rnd){const own=X.length||s.ai?.store?Math.min(L.length,20):L.length,H=L.slice(0,own);for(let i=H.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[H[i],H[j]]=[H[j],H[i]]}L=H.concat(L.slice(own))}
 const out=[],seen=new Set();for(const p of L){if(out.length>=n)break;if(seen.has(p.key)||used.has(p.key))continue;seen.add(p.key);out.push(p)}out.forEach(p=>used.add(p.key));return out}

// ── відповідь ШІ → сцена редактора ──
const aiTouch=L=>L.map(g=>({k:g.k,t:g.t,d:g.k==="hold"?.8:.45,to:g.to,x:.5,y:.6,x2:.5,y2:.4}));
function aiScene(q,shots,last){const s=base();s.ai={q:q.q||"",store:q.store||""};s.view=q.view;s.title=q.title;s.sub=q.sub;s.say=q.say||"";s.dur=q.dur;s.tr=q.tr;s.an.scroll=q.scroll||0;s.cards.plus=true;s.cards.cut=s.view==="radar";s.dock.lab=true;
 if(q.dock?.length>1)s.dock.items=q.dock;const sh=q.shot&&shots[q.shot-1];if(sh){s.phone.shot=sh.img;s.phone.cut="bottom"}s.tc.list=aiTouch(q.touch||[]);if(s.tc.list.length)s.an.dock="pop";if(s.tc.list.some(g=>g.k==="swipe"))s.an.scroll=0;if(s.view==="logo"||last){s.foot="naradari.vercel.app";s.logo=s.view!=="logo"}return s}

// ── розмова з сервером ──
const aiRefs=()=>(AI.refs||[]).filter(r=>r.on).slice(0,6);
async function aiCall(b){const A=aiP(),R=await Promise.all(aiRefs().map(async r=>({kind:r.kind,vid:!!r.vid,data:(await shrink(r.img,r.vid?760:560)).split(",")[1]})));
 const c=new AbortController(),t=setTimeout(()=>c.abort(),115000);
 try{const r=await fetch("/api/admin/studio/ai",{method:"POST",headers:{"Content-Type":"application/json"},signal:c.signal,body:JSON.stringify({brief:A.brief,kind:A.kind,len:A.len,fmt:FMT[P.fmt].n+" "+FMT[P.fmt].s,wish:AI.wish,refs:R,scenes:P.scenes.map(s=>({view:s.view,dur:s.dur,title:s.title,sub:s.sub})),...b})});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||(r.status===401||r.status===403?"Увійди в адмінку ще раз":"ШІ не відповів. Спробуй ще раз"));return j}
 catch(e){throw e.name==="AbortError"?new Error("ШІ думав надто довго. Спробуй ще раз"):e instanceof TypeError?new Error("Немає зв'язку із сервером"):e}finally{clearTimeout(t)}}
const shrink=(u,m)=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>{const k=Math.min(1,m/Math.max(i.naturalWidth,i.naturalHeight)),c=mk(Math.max(1,Math.round(i.naturalWidth*k)),Math.max(1,Math.round(i.naturalHeight*k))),x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(i,0,0,c.width,c.height);ok(c.toDataURL("image/jpeg",.78))};i.onerror=()=>no(new Error("Не вдалося прочитати референс"));i.src=u});
// одна робота за раз; якщо людина тим часом відкрила інший проєкт, відповідь не чіпає його
async function aiRun(msg,f){if(AI.busy)return;const id=PID;clearTimeout(snapT);snap();AI.busy=msg;AI.err="";aiShow();const same=()=>{if(PID!==id)throw 0};
 try{await f(same)}catch(e){if(e)AI.err=e.message||"Не вийшло"}AI.busy="";if(PID===id)aiShow();return !AI.err}
const aiShow=()=>{if(tab==="ai")panel()};
const aiTo=()=>{const e=$("panel").querySelector(".stl"),p=$("panel");if(tab==="ai"&&e)p.scrollTop+=e.getBoundingClientRect().top-p.getBoundingClientRect().top-44};
const aiSay=m=>{AI.busy=m;const e=$("panel").querySelector(".aib");if(e)e.lastChild.data=m;else aiShow()};
function aiDone(m){T=null;loop.i=-1;SND.key="";cur=Math.min(cur,P.scenes.length-1);sel=null;snap();all();if(m)toast(m)}
async function aiStyles(n,old){return (await aiCall({task:"styles",n,old})).styles}

Object.assign(AI,{
 go(){const A=aiP();if(!A.brief.trim()){$("aiB")?.focus();return toast("Напиши, що рекламуємо")}stop();
  return aiRun("Пишу сценарій і тексти",async same=>{const shots=aiRefs().filter(r=>r.kind==="shot"),d=await aiCall({task:"script"});same();
   if(!FULL&&d.scenes.some(s=>s.q||s.store)){aiSay("Добираю товари");loadAll();for(let i=0;i<40&&!FULL&&(loadAll.on||i<2);i++)await wait(250);same()}
   const used=new Set();P.scenes=d.scenes.map((q,i)=>{const s=aiScene(q,shots,i===d.scenes.length-1);s.products=/logo|none/.test(s.view)?[]:aiGoods(s,used);return s});
   if(d.name&&P.name==="Моя реклама"){P.name=d.name;$("name").value=d.name}aiSound(d.sound);cur=0;A.styles=[];A.on=-1;
   AI.busy="Малюю 10 стилів";P.scenes.forEach((s,i)=>aimAll(i));aiDone();
   try{const L=await aiStyles(10);same();aiP().styles=L}catch(e){if(!e)throw e;aiP().styles=LOOKS();AI.err=`Сценарій готовий, а свої стилі ШІ не дав (${e.message}). Нижче готові стилі редактора`}
   wear(0);aiDone(AI.err?"":A.kind==="banner"?"Готово. Обери стиль":"Готово. Обери стиль і натисни ▶");aiTo()})},
 part(k){const A=aiP(),nm=AIC.find(x=>x[0]===k)[1].toLowerCase();stop();
  if(k==="goods"){const u=new Set(P.scenes.flatMap(s=>s.products.filter(Boolean).map(p=>p.key)));P.scenes.forEach(s=>{if(/logo|none/.test(s.view))return;const n=aiGoods(s,new Set(u),true);if(n.length)s.products=n;n.forEach(p=>u.add(p.key))});return aiDone("Товари інші")}
  if(k==="refs"){const L=(AI.refs||[]).filter(r=>r.kind!=="shot");if(!L.length)return toast("Спершу додай референси");const off=L.filter(r=>!r.on);if(off.length){const n=Math.max(1,Math.min(3,L.filter(r=>r.on).length||2));L.forEach(r=>r.on=false);off.sort(()=>Math.random()-.5).slice(0,n).forEach(r=>r.on=true);L.forEach(refPut)}else L.forEach(r=>r.on=true);k="styles"}
  if(k==="styles")return aiRun(aiRefs().some(r=>r.kind!=="shot")?"Малюю стилі за референсами":"Малюю 10 інших стилів",async same=>{const L=await aiStyles(10,A.styles.map(s=>s.name));same();A.styles=L;A.on=-1;aiDone("Нові стилі готові. Обери один");aiTo()});
  return aiRun("Перероблюю: "+nm,async same=>{const d=await aiCall({task:"part",what:k,was:k==="sound"?JSON.stringify([P.music,P.sm]):""});same();
   if(k==="sound")aiSound(d.sound);else d.scenes.forEach((q,i)=>{const s=P.scenes[i];if(!s)return;if(k==="text")Object.assign(s,q);if(k==="trans")s.tr=q.tr;if(k==="motion"){Object.assign(s.an,{title:q.anim,out:q.out,cards:q.cards,phone:q.phone,scroll:s.tc.list.some(g=>g.k==="swipe")?0:q.scroll})}if(k==="touch"&&s.view==="phone"){s.tc.list=aiTouch(q.touch);if(s.tc.list.some(g=>g.k==="swipe"))s.an.scroll=0;aimAll(i)}});
   aiDone("Готово: "+nm)})},
 one(i){stop();return aiRun(`Придумую сцену ${i+1} наново`,async same=>{const o=P.scenes[i],d=await aiCall({task:"part",what:"scene",i});same();const j=P.scenes.indexOf(o);if(j<0)return;const q=d.scenes[0],n=aiScene({...q,store:""},[],j===P.scenes.length-1);
   n.id=o.id;n.st=o.st;n.phone.shot=n.view==="phone"?o.phone.shot:"";n.c=o.c;n.products=/logo|none/.test(n.view)?[]:aiGoods(n,new Set(P.scenes.flatMap(s=>s===o?[]:s.products.filter(Boolean).map(p=>p.key))));P.scenes[j]=n;
   const A=aiP();if(A.styles[A.on])look(n,A.styles[A.on]);else{n.bg=o.bg;n.fx=o.fx;n.font=o.font;n.wt=o.wt;n.ts=o.ts;n.ss=o.ss;Object.assign(n.an,{title:o.an.title,out:o.an.out,cards:o.an.cards,phone:o.an.phone});n.dock.st=o.dock.st;n.phone.cut=o.phone.cut}aimAll(j);cur=j;aiDone("Сцена інша")})},
 st1(i){return aiRun("Малюю інший стиль",async same=>{const A=aiP(),[s]=await aiStyles(1,A.styles.map(s=>s.name));same();A.styles[i]=s;if(A.on===i)wear(i);aiDone()})}});
function aiSound(d){if(!d)return;P.music=d.music==="none"?"none":d.music;P.sm={...P.sm,...d.map};P.sfx=true}

// 10 стилів редактора: коли ШІ недоступний або вичерпано ліміт
const LOOKS=()=>[["Чистий білий","Макет","solid","none","none","Google Sans",700,"blur","circle"],["Нічний радар","Чорний","glow","rings","none","Google Sans",700,"blur","blur"],["Гучний жовтий","Жовтий","solid","dots","none","Unbounded",800,"drop","bars"],["Смарагдове сяйво","Смарагд","glow","none","spark","Montserrat",800,"blur","circle"],["Червоний розпродаж","Червоний","grad","lines","none","Montserrat",800,"zoom","zoom"],["Глибокий синій","Синій","glow","grid","none","Rubik",700,"up","slide"],["М'ята","М'ята","blobs","none","none","Manrope",700,"words","cover"],["Бузковий туман","Бузок","blobs","none","none","Raleway",800,"wave","blur"],["Снігова ніч","Зима","glow","none","snow","Google Sans",700,"blur","up"],["Від руки","Макет","solid","dots","none","Caveat",700,"type","up"]].map(([name,t,bgk,pat,fx,font,wt,title,tr],i)=>({name,c:cp(TH[t]),bgk,ang:160,pat,fx,font,wt,title,out:"blur",cards:["pop","up","flip","side"][i%4],phone:["up","swing","zoom"][i%3],tr,cut:"top",dock:["flat","glass","sh"][i%3],r:86,sh:false}));

// ── референси: лежать у цьому браузері, спільні для всіх проєктів ──
async function refLoad(){if(refLoad.on)return;refLoad.on=true;try{AI.refs=(await db("readonly",s=>s.getAll(),"r")).sort((a,b)=>a.upd-b.upd)}catch(e){AI.refs=[]}if(AI.refs.length)aiShow()}
const refPut=r=>db("readwrite",s=>s.put(r),"r").catch(()=>toast("Браузер не дав зберегти референс"));
async function refAdd(){const L=await pickFile("image/*,video/*",true);if(!L?.length)return;await aiRunRefs(L)}
async function aiRunRefs(L){let bad=0;toast("Додаю референси");for(const f of L){try{const vid=f.type.startsWith("video/"),u=URL.createObjectURL(f);let img;try{img=vid?await collage(u):await shrink(u,1000)}finally{URL.revokeObjectURL(u)}const r={id:uid()+Date.now().toString(36),img,vid,kind:"style",on:(AI.refs||[]).filter(r=>r.on).length<6,upd:Date.now()+(AI.refs||[]).length};(AI.refs=AI.refs||[]).push(r);await refPut(r)}catch(e){bad++}}aiShow();if(bad)toast(`Не вдалося відкрити файлів: ${bad}. Підійдуть JPG, PNG, MP4`,5000)}
// відео ШІ бачить як 6 кадрів по порядку на одній картинці
async function collage(u){const v=document.createElement("video");v.muted=true;v.playsInline=true;v.preload="auto";v.src=u;const ev=(n,ms=9000)=>new Promise((ok,no)=>{const t=setTimeout(()=>no(new Error("відео не відкрилося")),ms);v.addEventListener(n,()=>{clearTimeout(t);ok()},{once:true});v.addEventListener("error",()=>{clearTimeout(t);no(new Error("відео не відкрилося"))},{once:true})});
 await ev("loadeddata");const k=Math.min(1,330/v.videoWidth),w=Math.round(v.videoWidth*k),h=Math.round(v.videoHeight*k),c=mk(w*3+8,h*2+4),x=c.getContext("2d"),D=isFinite(v.duration)?v.duration:1;x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);
 for(let i=0;i<6;i++){const s=ev("seeked");v.currentTime=D*(i+.4)/6.2;await s;x.drawImage(v,i%3*(w+4),(i>2?1:0)*(h+4),w,h)}v.removeAttribute("src");v.load();return c.toDataURL("image/jpeg",.8)}
