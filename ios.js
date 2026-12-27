/* Перемикач, повзунок «від — до» (з файлу toggle.html) і гнучкі кнопки (з файлу button.html), обидва файли дав Ваня. Спільне для сайту й адмінки.
   <ios-sw> стоїть у кнопці role=switch або в <label class="sw"> поруч із input: стан бере звідти, натискання й перетягування віддає туди ж.
   <ios-range> стоїть поруч із двома input[type=range]: значення живуть у них, після зміни з коду викликати .sync() */
(()=>{
// soft: 1 стає одразу, 0.8 як у Apple, 0.2 хитається, як желе
const N={off:24,on:24,pressed:36,force:380,soft:.8,stretch:.15,wide:1.5,track:64,way:24};
const css=document.createElement("style");css.textContent=`
ios-sw,ios-range{--page:#fff;position:relative;display:block;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}
ios-sw{--width:64px;--height:28px;--color:#34c759;--grey:#dcdce1;--on:0;--tint:color-mix(in srgb,var(--color) calc(var(--on)*100%),var(--grey));flex:none;width:64px;height:28px;border-radius:99px;background:var(--tint);cursor:pointer;touch-action:pan-y}
ios-sw::after{content:"";position:absolute;inset:-9px -6px}
label>input:has(+ios-sw){touch-action:pan-y}
:focus-visible>ios-sw,input:focus-visible+ios-sw{outline:3px solid #007aff;outline-offset:3px}
ios-range{--color:#007aff;--grey:#d9d9de;--tint:rgb(0 40 80/.04);--height:6px;height:30px;touch-action:none;cursor:pointer}
ios-range::after{content:"";position:absolute;inset:-7px -8px}
.ios-t{position:absolute;left:var(--left,0);top:50%;translate:0 -50%}
.ios-t,.ios-in{width:var(--width);height:var(--height);border-radius:99px;background:var(--tint)}
ios-range .ios-t,ios-range .ios-in{background:var(--grey)}
ios-range .ios-t::before,ios-range .ios-in::before{content:"";position:absolute;top:0;bottom:0;left:calc(var(--a) - 3px);width:calc(var(--b) - var(--a) + 6px);border-radius:99px;background:var(--color)}
.ios-b{position:absolute;left:0;top:50%;translate:calc(var(--at) - 50%) -50%;width:var(--w);height:var(--h);border-radius:99px;overflow:hidden;background:var(--page);
 box-shadow:0 0 0 .75px rgb(60 80 80/calc(.09*var(--clear))),0 2px 8px rgb(0 0 0/.13),0 6px 18px color-mix(in srgb,var(--color) calc(var(--clear)*14%),transparent)}
/* доріжка всередині кульки трохи стиснута, тому здається, що дивишся крізь лінзу */
.ios-in{position:absolute;left:50%;top:50%;translate:0 -50%;scale:.8;transform-origin:0 50%;transform:translateX(calc(var(--at)*-1))}
ios-range .ios-in{scale:.9}
.ios-b::before{content:"";position:absolute;z-index:1;inset:0;background:#fff;opacity:calc(1 - var(--clear))}
.ios-b::after{content:"";position:absolute;z-index:2;inset:0;border-radius:99px;opacity:var(--clear);background:rgb(0 0 0/.03);
 box-shadow:inset 0 1px 1.5px rgb(0 40 20/.5),inset 0 -1px 1px rgb(255 255 255/.6),inset 0 0 .6px 1.8px var(--tint),inset 0 4px 5px rgb(0 40 20/.08)}
ios-sw,.ios-t,.ios-in,.ios-b,.ios-b::after{corner-shape:superellipse(1.17)}`;
document.head.appendChild(css);

const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),rubber=(d,max)=>max*d/(Math.abs(d)+max*1.4);
// пружина: x де зараз, to куди треба
function spring(x,force,soft){const s={x,to:x,speed:0};s.tune=(f,q)=>{s.force=f;s.brake=2*q*Math.sqrt(f)};s.tune(force,soft);
 s.step=dt=>{s.speed+=(s.to-s.x)*s.force*dt;s.x+=s.speed*dt;s.speed-=s.speed*s.brake*dt};return s}
function ball(x){const go=spring(x,N.force,N.soft),size=spring(24,700,N.soft),clear=spring(0,500,1),wave=spring(0,330,.34);
 const el=document.createElement("span");el.className="ios-b";el.innerHTML='<span class="ios-in"></span>';
 const b={el,go,size,clear,wave,all:[go,size,clear,wave],held:false,way:0,start:0};
 b.press=()=>{size.to=N.pressed;clear.to=1};
 b.step=dt=>{if(!b.held&&Math.abs(go.to-go.x)<.3){size.to=N.on;clear.to=0}
  wave.to=N.stretch*Math.min(1.2,Math.abs(go.speed)*b.way/230);for(const s of b.all)s.step(dt)};
 b.paint=at=>{const e=wave.x,S=el.style;S.setProperty("--w",size.x*N.wide*(1+e)+"px");S.setProperty("--h",size.x/(1+e)+"px");S.setProperty("--clear",clamp(clear.x));S.setProperty("--at",(at??b.start+go.x*b.way)+"px")};
 return b}
const live=new Set(),calm=matchMedia("(prefers-reduced-motion:reduce)");let last=0;
function wake(u){if(!live.size){last=performance.now();requestAnimationFrame(tick)}live.add(u)}
function tick(now){const dt=Math.min(.05,Math.max(0,now-last)/1000);last=now;
 for(const u of live){if(!u.isConnected){live.delete(u);continue}
  const S=u.springs(),held=u.balls.some(b=>b.held);
  for(let i=0;i<4;i++){u.balls.forEach(b=>b.step(dt/4));if(u.edge)u.edge.step(dt/4)}
  if(calm.matches&&!held)for(const s of S){s.x=s.to;s.speed=0}
  if(!held&&S.every(s=>Math.abs(s.to-s.x)+Math.abs(s.speed)/60<.002)){for(const s of S){s.x=s.to;s.speed=0}live.delete(u)}
  u.paint()}
 if(live.size)requestAnimationFrame(tick)}

customElements.define("ios-sw",class extends HTMLElement{
 connectedCallback(){if(this.balls)return;const R=this.getRootNode();if(R!==document&&R.appendChild&&!R.iosCss){R.iosCss=1;R.appendChild(css.cloneNode(true))}      // меню теплової карти живе в тіньовому дереві
  const inp=this.previousElementSibling&&this.previousElementSibling.matches("input")?this.previousElementSibling:null,host=this.host=inp||this.closest("[role=switch]")||this.parentElement;
  this.state=()=>inp?inp.checked:host.getAttribute("aria-checked")==="true";
  const b=ball(this.state()?1:0);b.way=N.way;b.start=(N.track-N.way)/2;this.balls=[b];this.append(b.el);this.setAttribute("aria-hidden","true");
  this.springs=()=>b.all;this.paint=()=>{this.style.setProperty("--on",clamp(b.go.x));b.paint()};
  const sync=()=>{const v=this.state()?1:0;if(!b.held&&b.go.to!==v){b.press();b.go.to=v;wake(this)}};
  if(inp){inp.addEventListener("change",sync);const d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"checked");
   Object.defineProperty(inp,"checked",{configurable:true,get(){return d.get.call(this)},set(v){d.set.call(this,v);sync()}})}
  else new MutationObserver(sync).observe(host,{attributes:true,attributeFilter:["aria-checked"]});
  // палець: торкання збільшує кульку, перетягування веде її, а перемикає завжди справжня кнопка своїм натисканням
  let f=null,eat=0;const near=e=>{const r=this.getBoundingClientRect();return e.clientX>r.left-8&&e.clientX<r.right+8&&e.clientY>r.top-10&&e.clientY<r.bottom+10};
  const area=inp?host.parentElement:host;
  area.addEventListener("pointerdown",e=>{if(e.button||!e.isPrimary||host.disabled)return;b.press();wake(this);b.held=true;f={id:e.pointerId,x:e.clientX,from:b.go.x,mv:false,on:near(e),k:this.getBoundingClientRect().width/N.track||1};
   if(f.on)try{area.setPointerCapture(e.pointerId)}catch(x){}});
  area.addEventListener("pointermove",e=>{if(!f||!f.on||e.pointerId!==f.id)return;const d=(e.clientX-f.x)/f.k;if(!f.mv&&Math.abs(d)>3){f.mv=true;b.go.tune(2400,1)}
   if(f.mv){const v=f.from+d/b.way;b.go.to=clamp(v)+rubber(v-clamp(v),.16);wake(this)}});
  const end=ok=>e=>{if(!f||e.pointerId!==f.id)return;const mv=f.mv,want=b.go.x>.5;f=null;b.held=false;b.go.tune(N.force,N.soft);
   if(mv){eat=performance.now();if(ok&&want!==this.state())host.click();b.go.to=this.state()?1:0}wake(this)};
  area.addEventListener("pointerup",end(true));area.addEventListener("pointercancel",end(false));area.addEventListener("lostpointercapture",end(false));
  // після перетягування браузер ще шле звичайне натискання: воно перемкнуло б назад
  area.addEventListener("click",e=>{if(e.isTrusted&&performance.now()-eat<350){e.preventDefault();e.stopImmediatePropagation()}},true);
  this.paint()}
});

customElements.define("ios-range",class extends HTMLElement{
 connectedCallback(){if(this.balls)return;
  const I=this.inputs=[...this.parentElement.querySelectorAll("input[type=range]")].slice(0,2),val=i=>(I[i].value-I[i].min)/(I[i].max-I[i].min);
  const t=document.createElement("div");t.className="ios-t";const B=this.balls=[0,1].map(i=>{const b=ball(val(i));b.start=3;b.go.tune(900,1);t.append(b.el);return b});this.append(t);this.setAttribute("aria-hidden","true");
  const edge=this.edge=spring(0,300,.62);this.springs=()=>[...B[0].all,...B[1].all,edge];
  let W=0;const fit=()=>{W=this.clientWidth;B.forEach(b=>b.way=W-6);this.paint()};
  // біля краю доріжка тягнеться, як гумка, і тоншає
  this.paint=()=>{const o=edge.x,l=Math.min(o,o*.3),r=Math.max(o,o*.3),at=B.map(b=>{const pull=o<0?1-b.go.x:b.go.x;return b.start+b.go.x*b.way+o*pull-l}),S=this.style;
   S.setProperty("--left",l+"px");S.setProperty("--width",W+r-l+"px");S.setProperty("--height",6-Math.abs(o)/7+"px");S.setProperty("--a",at[0]+"px");S.setProperty("--b",Math.max(at[0],at[1])+"px");B.forEach((b,i)=>b.paint(at[i]))};
  this.sync=()=>{B.forEach((b,i)=>b.go.to=val(i));wake(this)};
  I.forEach((x,i)=>{x.addEventListener("input",()=>this.sync());x.addEventListener("focus",()=>{if(x.matches(":focus-visible"))B[i].el.style.outline="3px solid #007aff"});x.addEventListener("blur",()=>B[i].el.style.outline="")});
  let f=null;const put=(i,v)=>{const x=I[i],o=val(1-i);v=clamp(v,i?o:0,i?1:o);const n=String(Math.round(+x.min+v*(x.max-x.min)));if(x.value===n)return;x.value=n;x.dispatchEvent(new Event("input",{bubbles:true}))};
  const grab=i=>{const b=B[i];f.i=i;b.held=true;b.press();b.go.tune(5000,1);b.el.style.zIndex=1;B[1-i].el.style.zIndex=0;f.from=b.go.to};
  this.addEventListener("pointerdown",e=>{if(e.button||!e.isPrimary)return;try{this.setPointerCapture(e.pointerId)}catch(x){}
   const x=e.clientX-this.getBoundingClientRect().left,at=B.map(b=>b.start+b.go.x*b.way),d=at.map(a=>Math.abs(a-x));f={id:e.pointerId,x:e.clientX,i:-1,was:I.map(q=>q.value)};
   // кульки стоять разом: яку взяли, видно з того, куди потягнули
   if(at[1]-at[0]<30&&Math.min(...d)<34){B.forEach(b=>b.press());wake(this);return}
   const i=d[0]<d[1]?0:1;grab(i);if(d[i]>30){put(i,(x-3)/B[i].way);f.from=val(i)}wake(this)});
  this.addEventListener("pointermove",e=>{if(!f||e.pointerId!==f.id)return;const dx=e.clientX-f.x;if(f.i<0){if(Math.abs(dx)<3)return;grab(dx<0?0:1)}
   const v=f.from+dx/B[f.i].way;put(f.i,v);const out=v<0&&!f.i?v:v>1&&f.i?v-1:0;edge.to=rubber(out*B[f.i].way,14);wake(this)});
  const end=e=>{if(!f||e.pointerId!==f.id)return;const g=f;f=null;edge.to=0;B.forEach(b=>{b.held=false;b.go.tune(900,1)});I.forEach((x,i)=>{if(x.value!==g.was[i])x.dispatchEvent(new Event("change",{bubbles:true}))});wake(this)};
  ["pointerup","pointercancel","lostpointercapture"].forEach(n=>this.addEventListener(n,end));
  this.addEventListener("touchstart",e=>e.stopPropagation(),{passive:true});       // щоб шторка не поїхала за пальцем
  new ResizeObserver(fit).observe(this);fit()}
});

/* ── гнучкі кнопки: під пальцем ростуть на пружині, тягнуться за ним, а світло йде слідом. Колір і розмір у кожної свої.
   Щоб додати кнопку, досить дописати її сюди */
const FLEX=".search .sgo,.top .round,#groups button,.sheet .qty button,.sheet .ctot .btn,.sheet .xbtn,.sheet .prgo,.sch button";
const fcss=document.createElement("style");fcss.textContent=`
:is(${FLEX}){-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none}
:is(.search .sgo,.top .round,.sheet .ctot .btn,.sheet .prgo){touch-action:none}
.search .sgo:active{transform:none}
:is(.search .sgo,#groups button.on,.sheet .ctot .btn:not(.lt),.sheet .prgo,.sch button.on){box-shadow:inset 0 .5px rgb(255 255 255/.6),inset 0 -.5px rgb(255 255 255/.35)}
.sheet .qty button{border-radius:50%}
/* запас, щоб рядок, який гортається, не обрізав збільшену кнопку */
#groups.chips{padding-bottom:10px;margin-bottom:-10px}.sch.sch{padding-top:9px;padding-bottom:9px;margin-top:-7px;margin-bottom:9px}
.flexing{z-index:2;will-change:translate,scale}.flexing:not(.sgo,.round){position:relative}`;
document.head.appendChild(fcss);
const F=new Set();let hold=null,ft=0;
const fs=()=>({at:0,to:0,speed:0}),fstep=s=>{s.speed+=(s.to-s.at)*.005-s.speed*.06;s.at+=s.speed};
const fkey=b=>b.id||b.getAttribute("onclick")||Object.values(b.dataset).join()||b.textContent.replace(/[\d\s✓]+/g,"");
function flex(b){for(const f of F)if(f.b===b)return f;
 const f={b,key:fkey(b),box:(b.parentElement.closest("[id]")||document.body).id,p:fs(),x:fs(),y:fs(),lx:"50%",ly:"50%"};dress(f);if(!F.size){ft=performance.now();requestAnimationFrame(flow)}F.add(f);return f}
// світло на світлій кнопці має бути сильнішим, інакше його не видно
function dress(f){const s=getComputedStyle(f.b),c=(s.backgroundColor.match(/[\d.]+/g)||[]).map(Number);f.lit=s.backgroundImage==="none"?((c[0]*.3+c[1]*.59+c[2]*.11)>170||c[3]===0?.85:.28):0;f.b.classList.add("flexing")}
function strip(f){f.b.classList.remove("flexing");for(const k of ["translate","scale","background-image"])f.b.style.removeProperty(k)}
function flow(now){now=Math.max(now,ft);let n=Math.min(25,(now-ft)/4|0);ft=now-(now-ft)%4;
 for(const f of F){
  if(!f.b.isConnected){                                   // сторінка перемалювала кнопку після натискання: рух продовжує нова
   const box=f.box&&document.getElementById(f.box),b=box&&[...box.querySelectorAll(FLEX)].find(x=>fkey(x)===f.key);if(!b){F.delete(f);if(hold&&hold.f===f)hold=null;continue}f.b=b;dress(f)}
  for(let i=0;i<n;i++){fstep(f.p);fstep(f.x);fstep(f.y)}
  if(calm.matches){f.x.at=f.y.at=0;f.p.at=f.p.to*.3}
  if(!(hold&&hold.f===f)&&[f.p,f.x,f.y].every(s=>Math.abs(s.at)+Math.abs(s.speed)*20<.01)){strip(f);F.delete(f);continue}
  const w=f.b.offsetWidth||1,g=1+f.p.at*Math.min(20/w,.16),l=1+(Math.abs(f.x.at)-Math.abs(f.y.at))*1.2/Math.max(w,60),S=f.b.style;
  S.translate=`${f.x.at.toFixed(2)}px ${f.y.at.toFixed(2)}px`;S.scale=`${(g*l).toFixed(4)} ${(g/l).toFixed(4)}`;
  if(f.lit)S.backgroundImage=`radial-gradient(circle at ${f.lx} ${f.ly},rgb(255 255 255/${(clamp(f.p.at)*f.lit).toFixed(3)}),transparent ${Math.min(150,Math.max(50,w))}px)`}
 if(F.size)requestAnimationFrame(flow)}
const lamp=(f,e)=>{const r=f.b.getBoundingClientRect();if(r.width){f.lx=((e.clientX-r.left)/r.width*100).toFixed(1)+"%";f.ly=((e.clientY-r.top)/r.height*100).toFixed(1)+"%"}};
const drop=e=>{if(!hold||e&&e.pointerId!==hold.id)return;const f=hold.f;hold=null;f.p.to=f.x.to=f.y.to=0};
addEventListener("pointerdown",e=>{if(e.button||!e.isPrimary||!e.target.closest)return;const b=e.target.closest(FLEX);if(!b||b.disabled)return;drop();const f=flex(b);hold={f,id:e.pointerId,x:e.clientX,y:e.clientY};f.p.to=1;lamp(f,e)},{capture:true,passive:true});
addEventListener("pointermove",e=>{if(!hold||e.pointerId!==hold.id)return;const f=hold.f;lamp(f,e);f.x.to=8*Math.tanh((e.clientX-hold.x)/90);f.y.to=8*Math.tanh((e.clientY-hold.y)/90)},{capture:true,passive:true});
for(const n of ["pointerup","pointercancel"])addEventListener(n,drop,{capture:true,passive:true});addEventListener("blur",()=>drop());
})();
