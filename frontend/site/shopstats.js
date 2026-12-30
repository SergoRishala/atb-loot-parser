// Сторінка «Статистика» (#stats, кнопка tStats у доку). Файл вантажиться, лише коли її відкрили.
// Усі числа вже пораховані в базі (supabase_shopstats.sql → /api/shopstats), тут тільки малюємо.
(()=>{
const TY=TYPES;                              // типи товарів: назви й емодзі в mobile.html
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
.s0 .bar{grid-column:1/-1;display:flex;gap:4px;height:14px;margin-bottom:-6px}.s0 .bar i{min-width:4px;border-radius:7px;background:#c7f36b;flex:var(--f) 1 0}.s0 .bar i+i{background:#8f86b8}
.s0 .k::before{content:"";display:inline-block;width:10px;height:10px;border-radius:4px;background:var(--b);margin-right:7px}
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
.rk{margin-top:12px}.rk>button{display:grid;grid-template-columns:36px minmax(0,1fr);gap:11px;align-items:center;width:100%;padding:6px 0;text-align:left;color:#111}
.rk>button span{display:flex;justify-content:space-between;gap:8px;font-size:14.5px;font-weight:600}.rk>button span b{font-weight:800;white-space:nowrap}
.rk>button em{display:block;height:9px;border-radius:5px;background:#EEEFF2;margin-top:5px;overflow:hidden}.rk>button em i{display:block;height:100%;width:var(--w);background:var(--b);border-radius:0 4px 4px 0;transform-origin:left;animation:stR .6s cubic-bezier(.2,.8,.2,1) both}
.st-m{display:block;width:100%;height:46px;margin-top:12px;border-radius:23px;background:#F0F1F3;color:#111;font-weight:700;font-size:14.5px}
/* двобій */
.vs{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:8px;margin-bottom:14px}
.vs>button{display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 6px;border-radius:20px;background:#F6F7F9;font-weight:700;font-size:15px;color:#111;min-width:0}
.vs>button.w{box-shadow:inset 0 0 0 2.5px var(--b)}.vs .slogo{width:66px;height:66px}.vs>button span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.vs>button small{font-weight:600;font-size:12.5px;color:#666a72}
.vs strong{font-size:30px;font-weight:800;letter-spacing:-1px;white-space:nowrap}
.du{padding:9px 0}.du p{display:grid;grid-template-columns:1fr auto 1fr;align-items:baseline;gap:8px;margin:0 0 6px;font-size:13.5px;color:#555962;text-align:center}
.du p b{font-size:16px;color:#6b6f76;font-weight:700;text-align:left}.du p b:last-child{text-align:right}.du p b.w{color:#111;font-weight:800}
.du div{display:flex;gap:3px;height:12px}.du{cursor:pointer}.du div button{height:100%;min-width:6px;padding:0;position:relative;transition:flex-grow .45s cubic-bezier(.2,.8,.2,1);background:var(--b);border-radius:6px 2px 2px 6px}.du div button::after{content:"";position:absolute;inset:-12px 0}.du div button:last-child{border-radius:2px 6px 6px 2px}.du div button.l{opacity:.35}
.bf{margin-top:14px;padding-top:14px;border-top:1px solid #ECEDEF}.bf h3{margin:0 0 10px;font-size:14.5px;font-weight:700;text-align:center}
.bf>div:not(.stx){cursor:pointer;display:grid;grid-template-columns:minmax(0,1fr) 84px minmax(0,1fr);align-items:center;height:27px;font-size:12.5px;color:#555962;text-align:center}
.bf>div>i{height:19px;width:var(--w);min-width:1px;background:var(--b);border-radius:4px 0 0 4px;justify-self:end}.bf>div>i:last-child{justify-self:start;border-radius:0 4px 4px 0}
/* діапазон */
.rgl{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:13px;color:#555962;margin-bottom:10px}.rgl span{display:flex;align-items:center;gap:7px}.rgl i{width:26px;height:3px;background:#b9bcc4;border-radius:2px}.rgl i.k{height:12px;background:#8d919b;border-radius:6px}.rgl i.o{width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 0 0 2px #8d919b}
.rg{display:grid;grid-template-columns:86px minmax(0,1fr) 42px;gap:12px;align-items:center;width:100%;height:36px;color:#111;text-align:left}
.rg>span{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rg>b{font-size:14px;font-weight:800;text-align:right}
.rg div{position:relative;height:100%;background:linear-gradient(90deg,#ECEDEF 1px,transparent 1px) 0 0/25% 100%}
.rg div i,.rg div em{position:absolute;top:50%;transform:translateY(-50%);left:var(--a);width:calc(var(--z) - var(--a))}.rg div i{height:3px;background:var(--b);opacity:.45;border-radius:2px}.rg div em{height:12px;background:var(--b);border-radius:6px;opacity:.8}
.rg .slogo{position:absolute;top:50%;left:var(--a);width:28px;height:28px;transform:translate(-50%,-50%);box-shadow:0 0 0 2px #fff,0 0 0 3px rgba(0,0,0,.14)}
.rgx{display:grid;grid-template-columns:86px minmax(0,1fr) 42px;gap:12px;font-size:12px;color:#666a72}.rgx div{position:relative;height:18px}.rgx div span{position:absolute;transform:translateX(-50%)}
/* кругова діаграма */
.dn{position:relative;width:100%;max-width:340px;margin:0 auto}.dn svg{display:block;width:100%;overflow:visible}
.dn path{cursor:pointer;stroke:#fff;stroke-width:2.5;stroke-linejoin:round;transition:transform .25s cubic-bezier(.2,.8,.2,1),opacity .2s;outline:none}.dn path:focus-visible{stroke:#111}
.dn text{font-size:23px;text-anchor:middle;dominant-baseline:central;pointer-events:none;transition:transform .25s cubic-bezier(.2,.8,.2,1),opacity .2s}
.dn.f path:not(.on){opacity:.35}.dn.f text:not(.on){opacity:.45}
.dn .c{position:absolute;inset:29%;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#111;pointer-events:none}.dn .c b{font-size:clamp(25px,8vw,34px);font-weight:800;letter-spacing:-1px;line-height:1.05}.dn .c span{font-size:12.5px;line-height:1.25;color:#555962;margin-top:4px;font-weight:600}
.wl{display:flex;flex-wrap:wrap;gap:7px;margin-top:16px}.wl button{min-height:40px;border-radius:20px;background:#F4F5F7;padding:0 13px 0 11px;font-size:13.5px;font-weight:600;color:#111;display:flex;align-items:center;gap:6px}.wl button b{font-weight:800}.wl button i{width:11px;height:11px;border-radius:4px;background:var(--b);flex:none}.wl button.on{background:#111;color:#fff}
/* ряд товарів під смужкою: видно два з половиною */
.stx{min-width:0;flex:none;padding:12px 0 14px;animation:stIn .25s ease-out}@keyframes stIn{from{opacity:0;transform:translateY(-6px)}}
.stx .cap{display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:13.5px;line-height:1.3;color:#555962}.stx .cap b{color:#111;font-weight:700}.stx .cap .slogo{width:24px;height:24px}
.stx .aiprods{margin:0 calc(-1*var(--sx,18px));padding:0 var(--sx,18px) 4px;scroll-padding-inline:var(--sx,18px)}
.stx .aipc{width:min(40%,172px);background:#F4F5F7;box-shadow:none;color:#111;text-align:left}.stx .aipc img,.stx .aipc .ni{background:#fff}.stx .aipc .s{display:none}.stx .aipc .p s{color:#666a72}.stx .aipc .u{font-size:12px;color:#666a72}
.stx .aipc.end{align-items:center;justify-content:center;text-align:center;gap:10px;font-size:14px;font-weight:700;line-height:1.25}.stx .end .slogo{width:52px;height:52px}
.stx .ld{height:212px;border-radius:16px;background:#F4F5F7;display:grid;place-items:center;font-size:14px;color:#666a72;text-align:center;padding:12px}.stx .ld.no{height:72px}
.sel{position:relative}.sel::before{content:"";position:absolute;inset:-3px -8px;border-radius:14px;background:#F4F5F7;z-index:-1}.sc,.st-s{isolation:isolate}
/* типи товарів */
.ty{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.ty button{display:flex;flex-direction:column;align-items:flex-start;text-align:left;background:#F6F7F9;border-radius:18px;padding:12px 10px;color:#111;min-width:0}
.ty .e{font-size:28px;line-height:1}.ty .n{font-size:13px;font-weight:700;margin:9px 0 auto;line-height:1.25;overflow-wrap:anywhere}
.ty .v{display:flex;align-items:center;gap:6px;margin-top:11px;font-size:18px;font-weight:800;letter-spacing:-.5px;width:100%}.ty .v .slogo{width:27px;height:27px}
.ty small{font-size:12px;color:#666a72;margin-top:5px;font-weight:500;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* однаковий товар */
.rn{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:14px 8px}.rn>.stx{grid-column:1/-1}
.rn>button{display:flex;flex-direction:column;align-items:center;color:#111;min-width:0}.rn>button .r{position:relative;width:76px;height:76px;display:grid;place-items:center}.rn>button svg{position:absolute;inset:0;transform:rotate(-90deg)}.rn>button .slogo{width:50px;height:50px}
.rn>button b{font-size:18px;font-weight:800;margin-top:5px;letter-spacing:-.4px}.rn>button small{font-size:12.5px;color:#555962;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gp{margin-top:18px}.gp h3{margin:0 0 4px;font-size:16px;font-weight:800}
.gp>div{display:grid;grid-template-columns:58px minmax(0,1fr) auto;gap:12px;align-items:center;padding:11px 0;border-top:1px solid #ECEDEF}.gp h3+div{border:0}
.gp img,.gp .ni{width:58px;height:58px;object-fit:contain;display:grid;place-items:center;font-size:28px}.gp p{margin:0 0 7px;font-size:13.5px;font-weight:600;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.gp u{text-decoration:none;display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;font-size:14px;font-weight:700}.gp u span{display:flex;align-items:center;gap:6px;white-space:nowrap}.gp u .slogo{width:22px;height:22px}.gp u span+span{color:#666a72;font-weight:600}
.gp strong{font-size:22px;font-weight:800;letter-spacing:-.6px;white-space:nowrap}
/* дев'ятка */
.nn{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}.nn>button{display:grid;grid-template-columns:36px minmax(0,1fr) 50px;gap:11px;align-items:center;color:#111;text-align:left}
.nn>button div{display:flex;justify-content:space-between;font-size:20px;font-weight:800;line-height:1}.nn>button div i{font-style:normal;color:#dcdee3}.nn>button div i.on{color:#E30713}.nn>button b{text-align:right;font-weight:800;font-size:15px}
/* рекорди */
.rc4{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.rc4 button{text-align:left;background:#F6F7F9;border-radius:20px;padding:12px;color:#111;display:flex;flex-direction:column;min-width:0}
.rc4 .ph{background:#fff;border-radius:14px;aspect-ratio:1.15;display:grid;place-items:center;font-size:44px;overflow:hidden}.rc4 .ph img{width:88%;height:88%;object-fit:contain;grid-area:1/1}
.rc4 em{font-style:normal;font-size:12.5px;color:#555962;font-weight:600;margin-top:11px}.rc4 strong{white-space:nowrap;font-size:clamp(20px,6vw,27px);font-weight:800;letter-spacing:-.8px;line-height:1.15}.rc4 p{margin:6px 0 8px;font-size:13px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.rc4 u{text-decoration:none;display:flex;align-items:center;gap:7px;font-size:13px;font-weight:600;margin-top:auto;white-space:nowrap;overflow:hidden}.rc4 u .slogo{width:24px;height:24px}
.st-f{font-size:13px;line-height:1.5;color:#666a72;padding:4px 4px 0}
.st-s .rk{margin:0}.st-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(86px,1fr));gap:14px 6px;padding-bottom:16px}.st-g button{display:flex;flex-direction:column;align-items:center;gap:7px;font-size:13px;font-weight:600;color:#111;min-width:0}.st-g button[disabled]{opacity:.3}.st-g .slogo{position:static;width:58px;height:58px;border:0;box-shadow:0 0 0 1px rgba(0,0,0,.08)}
.st-s .slogo{position:static;width:36px;height:36px;border:0;box-shadow:0 0 0 1px rgba(0,0,0,.08)}
@media (min-width:600px){.stp .cmp-in{padding:0 clamp(16px,2vw,40px)}.ty{display:flex;flex-wrap:wrap}.ty button{flex:1 1 168px;padding:14px}.ty .e{font-size:32px}.ty .n{font-size:14px}.ty .v{font-size:21px}.ty .v .slogo{width:32px;height:32px}.s0{grid-template-columns:repeat(3,minmax(0,1fr));align-items:end;padding:28px;gap:22px 20px}.s0 .w,.s0 .z{grid-column:auto}.s0 b{font-size:clamp(24px,3.4vw,50px)}.s0 .w b{font-size:clamp(34px,5vw,72px)}.sc{padding:24px}.stx{--sx:24px}.sch{margin:0 -24px 16px;padding:2px 24px}}
@media (max-width:599px){.ty button:last-child:nth-child(3n+1){grid-column:1/-1}.ty .n{font-size:12.5px;letter-spacing:-.25px}}
@media (min-width:600px){.rc4 .ph{aspect-ratio:1.6}.rc4 strong{font-size:27px}}
@media (min-width:900px){.rc4{grid-template-columns:repeat(4,minmax(0,1fr))}.rc4 .ph{aspect-ratio:1.15}.sc{display:flex;flex-direction:column}.sc.s0{display:grid}.sc>.st-m{margin-top:auto}.sc>.pod{margin-bottom:12px}#stat-race .rk{margin:0 0 12px;flex:1;display:flex;flex-direction:column;justify-content:space-evenly}.sc>.nn{flex:1;align-content:space-between}#stat-range .rg{flex:1 1 36px;max-height:52px;min-height:36px}.gp{margin-bottom:12px}.sg{grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.sg .w2{grid-column:1/-1}.sc>h2{font-size:25px}.pod{height:290px}.pod .slogo{width:66px;height:66px}.rg,.rgx{grid-template-columns:130px minmax(0,1fr) 48px}.rg>span{font-size:14px}.dn{max-width:400px}.dn .c b{font-size:38px}.dn .c span{font-size:14px}.sch{flex-wrap:wrap;overflow:visible}}
/* рух від гортання: --p (0…1) ставить fx() кожному рядку, стовпчику чи колу; без нього все намальоване повністю */
.stp .pod i,.stp .rk>button em i{animation:none}
.stp .pod i{height:calc(48px + (var(--h) - 48px)*var(--p,1))}
.stp .rk>button em i,.stp .rg .gx{transform:scaleX(var(--p,1))}
.stp .du div button{transform:scaleX(var(--p,1));transform-origin:left}.stp .du div button:last-child{transform-origin:right}
.stp .bf>div>i{transform:scaleX(var(--p,1));transform-origin:right}.stp .bf>div>i:last-child{transform-origin:left}
.rg .gx,.rg .gl{position:absolute;inset:0;transform-origin:left}.rg .gl{transform:translateX(calc(var(--a)*(var(--p,1) - 1)))}
.dn.mv .dg{mask:url(#stMk)}.dn.mv mask circle{stroke-dashoffset:calc(100px*(1 - var(--p,1)))}.dn .c{transform:scale(calc(.7 + .3*var(--p,1)))}
.rn>button circle+circle{stroke-dashoffset:calc(var(--l)*(1 - var(--p,1)))}.rn>button .slogo{transform:scale(calc(.6 + .4*var(--p,1)))}
.nn>button div i.on{--q:clamp(0,var(--p,1)*11 - var(--i),1);opacity:var(--q);transform:translateY(calc(10px*(1 - var(--q)))) scale(calc(.4 + .6*var(--q)))}
.ty button,.rc4 button,.gp>div{transform:translateY(calc(34px*(1 - var(--p,1)))) scale(calc(.9 + .1*var(--p,1)));opacity:calc(.25 + .75*var(--p,1))}
/* одноразова підказка: палець натискає на смужку */
.st-d{position:fixed;left:0;top:0;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(17,17,17,.28);box-shadow:0 0 0 2.5px #fff,0 6px 18px rgba(0,0,0,.35);z-index:31;pointer-events:none;opacity:0;transition:transform .75s cubic-bezier(.4,0,.2,1),opacity .25s}
.st-d.in{opacity:1}.st-d::before,.st-d::after{content:"";position:absolute;inset:0;border-radius:50%}.st-d::before{inset:9px;background:rgba(255,255,255,.85);transition:transform .16s}.st-d.tap::before{transform:scale(.6)}.st-d.tap::after{border:3px solid #111;animation:stTap .55s ease-out both}
@keyframes stTap{to{transform:scale(2.5);opacity:0}}
.st-t{position:fixed;left:50%;top:calc(12px + var(--safe-t,env(safe-area-inset-top,0px)));z-index:31;width:max-content;max-width:min(420px,calc(100vw - 24px));transform:translate(-50%,-24px);opacity:0;transition:transform .3s cubic-bezier(.2,.8,.2,1),opacity .25s;background:#14102b;color:#fff;border-radius:20px;padding:12px 12px 12px 18px;font-size:14.5px;line-height:1.35;font-weight:600;display:flex;align-items:center;gap:14px;box-shadow:0 10px 30px rgba(0,0,0,.28)}
.st-t.in{transform:translate(-50%,0);opacity:1}.st-t button{flex:none;height:40px;border-radius:20px;padding:0 15px;background:#c7f36b;color:#14102b;font:inherit;font-weight:700}
@media (prefers-reduced-motion:reduce){.st-d{transition:none}.st-d.tap::after{display:none}.stp *{animation:none!important;transition:none!important}}
`;document.head.appendChild(css);

let D=null,S=[],BY={},M="mx",ALL=false,A="АТБ",B="Сільпо",W="Сільпо",WT="",BACK=null,busy=false;
const nf=n=>Math.round(n).toLocaleString("uk-UA"),p1=n=>(Math.round(n*10)/10).toLocaleString("uk-UA"),g=n=>nf(n)+" ₴";
const pl=(n,a,b,c)=>nf(n)+" "+rdPl(n,a,b,c),goods=n=>pl(n,"товар","товари","товарів");
const nm=s=>{const x=SBY[s]||{};return x.t||x.l||s},col=s=>BC(SBY[s]),ink=s=>DK(SBY[s])?"#111":"#fff";
const lg=s=>`<span class="slogo" style="--c:${SBY[s].c||"#fff"}">${logoHtml(SBY[s])}</span>`;
// натиск на смужку магазину s відкриває під нею ряд товарів; m — який саме (режими p_mode у supabase_shopstats.sql)
const go=(s,m="d",t="")=>`onclick="STATS.bar(this,'${SBY[s].k}','${m}','${t}')"`;
const CAP={d:"найбільші знижки",half:"дешевші вдвічі або більше",sv:"найбільша економія в гривнях",lt:"товари до 50 ₴, від найдешевших",mp:"товари біля типової ціни",nine:"ціни, що закінчуються на 9",win:"тут дешевше, ніж в інших",ty:"по одному товару кожного типу"};
const cap=m=>m[0]==="h"&&m.length===2?(m==="h0"?"знижки до −9%":`знижки −${m[1]}0…${m[1]}9%`):CAP[m];
const GOODS={};
const goodsRow=(s,m,t)=>{const u="/api/shopstats/goods?"+new URLSearchParams({s,m,t,v:D.at});return GOODS[u]||(GOODS[u]=fetch(u).then(r=>{if(!r.ok)throw r.status;return r.json()}).then(d=>d.rows.map(sbRow)).catch(e=>{delete GOODS[u];throw e}))};
function strip(s,m,t){const e=document.createElement("div");e.className="stx";const x=SBY[s];
 e.innerHTML=`<p class="cap">${lg(s)}<span><b>${esc(nm(s))}</b>: ${t&&TY[t]&&m==="d"?TY[t][1].toLowerCase()+", ":""}${cap(m)}</span></p><div class="ld">Шукаю товари…</div>`;
 goodsRow(s,m,t).then(L=>{const l=e.querySelector(".ld");if(!l)return;if(!L.length){l.className="ld no";l.textContent="Таких товарів зараз немає";return}
  l.outerHTML=`<div class="aiprods">${L.map(r=>aiCard(r)).join("")}<button class="aipc end" onclick="STATS.open('${x.k}')">${lg(s)}Відкрити магазин</button></div>`;
  if(e.dataset.x)e.querySelector(".aiprods").scrollLeft=+e.dataset.x;if(window.mvGoods)mvGoods([s,m,t].join("|"),L)},
 ()=>{const l=e.querySelector(".ld");if(l){l.className="ld no";l.textContent="Не вдалося завантажити товари. Натисни ще раз."}});
 return e}
const MV=()=>{if(window.mvStats)mvStats()};           // запис для «Відтворити візит»: на сторінці щось перемкнули
// одночасно в блоці відкритий один ряд; повторний натиск його згортає
function toggle(after,mark,s,m,t){MV();const b=after.closest(".sc,.sh-b"),o=b.querySelector(".stx"),k=[s,m,t].join("|");b.querySelectorAll(".sel").forEach(x=>x.classList.remove("sel"));
 if(o){const same=o.dataset.k===k;o.remove();if(same)return null}
 const e=strip(s,m,t);e.dataset.k=k;after.after(e);if(mark)mark.classList.add("sel");
 setTimeout(()=>{const r=e.getBoundingClientRect(),low=innerHeight-(b.matches(".sh-b")?16:(parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--dk"))||90)+16);if(r.bottom>low)(b.matches(".sh-b")?b:$("statp")).scrollBy({top:Math.min(r.bottom-low,r.top-120),behavior:RM?"auto":"smooth"})},60);return e}
const ph=u=>u&&!badImg(u)?`<img src="${esc(thumb(u))}" alt="" loading="lazy" onerror="this.onerror=null;this.src=this.dataset.o" data-o="${esc(u)}">`:'<span class="ni">🛍</span>';
const sameOn=()=>!cmpOff()&&D.same&&(D.same.st||[]).length>1;

// рейтинг: назва, значення, підпис, чи треба щонайменше MIN товарів
const RK={mx:["Найбільша знижка",x=>x.mx,v=>"−"+v+"%"],av:["Середня знижка",x=>x.av,v=>"−"+p1(v)+"%",1],half:["Від −50%",x=>x.d50/x.n*100,v=>(v&&v<1?"<1":nf(v))+"%",1],
 n:["Товарів зі знижкою",x=>x.n,nf],all:["Усього в базі",x=>x.all||0,nf],sv:["Економія на товарі",x=>x.sv,g,1],lt:["Товари до 50 ₴",x=>x.lt50,nf]};
const RM1={mx:"d",av:"d",half:"half",n:"d",all:"d",sv:"sv",lt:"lt"};
const RT={mx:"Найбільша знижка, яку зараз можна знайти в магазині",av:"Середня знижка серед акційних товарів магазину",half:"Яка частина акційних товарів подешевшала вдвічі або більше",
 n:"Скільки акційних товарів магазину є в нашій базі",all:"Скільки всього товарів магазину є в нашій базі, зі знижкою і без",sv:"Скільки гривень у середньому економиш на одному товарі",lt:"Скільки акційних товарів коштує не більш як 50 ₴"};
function race(){const N=innerWidth<900?8:13,[,f,t,m]=RK[M],L=S.filter(x=>!m||x.n>=MIN).sort((a,b)=>f(b)-f(a)||b.n-a.n),mx=f(L[0])||1,top=L.slice(0,3),rest=L.slice(3,ALL?99:N);
 const ord=[top[1],top[0],top[2]].filter(Boolean);
 return `<h2>Хто попереду</h2><p>${RT[M]}. Натисни на магазин, щоб побачити товари.</p><div class="sch">${Object.keys(RK).filter(k=>k!=="all"||S[0].all).map(k=>`<button class="${k===M?"on":""}" aria-pressed="${k===M}" onclick="STATS.metric('${k}')">${RK[k][0]}</button>`).join("")}</div>
 <div class="pod">${ord.map(x=>{const i=top.indexOf(x);return `<button ${go(x.s,RM1[M])}>${lg(x.s)}<b>${esc(nm(x.s))}</b><i class="st-n" style="--h:${Math.max(50,Math.round(f(x)/mx*(innerWidth<900?128:176)))}px;--b:${col(x.s)};--t:${ink(x.s)}">${t(f(x))}<small>${i+1} місце</small></i></button>`}).join("")}</div>
 <div class="rk">${rows(rest,f,t,mx)}</div>${L.length>N?`<button class="st-m" onclick="STATS.all()">${ALL?"Згорнути":"Показати всі "+pl(L.length,"магазин","магазини","магазинів")}</button>`:""}`}
const rows=(L,f,t,mx)=>L.map(x=>`<button ${go(x.s,RM1[M])}>${lg(x.s)}<div><span>${esc(nm(x.s))}<b class="st-n">${t(f(x))}</b></span><em><i style="--w:${f(x)?Math.max(1.5,f(x)/mx*100):0}%;--b:${col(x.s)}"></i></em></div></button>`).join("");

// двобій: [назва, значення, підпис, 1 — менше краще]
function duelRows(){const sm=s=>(D.same.st||[]).find(x=>x.s===s),a=sm(A),b=sm(B),L=[["Середня знижка",x=>x.av,v=>"−"+p1(v)+"%",0,"d"],["Найбільша знижка",x=>x.mx,v=>"−"+v+"%",0,"d"],["Знижки від −50%",x=>x.d50/x.n*100,RK.half[2],0,"half"],
  ["Акційних товарів",x=>x.n,nf,0,"d"],["Типів товарів",x=>x.ty,nf,0,"ty"],["Типова ціна",x=>x.mp,g,1,"mp"]];
 if(sameOn()&&a&&b&&a.n>=MIN&&b.n>=MIN)L.push(["Однаковий товар дешевший",x=>{const y=sm(x.s);return y.win/y.n*100},v=>nf(v)+"%",0,"win"]);return L}
function duel(){const a=BY[A],b=BY[B];let wa=0,wb=0;
 const R=duelRows().map(([t,f,k,less,m])=>{const x=f(a),y=f(b),same=k(x)===k(y),w=same?0:(x>y)!==!!less?1:2;w===1?wa++:w===2&&wb++;const q=x+y||1;
  return `<div class="du" onclick="STATS.duo(event,this,'${m}')"><p><b class="st-n ${w===1?"w":""}">${k(x)}</b><span>${t}</span><b class="st-n ${w===2?"w":""}">${k(y)}</b></p><div><button data-i="0" class="${w===2?"l":""}" style="flex:${x/q||.01} 1 0;--b:${col(A)}" aria-label="${t}: товари, ${esc(nm(A))}"></button><button data-i="1" class="${w===1?"l":""}" style="flex:${y/q||.01} 1 0;--b:${col(B)}" aria-label="${t}: товари, ${esc(nm(B))}"></button></div></div>`}).join("");
 const sh=x=>x.h.map(v=>v/x.n*100),ha=sh(a),hb=sh(b),m=Math.max(...ha,...hb);
 const side=(s,w,i)=>`<button class="${w?"w":""}" style="--b:${col(s)}" onclick="STATS.pick(${i})" aria-label="Змінити магазин: ${esc(nm(s))}">${lg(s)}<span>${esc(nm(s))}</span><small>змінити</small></button>`;
 return `<h2>Двобій магазинів</h2><p>Обери двох суперників і подивись, хто виграє більше раундів. Натисни на смужку, щоб побачити товари.</p><div class="vs">${side(A,wa>wb,0)}<strong class="st-n">${wa} : ${wb}</strong>${side(B,wb>wa,1)}</div>${R}
 <div class="bf"><h3>Які знижки трапляються частіше</h3>${ha.map((v,i)=>v||hb[i]?`<div onclick="STATS.duo(event,this,'h${i}')" title="${esc(nm(A))}: ${p1(v)}%, ${esc(nm(B))}: ${p1(hb[i])}%"><i style="--w:${v/m*100}%;--b:${col(A)}"></i>${i?`−${i}0…${i}9`:"до −9"}%<i style="--w:${hb[i]/m*100}%;--b:${col(B)}"></i></div>`:"").join("")}</div>
 <button class="st-m" onclick="STATS.rnd()">🎲 Інша пара</button>`}

function range(){return `<h2>Від найменшої до найбільшої</h2><p>Які знижки бувають у кожному магазині. Праворуч найбільша. Натисни на магазин, щоб побачити товари.</p>
 <div class="rgl"><span><i></i>увесь діапазон</span><span><i class="k"></i>більшість знижок</span><span><i class="o"></i>посередині</span></div>
 ${[...S].sort((a,b)=>b.md-a.md||b.mx-a.mx).map(x=>`<button class="rg" ${go(x.s)} title="${esc(nm(x.s))}: від −${x.mn}% до −${x.mx}%, більшість −${x.p10}…${x.p90}%, посередині −${x.md}%"><span>${esc(nm(x.s))}</span><div style="--b:${col(x.s)}"><span class="gx"><i style="--a:${x.mn}%;--z:${x.mx}%"></i><em style="--a:${x.p10}%;--z:${Math.max(x.p90,x.p10+1)}%"></em></span><span class="gl" style="--a:${x.md}%">${lg(x.s)}</span></div><b class="st-n">−${x.mx}%</b></button>`).join("")}
 <div class="rgx"><span></span><div>${[0,25,50,75].map(v=>`<span style="left:${v}%">${v?`−${v}%`:0}</span>`).join("")}</div></div>`}

// кругова діаграма: усі типи товарів магазину, від найбільшого. Кольори — за місцем у колі (порядок перевірено для дальтоніків)
const PC=["#257de0","#f47230","#00b894","#f2a600","#ee7fac","#008a17","#6a4ce2"],PR="#9a9da6";
function parts(s){const L=[];D.types.forEach(t=>{const x=t.st.find(y=>y[0]===s);if(x&&TY[t.t])L.push({t:t.t,n:x[1],av:x[2],mx:x[3]})});L.sort((a,b)=>b.n-a.n);
 const o=BY[s].n-L.reduce((a,x)=>a+x.n,0);if(o>0)L.push({t:"-",n:o});return L}
const eT=t=>t==="-"?"🛍":TY[t][0],nT=t=>t==="-"?"Інше":TY[t][1];
// сектори кола: усі типи магазину. Кольорів сім, далі по колу ті самі, але темніші, потім світліші; сусіди завжди різні
const mix=(c,to,k)=>"#"+[1,3,5].map(i=>Math.round(parseInt(c.slice(i,i+2),16)*(1-k)+to*k).toString(16).padStart(2,"0")).join("");
const colr=i=>{const c=PC[i%7],l=Math.floor(i/7)%3;return l===1?mix(c,0,.32):l===2?mix(c,255,.38):c};
function ring(){return parts(W).map((x,i)=>({...x,c:x.t==="-"?PR:colr(i)}))}
const pc=n=>{const v=n/BY[W].n*100;return (v<1?"<1":nf(v))+"%"};
function donut(){const L=S.filter(x=>x.n>=MIN),Q=ring(),sum=Q.reduce((a,x)=>a+x.n,0),cur=Q.find(x=>x.t===WT);let a=-Math.PI/2;
 const pt=(r,x)=>`${(160+r*Math.cos(x)).toFixed(2)} ${(160+r*Math.sin(x)).toFixed(2)}`;let P="",E="";
 Q.forEach((x,i)=>{const w=Math.min(x.n/sum,.9999)*2*Math.PI,b=a+w,m=a+w/2,big=w>Math.PI?1:0,on=x.t===WT,mv=on?`transform:translate(${(7*Math.cos(m)).toFixed(1)}px,${(7*Math.sin(m)).toFixed(1)}px)`:"";
  P+=`<path class="${on?"on":""}" role="button" tabindex="0" aria-label="${nT(x.t)}: ${pc(x.n)}" fill="${x.c}" style="${mv}" d="M${pt(150,a)}A150 150 0 ${big} 1 ${pt(150,b)}L${pt(92,b)}A92 92 0 ${big} 0 ${pt(92,a)}Z" onclick="STATS.sec('${x.t}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();STATS.sec('${x.t}')}"/>`;
  const fs=Math.min(23,121*w*.72);if(fs>=8)E+=`<text class="${on?"on":""}" style="${mv};font-size:${fs.toFixed(1)}px" x="${(160+121*Math.cos(m)).toFixed(1)}" y="${(160+121*Math.sin(m)).toFixed(1)}">${eT(x.t)}</text>`;a=b});
 const c=cur?`<b class="st-n">${pc(cur.n)}</b><span>${nT(cur.t)}</span>`:`<b class="st-n">${nf(sum)}</b><span>${rdPl(sum,"акційний товар","акційні товари","акційних товарів")}</span>`;
 return `<h2>На що дають знижки</h2><p>Що саме дешевшає в магазині. Натисни на сектор, щоб побачити товари.</p>
 <div class="sch">${L.map(x=>`<button class="lg ${x.s===W?"on":""}" aria-pressed="${x.s===W}" onclick="STATS.waf(${S.indexOf(x)})">${lg(x.s)}${esc(nm(x.s))}</button>`).join("")}</div>
 <div class="dn ${cur?"f":""}"><svg viewBox="0 0 320 320"><mask id="stMk" maskUnits="userSpaceOnUse" x="-10" y="-10" width="340" height="340"><circle cx="160" cy="160" r="122" fill="none" stroke="#fff" stroke-width="84" pathLength="100" stroke-dasharray="100 100" transform="rotate(-90 160 160)"/></mask><g class="dg">${P}${E}</g></svg><div class="c">${c}</div></div>
 <div class="wl">${Q.map(x=>`<button class="${x.t===WT?"on":""}" style="--b:${x.c}" onclick="STATS.sec('${x.t}')"><i></i>${eT(x.t)} ${nT(x.t)}<b class="st-n">${pc(x.n)}</b></button>`).join("")}</div>`}

const tyL=t=>t.st.filter(x=>BY[x[0]]&&x[1]>=MINT).sort((a,b)=>b[2]-a[2]);
function types(){return `<h2>Хто найщедріший на кожен товар</h2><p>Магазин із найбільшою середньою знижкою. Натисни, щоб побачити решту.</p><div class="ty">${D.types.map((t,i)=>{const L=tyL(t);if(!TY[t.t]||!L.length)return "";const x=L[0];
  return `<button onclick="STATS.type(${i})"><span class="e">${TY[t.t][0]}</span><span class="n">${TY[t.t][1]}</span><span class="v st-n">${lg(x[0])}−${nf(x[2])}%</span><small>${esc(nm(x[0]))}</small></button>`}).join("")}</div>`}

function same(){const L=D.same.st.filter(x=>BY[x.s]&&x.n>=MIN).map(x=>({...x,p:x.win/x.n*100})).sort((a,b)=>b.p-a.p),c=2*Math.PI*35;
 return `<h2>Той самий товар, інша ціна</h2><p>Як часто магазин має найнижчу ціну, коли такий самий товар продають і в інших. Порівняли ${goods(D.same.n)}.</p>
 <div class="rn">${L.map(x=>`<button ${go(x.s,"win")} title="${esc(nm(x.s))}: порівняли ${goods(x.n)}"><span class="r"><svg viewBox="0 0 76 76"><circle cx="38" cy="38" r="35" fill="none" stroke="#ECEDEF" stroke-width="6"/><circle cx="38" cy="38" r="35" fill="none" stroke="${col(x.s)}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${c*x.p/100} ${c}" style="--l:${(c*x.p/100).toFixed(1)}px"/></svg>${lg(x.s)}</span><b class="st-n">${nf(x.p)}%</b><small>${esc(nm(x.s))}</small></button>`).join("")}</div>
 <div class="gp"><h3>Найбільша різниця в ціні</h3>${(D.same.gap||[]).filter(x=>SBY[x.sl]&&SBY[x.sh]).slice(0,5).map(x=>`<div>${ph(x.image)}<span><p>${esc(x.title)}</p><u class="st-n"><span>${lg(x.sl)}${money(x.lo)} ₴</span><span>${lg(x.sh)}${money(x.hi)} ₴</span></u></span><strong class="st-n">×${p1(x.hi/x.lo)}</strong></div>`).join("")}</div>
 <button class="st-m" onclick="STATS.cmp()">⚖️ Порівняти ціни</button>`}

function nine(){const L=S.filter(x=>x.n>=MIN).map(x=>({s:x.s,p:x.nine/x.n*100})).sort((a,b)=>b.p-a.p),Q=L.length>9&&innerWidth<900?[...L.slice(0,5),...L.slice(-4)]:L,h=L[0],l=L[L.length-1];
 return `<h2>Магія дев'ятки</h2><p>Скільки цін закінчується на 9 або на 90 копійок і більше. ${esc(nm(h.s))}: ${nf(h.p)}%, а ${esc(nm(l.s))}: лише ${nf(l.p)}%.</p>
 <div class="nn">${Q.map(x=>`<button ${go(x.s,"nine")} aria-label="${esc(nm(x.s))}: ${nf(x.p)}%">${lg(x.s)}<div>${Array.from({length:10},(_,i)=>`<i class="${i<Math.round(x.p/10)?"on":""}" style="--i:${i}">9</i>`).join("")}</div><b class="st-n">${nf(x.p)}%</b></button>`).join("")}</div>`}

function records(){const I=D.items||{},c=(k,t,v)=>{const r=I[(D.rec||{})[k]];return r&&SBY[r.store]?`<button onclick="STATS.item('${k}')"><span class="ph">${ph(r.image)}</span><em>${t}</em><strong class="st-n">${v(r)}</strong><p>${esc(r.name)}</p><u>${lg(r.store)}${esc(nm(r.store))}</u></button>`:""};
 return `<h2>Рекорди</h2><p>Найнезвичайніші акційні товари просто зараз</p><div class="rc4">${c("pct","Найбільша знижка",r=>"−"+r.discount+"%")}${c("uah","Найбільша економія",r=>g(r.old_price-r.new_price))}${c("cheap","Найдешевший",r=>money(r.new_price)+" ₴")}${c("dear","Найдорожчий",r=>g(r.new_price))}</div>`}

const mln=n=>n>=1e6?p1(n/1e6)+" млн ₴":g(n);
function hero(){const n=S.reduce((a,x)=>a+x.n,0),all=S.reduce((a,x)=>a+(x.all||0),0),no=all-n,m=[...S].sort((a,b)=>b.mx-a.mx)[0],in_=`у ${S.length} ${S.length%10===1&&S.length%100!==11?"магазині":"магазинах"}`;
 return (all?`<div class="w"><b class="st-n">${nf(all)}</b><span>${rdPl(all,"товар","товари","товарів")} у базі, ${in_}</span></div><div><b class="st-n">${nf(n)}</b><span class="k" style="--b:#c7f36b">зі знижкою, ${nf(n/all*100)}%</span></div><div><b class="st-n">${nf(no)}</b><span class="k" style="--b:#8f86b8">без знижки, ${nf(100-Math.round(n/all*100))}%</span></div><div class="bar" aria-hidden="true"><i style="--f:${n}"></i><i style="--f:${no}"></i></div>`
  :`<div class="w"><b class="st-n">${nf(n)}</b><span>товарів зі знижкою ${in_}</span></div>`)+`<div><b class="st-n">−${p1(S.reduce((a,x)=>a+x.av*x.n,0)/n)}%</b><span>середня знижка</span></div><div><b class="st-n">−${m.mx}%</b><span>найбільша, ${esc(nm(m.s))}</span></div><div class="z"><b class="st-n">${mln(S.reduce((a,x)=>a+x.ssum,0))}</b><span>заощадиш, якщо купити все по одному</span></div>`}

const SEC=[["s0",hero,1],["race",race],["duel",duel],["range",range],["waf",donut],["ty",types,1],["same",same],["nine",nine],["rec",records,1]];
const box=()=>$("statIn");
// ── рух від гортання: рядок, що заїжджає знизу, росте разом із пальцем, а коли гортають назад, зменшується.
// Гортання спинилося — усе видиме доростає до справжнього розміру, щоб недомальована смужка не вводила в оману.
const FXS=".pod>button,.rk>button,.du,.bf>div:not(.stx),.rg,.dn,.ty button,.rn>button,.gp>div,.nn>button,.rc4 button";
let FX=[],fxR=0,fxT=0,fxY=0,fxD=1,fxI=0,fxM=true;                         // елементи, кадр, час кадру, позиція, напрям, коли востаннє гортали, чи переміряти
const fxSet=(o,p)=>{o.p=p;o.e.style.setProperty("--p",p.toFixed(3));if(o.dn)o.e.classList.toggle("mv",p<1)};
function fxAdd(root,still){if(RM)return;FX=FX.filter(o=>o.e.isConnected);
 root.querySelectorAll(FXS).forEach(e=>{if(e.closest(".stx"))return;const o={e,p:1,g:0,y:0,h:0,x:0,dn:e.classList.contains("dn")};if(still)o.g=1;else fxSet(o,0);FX.push(o)});fxM=true;fxGo()}
function fxGo(){if(!fxR){fxT=0;fxR=requestAnimationFrame(fxTick)}}
function fxTick(now){fxR=0;const el=$("statp");if(!el.classList.contains("on"))return;
 const y=el.scrollTop,H=el.clientHeight,w=el.clientWidth,low=y+H,dk=w<900?64:30,dt=Math.min(64,fxT?now-fxT:16);fxT=now;
 if(fxM){fxM=false;for(const o of FX){let t=0,l=0;for(let n=o.e;n&&n!==el;n=n.offsetParent){t+=n.offsetTop;l+=n.offsetLeft}o.y=t;o.x=l/w*.3;o.h=o.e.offsetHeight}}
 if(y!==fxY){fxD=y>fxY?1:-1;fxY=y;fxI=now}
 const idle=now-fxI>170,k=1-Math.exp(-dt/85);let more=!idle;
 for(const o of FX){const s=low-o.y;let t=s<=dk?0:Math.max(0,Math.min(1,(s-dk)/Math.max(H*.46,o.h)*(1+o.x)-o.x));
  if(s<=0)o.g=0;else if(idle&&s>24)o.g=1;else o.g=fxD>0?Math.max(o.g,t):Math.min(o.g,t);
  if(o.p===o.g)continue;const d=o.g-o.p;fxSet(o,s<=-H||Math.abs(d)<.004?o.g:o.p+d*k);if(o.p!==o.g)more=true}
 if(more)fxR=requestAnimationFrame(fxTick)}
$("statp").addEventListener("scroll",fxGo,{passive:true});
if(window.ResizeObserver)new ResizeObserver(()=>{fxM=true;fxGo()}).observe(box());
// головні числа добігають до свого значення один раз, коли сторінка відкрилася
function count(){if(RM)return;const L=[...document.querySelectorAll("#stat-s0 b")].map(e=>{const f=e.textContent,m=f.match(/\d[\d\s\u00a0\u202f]*(?:,\d+)?/);return m&&{e,f,m:m[0].trimEnd(),v:+m[0].replace(/[^\d,]/g,"").replace(",",".")}}).filter(Boolean),t0=performance.now();
 const st=()=>{const q=Math.min(1,(performance.now()-t0)/1100),z=1-(1-q)**4;for(const o of L)o.e.textContent=q<1?o.f.replace(o.m,o.m.includes(",")?(o.v*z).toLocaleString("uk-UA",{minimumFractionDigits:1,maximumFractionDigits:1}):nf(o.v*z)):o.f;if(q<1&&L[0]&&L[0].e.isConnected)requestAnimationFrame(st)};st()}

// ── підказка один раз на браузер: палець натискає на смужку, під нею з'являються товари.
// Обробник смужки викликаємо напряму, без події click, тож теплова карта й історія візиту цього натискання не бачать.
let DM=0,dmT=0,dmA=0,dmUI=null;                                             // DM: 0 чекаємо, 1 показуємо, 2 уже не треба
const dmOff=()=>/[?&](replay=1|preview=1|heat=1|edit=)/.test(location.search);
const dmFree=()=>$("statp").classList.contains("on")&&!$("sheet").classList.contains("show")&&document.visibilityState==="visible";
function demo(){clearInterval(dmT);if(DM||dmOff()||LS.get("statDemo",0)){DM=2;return}const t0=dmA=performance.now();let own=false,auto=false;
 dmT=setInterval(()=>{const now=performance.now();if(DM){clearInterval(dmT);return}if(!dmFree()){dmA=now;return}
  const el=$("statp"),H=innerHeight,ok=[...document.querySelectorAll("#statIn .rk>button,#statIn .rg,#statIn .du")].find(e=>{const r=e.getBoundingClientRect();return r.top>H*.2&&r.bottom<H*.6});
  if(el.scrollTop>4&&!auto)own=true;
  if(ok&&now-Math.max(fxI,dmA)>650&&now-t0>1500){clearInterval(dmT);dmRun(ok);return}
  // нічого не гортають: самі під'їжджаємо до першої смужки
  if(!own&&!auto&&now-t0>3200){const b=document.querySelector("#stat-race .rk>button");if(b){auto=true;el.scrollBy({top:b.getBoundingClientRect().top-H*.36,behavior:RM?"auto":"smooth"})}}},150)}
function dmRun(b){DM=1;const du=b.matches(".du"),bar=du?b.querySelector("[data-i]"):b.querySelector("em,.gx")||b,r=bar.getBoundingClientRect(),f=document.createElement("div"),t=document.createElement("div");
 const x=r.left+Math.min(r.width*.55,260),y=r.top+r.height/2,y0=$("statp").scrollTop;
 f.className="st-d";f.style.transform=`translate(${Math.min(innerWidth-40,x+90)}px,${y+150}px)`;t.className="st-t";t.setAttribute("role","status");t.innerHTML='<span>Натисни на будь-яку смужку, і під нею з\'являться товари</span><button>Зрозуміло</button>';
 document.body.append(f,t);dmUI=[f,t];t.querySelector("button").onclick=()=>dmEnd();
 const at=(ms,fn)=>setTimeout(()=>{if(dmUI&&dmUI[0]===f)fn()},ms);
 at(30,()=>{f.classList.add("in");t.classList.add("in");f.style.transform=`translate(${x}px,${y}px)`});
 at(1000,()=>{if(!dmFree()||!b.isConnected||Math.abs($("statp").scrollTop-y0)>3){dmEnd(true);return}f.classList.add("tap");LS.set("statDemo",1);if(!b.classList.contains("sel"))b.onclick({target:bar,clientX:x})});
 at(1450,()=>f.classList.remove("in"));at(8000,()=>dmEnd())}
// again: палець не встиг натиснути (людина гортала), покажемо, коли знову спиниться
function dmEnd(again){const u=dmUI;if(!u)return;dmUI=null;u.forEach(e=>e.classList.remove("in"));setTimeout(()=>u.forEach(e=>e.remove()),320);DM=again?0:2;if(again)demo()}
for(const t of ["touchstart","wheel","pointerdown","keydown"])addEventListener(t,()=>{dmA=performance.now()},{capture:true,passive:true});
// людина сама натиснула на смужку чи сектор: показувати вже нічого
box().addEventListener("click",e=>{if(e.isTrusted&&DM<2&&e.target.closest(".rk>button,.pod>button,.du,.bf>div,.rg,.dn path,.rn>button,.nn>button,.wl button")){LS.set("statDemo",1);if(dmUI)dmEnd();DM=2}},true);

function draw(k,still){const s=SEC.find(x=>x[0]===k),e=$("stat-"+k);if(!e)return;const c=e.querySelector(".sch"),x=c?c.scrollLeft:0;e.innerHTML=s[1]();const n=e.querySelector(".sch");if(n)n.scrollLeft=x;fxAdd(e,still);MV()}
function render(){box().innerHTML=`<div class="sg">${SEC.filter(x=>x[0]!=="same"||sameOn()).map(([k,f,w])=>`<section class="sc ${k==="s0"?"s0":""} ${w||(k==="nine"&&!sameOn())?"w2":""}" id="stat-${k}">${f()}</section>`).join("")}</div>
 <p class="st-f">Рахуємо товари, які є в нашій базі, станом на ${new Date(D.at).toLocaleString("uk-UA",{timeZone:"Europe/Kyiv",day:"numeric",month:"long",hour:"2-digit",minute:"2-digit"})}. Це не весь асортимент магазинів. Тип товару визначаємо за назвою, тож інколи можемо помилитися. Магазини, де менш як ${MIN} акційних товарів, не змагаються за середні показники.</p>`;FX=[];fxY=$("statp").scrollTop;fxI=0;fxD=1;fxAdd(box());count();demo();MV()}
async function load(){if(busy)return;busy=true;box().innerHTML='<div class="cmp-e">Рахую знижки…</div>';
 try{const r=await fetch("/api/shopstats?v="+encodeURIComponent(DBV||""));if(!r.ok)throw r.status;D=await r.json();
  S=(D.stores||[]).filter(x=>SBY[x.s]&&!SBY[x.s].soon);if(S.length<2)throw 0;
  BY={};S.forEach(x=>{BY[x.s]=x;x.ty=D.types.filter(t=>t.st.some(y=>y[0]===x.s&&y[1]>=3)).length});
  const big=S.map(x=>x.s);if(!BY[A])A=big.find(x=>x!==B);if(!BY[B])B=big.find(x=>x!==A);if(!BY[W])W=big[0];
  for(const k in D.items||{})if(!BYK.has(k)){const r=D.items[k];BYK.set(k,sbRow(r))}
  render()}
 catch(e){D=null;box().innerHTML='<div class="cmp-e">Не вдалося завантажити статистику<button onclick="STATS.show()">Спробувати ще</button></div>'}
 busy=false}

const secOpen=()=>{const x=parts(W).find(y=>y.t===WT),e=toggle(document.querySelector("#stat-waf .dn"),null,W,"d",WT);
  e.querySelector(".cap>span:last-child").innerHTML=`<b>${nT(WT)}</b>: ${goods(x.n)}${x.av?`, середня знижка −${p1(x.av)}%, найбільша −${x.mx}%`:""}`};
window.STATS={show(){D?render():load()},
 metric(k){M=k;draw("race")},all(){ALL=!ALL;draw("race",!ALL)},
 open(k){BACK=null;if($("sheet").classList.contains("show"))closeSheet();statLeave();enterStore(k,null)},cmp(){statLeave();openCmp()},
 item(k){openProduct(D.rec[k])},
 waf(i){W=S[i].s;WT="";draw("waf")},
 // сектор: виїжджає з кола, під ним подробиці й товари
 sec(t){WT=WT===t?"":t;draw("waf",true);if(WT)secOpen()},
 bar(b,k,m,t){const s=SBY[k].n;let a=b.closest(".pod")||b;if(b.closest(".rn"))for(const x of b.parentNode.children)if(x.tagName==="BUTTON"&&x.offsetTop===b.offsetTop)a=x;toggle(a,b,s,m,t)},
 duo(e,row,m){const i=e.target.closest("[data-i]"),r=row.getBoundingClientRect(),n=i?+i.dataset.i:e.clientX<r.left+r.width/2?0:1;toggle(row,row,n?B:A,m,"")},
 rnd(){const L=S.filter(x=>x.n>=MIN).map(x=>x.s),r=()=>L[Math.floor(Math.random()*L.length)];const o=A+B;for(let i=0;i<30;i++){A=r();B=r();if(A!==B&&A+B!==o&&SBY[A].g===SBY[B].g)break}if(A===B)B=L.find(x=>x!==A);draw("duel")},
 pick(i){const o=i?A:B;sheet(`<div class="sh-h"><h3>Обери магазин</h3><button class="xbtn" onclick="closeSheet()" aria-label="Закрити">✕</button></div><div class="sh-b"><div class="st-g">${S.map((x,j)=>`<button ${x.s===o?"disabled":""} onclick="STATS.set(${i},${j})">${lg(x.s)}${esc(nm(x.s))}</button>`).join("")}</div></div>`)},
 set(i,j){i?B=S[j].s:A=S[j].s;closeSheet();draw("duel")},
 type(i,b){const t=D.types[i],L=tyL(t);TI=i;sheet(`<div class="sh-h"><h3>${TY[t.t][0]} ${TY[t.t][1]}</h3><button class="xbtn" onclick="closeSheet()" aria-label="Закрити">✕</button></div>
  <div class="sh-b st-s"><p class="al-n">Середня знижка в кожному магазині. Усього ${goods(t.n)}. Натисни на смужку, щоб побачити товари.</p><div class="rk">${L.map(x=>`<button ${go(x[0],"d",t.t)} data-s="${SBY[x[0]].k}">${lg(x[0])}<div><span>${esc(nm(x[0]))}<b class="st-n">−${p1(x[2])}%</b></span><em><i style="--w:${x[2]/L[0][2]*100}%;--b:${col(x[0])}"></i></em></div></button>`).join("")}</div></div>`);
  const h=$("sheetIn").querySelector(".sh-b"),o=b?h.querySelector(`[data-s="${b.s}"]`):h.querySelector(".rk button");if(o){const e=toggle(o,o,SBY[o.dataset.s].n,"d",t.t);if(b&&e)e.dataset.x=b.x}if(b)h.scrollTop=b.y}};
// ── стан сторінки для запису візиту й відтворення: [показник, усі магазини, пара двобою, магазин кола, сектор, 0 (колись номер кола), вікно типу], [[блок, магазин, режим, тип] кожного відкритого ряду товарів]
const TS=()=>$("sheet").classList.contains("show")&&document.querySelector("#sheetIn .st-s"),inB=k=>k==="sh"?TS():$("stat-"+k);
STATS.snap=()=>D&&[[M,ALL?1:0,A,B,W,WT,0,TS()?D.types[TI].t:""],[...document.querySelectorAll("#statIn .stx"+(TS()?",#sheetIn .st-s .stx":""))].map(e=>[e.closest(".sh-b")?"sh":e.closest(".sc").id.slice(5),...e.dataset.k.split("|")])];
STATS.put=([v,L])=>{if(!D)return;const [m,all,a,b,w,t,,ts]=v,ok=x=>Object.hasOwn(BY,x);
 if(RK[m]&&(m!==M||!!all!==ALL)){M=m;ALL=!!all;draw("race",true)}
 if(ok(a)&&ok(b)&&a!==b&&(a!==A||b!==B)){A=a;B=b;draw("duel",true)}
 if(ok(w)&&(w!==W||t!==WT)){W=w;WT=ring().some(x=>x.t===t)?t:"";draw("waf",true)}
 const i=D.types.findIndex(x=>x.t===ts);if(i>=0&&TY[ts]&&(!TS()||TI!==i)){BACK=null;STATS.type(i)}
 for(const k of ["race","duel","range","waf","same","nine",...(ts?["sh"]:[])]){const c=inB(k),r=L.find(x=>x[0]===k),e=c&&c.querySelector(".stx");if(!c||(r?r.slice(1).join("|"):"")===(e?e.dataset.k:""))continue;
  if(!r){e.remove();c.querySelectorAll(".sel").forEach(x=>x.classList.remove("sel"));continue}
  const [,s,md,ty]=r;if(!ok(s)||!cap(md)||ty&&ty!=="-"&&!TY[ty])continue;
  if(k==="waf"){if(WT)secOpen();continue}
  if(k==="duel"){const d=[...c.querySelectorAll("[onclick^='STATS.duo']")].find(x=>x.getAttribute("onclick").endsWith(`'${md}')`));if(d)toggle(d,d,s,md,ty);continue}
  const f=()=>[...c.querySelectorAll("[onclick^='STATS.bar']")].find(x=>x.getAttribute("onclick").endsWith(`,'${SBY[s].k}','${md}','${ty}')`));let d=f();
  if(!d&&k==="race"&&!ALL){ALL=true;draw("race",true);d=f()}
  if(d)STATS.bar(d,SBY[s].k,md,ty);else toggle(c.lastElementChild,null,s,md,ty)}};
// товар, відкритий із вікна типу, після закриття повертає в це саме вікно
let TI=0;const close0=window.closeSheet;
document.addEventListener("click",e=>{const c=e.target.closest(".st-s .aipc[data-k]");if(!c){if(e.target.closest(".tabs"))BACK=null;return}if(e.target.closest(".add"))return;
 const x=c.closest(".stx"),h=c.closest(".sh-b");BACK={i:TI,s:SBY[x.dataset.k.split("|")[0]].k,x:c.parentNode.scrollLeft,y:h.scrollTop}},true);
window.closeSheet=function(...a){const b=BACK;BACK=null;MV();close0.apply(this,a);if(b)setTimeout(()=>{if($("statp").classList.contains("on")&&!$("sheet").classList.contains("show"))STATS.type(b.i,b)},270)};
})();
