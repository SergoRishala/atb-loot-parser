// Картка гостя в аналітиці: написати чи запитати, заблокувати, запитати про другий акаунт (сервер: guest.py)
(()=>{
 const css=document.createElement("style");css.textContent=`
.gt{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:14px;margin-top:14px}.gt .wide{grid-column:1/-1}
.gt textarea.s{width:100%;min-height:76px;display:block;font-size:16px}.gt .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}.gt select.s{min-height:38px;max-width:100%;font-size:16px}.gt .btn:not(.dark):not(.red){background:#f0f1f4;box-shadow:none}
.gt .gi{padding:10px 0;border-top:1px solid var(--line);display:flex;gap:10px;align-items:flex-start}.gt .gi>div{flex:1;min-width:0;overflow-wrap:anywhere}.gt .gi .q{white-space:pre-wrap}.gt .an{background:#e3f6e9;border-radius:10px;padding:6px 10px;margin-top:6px;white-space:pre-wrap}.gt p{margin:0 0 10px}`;
 document.head.appendChild(css);
 const D={},post=b=>fetch("/api/admin/guest",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}).then(async r=>{const j=await r.json();if(!r.ok||j.error)throw new Error(j.error||"Не вийшло");return j});
 const yn=a=>a==="yes"?"Так":a==="no"?"Ні":a,nm=v=>v.name||"Гість "+v.vid.slice(0,6),go=v=>`<a href="javascript:openVisitor('${v.vid}')">${esc(nm(v))}</a>`;
 const x=(t,b,c="")=>`<button class="btn ${c}" onclick="${b}">${t}</button>`;

 window.guestTools=(vid,d)=>{D[vid]={sim:d.similar||[],g:null,err:""};load(vid);return `<div class="gt" id="gt-${vid}">${html(vid)}</div>`};
 async function load(vid){try{D[vid].g=await api("/api/admin/guest?vid="+vid);D[vid].err=""}catch(e){D[vid].err=e.message}draw(vid)}
 function draw(vid){const el=document.getElementById("gt-"+vid);if(!el)return;const t=el.querySelector("#gtText"),b=el.querySelector("#gtBlk"),k=el.querySelector("#gtKind"),o=[t&&t.value,b&&b.value,k&&k.value];
  el.innerHTML=html(vid);if(o[0])el.querySelector("#gtText").value=o[0];if(o[1]&&el.querySelector("#gtBlk"))el.querySelector("#gtBlk").value=o[1];if(o[2])el.querySelector("#gtKind").value=o[2]}
 function html(vid){const {g,sim,err}=D[vid];
  if(!g)return `<div class="card wide">${err?`<div class="err">⚠ ${esc(err)}</div>`:'<div class="mut">Завантажую повідомлення…</div>'}</div>`;
  const wait=new Set(g.links.filter(l=>l.status==="wait").map(l=>l.vid)),mem=new Set(g.members.map(m=>m.vid)),S=sim.filter(s=>!mem.has(s.vid));
  const st=m=>m.answered?`відповідь ${dt(m.answered)}`:m.canceled?"скасовано":m.seen?`прочитано ${dt(m.seen)}${m.kind==="ask"?", ще не відповів":""}`:m.kind==="ask"?"ще не відповів":"ще не бачив";
  const ls=l=>l.status==="joined"?'<span class="pill green">обидва підтвердили</span>':l.status==="no"?'<span class="pill red">каже, що це не він</span>':l.status==="cancel"?'<span class="pill">скасовано</span>'
   :`<span class="pill amber">${l.mine||l.other?"підтвердив один із двох":"чекаємо відповіді"}</span>`;
  return `<div class="card"><h3>💬 Написати гостю</h3><textarea class="s" id="gtText" maxlength="1500" placeholder="Гість побачить це, коли наступного разу відкриє сайт" aria-label="Текст для гостя"></textarea>
   <div class="row"><select class="s" id="gtKind" aria-label="Вид"><option value="msg">Повідомлення</option><option value="ask">Запитання, відповість текстом</option><option value="yn">Запитання, кнопки Так / Ні</option></select>${x("Надіслати",`gtDo('${vid}','send',this)`,"dark")}</div>
   ${g.msgs.length?`<div style="margin-top:14px">${g.msgs.map(m=>`<div class="gi"><div><div class="q">${m.kind==="ask"?"❓ ":""}${esc(m.text)}</div>${m.answer?`<div class="an"><b>${esc(yn(m.answer))}</b></div>`:""}<div class="sm mut">${dt(m.created)} · ${st(m)}</div></div>${!m.answered&&!m.canceled&&(!m.seen||m.kind==="ask")?x("Скасувати",`gtDo('${vid}','cancel',this,{id:${m.id}})`):""}</div>`).join("")}</div>`:""}</div>
  <div class="card"><h3>⛔️ Блокування${g.block?'<span class="r"><span class="pill red">заблоковано</span></span>':""}</h3>
   ${g.admin?'<p class="sm mut">У цьому браузері входили в адмінку. Якщо це твій, сайт закриється і для тебе, а адмінка працюватиме далі: тут блокування можна зняти.</p>':""}<textarea class="s" id="gtBlk" maxlength="1000" placeholder="Що побачить гість замість сайту" aria-label="Текст для заблокованого">${esc(g.block?g.block.text:"")}</textarea>
   <div class="row">${x(g.block?"Змінити текст":"Заблокувати",`gtDo('${vid}','block',this)`,g.block?"dark":"red")}${g.block?x("Розблокувати",`gtDo('${vid}','unblock',this)`):""}</div>
   <p class="sm mut" style="margin:10px 0 0">Діє в цьому браузері. Інші люди з тієї ж мережі сайт бачать. Якщо гість очистить дані браузера, сайт знову відкриється.</p></div>
  ${access(vid,g)}
  <div class="card wide"><h3>🔗 Чи це його другий акаунт?</h3><p class="sm mut">Гість побачить лише запитання, без жодних подробиць про другий акаунт. Кошик і обране стануть спільними, коли «Так, це я» натиснуть на обох пристроях.</p>
   ${g.members.length?`<div class="gi"><div><b>Обʼєднано з:</b> ${g.members.map(go).join(", ")}<div class="sm mut">Спільний кошик: ${g.cart} ${pl(g.cart,"товар","товари","товарів")}</div></div>${x("Роз'єднати",`gtDo('${vid}','split',this)`)}</div>`:""}
   ${g.links.map(l=>`<div class="gi"><div>${go(l)} ${ls(l)}<div class="sm mut">${dt(l.created)}</div></div>${l.status==="wait"?x("Скасувати",`gtDo('${vid}','cancel',this,{link:${l.id}})`):""}</div>`).join("")}
   ${S.length?`<div class="row"><select class="s" id="gtOther" aria-label="Другий акаунт">${S.map(s=>`<option value="${s.vid}">${esc(nm(s))}: ${s.by_fp?"схожий пристрій":""}${s.by_fp&&s.by_ip?", ":""}${s.by_ip?"та сама мережа":""}, ${ago(s.last)}${wait.has(s.vid)?" (уже запитали)":""}</option>`).join("")}</select>${x("Запитати обох",`gtDo('${vid}','link',this)`,"dark")}</div>`
    :g.members.length||g.links.length?"":'<div class="mut">Схожих акаунтів немає.</div>'}</div>`}

 // доступ до адмінки саме в цьому браузері
 function access(vid,g){const a=g.access||{};if(!g.admin&&!a.active&&!a.revoked)return "";const off=a.revoked&&!a.active;
  return `<div class="card wide"><h3>🔑 Доступ до адмінки${off?'<span class="r"><span class="pill red">забрано</span></span>':a.active?'<span class="r"><span class="pill violet">має доступ</span></span>':""}</h3>
   <p class="sm mut">${off?`Доступ забрано ${dt(a.revoked)}. Щоб відкрити адмінку, у цьому браузері треба знову ввести пароль.`:`Адмінка закриється в цьому браузері за кілька секунд і знову попросить пароль.${a.me?" <b>Це браузер, у якому ти зараз.</b>":""}`} Якщо людина знає пароль, вона зможе ввійти знову. Тоді зміни ADMIN_PASSWORD у Vercel.</p>
   ${off?"":x("Забрати доступ",`gtDo('${vid}','signout',this)`,"red")}</div>`}

 const armed=new WeakSet();
 window.gtDo=async(vid,act,btn,extra={})=>{const el=document.getElementById("gt-"+vid),v=id=>el.querySelector(id).value.trim();let b={vid,act,...extra};
  if(act==="send"){const k=v("#gtKind");b={...b,text:v("#gtText"),ask:k!=="msg",yn:k==="yn"};if(!b.text)return toast("Напиши текст")}
  if(act==="link")b.other=v("#gtOther");
  if(act==="block")b={...b,on:true,text:v("#gtBlk")};
  if(act==="unblock")b={...b,act:"block",on:false};
  // те, що гість одразу відчує, просимо натиснути двічі
  if((act==="block"&&!D[vid].g.block||act==="split"||act==="signout")&&!armed.has(btn)){armed.add(btn);const t=btn.textContent;btn.textContent="Точно? Натисни ще раз";setTimeout(()=>{armed.delete(btn);btn.textContent=t},4000);return}
  btn.disabled=true;
  try{await post(b);if(act==="send")el.querySelector("#gtText").value="";if(act==="unblock"){const t=el.querySelector("#gtBlk");if(t)t.value=""}
   toast({send:"Надіслано. Гість побачить, коли відкриє сайт",block:"Збережено",unblock:"Розблоковано",link:"Запитання чекає на обох",cancel:"Скасовано",split:"Роз'єднано",signout:"Доступ забрано"}[act]);await load(vid)}
  catch(e){toast("⚠ "+e.message);btn.disabled=false}};
})();
