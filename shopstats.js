// Сторінка «Статистика» (#stats, кнопка tStats у доку). Файл вантажиться, лише коли її відкрили.
// Усі числа вже пораховані в базі (supabase_shopstats.sql → /api/shopstats), тут тільки малюємо.
(()=>{
const TY={cloth:["👕","Одяг і взуття"],beauty:["💄","Косметика"],alco:["🍷","Алкоголь"],hyg:["🪥","Гігієна"],home:["🛋","Дім і меблі"],perf:["🌸","Парфуми"],tech:["🔌","Техніка"],
 sweet:["🍫","Солодощі"],med:["💊","Аптечне"],groc:["🍝","Бакалія"],chem:["🧼","Прання й чистота"],dairy:["🧀","Молочне"],drink:["🥤","Напої"],dish:["🍽","Посуд"],meat:["🥩","М'ясо й ковбаси"],
 kids:["🧸","Дитяче"],light:["💡","Світло"],pets:["🐾","Для тварин"],coffee:["☕","Кава й чай"],snack:["🥜","Снеки"],fish:["🐟","Риба"],ice:["🍦","Морозиво й заморожене"],veg:["🥕","Овочі й фрукти"],ny:["🎄","Новий рік"],tools:["🛠","Ремонт"]};
const MIN=20,MINT=10;                       // менше товарів — магазин не змагається за середню знижку / за тип товарів
const css=document.createElement("style");css.textContent=`
.stp{background:#F3F4F6}.stp .cmp-in{max-width:none}
.stp .cmp-h p{font-size:14.5px}
.sg{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}
.sc{background:#fff;border-radius:26px;padding:20px 18px;min-width:0;position:relative}
.sc>h2{margin:0;font-size:21px;font-weight:800;letter-spacing:-.4px;line-height:1.15}.sc>p{margin:5px 0 14px;font-size:14px;line-height:1.4;color:#666a72}
.sc .slogo,.st-l{position:static;width:36px;height:36px;border:0;box-shadow:0 0 0 1px rgba(0,0,0,.08);flex:none;background:var(--c)}
.sc button{font-family:inherit}.sc button:focus-visible{outline:2px solid #111;outline-offset:2px}
.st-n{font-variant-numeric:tabular-nums}
/* головні числа */
.s0{background:#14102b;color:#fff;display:grid;grid-template-columns:1fr 1fr;gap:20px 14px;padding:22px 20px;overflow:hidden}
.s0 div{min-width:0}.s0 b{display:block;font-size:clamp(28px,8.4vw,46px);font-weight:800;letter-spacing:-1.2px;line-height:1.05;white-space:nowrap}.s0 span{display:block;margin-top:5px;font-size:13.5px;line-height:1.35;color:#c9c4de}
.s0 .w,.s0 .z{grid-column:1/-1}.s0 .w b{font-size:clamp(40px,13vw,68px);color:#c7f36b}
/* перемикачі */
.sch{display:flex;gap:7px;overflow-x:auto;margin:0 -18px 16px;padding:2px 18px;scrollbar-width:none}.sch::-webkit-scrollbar{display:none}
.sch button{flex:none;height:40px;border-radius:20px;padding:0 15px;background:#F0F1F3;color:#111;font-weight:600;font-size:14px;white-space:nowrap}.sch button.on{background:#111;color:#fff}
.sch button.lg{padding:3px 14px 3px 4px;display:flex;align-items:center;gap:8px}.sch .slogo{width:32px;height:32px}
/* п'єдестал і рейтинг */
.pod{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;align-items:end;height:232px}
.pod button{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;min-width:0;color:#111}
.pod .slogo{width:54px;height:54px}.pod b{font-size:13.5px;font-weight:700;margin:7px 0 6px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pod i{font-style:normal;width:100%;height:var(--h);border-radius:14px 14px 6px 6px;background:var(--b);color:var(--t);display:flex;flex-direction:column;align-items:center;padding-top:11px;font-weight:800;font-size:clamp(17px,5vw,23px);letter-spacing:-.5px;transform-origin:bottom;animation:stUp .55s cubic-bezier(.2,.8,.2,1) both}
.pod i small{font-size:12px;font-weight:700;opacity:.85;letter-spacing:0;margin-top:2px}
@keyframes stUp{from{transform:scaleY(.15)}}@keyframes stR{from{transform:scaleX(0)}}
.rk{margin-top:12px}.rk button{display:grid;grid-template-columns:36px minmax(0,1fr);gap:11px;align-items:center;width:100%;padding:6px 0;text-align:left;color:#111}
.rk span{display:flex;justify-content:space-between;gap:8px;font-size:14.5px;font-weight:600}.rk span b{font-weight:800;white-space:nowrap}
.rk em{display:block;height:9px;border-radius:5px;background:#EEEFF2;margin-top:5px;overflow:hidden}.rk em i{display:block;height:100%;width:var(--w);background:var(--b);border-radius:0 4px 4px 0;transform-origin:left;animation:stR .6s cubic-bezier(.2,.8,.2,1) both}
.st-m{display:block;width:100%;height:46px;margin-top:12px;border-radius:23px;background:#F0F1F3;color:#111;font-weight:700;font-size:14.5px}
/* двобій */
.vs{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:8px;margin-bottom:14px}
.vs>button{display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 6px;border-radius:20px;background:#F6F7F9;font-weight:700;font-size:15px;color:#111;min-width:0}
.vs>button.w{box-shadow:inset 0 0 0 2.5px var(--b)}.vs .slogo{width:66px;height:66px}.vs>button span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.vs>button small{font-weight:600;font-size:12.5px;color:#666a72}
.vs strong{font-size:30px;font-weight:800;letter-spacing:-1px;white-space:nowrap}
.du{padding:9px 0}.du p{display:grid;grid-template-columns:1fr auto 1fr;align-items:baseline;gap:8px;margin:0 0 6px;font-size:13.5px;color:#555962;text-align:center}
.du p b{font-size:16px;color:#6b6f76;font-weight:700;text-align:left}.du p b:last-child{text-align:right}.du p b.w{color:#111;font-weight:800}
.du div{display:flex;gap:3px;height:12px}.du div i{height:100%;min-width:5px;transition:flex-grow .45s cubic-bezier(.2,.8,.2,1);background:var(--b);border-radius:6px 2px 2px 6px}.du div i:last-child{border-radius:2px 6px 6px 2px}.du div i.l{opacity:.35}
.bf{margin-top:14px;padding-top:14px;border-top:1px solid #ECEDEF}.bf h3{margin:0 0 10px;font-size:14.5px;font-weight:700;text-align:center}
.bf div{display:grid;grid-template-columns:minmax(0,1fr) 64px minmax(0,1fr);align-items:center;height:21px;font-size:12.5px;color:#555962;text-align:center}
.bf i{height:15px;width:var(--w);min-width:1px;background:var(--b);border-radius:4px 0 0 4px;justify-self:end}.bf i:last-child{justify-self:start;border-radius:0 4px 4px 0}
/* діапазон */
.rgl{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:13px;color:#555962;margin-bottom:10px}.rgl span{display:flex;align-items:center;gap:7px}.rgl i{width:26px;height:3px;background:#b9bcc4;border-radius:2px}.rgl i.k{height:12px;background:#8d919b;border-radius:6px}.rgl i.o{width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 0 0 2px #8d919b}
.rg{display:grid;grid-template-columns:86px minmax(0,1fr) 42px;gap:12px;align-items:center;width:100%;height:36px;color:#111;text-align:left}
.rg>span{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rg>b{font-size:14px;font-weight:800;text-align:right}
.rg div{position:relative;height:100%;background:linear-gradient(90deg,#ECEDEF 1px,transparent 1px) 0 0/25% 100%}
.rg div i,.rg div em{position:absolute;top:50%;transform:translateY(-50%);left:var(--a);width:calc(var(--z) - var(--a))}.rg div i{height:3px;background:var(--b);opacity:.45;border-radius:2px}.rg div em{height:12px;background:var(--b);border-radius:6px;opacity:.8}
.rg .slogo{position:absolute;top:50%;left:var(--a);width:28px;height:28px;transform:translate(-50%,-50%);box-shadow:0 0 0 2px #fff,0 0 0 3px rgba(0,0,0,.14)}
.rgx{display:grid;grid-template-columns:86px minmax(0,1fr) 42px;gap:12px;font-size:12px;color:#666a72}.rgx div{position:relative;height:18px}.rgx div span{position:absolute;transform:translateX(-50%)}
/* сто знижок */
.wf{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:3px;width:100%;max-width:430px;margin:0 auto}
.wf i{font-style:normal;aspect-ratio:1;display:grid;place-items:center;font-size:clamp(15px,5.2vw,23px);line-height:1;border-radius:9px;background:#F4F5F7;transition:opacity .2s}.wf.f i:not(.on){opacity:.16}
.wl{display:flex;flex-wrap:wrap;gap:7px;margin-top:14px}.wl button{height:38px;border-radius:19px;background:#F4F5F7;padding:0 13px;font-size:13.5px;font-weight:600;color:#111}.wl button b{margin-left:5px;font-weight:800}.wl button.on{background:#111;color:#fff}
/* типи товарів */
.ty{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.ty button{display:flex;flex-direction:column;align-items:flex-start;text-align:left;background:#F6F7F9;border-radius:20px;padding:14px;color:#111;min-width:0}
.ty .e{font-size:32px;line-height:1}.ty .n{font-size:14px;font-weight:700;margin:9px 0 auto;line-height:1.25;overflow-wrap:anywhere}
.ty .v{display:flex;align-items:center;gap:8px;margin-top:12px;font-size:21px;font-weight:800;letter-spacing:-.5px;width:100%}.ty .v .slogo{width:32px;height:32px}
.ty small{font-size:12.5px;color:#666a72;margin-top:5px;font-weight:500}
/* однаковий товар */
.rn{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:14px 8px}
.rn button{display:flex;flex-direction:column;align-items:center;color:#111;min-width:0}.rn .r{position:relative;width:76px;height:76px;display:grid;place-items:center}.rn svg{position:absolute;inset:0;transform:rotate(-90deg)}.rn .slogo{width:50px;height:50px}
.rn b{font-size:18px;font-weight:800;margin-top:5px;letter-spacing:-.4px}.rn small{font-size:12.5px;color:#555962;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gp{margin-top:18px}.gp h3{margin:0 0 4px;font-size:16px;font-weight:800}
.gp>div{display:grid;grid-template-columns:58px minmax(0,1fr) auto;gap:12px;align-items:center;padding:11px 0;border-top:1px solid #ECEDEF}.gp h3+div{border:0}
.gp img,.gp .ni{width:58px;height:58px;object-fit:contain;display:grid;place-items:center;font-size:28px}.gp p{margin:0 0 7px;font-size:13.5px;font-weight:600;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.gp u{text-decoration:none;display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;font-size:14px;font-weight:700}.gp u span{display:flex;align-items:center;gap:6px;white-space:nowrap}.gp u .slogo{width:22px;height:22px}.gp u span+span{color:#666a72;font-weight:600}
.gp strong{font-size:22px;font-weight:800;letter-spacing:-.6px;white-space:nowrap}
/* дев'ятка */
.nn{display:grid;gap:10px}.nn button{display:grid;grid-template-columns:36px minmax(0,1fr) 50px;gap:11px;align-items:center;color:#111;text-align:left}
.nn div{display:flex;justify-content:space-between;font-size:20px;font-weight:800;line-height:1}.nn div i{font-style:normal;color:#dcdee3}.nn div i.on{color:#E30713}.nn b{text-align:right;font-weight:800;font-size:15px}
/* рекорди */
.rc4{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.rc4 button{text-align:left;background:#F6F7F9;border-radius:20px;padding:12px;color:#111;display:flex;flex-direction:column;min-width:0}
.rc4 .ph{background:#fff;border-radius:14px;aspect-ratio:1.15;display:grid;place-items:center;font-size:44px;overflow:hidden}.rc4 .ph img{width:88%;height:88%;object-fit:contain;grid-area:1/1}
.rc4 em{font-style:normal;font-size:12.5px;color:#555962;font-weight:600;margin-top:11px}.rc4 strong{white-space:nowrap;font-size:clamp(20px,6vw,27px);font-weight:800;letter-spacing:-.8px;line-height:1.15}.rc4 p{margin:6px 0 8px;font-size:13px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.rc4 u{text-decoration:none;display:flex;align-items:center;gap:7px;font-size:13px;font-weight:600;margin-top:auto;white-space:nowrap;overflow:hidden}.rc4 u .slogo{width:24px;height:24px}
.st-f{font-size:13px;line-height:1.5;color:#666a72;padding:4px 4px 0}
.st-s .rk{margin:0}.st-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(86px,1fr));gap:14px 6px;padding-bottom:16px}.st-g button{display:flex;flex-direction:column;align-items:center;gap:7px;font-size:13px;font-weight:600;color:#111;min-width:0}.st-g button[disabled]{opacity:.3}.st-g .slogo{position:static;width:58px;height:58px;border:0;box-shadow:0 0 0 1px rgba(0,0,0,.08)}
.st-s .slogo{position:static;width:36px;height:36px;border:0;box-shadow:0 0 0 1px rgba(0,0,0,.08)}
@media (min-width:600px){.stp .cmp-in{padding:0 clamp(16px,2vw,40px)}.ty{display:flex;flex-wrap:wrap}.ty button{flex:1 1 168px}.s0{grid-template-columns:1.5fr 1fr 1fr 1fr;align-items:end;padding:28px}.s0 .w,.s0 .z{grid-column:auto}.s0 b{font-size:clamp(24px,3.4vw,50px)}.s0 .w b{font-size:clamp(34px,5.6vw,84px)}.sc{padding:24px}.sch{margin:0 -24px 16px;padding:2px 24px}}
@media (max-width:599px){.ty button:last-child:nth-child(odd){grid-column:1/-1}}
@media (min-width:600px){.rc4 .ph{aspect-ratio:1.6}.rc4 strong{font-size:27px}}
@media (min-width:900px){.rc4{grid-template-columns:repeat(4,minmax(0,1fr))}.rc4 .ph{aspect-ratio:1.15}.sc{display:flex;flex-direction:column}.sc.s0{display:grid}.sc>.st-m{margin-top:auto}.sc>.pod{margin-bottom:12px}#stat-race .rk{margin:0 0 12px;flex:1;display:flex;flex-direction:column;justify-content:space-evenly}.sc>.nn{flex:1;align-content:space-between}#stat-range .rg{flex:1 1 36px;max-height:52px}.gp{margin-bottom:12px}.sg{grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.sg .w2{grid-column:1/-1}.sc>h2{font-size:25px}.pod{height:290px}.pod .slogo{width:66px;height:66px}.rg,.rgx{grid-template-columns:130px minmax(0,1fr) 48px}.rg>span{font-size:14px}.wf{max-width:560px}.wf i{font-size:27px}.sch{flex-wrap:wrap;overflow:visible}}
@media (prefers-reduced-motion:reduce){.stp *{animation:none!important;transition:none!important}}
`;document.head.appendChild(css);

let D=null,S=[],BY={},M="mx",ALL=false,A="АТБ",B="Сільпо",W="Сільпо",WT="",busy=false;
const nf=n=>Math.round(n).toLocaleString("uk-UA"),p1=n=>(Math.round(n*10)/10).toLocaleString("uk-UA"),g=n=>nf(n)+" ₴";
const pl=(n,a,b,c)=>nf(n)+" "+rdPl(n,a,b,c),goods=n=>pl(n,"товар","товари","товарів");
const nm=s=>{const x=SBY[s]||{};return x.t||x.l||s},col=s=>BC(SBY[s]),ink=s=>DK(SBY[s])?"#111":"#fff";
const lg=s=>`<span class="slogo" style="--c:${SBY[s].c||"#fff"}">${logoHtml(SBY[s])}</span>`;
const go=s=>`onclick="STATS.open('${SBY[s].k}')"`;
const ph=u=>u&&!badImg(u)?`<img src="${esc(thumb(u))}" alt="" loading="lazy" onerror="this.onerror=null;this.src=this.dataset.o" data-o="${esc(u)}">`:'<span class="ni">🛍</span>';
const sameOn=()=>!cmpOff()&&D.same&&(D.same.st||[]).length>1;

// рейтинг: назва, значення, підпис, чи треба щонайменше MIN товарів
const RK={mx:["Найбільша знижка",x=>x.mx,v=>"−"+v+"%"],av:["Середня знижка",x=>x.av,v=>"−"+p1(v)+"%",1],half:["Від −50%",x=>x.d50/x.n*100,v=>(v&&v<1?"<1":nf(v))+"%",1],
 n:["Товарів зі знижкою",x=>x.n,nf],sv:["Економія на товарі",x=>x.sv,g,1],lt:["Товари до 50 ₴",x=>x.lt50,nf]};
const RT={mx:"Найбільша знижка, яку зараз можна знайти в магазині",av:"Середня знижка серед акційних товарів магазину",half:"Яка частина акційних товарів подешевшала вдвічі або більше",
 n:"Скільки акційних товарів магазину є в нашій базі",sv:"Скільки гривень у середньому економиш на одному товарі",lt:"Скільки акційних товарів коштує не більш як 50 ₴"};
function race(){const N=innerWidth<900?8:13,[,f,t,m]=RK[M],L=S.filter(x=>!m||x.n>=MIN).sort((a,b)=>f(b)-f(a)||b.n-a.n),mx=f(L[0])||1,top=L.slice(0,3),rest=L.slice(3,ALL?99:N);
 const ord=[top[1],top[0],top[2]].filter(Boolean);
 return `<h2>Хто попереду</h2><p>${RT[M]}</p><div class="sch">${Object.keys(RK).map(k=>`<button class="${k===M?"on":""}" aria-pressed="${k===M}" onclick="STATS.metric('${k}')">${RK[k][0]}</button>`).join("")}</div>
 <div class="pod">${ord.map(x=>{const i=top.indexOf(x);return `<button ${go(x.s)}>${lg(x.s)}<b>${esc(nm(x.s))}</b><i class="st-n" style="--h:${Math.max(50,Math.round(f(x)/mx*(innerWidth<900?128:176)))}px;--b:${col(x.s)};--t:${ink(x.s)}">${t(f(x))}<small>${i+1} місце</small></i></button>`}).join("")}</div>
 <div class="rk">${rows(rest,f,t,mx)}</div>${L.length>N?`<button class="st-m" onclick="STATS.all()">${ALL?"Згорнути":"Показати всі "+pl(L.length,"магазин","магазини","магазинів")}</button>`:""}`}
const rows=(L,f,t,mx)=>L.map(x=>`<button ${go(x.s)}>${lg(x.s)}<div><span>${esc(nm(x.s))}<b class="st-n">${t(f(x))}</b></span><em><i style="--w:${f(x)?Math.max(1.5,f(x)/mx*100):0}%;--b:${col(x.s)}"></i></em></div></button>`).join("");

// двобій: [назва, значення, підпис, 1 — менше краще]
function duelRows(){const sm=s=>(D.same.st||[]).find(x=>x.s===s),a=sm(A),b=sm(B),L=[["Середня знижка",x=>x.av,v=>"−"+p1(v)+"%"],["Найбільша знижка",x=>x.mx,v=>"−"+v+"%"],["Знижки від −50%",x=>x.d50/x.n*100,RK.half[2]],
  ["Акційних товарів",x=>x.n,nf],["Типів товарів",x=>x.ty,nf],["Типова ціна",x=>x.mp,g,1]];
 if(sameOn()&&a&&b&&a.n>=MIN&&b.n>=MIN)L.push(["Однаковий товар дешевший",x=>{const y=sm(x.s);return y.win/y.n*100},v=>nf(v)+"%"]);return L}
function duel(){const a=BY[A],b=BY[B];let wa=0,wb=0;
 const R=duelRows().map(([t,f,k,less])=>{const x=f(a),y=f(b),same=k(x)===k(y),w=same?0:(x>y)!==!!less?1:2;w===1?wa++:w===2&&wb++;const q=x+y||1;
  return `<div class="du"><p><b class="st-n ${w===1?"w":""}">${k(x)}</b><span>${t}</span><b class="st-n ${w===2?"w":""}">${k(y)}</b></p><div><i class="${w===2?"l":""}" style="flex:${x/q||.01} 1 0;--b:${col(A)}"></i><i class="${w===1?"l":""}" style="flex:${y/q||.01} 1 0;--b:${col(B)}"></i></div></div>`}).join("");
 const sh=x=>x.h.map(v=>v/x.n*100),ha=sh(a),hb=sh(b),m=Math.max(...ha,...hb);
 const side=(s,w,i)=>`<button class="${w?"w":""}" style="--b:${col(s)}" onclick="STATS.pick(${i})" aria-label="Змінити магазин: ${esc(nm(s))}">${lg(s)}<span>${esc(nm(s))}</span><small>змінити</small></button>`;
 return `<h2>Двобій магазинів</h2><p>Обери двох суперників і подивись, хто виграє більше раундів</p><div class="vs">${side(A,wa>wb,0)}<strong class="st-n">${wa} : ${wb}</strong>${side(B,wb>wa,1)}</div>${R}
 <div class="bf"><h3>Які знижки трапляються частіше</h3>${ha.map((v,i)=>v||hb[i]?`<div title="${esc(nm(A))}: ${p1(v)}%, ${esc(nm(B))}: ${p1(hb[i])}%"><i style="--w:${v/m*100}%;--b:${col(A)}"></i>${i?`−${i}0…${i}9`:"до −9"}%<i style="--w:${hb[i]/m*100}%;--b:${col(B)}"></i></div>`:"").join("")}</div>
 <button class="st-m" onclick="STATS.rnd()">🎲 Інша пара</button>`}

function range(){return `<h2>Від найменшої до найбільшої</h2><p>Які знижки бувають у кожному магазині. Праворуч найбільша.</p>
 <div class="rgl"><span><i></i>увесь діапазон</span><span><i class="k"></i>більшість знижок</span><span><i class="o"></i>посередині</span></div>
 ${[...S].sort((a,b)=>b.md-a.md||b.mx-a.mx).map(x=>`<button class="rg" ${go(x.s)} title="${esc(nm(x.s))}: від −${x.mn}% до −${x.mx}%, більшість −${x.p10}…${x.p90}%, посередині −${x.md}%"><span>${esc(nm(x.s))}</span><div style="--b:${col(x.s)}"><i style="--a:${x.mn}%;--z:${x.mx}%"></i><em style="--a:${x.p10}%;--z:${Math.max(x.p90,x.p10+1)}%"></em><span style="--a:${x.md}%;position:absolute;inset:0">${lg(x.s)}</span></div><b class="st-n">−${x.mx}%</b></button>`).join("")}
 <div class="rgx"><span></span><div>${[0,25,50,75].map(v=>`<span style="left:${v}%">${v?`−${v}%`:0}</span>`).join("")}</div></div>`}

// 100 знижок магазину: частки типів округлюємо так, щоб разом було рівно 100
function hundred(s){const L=[];D.types.forEach(t=>{const x=t.st.find(y=>y[0]===s);if(x&&TY[t.t])L.push([t.t,x[1]])});const n=BY[s].n,o=n-L.reduce((a,x)=>a+x[1],0);if(o>0)L.push(["",o]);
 const Q=L.map(([t,c])=>({t,v:Math.floor(c/n*100),r:c/n*100%1}));let k=100-Q.reduce((a,x)=>a+x.v,0);[...Q].sort((a,b)=>b.r-a.r).forEach(x=>{if(k>0){x.v++;k--}});
 return Q.filter(x=>x.v).sort((a,b)=>!a.t-!b.t||b.v-a.v)}
function waffle(){const L=S.filter(x=>x.n>=50),Q=hundred(W),e=t=>t?TY[t][0]:"🛍",t1=Q.find(x=>x.t);
 return `<h2>На що дають знижки</h2><p>Якби в магазині було рівно 100 акційних товарів. У ${esc(nm(W))} найбільше: ${t1?TY[t1.t][1].toLowerCase():"різне"}.</p>
 <div class="sch">${L.map(x=>`<button class="lg ${x.s===W?"on":""}" aria-pressed="${x.s===W}" onclick="STATS.waf(${S.indexOf(x)})">${lg(x.s)}${esc(nm(x.s))}</button>`).join("")}</div>
 <div class="wf ${WT?"f":""}" aria-hidden="true">${Q.map(x=>`<i class="${WT===(x.t||"-")?"on":""}">${e(x.t)}</i>`.repeat(x.v)).join("")}</div>
 <div class="wl">${Q.map(x=>`<button class="${WT===(x.t||"-")?"on":""}" onclick="STATS.wt('${x.t||"-"}')">${e(x.t)} ${x.t?TY[x.t][1]:"Інше"}<b class="st-n">${x.v}</b></button>`).join("")}</div>`}

const tyL=t=>t.st.filter(x=>BY[x[0]]&&x[1]>=MINT).sort((a,b)=>b[2]-a[2]);
function types(){return `<h2>Хто найщедріший на кожен товар</h2><p>Магазин із найбільшою середньою знижкою. Натисни, щоб побачити решту.</p><div class="ty">${D.types.map((t,i)=>{const L=tyL(t);if(!TY[t.t]||!L.length)return "";const x=L[0];
  return `<button onclick="STATS.type(${i})"><span class="e">${TY[t.t][0]}</span><span class="n">${TY[t.t][1]}</span><span class="v st-n">${lg(x[0])}−${nf(x[2])}%</span><small>${esc(nm(x[0]))}</small></button>`}).join("")}</div>`}

function same(){const L=D.same.st.filter(x=>BY[x.s]&&x.n>=MIN).map(x=>({...x,p:x.win/x.n*100})).sort((a,b)=>b.p-a.p),c=2*Math.PI*35;
 return `<h2>Той самий товар, інша ціна</h2><p>Як часто магазин має найнижчу ціну, коли такий самий товар продають і в інших. Порівняли ${goods(D.same.n)}.</p>
 <div class="rn">${L.map(x=>`<button ${go(x.s)} title="Порівняли ${goods(x.n)}"><span class="r"><svg viewBox="0 0 76 76"><circle cx="38" cy="38" r="35" fill="none" stroke="#ECEDEF" stroke-width="6"/><circle cx="38" cy="38" r="35" fill="none" stroke="${col(x.s)}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${c*x.p/100} ${c}"/></svg>${lg(x.s)}</span><b class="st-n">${nf(x.p)}%</b><small>${esc(nm(x.s))}</small></button>`).join("")}</div>
 <div class="gp"><h3>Найбільша різниця в ціні</h3>${(D.same.gap||[]).filter(x=>SBY[x.sl]&&SBY[x.sh]).slice(0,5).map(x=>`<div>${ph(x.image)}<span><p>${esc(x.title)}</p><u class="st-n"><span>${lg(x.sl)}${money(x.lo)} ₴</span><span>${lg(x.sh)}${money(x.hi)} ₴</span></u></span><strong class="st-n">×${p1(x.hi/x.lo)}</strong></div>`).join("")}</div>
 <button class="st-m" onclick="STATS.cmp()">⚖️ Порівняти ціни</button>`}

function nine(){const L=S.filter(x=>x.n>=MIN).map(x=>({s:x.s,p:x.nine/x.n*100})).sort((a,b)=>b.p-a.p),Q=L.length>9&&innerWidth<900?[...L.slice(0,5),...L.slice(-4)]:L,h=L[0],l=L[L.length-1];
 return `<h2>Магія дев'ятки</h2><p>Скільки цін закінчується на 9 або на 90 копійок і більше. ${esc(nm(h.s))}: ${nf(h.p)}%, а ${esc(nm(l.s))}: лише ${nf(l.p)}%.</p>
 <div class="nn">${Q.map(x=>`<button ${go(x.s)} aria-label="${esc(nm(x.s))}: ${nf(x.p)}%">${lg(x.s)}<div>${Array.from({length:10},(_,i)=>`<i class="${i<Math.round(x.p/10)?"on":""}">9</i>`).join("")}</div><b class="st-n">${nf(x.p)}%</b></button>`).join("")}</div>`}

function records(){const I=D.items||{},c=(k,t,v)=>{const r=I[(D.rec||{})[k]];return r&&SBY[r.store]?`<button onclick="STATS.item('${k}')"><span class="ph">${ph(r.image)}</span><em>${t}</em><strong class="st-n">${v(r)}</strong><p>${esc(r.name)}</p><u>${lg(r.store)}${esc(nm(r.store))}</u></button>`:""};
 return `<h2>Рекорди</h2><p>Найнезвичайніші акційні товари просто зараз</p><div class="rc4">${c("pct","Найбільша знижка",r=>"−"+r.discount+"%")}${c("uah","Найбільша економія",r=>g(r.old_price-r.new_price))}${c("cheap","Найдешевший",r=>money(r.new_price)+" ₴")}${c("dear","Найдорожчий",r=>g(r.new_price))}</div>`}

const mln=n=>n>=1e6?p1(n/1e6)+" млн ₴":g(n);
function hero(){const n=S.reduce((a,x)=>a+x.n,0),m=[...S].sort((a,b)=>b.mx-a.mx)[0];
 return `<div class="w"><b class="st-n">${nf(n)}</b><span>товарів зі знижкою у ${S.length} ${S.length%10===1&&S.length%100!==11?"магазині":"магазинах"}</span></div><div><b class="st-n">−${p1(S.reduce((a,x)=>a+x.av*x.n,0)/n)}%</b><span>середня знижка</span></div><div><b class="st-n">−${m.mx}%</b><span>найбільша, ${esc(nm(m.s))}</span></div><div class="z"><b class="st-n">${mln(S.reduce((a,x)=>a+x.ssum,0))}</b><span>заощадиш, якщо купити все по одному</span></div>`}

const SEC=[["s0",hero,1],["race",race],["duel",duel],["range",range],["waf",waffle],["ty",types,1],["same",same],["nine",nine],["rec",records,1]];
const box=()=>$("statIn");
function draw(k){const s=SEC.find(x=>x[0]===k),e=$("stat-"+k);if(!e)return;const c=e.querySelector(".sch"),x=c?c.scrollLeft:0;e.innerHTML=s[1]();const n=e.querySelector(".sch");if(n)n.scrollLeft=x}
function render(){box().innerHTML=`<div class="sg">${SEC.filter(x=>x[0]!=="same"||sameOn()).map(([k,f,w])=>`<section class="sc ${k==="s0"?"s0":""} ${w||(k==="nine"&&!sameOn())?"w2":""}" id="stat-${k}">${f()}</section>`).join("")}</div>
 <p class="st-f">Рахуємо товари зі знижкою, які є в нашій базі, станом на ${new Date(D.at).toLocaleString("uk-UA",{timeZone:"Europe/Kyiv",day:"numeric",month:"long",hour:"2-digit",minute:"2-digit"})}. Це не весь асортимент магазинів. Тип товару визначаємо за назвою, тож інколи можемо помилитися. Магазини, де менш як ${MIN} акційних товарів, не змагаються за середні показники.</p>`}
async function load(){if(busy)return;busy=true;box().innerHTML='<div class="cmp-e">Рахую знижки…</div>';
 try{const r=await fetch("/api/shopstats?v="+encodeURIComponent(DBV||""));if(!r.ok)throw r.status;D=await r.json();
  S=(D.stores||[]).filter(x=>SBY[x.s]&&!SBY[x.s].soon);if(S.length<2)throw 0;
  BY={};S.forEach(x=>{BY[x.s]=x;x.ty=D.types.filter(t=>t.st.some(y=>y[0]===x.s&&y[1]>=3)).length});
  const big=S.map(x=>x.s);if(!BY[A])A=big.find(x=>x!==B);if(!BY[B])B=big.find(x=>x!==A);if(!BY[W])W=big[0];
  for(const k in D.items||{})if(!BYK.has(k)){const r=D.items[k];BYK.set(k,sbRow(r))}
  render()}
 catch(e){D=null;box().innerHTML='<div class="cmp-e">Не вдалося завантажити статистику<button onclick="STATS.show()">Спробувати ще</button></div>'}
 busy=false}

window.STATS={show(){D?render():load()},
 metric(k){M=k;draw("race")},all(){ALL=!ALL;draw("race")},
 open(k){statLeave();enterStore(k,null)},cmp(){statLeave();openCmp()},
 item(k){openProduct(D.rec[k])},prod(k){openProduct(k)},
 waf(i){W=S[i].s;WT="";draw("waf")},wt(t){WT=WT===t?"":t;draw("waf")},
 rnd(){const L=S.filter(x=>x.n>=MIN).map(x=>x.s),r=()=>L[Math.floor(Math.random()*L.length)];const o=A+B;for(let i=0;i<30;i++){A=r();B=r();if(A!==B&&A+B!==o&&SBY[A].g===SBY[B].g)break}if(A===B)B=L.find(x=>x!==A);draw("duel")},
 pick(i){const o=i?A:B;sheet(`<div class="sh-h"><h3>Обери магазин</h3><button class="xbtn" onclick="closeSheet()" aria-label="Закрити">✕</button></div><div class="sh-b"><div class="st-g">${S.map((x,j)=>`<button ${x.s===o?"disabled":""} onclick="STATS.set(${i},${j})">${lg(x.s)}${esc(nm(x.s))}</button>`).join("")}</div></div>`)},
 set(i,j){i?B=S[j].s:A=S[j].s;closeSheet();draw("duel")},
 type(i){const t=D.types[i],L=tyL(t),r=(D.items||{})[t.top];sheet(`<div class="sh-h"><h3>${TY[t.t][0]} ${TY[t.t][1]}</h3><button class="xbtn" onclick="closeSheet()" aria-label="Закрити">✕</button></div>
  <div class="sh-b st-s"><p class="al-n">Середня знижка в кожному магазині. Усього ${goods(t.n)}.</p><div class="rk">${L.map(x=>`<button onclick="closeSheet();STATS.open('${SBY[x[0]].k}')">${lg(x[0])}<div><span>${esc(nm(x[0]))}<b class="st-n">−${p1(x[2])}%</b></span><em><i style="--w:${x[2]/L[0][2]*100}%;--b:${col(x[0])}"></i></em></div></button>`).join("")}</div>
  ${r&&SBY[r.store]?`<button class="btn" style="margin:14px 0" onclick="STATS.prod(this.dataset.k)" data-k="${esc(r.key)}">Показати товар зі знижкою −${r.discount}%</button>`:""}</div>`)}};
})();
