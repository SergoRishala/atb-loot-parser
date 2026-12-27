// Вкладка «Розсилка»: написати гостям із фільтрами, вхідні від гостей, надіслані розсилки (сервер: cast.py, база: supabase_cast.sql)
const CA={t:"",f:{},text:"",kind:"msg",days:30,open:false,push:true,aud:null,fac:null,total:0,more:false,open_g:{},nonce:"",box:null,bf:"",sent:null,one:{}};
const caApi=async b=>{const r=await fetch("/api/admin/cast",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}),d=await r.json().catch(()=>({}));if(!r.ok||d.error)throw new Error(d.error||"помилка "+r.status);return d};
const caPpl=n=>`${fmtN(n)} ${plural(n,"гість","гості","гостей")}`,caNew=()=>CA.nonce=Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>x.toString(16).padStart(2,"0")).join("");
const CACT={Kyiv:"Київ",Lviv:"Львів",Dnipro:"Дніпро",Odesa:"Одеса",Odessa:"Одеса",Kharkiv:"Харків","Ivano-Frankivsk":"Івано-Франківськ",Drohobych:"Дрогобич",Ternopil:"Тернопіль",Lutsk:"Луцьк",Rivne:"Рівне",Vinnytsia:"Вінниця",Vinnytsya:"Вінниця",Zaporizhzhia:"Запоріжжя",Zaporizhzhya:"Запоріжжя",Poltava:"Полтава",Chernivtsi:"Чернівці",Uzhhorod:"Ужгород",Zhytomyr:"Житомир",Khmelnytskyi:"Хмельницький",Cherkasy:"Черкаси",Chernihiv:"Чернігів",Sumy:"Суми",Mykolaiv:"Миколаїв",Mykolayiv:"Миколаїв",Kropyvnytskyi:"Кропивницький",Kherson:"Херсон","Kryvyi Rih":"Кривий Ріг",Novovolynsk:"Нововолинськ",Kamyanske:"Кам'янське",Kalush:"Калуш",Horodok:"Городок",Stanislavchyk:"Станіславчик",Netishyn:"Нетішин",Varash:"Вараш",Zbarazh:"Збараж",Tomakivka:"Томаківка","Zhovti Vody":"Жовті Води","Velykyi Liubin":"Великий Любінь",Mayaky:"Маяки",Avdiyivka:"Авдіївка",Stryi:"Стрий",Truskavets:"Трускавець",Boryslav:"Борислав",Mukachevo:"Мукачево",Brovary:"Бровари",Irpin:"Ірпінь",Bucha:"Буча",Kremenchuk:"Кременчук",Pavlohrad:"Павлоград","Bila Tserkva":"Біла Церква"};
const caCity=v=>{const[c,k]=String(v).split("|");return (CACT[c]||c)+(k&&k!=="UA"?", "+k:"")};
const CADID={search:"Шукали товар",product_open:"Відкривали товар",cart_add:"Клали в кошик",out_click:"Переходили в магазин",store_open:"Відкривали магазин",category:"Дивились категорії",promo_open:"Дивились акції",radar_store:"Користувались радаром",alert_add:"Додали сповіщення",suggest_open:"Відкривали «Запропонувати»",contacts_open:"Відкривали «Контакти»"};
const CAN={device:v=>({"телефон":"📱 Телефон","комп'ютер":"💻 Комп'ютер","планшет":"Планшет"})[v]||v,os:v=>({iOS:"🍏 iPhone, iPad",Android:"🤖 Android",macOS:"Mac","?":"Невідома"})[v]||v,browser:v=>v==="?"?"Інший":v,
 lang:v=>({uk:"Українська",ru:"Російська",en:"Англійська",pl:"Польська",hr:"Хорватська",de:"Німецька"})[v]||v,src:v=>v==="напряму"?"Напряму":v.replace(/^(www|l|lm|m)\./,""),theme:v=>({dark:"🌙 Темна",light:"☀️ Світла"})[v]||v,net:v=>({wifi:"Wi-Fi",cellular:"Мобільний",ethernet:"Кабель"})[v]||v,
 city:caCity,store:v=>v,tag:v=>"#"+v,did:v=>CADID[v]};
// групи фільтрів: списки беруть значення з бази разом із кількістю гостей, інші мають готові варіанти [підпис, що додати у фільтр]
const CAG=[["city","📍 Місто"],["dev","📱 Пристрій",["device","os"]],
 ["app","📲 Застосунок",[["Мають застосунок",{pwa:true},"pwa"],["Без застосунку",{pwa:false}],["Увімкнули сповіщення",{push:true},"push"]]],
 ["when","🕘 Коли були",[["Сьогодні й учора",{seen:2}],["За тиждень",{seen:7}],["За місяць",{seen:30}],["Не були понад тиждень",{away:7}],["Не були понад місяць",{away:30}]]],
 ["vis","🔁 Скільки разів заходили",[["Один раз",{vmax:1}],["2–4 рази",{vmin:2,vmax:4}],["5 і більше",{vmin:5}],["Уперше за цей тиждень",{fresh:7}]]],
 ["did","👆 Що робили"],["store","🏪 Чиї товари дивились"],["q","🔎 Що шукали"],
 ["lang","🗣 Мова телефону",0,1],["src","🌐 Звідки прийшли",0,1],["browser","🧭 Браузер",0,1],["theme","🎨 Тема",0,1],["net","📶 Інтернет",0,1],
 ["bat","🔋 Заряд під час останнього візиту",[["До 20%",{batt:20}],["До 50%",{batt:50}]],1],["tag","🏷 Твої мітки",0,1],
 ["mine","⭐ Твої позначки",[["Закріплені",{pin:true},"pin"],["З іменем",{named:true},"named"]],1]];
const CAK={when:["seen","away"],vis:["vmin","vmax","fresh"],app:["pwa","push"],bat:["batt"],mine:["pin","named"],dev:["device","os"]};
const caKeys=k=>CAK[k]||[k],caIs=o=>Object.entries(o).every(([k,v])=>CA.f[k]===v)&&(!("vmin" in o||"vmax" in o)||["vmin","vmax"].every(k=>CA.f[k]===o[k]));

function caBadge(n){FBN=n;document.querySelectorAll(".nb").forEach(e=>{e.textContent=n;e.hidden=!n});if($("caN"))$("caN").textContent=n||""}
getJ("/api/admin/cast?v=count").then(d=>{if(CUR!=="cast")caBadge(d.new)}).catch(()=>{});

PAGE.cast=()=>`<div class="seg shseg" role="tablist"><button data-t="new" onclick="caTab('new')">✍️ Написати</button><button data-t="in" onclick="caTab('in')">📥 Вхідні <span id="caN" class="cnt">${FBN||""}</span></button><button data-t="sent" onclick="caTab('sent')">📊 Надіслані</button></div>
 <div data-p="new"><div id="caNew"></div></div><div data-p="in"><div id="caIn" class="wait">Завантажую…</div></div><div data-p="sent"><div id="caSent" class="wait">Завантажую…</div></div>`;
AFTER.cast=()=>{if(!CA.nonce)caNew();caForm();caTab(CA.t||(FBN?"in":"new"))};
function caTab(t){CA.t=t;document.querySelectorAll("#admin [data-p]").forEach(e=>e.hidden=e.dataset.p!==t);document.querySelectorAll(".shseg button").forEach(b=>{b.classList.toggle("on",b.dataset.t===t);b.setAttribute("aria-selected",b.dataset.t===t)});
 if(t==="new")caCount(!CA.fac);if(t==="in")caInbox();if(t==="sent")caSentLoad()}

// ── написати ──
function caForm(){const K=[["msg","💬","Повідомлення","прочитають"],["ask","❓","Запитання","відповідять текстом"],["yn","👍","Так / Ні","натиснуть кнопку"]];
 $("caNew").innerHTML=`<div class="cag"><div class="dcol">${card("✍️ Що написати",`<textarea id="caText" rows="5" maxlength="1500" placeholder="Гість побачить це, коли відкриє сайт" aria-label="Текст розсилки" oninput="CA.text=this.value;caNew();caPrev()">${esc(CA.text)}</textarea>
   <div class="kos cak">${K.map(([k,i,n,s])=>`<button class="ko" data-k="${k}" onclick="caKind('${k}')"><span>${i}</span><b>${n}</b><small>${s}</small></button>`).join("")}</div>
   <label class="cal"><span>Показувати</span><select onchange="CA.days=+this.value;caNew()">${[[1,"1 день"],[3,"3 дні"],[7,"тиждень"],[30,"місяць"],[0,"без обмеження"]].map(([v,t])=>`<option value="${v}" ${v===CA.days?"selected":""}>${t}</option>`).join("")}</select></label>
   <div class="cal"><span>І тим, хто підійде пізніше<small>Нові гості теж побачать, поки діє розсилка</small></span>${sw(CA.open,"CA.open=this.checked;caNew();caBar()","І тим, хто підійде пізніше")}</div>
   <div class="cal"><span>Надіслати сповіщенням застосунку<small id="caPu"></small></span>${sw(CA.push,"CA.push=this.checked;caNew();caBar()","Надіслати сповіщенням застосунку")}</div>`)}
  ${card("👀 Так побачить гість",'<div class="cap" id="caPrev"></div>')}</div>
  <div class="dcol"><div class="card"><h3>🎯 Кому<span class="r"><button class="gray sm" id="caClr" onclick="CA.f={};caNew();caF();caCount()">Скинути</button></span></h3><div id="caF"><div class="wait sm">Завантажую фільтри…</div></div></div>
   <div class="card"><details id="caDet"><summary><b>👥 Список отримувачів</b></summary><div id="caWho"></div></details></div></div></div>
  <div class="savebar dirty cabar"><span id="caBar">Рахую…</span><button id="caGo" onclick="caAsk()">📣 Надіслати</button></div>`;
 caKind(CA.kind,true);if(CA.fac)caF();if(CA.aud){caBar();caWho()}}
function caKind(k,same){CA.kind=k;if(!same)caNew();document.querySelectorAll(".cak .ko").forEach(b=>{b.classList.toggle("on",b.dataset.k===k);b.setAttribute("aria-pressed",b.dataset.k===k)});caPrev()}
function caPrev(){const k=CA.kind;$("caPrev").innerHTML=`<small>На радарі</small><b>${k==="msg"?"Повідомлення для вас":"Запитання до вас"}</b><p>${esc(CA.text.trim()||"Тут буде твій текст")}</p>${k==="ask"?"<i>Ваша відповідь</i>":""}<div>${k==="yn"?'<span class="lt">Ні</span><span>Так</span>':`<span>${k==="ask"?"Надіслати":"Зрозуміло"}</span>`}</div>`;caBar()}
function caF(){const F=CA.fac,f=CA.f,box=$("caF");if(!box||!F)return;const foc=document.activeElement&&document.activeElement.id==="caQ";if(foc)return caMark();
 const is=Object.fromEntries(F.is||[]);
 const lists=k=>k==="dev"?["device","os"]:[k];
 const chips=(k,L)=>L.map(([v,n],i)=>`<button class="chip2" data-k="${k}" data-v="${esc(v)}" onclick="caPick(this)">${esc(CAN[k](v))} <small>${n}</small></button>`);
 const group=([k,t,o])=>{let h;if(k==="q")h=`<input id="caQ" type="search" value="${esc(f.q||"")}" placeholder="Слово з пошуку, наприклад кава" aria-label="Слово, яке шукали" oninput="caQ(this.value)">`;
  else if(Array.isArray(o)&&Array.isArray(o[0])){if(k==="bat"&&!is.batt||k==="mine"&&!is.pin&&!is.named)return "";h=`<div class="chips">${o.map(([n,x,c])=>`<button class="chip2" data-o="${esc(JSON.stringify(x))}" data-g="${k}" onclick="caSet(this)">${n}${c?` <small>${is[c]||0}</small>`:""}</button>`).join("")}</div>`}
  else{let C=[];for(const x of lists(k))C=C.concat(chips(x,(F[x]||[]).filter(([v])=>x!=="did"||CADID[v])));if(!C.length)return "";
   const all=CA.open_g[k]||C.length<=12,hid=C.slice(10);h=`<div class="chips">${(all?C:C.slice(0,10)).join("")}${all?"":`<button class="chip2 mo" onclick="CA.open_g['${k}']=1;caF()">ще ${hid.length}</button>`}</div>`}
  return `<div class="cfg"><b>${t}</b>${h}</div>`};
 box.innerHTML=CAG.filter(g=>!g[3]).map(group).join("")+`<details class="adv" ${CA.more?"open":""} ontoggle="CA.more=this.open"><summary>Ще фільтри</summary>${CAG.filter(g=>g[3]).map(group).join("")}
  <div class="cal"><span>Додати мої браузери<small>Де входили в адмінку або приховані в аналітиці</small></span>${sw(f.adm,"this.checked?CA.f.adm=true:delete CA.f.adm;caNew();caCount(true)","Додати мої браузери")}</div></details>
  <p class="mut cah">У межах одного рядка досить будь-якого збігу, різні рядки діють разом. Місто визначено за мережею, приблизно.</p>`;caMark()}
function caMark(){document.querySelectorAll("#caF .chip2:not(.mo)").forEach(b=>{const on=b.dataset.o?caIs(JSON.parse(b.dataset.o)):(CA.f[b.dataset.k]||[]).includes(b.dataset.v);b.classList.toggle("on",on);b.setAttribute("aria-pressed",on)});
 $("caClr").disabled=!Object.keys(CA.f).length}
function caCh(){delete CA.f.skip;caNew();caMark();caCount()}
function caPick(b){const{k,v}=b.dataset,L=CA.f[k]||[],n=L.includes(v)?L.filter(x=>x!==v):[...L,v];if(n.length)CA.f[k]=n;else delete CA.f[k];caCh()}
function caSet(b){const o=JSON.parse(b.dataset.o),on=caIs(o);
 // «застосунок» і «сповіщення», «закріплені» й «з іменем» поєднуються; решта варіантів у рядку замінюють один одного
 for(const k of ["app","mine"].includes(b.dataset.g)?Object.keys(o):caKeys(b.dataset.g))delete CA.f[k];if(!on)Object.assign(CA.f,o);caCh()}
function caQ(v){v=v.trim();if(v)CA.f.q=v;else delete CA.f.q;caNew();delete CA.f.skip;$("caClr").disabled=!Object.keys(CA.f).length;clearTimeout(caQ.t);CA.aud=null;caBar();caQ.t=setTimeout(caCount,350)}
let caSeq=0;
async function caCount(facets){const my=++caSeq;CA.aud=null;caBar();
 try{const d=await caApi({act:"who",f:CA.f,facets:facets===true||!CA.fac});if(my!==caSeq)return;CA.aud=d;if(d.facets){CA.fac=d.facets;CA.total=d.total;if(CUR==="cast")caF()}}
 catch(e){if(my!==caSeq)return;CA.aud={err:e.message}}
 if(CUR==="cast"){caBar();caWho()}}
function caBar(){const b=$("caBar");if(!b)return;const a=CA.aud,ok=a&&!a.err;
 b.innerHTML=!a?"Рахую, скільки людей отримає…":a.err?`${esc(a.err)} <button class="gray sm" onclick="caCount()">Ще раз</button>`:`Отримають: <b>${caPpl(a.n)}</b>${a.n===CA.total&&!CA.f.adm?" (усі)":""}`;
 $("caPu").textContent=ok?(a.push?`Сповіщення дійде до ${fmtN(a.push)}, решта побачить на сайті`:"Серед них поки ніхто не ввімкнув сповіщення"):"";
 $("caGo").disabled=!ok||!CA.text.trim()||(!a.n&&!CA.open)}
const caWhere=x=>[x.city&&caCity(x.city+"|"+(x.country||"UA")),x.device,x.os==="iOS"?"iPhone":x.os].filter(Boolean).map(esc).join(" · ");
const caNm=x=>esc(x.name||"Гість "+String(x.vid||"").slice(0,6));
function caWho(){const b=$("caWho"),a=CA.aud;if(!b||!a||a.err)return;const S=new Set(CA.f.skip||[]);
 b.innerHTML=a.people.length?`<p class="mut">Зніми позначку, щоб не надсилати цій людині.${a.people.length>=500?" Тут перші 500, повідомлення отримають усі.":""}</p>${a.people.map(x=>`<label class="cpr"><input type="checkbox" ${S.has(x.vid)?"":"checked"} onchange="caSkip('${esc(x.vid)}',this.checked)"><span><b>${caNm(x)}</b>${x.pwa?" 📲":""}${x.push?" 🔔":""}<small>${caWhere(x)} · був ${fmtDate(x.last)}</small></span></label>`).join("")}`:'<div class="empty">🔍<p>Під ці фільтри ніхто не підходить.</p></div>'}
function caSkip(v,on){const S=new Set(CA.f.skip||[]);on?S.delete(v):S.add(v);if(S.size)CA.f.skip=[...S];else delete CA.f.skip;caNew();$("caClr").disabled=!Object.keys(CA.f).length;clearTimeout(caSkip.t);caSkip.t=setTimeout(caCount,250);CA.aud={...CA.aud,n:CA.aud.n+(on?1:-1)};caBar();if(on===undefined)caWho()}
// людський опис фільтрів: видно перед надсиланням і в «Надісланих»
function caDesc(){const f=CA.f,o=[];for(const[k,t,L] of CAG){const n=t.replace(/^\S+ /,"");
  if(k==="q"){if(f.q)o.push(`Шукали: «${f.q}»`);continue}
  if(Array.isArray(L)&&Array.isArray(L[0])){for(const[a,x] of L)if(caIs(x))o.push(a);continue}
  for(const x of k==="dev"?["device","os"]:[k])if(f[x])o.push((k==="dev"?"":n+": ")+f[x].map(v=>CAN[x](v).replace(/^[^\p{L}#\d]+/u,"")).join(", "))}
 if(f.adm)o.push("разом із моїми браузерами");if(f.skip)o.push(`крім ${f.skip.length} вручну`);return o.join("; ")||"Усі гості"}
function caAsk(){const a=CA.aud;$("modal").innerHTML=`<div class="mbox" role="dialog" aria-modal="true" aria-label="Надіслати розсилку"><h3>Надіслати розсилку?</h3><p>Отримають: <b>${caPpl(a.n)}</b></p><p class="mut">${esc(caDesc())}</p><div class="caq">${esc(CA.text.trim())}</div>
  <p>${CA.push&&a.push?`Сповіщення застосунку отримають ${fmtN(a.push)}. Решта побачить`:"Гості побачать це"}, коли відкриють сайт.${CA.open?" Нові гості, які підійдуть під фільтри, теж.":""}</p><div class="mbtns"><button class="gray" onclick="closeModal()">Назад</button><button id="caYes" onclick="caSend()">📣 Надіслати</button></div></div>`;
 $("modal").classList.remove("hidden");$("caYes").focus()}
async function caPush(id){let ok=0;for(;;){const d=await caApi({act:"push",id});ok+=d.ok;if(d.n<100)return ok}}
async function caSend(){const b=$("caYes");b.disabled=true;b.textContent="Надсилаю…";let d;
 try{d=await caApi({act:"send",text:CA.text,ask:CA.kind!=="msg",yn:CA.kind==="yn",f:CA.f,who:caDesc(),days:CA.days,open:CA.open,push:CA.push,nonce:CA.nonce})}
 catch(e){toast("⚠️ Не надіслано: "+e.message,true);b.disabled=false;b.textContent="📣 Спробувати ще раз";return}
 let t=`✅ Надіслано: ${caPpl(d.n)}`;
 if(CA.push)try{const n=await caPush(d.id);if(n)t+=`, сповіщень: ${fmtN(n)}`}catch(e){toast("⚠️ Повідомлення надіслано, а сповіщення застосунку ні. Натисни «Дослати сповіщення»",true);t=""}
 CA.text="";CA.f={};caNew();closeModal();if(t)toast(t);if(CUR==="cast"){caForm();caTab("sent")}}

// ── вхідні ──
const CAT={ans:"↩️ Відповідь",review:"💬 Відгук",wish:"✨ Побажання",bug:"🐞 Не працює",idea:"🏪 Пропозиція магазину"},caAns=a=>a==="yes"?"Так":a==="no"?"Ні":a;
async function caInbox(){let d;try{d=await getJ("/api/admin/cast?v=inbox")}catch(e){if($("caIn"))$("caIn").innerHTML=`<div class="err">Не вдалося завантажити: ${esc(e.message)}</div>`;return}
 CA.box=d.items;caInDraw();if(!d.new)return caBadge(0);
 try{await caApi({act:"read",at:d.items.reduce((m,x)=>new Date(x.at)>new Date(m)?x.at:m,d.items[0].at)});caBadge(0)}catch(e){caBadge(d.new)}}
function caInDraw(){const b=$("caIn"),L=CA.box;if(!b||!L)return;b.className="card";const n=s=>L.filter(x=>x.src===s).length,F=[["","Усі",L.length],["ans","Відповіді",n("ans")],["fb","Відгуки",n("fb")],["idea","Магазини",n("idea")]];
 b.innerHTML=`<div class="chips cab">${F.map(([k,t,c])=>`<button class="chip2 ${CA.bf===k?"on":""}" aria-pressed="${CA.bf===k}" onclick="CA.bf='${k}';caInDraw()">${t} <small>${c}</small></button>`).join("")}</div>`+
 (L.filter(x=>!CA.bf||x.src===CA.bf).map(x=>{const i=L.indexOf(x);return `<div class="sug ${x.new?"new":""}"><b>${CAT[x.src==="fb"?x.kind:x.src]||CAT.review}</b><small>${fmtDate(x.at)}</small>
  <div class="mut">${x.vid?`<a href="/admin/analytics#v=${esc(x.vid)}">${caNm(x)}</a>${x.device?" · "+caWhere(x):""}`:"Гість невідомий"}</div>
  ${x.src==="ans"?`<div class="caq">${x.kind==="link"?"Це теж ваш акаунт?":esc(x.q)}${x.bc?" <small>(розсилка)</small>":""}</div>`:x.src==="idea"?`<p><b>${esc(x.q)}</b></p>`:""}<p>${esc(x.src==="ans"?caAns(x.text):x.text||"")}</p>${x.contact?`<p class="fbc">↩️ ${esc(x.contact)}</p>`:""}
  ${x.replies.map(r=>`<div class="car"><small>Ти, ${fmtDate(r.at)} · ${r.answered?"відповів":r.seen?"прочитав":"ще не бачив"}</small>${esc(r.text)}</div>`).join("")}
  <div class="fba" id="caR${i}">${x.vid?`<button class="gray sm" onclick="caRe(${i})">↩️ Відповісти</button>`:""}${x.src==="ans"?"":`<button class="gray sm" onclick="caDel(${i})">🗑 Видалити</button>`}</div></div>`}).join("")||'<div class="empty">📥<p>Поки порожньо. Тут будуть відповіді на твої повідомлення, відгуки й пропозиції магазинів.</p></div>')}
function caRe(i){const x=CA.box[i];$("caR"+i).innerHTML=`<div class="carf"><textarea rows="3" maxlength="1500" placeholder="Гість побачить це, коли відкриє сайт" aria-label="Відповідь гостю"></textarea>
  <label class="chk"><input type="checkbox" data-a> Чекаю на відповідь</label>${x.push?'<label class="chk"><input type="checkbox" data-u checked> Сповіщення застосунку</label>':""}
  <div class="mbtns"><button class="gray sm" onclick="caInDraw()">Скасувати</button><button class="sm" onclick="caReGo(${i},this)">Надіслати</button></div></div>`;$("caR"+i).querySelector("textarea").focus()}
async function caReGo(i,b){const x=CA.box[i],w=$("caR"+i),text=w.querySelector("textarea").value.trim();if(!text)return toast("Напиши текст",true);b.disabled=true;
 try{await caApi({act:"reply",vid:x.vid,re:x.src+":"+x.id,text,ask:w.querySelector("[data-a]").checked,push:!!(w.querySelector("[data-u]")||{}).checked});toast("✅ Надіслано. Гість побачить, коли відкриє сайт");caInbox()}
 catch(e){toast("⚠️ Не надіслано: "+e.message,true);b.disabled=false}}
async function caDel(i){const x=CA.box[i];if(!confirm("Видалити це назавжди?"))return;try{await caApi({act:"del",src:x.src,id:x.id});toast("Видалено");caInbox()}catch(e){toast("⚠️ "+e.message,true)}}

// ── надіслані ──
async function caSentLoad(){try{CA.sent=(await getJ("/api/admin/cast")).items}catch(e){if($("caSent"))$("caSent").innerHTML=`<div class="err">Не вдалося завантажити: ${esc(e.message)}</div>`;return}caSentDraw()}
function caSentDraw(){const b=$("caSent"),L=CA.sent;if(!b||!L)return;b.className="dcol";
 b.innerHTML=L.map(c=>{const p=c.n?c.seen/c.n:0,live=!c.canceled&&!c.expired;return `<div class="card cas"><div class="cast">${ring(p,`<b>${Math.round(p*100)}%</b><small>прочитали</small>`,"#16a34a",96)}<div class="grow"><small class="mut">${fmtDate(c.created)} · ${c.canceled?"зупинено":c.expired?"завершено":c.until?"діє до "+fmtDate(c.until):"діє без обмеження"}${c.open&&live?" · і нові гості":""}</small>
   <p class="cax">${c.kind==="ask"?"❓ ":""}${esc(c.text)}</p><small class="mut">🎯 ${esc(c.who)}</small></div></div>
  <div class="can"><span>Отримувачі <b>${fmtN(c.n)}</b></span><span>Прочитали <b>${fmtN(c.seen)}</b></span><span>Ще ні <b>${fmtN(c.n-c.seen)}</b></span>${c.kind==="ask"?`<span>Відповіли <b>${fmtN(c.answered)}</b></span>`:""}${c.push?`<span>Сповіщення <b>${fmtN(c.pushed)}</b></span>`:""}</div>
  ${c.yn&&c.answered?`<div class="cayn" role="img" aria-label="Так ${c.yes}, ні ${c.no}"><i style="flex:${c.yes}">${c.yes?`Так ${c.yes}`:""}</i><i style="flex:${c.no}">${c.no?`Ні ${c.no}`:""}</i></div>`:""}
  <div class="fba"><button class="gray sm" onclick="caOne(${c.id})">👥 ${CA.one[c.id]?"Сховати":"Хто прочитав"}</button>${c.push_left?`<button class="gray sm" onclick="caMore(${c.id},this)">🔔 Дослати сповіщення (${c.push_left})</button>`:""}${live?`<button class="gray sm" onclick="caStop(${c.id})">⏹ Зупинити</button>`:""}</div><div class="cao" id="caO${c.id}">${CA.one[c.id]?caOneHtml(c.id):""}</div></div>`}).join("")||card("",'<div class="empty">📣<p>Розсилок ще не було.</p></div>')}
async function caOne(id){if(CA.one[id]){delete CA.one[id];return caSentDraw()}
 try{CA.one[id]={p:(await getJ("/api/admin/cast?v=one&id="+id)).people,t:"all"}}catch(e){return toast("⚠️ "+e.message,true)}caSentDraw()}
function caOneHtml(id){const o=CA.one[id],ask=CA.sent.find(c=>c.id===id).kind==="ask",T=[["all","Усі",()=>true],["seen","Прочитали",x=>x.seen],["not","Ще ні",x=>!x.seen],...(ask?[["ans","Відповіли",x=>x.answered]]:[])],f=T.find(t=>t[0]===o.t)[2],L=o.p.filter(f);
 return `<div class="chips cab">${T.map(([k,t,g])=>`<button class="chip2 ${o.t===k?"on":""}" aria-pressed="${o.t===k}" onclick="CA.one[${id}].t='${k}';$('caO${id}').innerHTML=caOneHtml(${id})">${t} <small>${o.p.filter(g).length}</small></button>`).join("")}</div>
  ${L.map(x=>`<div class="cpr"><span><a href="/admin/analytics#v=${esc(x.vid)}"><b>${caNm(x)}</b></a>${x.push_ok?" 🔔":""}<small>${caWhere(x)}</small>${x.answer?`<em>${esc(caAns(x.answer))}</em>`:""}</span><small>${x.answered?"відповів "+fmtDate(x.answered):x.seen?"прочитав "+fmtDate(x.seen):x.canceled?"скасовано":"ще не бачив"}</small></div>`).join("")||'<p class="mut">Нікого.</p>'}`}
async function caMore(id,b){b.disabled=true;try{const n=await caPush(id);toast(n?`✅ Надіслано сповіщень: ${fmtN(n)}`:"Жодне сповіщення не дійшло",!n)}catch(e){toast("⚠️ "+e.message,true)}caSentLoad()}
async function caStop(id){if(!confirm("Зупинити розсилку? Хто ще не прочитав, уже не побачить. Надіслані сповіщення застосунку залишаться на телефонах."))return;try{await caApi({act:"cancel",id});toast("Зупинено")}catch(e){toast("⚠️ "+e.message,true)}caSentLoad()}
