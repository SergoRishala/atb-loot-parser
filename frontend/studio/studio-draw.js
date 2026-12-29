// Редактор реклами (/admin/studio), частина 1: малювання.
// Кожна сцена малюється на canvas в одиницях макета (сторіс = 2165×3840, як у Figma), тож картинка,
// перегляд і відео завжди однакові. t = null означає «готовий кадр» (банер), число — секунди від початку сцени.

const FMT={story:{n:"Сторіс, Reels",s:"9:16",w:2165,h:3840,o:[1080,1920]},post:{n:"Пост",s:"4:5",w:2160,h:2700,o:[1080,1350]},
 sq:{n:"Квадрат",s:"1:1",w:2160,h:2160,o:[1080,1080]},wide:{n:"YouTube",s:"16:9",w:3840,h:2160,o:[1920,1080]},cover:{n:"Обкладинка",s:"1,9:1",w:2400,h:1260,o:[1200,630]}};
const FONTS=["Google Sans","Montserrat","Unbounded","Rubik","Manrope","Raleway","Caveat"];

// іконки дока: перші десять ті самі, що на сайті (mobile.html): [назва, контур, зафарбована]
const ICO={
 home:["Головна", "<path d=\"M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z\"/>", "<g fill=\"currentColor\" fill-rule=\"evenodd\"><path d=\"M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z\"/></g>"],
 promo:["Акції", "<path d=\"M3 12.2V4a1 1 0 0 1 1-1h8.2a1 1 0 0 1 .7.3l8 8a1 1 0 0 1 0 1.4l-8.2 8.2a1 1 0 0 1-1.4 0l-8-8a1 1 0 0 1-.3-.7z\"/><circle cx=\"8\" cy=\"8\" r=\"1.6\" fill=\"currentColor\"/>", "<g fill=\"currentColor\" fill-rule=\"evenodd\"><path d=\"M3 12.2V4a1 1 0 0 1 1-1h8.2a1 1 0 0 1 .7.3l8 8a1 1 0 0 1 0 1.4l-8.2 8.2a1 1 0 0 1-1.4 0l-8-8a1 1 0 0 1-.3-.7zM8 5.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2z\"/></g>"],
 ai:["ШІ", "<path d=\"M10.5 4.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z\"/><path d=\"M19 3v4M17 5h4M19.5 17v3M18 18.5h3\"/>", "<g fill=\"currentColor\" fill-rule=\"evenodd\"><path d=\"M10.5 4.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z\"/><path d=\"M19 3v4M17 5h4M19.5 17v3M18 18.5h3\"/></g>"],
 cmp:["Порівняння", "<path d=\"M12 4v16M8 20h8M5 7h14M12 4.5V7\"/><path d=\"M5 7 2.5 13.5a2.7 2.7 0 0 0 5 0zM19 7l-2.5 6.5a2.7 2.7 0 0 0 5 0z\"/>", "<g fill=\"currentColor\" fill-rule=\"evenodd\"><path fill=\"none\" stroke-width=\"2.6\" d=\"M12 4v16M8 20h8M5 7h14\"/><path d=\"M5 7 2.5 13.5a2.7 2.7 0 0 0 5 0zM19 7l-2.5 6.5a2.7 2.7 0 0 0 5 0z\"/></g>"],
 cats:["Каталог", "<rect x=\"4\" y=\"4\" width=\"6.5\" height=\"6.5\" rx=\"2\"/><rect x=\"13.5\" y=\"4\" width=\"6.5\" height=\"6.5\" rx=\"2\"/><rect x=\"4\" y=\"13.5\" width=\"6.5\" height=\"6.5\" rx=\"2\"/><rect x=\"13.5\" y=\"13.5\" width=\"6.5\" height=\"6.5\" rx=\"2\"/>", "<g fill=\"currentColor\" fill-rule=\"evenodd\"><rect x=\"4\" y=\"4\" width=\"6.5\" height=\"6.5\" rx=\"2\"/><rect x=\"13.5\" y=\"4\" width=\"6.5\" height=\"6.5\" rx=\"2\"/><rect x=\"4\" y=\"13.5\" width=\"6.5\" height=\"6.5\" rx=\"2\"/><rect x=\"13.5\" y=\"13.5\" width=\"6.5\" height=\"6.5\" rx=\"2\"/></g>"],
 cart:["Кошик", "<path d=\"M5 7h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z\"/><path d=\"M9 7V6a3 3 0 0 1 6 0v1\"/>", "<g fill=\"currentColor\" fill-rule=\"evenodd\"><path d=\"M5 7h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z\"/><path fill=\"none\" d=\"M9 7V6a3 3 0 0 1 6 0v1\"/></g>"],
 radar:["Радар", "<circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><path d=\"M12 12 18 6\"/><circle cx=\"8\" cy=\"8.5\" r=\"1\" fill=\"currentColor\"/>", "<g fill=\"currentColor\" fill-rule=\"evenodd\"><path stroke=\"none\" d=\"M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM12 6a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z\"/></g>"],
 fav:["Обране", "<path d=\"M12 20.5 4.3 12.9a5 5 0 0 1 7.1-7.1l.6.6.6-.6a5 5 0 0 1 7.1 7.1z\"/>", "<g fill=\"currentColor\" fill-rule=\"evenodd\"><path d=\"M12 20.5 4.3 12.9a5 5 0 0 1 7.1-7.1l.6.6.6-.6a5 5 0 0 1 7.1 7.1z\"/></g>"],
 shops:["Магазини", "<path d=\"M4 10v10h16V10M3 9l2-5h14l2 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM10 20v-5h4v5\"/>", "<g fill=\"currentColor\" fill-rule=\"evenodd\"><path d=\"M3 9l2-5h14l2 5a3 3 0 0 1-2 2.8V20h-4v-5h-6v5H5v-8.2A3 3 0 0 1 3 9z\"/></g>"],
 stats:["Статистика", "<rect x=\"3.5\" y=\"12\" width=\"4.6\" height=\"8.5\" rx=\"1.4\"/><rect x=\"9.7\" y=\"3.5\" width=\"4.6\" height=\"17\" rx=\"1.4\"/><rect x=\"15.9\" y=\"8\" width=\"4.6\" height=\"12.5\" rx=\"1.4\"/>", "<g fill=\"currentColor\" stroke=\"none\"><rect x=\"2.4\" y=\"11\" width=\"5.6\" height=\"10.5\" rx=\"1.8\"/><rect x=\"9.2\" y=\"2.5\" width=\"5.6\" height=\"19\" rx=\"1.8\"/><rect x=\"16\" y=\"7\" width=\"5.6\" height=\"14.5\" rx=\"1.8\"/></g>"],
 search:["Пошук",'<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>','<circle cx="11" cy="11" r="6.5" fill="currentColor"/><path d="m16 16 4.5 4.5" stroke-width="3"/>'],
 bell:["Сповіщення",'<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4"/>','<g fill="currentColor"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 21h4"/></g>'],
 user:["Профіль",'<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>','<g fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0z"/></g>'],
 gift:["Подарунки",'<path d="M4 11h16v9H4zM3 7.5h18V11H3zM12 7.5V20M12 7.5S10.5 3 8 3.5 7 7.5 12 7.500s6.5-3.5 4-4-4 4-4 4"/>','<g fill="currentColor"><path d="M4 12.500h7V21H5a1 1 0 0 1-1-1zM13 12.500h7V20a1 1 0 0 1-1 1h-6zM3 7.500h18V11H3z"/></g><path d="M12 7.500S10.5 3 8 3.5 7 7.5 12 7.500s6.5-3.5 4-4-4 4-4 4"/>'],
 pct:["Знижки",'<path d="M18.5 5.500l-13 13"/><circle cx="7" cy="7" r="2.7"/><circle cx="17" cy="17" r="2.7"/>','<path d="M18.5 5.500l-13 13" stroke-width="3"/><g fill="currentColor"><circle cx="7" cy="7" r="2.7"/><circle cx="17" cy="17" r="2.7"/></g>'],
 star:["Рекомендації",'<path d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.200L12 17l-5.6 3 1.2-6.200L3 9.500l6.3-.8z"/>','<path fill="currentColor" d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.200L12 17l-5.6 3 1.2-6.200L3 9.500l6.3-.8z"/>'],
 pin:["Мапа",'<path d="M12 21.500S5 15 5 10a7 7 0 0 1 14 0c0 5-7 11.5-7 11.500z"/><circle cx="12" cy="10" r="2.5"/>','<path fill="currentColor" fill-rule="evenodd" d="M12 21.500S5 15 5 10a7 7 0 0 1 14 0c0 5-7 11.5-7 11.500zM12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/>'],
 car:["Доставка",'<path d="M2.5 6h11v10h-11zM13.5 9.500h4l3.5 3.500v3h-7.5"/><circle cx="7" cy="17.5" r="2"/><circle cx="17" cy="17.5" r="2"/>','<g fill="currentColor"><path d="M2.5 6h11v10h-11zM13.5 9.500h4l3.5 3.500v3h-7.500z"/><circle cx="7" cy="17.5" r="2"/><circle cx="17" cy="17.5" r="2"/></g>'],
 scan:["Сканер",'<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 9v6M12 9v6M16 9v6"/>','<path stroke-width="2.8" d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 9v6M12 9v6M16 9v6"/>'],
 chat:["Чат",'<path d="M4 5h16v11H10l-4 4v-4H4z"/>','<path fill="currentColor" d="M4 5h16v11H10l-4 4v-4H4z"/>'],
 bolt:["Гаряче",'<path d="M13 2.5 5 13.500h6l-1 8 8-11h-6z"/>','<path fill="currentColor" d="M13 2.5 5 13.500h6l-1 8 8-11h-6z"/>'],
 wallet:["Економія",'<path d="M4 7h15a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 7l12-3v3M15 13.500h5"/>','<path fill="currentColor" fill-rule="evenodd" d="M4 7l12-3v3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM16 12a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/>']};

// магазини: назва в базі → [підпис, колір, лого]; лого й назви з адмінки накладаються зверху (/api/shops)
const SH={"АТБ":["АТБ","#AA1A22","atb"],"Сільпо":["Сільпо","#FF7908","silpo"],"Сімі":["Сім 23","#6C4594","simi"],"Аврора":["Аврора","#FDD501","avrora"],"Копійочка":["Копійочка","#B73C1A","kopiyochka"],
 "Ева":["EVA","#73BF43","eva"],"Брокард":["Brocard","#448E99","brocard"],"Мейкап":["Makeup","#000000","makeup"],"JYSK":["JYSK","#143c8a","jysk"],"Sinsay":["Sinsay","#111111","sinsay"],"Ашан":["Ашан","#E2001A","auchan"],
 "Епіцентр":["Епіцентр","#0050A0"],"Rozetka":["Rozetka","#00A046"],"Varus":["Varus","#FF6100"],"Фора":["Фора","#E2001A"],"АНЦ":["АНЦ","#00A651"],"Аптека 9-1-1":["Аптека 9-1-1","#E31E24"],"Аптека 3і":["Аптека 3і","#2B2E83","apteka3i"],
 "Бажаємо здоров'я":["Бажаємо здоров'я","#0A5DB5"],"Близенько":["Близенько","#8FC95C"],"Рукавичка":["Рукавичка","#F37021"],"Подорожник":["Подорожник","#009F76","podorozhnyk"]};
const SHK={epicentr:"Епіцентр",rozetka:"Rozetka",varus:"Varus",fora:"Фора",anc:"АНЦ",apteka911:"Аптека 9-1-1",apteka:"Бажаємо здоров'я",blyzenko:"Близенько",rukavychka:"Рукавичка"};
for(const n in SH)if(SH[n][2]){SHK[SH[n][2]]=n;SH[n][2]="/icons/stores/"+SH[n][2]+".png"}
const shop=n=>SH[n]||[n||"","#888"];
// QR на https://naradari.vercel.app, порахований наперед
const QR=["11111110000110011111101111111","10000010010110000000101000001","10111010101100101010101011101","10111010101110001110001011101","10111010111101110111101011101","10000010100101111100101000001","11111110101010101010101111111","00000000100111010011000000000","10111110001110110100001111100","10010100111010011011111110001","00010011001100000010000110000","10001100101000101001010011010","01011111010100001100100001100","00110100011111110001111110001","10011010000001111010110001100","11100101000011010010100010010","01101111000000110100000101100","10111100011010011001101110101","10111111110110000010010110100","10000000111010101011111010010","10000011110000001010111110111","00000000111111110111100011111","11111110000111111101101011100","10000010100001010111100010001","10111010100110110000111110111","10111010100100011010100001100","10111010101001100011111111110","10000010010000001000111001010","11111110101001001010000100100"];

// ── картинки ──
const IMGS=new Map();let onImg=()=>{};
// фото беремо через CDN із дозволом на читання, інакше браузер не дасть зберегти картинку; запасний шлях — через наш сервер
function img(src){
 if(!src)return null;let e=IMGS.get(src);if(e)return e.ok?e.im:null;
 e={ok:false,done:false};IMGS.set(src,e);
 const web=/^https?:/.test(src),L=web?["https://wsrv.nl/?url="+encodeURIComponent(src)+"&w=900&h=900&fit=inside&we&output=webp&q=90","/api/imgproxy?u="+encodeURIComponent(src)]:[src];
 e.p=(async()=>{for(const u of L){try{const im=new Image();if(web)im.crossOrigin="anonymous";im.src=u;
   await Promise.race([im.decode(),new Promise((_,r)=>setTimeout(r,12000,"довго"))]);e.im=im;e.ok=true;break}catch(x){}}
  e.done=true;onImg()})();return null}
const imgState=src=>{const e=IMGS.get(src);return !e||!e.done?"wait":e.ok?"ok":"bad"};
async function imgsReady(){for(let i=0;i<6;i++){const w=[...IMGS.values()].filter(e=>!e.done);if(!w.length)return;await Promise.all(w.map(e=>e.p))}}
const icon=(k,c,f)=>ICO[k]&&img("data:image/svg+xml;utf8,"+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 24 24" fill="none" stroke="${c}" color="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICO[k][f?2:1]}</svg>`));
// вирізати білий фон: заливка від країв, тож білі деталі всередині товару лишаються
const CUTS=new Map();
function cut(src){const im=img(src);if(!im)return null;if(CUTS.has(src))return CUTS.get(src);
 const k=Math.min(1,700/Math.max(im.naturalWidth,im.naturalHeight)),w=Math.max(1,Math.round(im.naturalWidth*k)),h=Math.max(1,Math.round(im.naturalHeight*k)),c=mk(w,h),x=c.getContext("2d");x.drawImage(im,0,0,w,h);
 let out=c;try{const D=x.getImageData(0,0,w,h),d=D.data,seen=new Uint8Array(w*h),q=[],lo=i=>Math.min(d[i*4],d[i*4+1],d[i*4+2]),put=i=>{if(!seen[i]&&(d[i*4+3]<20||lo(i)>238)){seen[i]=1;q.push(i)}};
  for(let i=0;i<w;i++){put(i);put((h-1)*w+i)}for(let j=0;j<h;j++){put(j*w);put(j*w+w-1)}
  while(q.length){const i=q.pop(),a=i%w;if(a)put(i-1);if(a<w-1)put(i+1);if(i>=w)put(i-w);if(i<w*(h-1))put(i+w)}
  for(let i=0;i<w*h;i++)if(seen[i])d[i*4+3]=0;else{const a=i%w;if((a&&seen[i-1])||(a<w-1&&seen[i+1])||(i>=w&&seen[i-w])||(i<w*(h-1)&&seen[i+w]))d[i*4+3]=Math.min(d[i*4+3],Math.max(60,(255-lo(i))*5))}
  x.putImageData(D,0,0)}catch(e){out=im}
 CUTS.set(src,out);return out}

// ── дрібниці ──
const mk=(w,h)=>{const c=document.createElement("canvas");c.width=w;c.height=h;return c};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mix=(a,b,k)=>a+(b-a)*k;
const smooth=x=>x*x*(3-2*x);
const eo=x=>1-(1-x)**3,eb=x=>{const c=1.6;return x<=0?0:x>=1?1:1+(c+1)*(x-1)**3+c*(x-1)**2},eio=x=>x<.5?4*x**3:1-(-2*x+2)**3/2;
const pr=(t,d,l)=>t===null?1:clamp((t-d)/l);
const rnd=i=>{const x=Math.sin(i*127.1+11.7)*43758.5453;return x-Math.floor(x)};
const uah=v=>{if(v==null||v==="")return "";const r=Math.round(v*100)/100;return Number.isInteger(r)?String(r):r.toFixed(2).replace(".",",")};
const rgb=h=>{h=(h||"#000").replace("#","");if(h.length<6)h=[...h].map(c=>c+c).join("");const n=parseInt(h.slice(0,6),16);return [n>>16,n>>8&255,n&255]};
const rgba=(h,a)=>`rgba(${rgb(h)},${a})`;
const lum=h=>{const [r,g,b]=rgb(h);return (.299*r+.587*g+.114*b)/255};
const onC=h=>lum(h)>.62?"#000000":"#ffffff";
const rr=(x,a,b,w,h,r)=>{x.beginPath();x.roundRect(a,b,w,h,Math.max(0,Math.min(r,w/2,h/2)))};
const fr=(x,a,b,w,h,r,c)=>{rr(x,a,b,w,h,r);x.fillStyle=c;x.fill()};
const fnt=(s,w,f)=>`${w} ${s}px "${f}", Inter, -apple-system, system-ui, sans-serif`;
const kOf=x=>{const m=x.getTransform();return Math.hypot(m.a,m.b)};            // скільки пікселів в одиниці: тіні canvas не масштабує
const shadow=(x,c,b,y=0)=>{const k=kOf(x);x.shadowColor=c;x.shadowBlur=b*k;x.shadowOffsetY=y*k};
const noSh=x=>{x.shadowColor="transparent";x.shadowBlur=0;x.shadowOffsetY=0};
function pic(x,im,a,b,w,h,cover){const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height;if(!iw||!ih)return;const k=(cover?Math.max:Math.min)(w/iw,h/ih);x.drawImage(im,a+(w-iw*k)/2,b+(h-ih*k)/2,iw*k,ih*k)}
function ell(x,s,w){if(x.measureText(s).width<=w)return s;while(s&&x.measureText(s+"…").width>w)s=s.slice(0,-1);return s.trimEnd()+"…"}
// розбити на рядки; *слово* — виділене кольором
function lines(x,s,w,max=99){const out=[];let acc=false;
 for(const p of String(s||"").split("\n")){let L=[],lw=0;const sp=x.measureText(" ").width;
  for(let wd of p.split(/\s+/).filter(Boolean)){let a=acc;if(wd[0]==="*"){a=acc=true;wd=wd.slice(1)}const m=wd.match(/^([^*]*)\*(.*)$/);if(m){acc=false;wd=m[1]+m[2]}if(!wd)continue;
   const ww=x.measureText(wd).width;if(L.length&&lw+sp+ww>w){out.push({L,w:lw});L=[];lw=0}
   L.push({s:wd,a,x:lw?lw+sp:0,w:ww});lw+=(lw?sp:0)+ww}
  out.push({L,w:lw})}
 if(out.length>max){out.length=max;const l=out[max-1].L;if(l.length){const e=l[l.length-1];e.s=ell(x,e.s+"…",Math.max(40,w-e.x))}}
 return out}

// слово не в фокусі: малюємо лише розмиту тінь (сам текст за краєм полотна), бо фільтри canvas є не в кожному Safari
function soft(x,s,a,b,col,bl){const k=kOf(x),m=x.getTransform();x.save();x.shadowColor=typeof col==="string"?col:"#888";x.shadowBlur=bl*k*2;x.shadowOffsetX=2e4;x.shadowOffsetY=0;x.fillStyle="#000";x.setTransform(m.a,m.b,m.c,m.d,m.e-2e4,m.f);x.fillText(s,a,b);x.restore()}
// напис з анімацією за словами чи літерами; end — коли сцена закінчується (тоді текст зникає), null — лишається
function words(x,o,t){const {s,cx,y,w,size,wt,f,col,ac,ac2,al="center",an="none",d=0,sp=1,max=99,end=null,out="none"}=o;if(!s)return null;
 x.font=fnt(size,wt,f);x.textAlign="left";x.textBaseline="alphabetic";const L=lines(x,s,w,max),lh=size*1.16,mw=Math.max(1,...L.map(l=>l.w)),x0=al==="center"?cx-mw/2:al==="right"?cx+w/2-mw:cx-w/2;
 let n=0,ch=0;const step=(an==="type"?.045:.09)/sp;
 L.forEach((l,i)=>{const by=y+i*lh+size*.36,lx=al==="center"?cx-l.w/2:al==="right"?cx+w/2-l.w:cx-w/2;
  l.L.forEach(e=>{let c=col;if(e.a){c=ac;if(ac2&&ac2!==ac){c=x.createLinearGradient(lx+e.x,by-size,lx+e.x+e.w,by);c.addColorStop(0,ac);c.addColorStop(1,ac2)}}
   x.save();x.fillStyle=c;let tx=e.s,foc=1;
   if(t!==null&&an!=="none"){
    let sharp=1;if(an==="blur"){const p=pr(t,d+n*.08/sp,.4/sp),q=smooth(p);sharp=q;x.translate(0,(1-eo(p))*size*.28)}
    if(an==="type"){tx=e.s.slice(0,Math.max(0,Math.floor((t-d)/step)-ch));ch+=e.s.length+1}
    else if(an==="blur")foc=sharp;else{const by1=an==="words"||an==="drop"||an==="wave",p=pr(t,d+(by1?n*step:0),.6/sp),q=eo(p),mx=lx+e.x+e.w/2,k0=x.globalAlpha;x.globalAlpha=k0*clamp(p*1.6);
     if(an==="up"||an==="words")x.translate(0,(1-q)*size*.9);
     else if(an==="drop")x.translate(0,-(1-eb(p))*size*1.4);
     else if(an==="wave")x.translate(0,(1-q)*size*.6+Math.sin(t*3+n*.7)*size*.05);
     else if(an==="zoom"){const k=mix(.5,1,eb(p)),yy=y+(L.length-1)*lh/2;x.translate(cx,yy);x.scale(k,k);x.translate(-cx,-yy)}
     else if(an==="flip"){x.translate(mx,by);x.scale(1,eb(p));x.translate(-mx,-by)}}}
   if(t!==null&&end!==null&&out!=="none"){const p=pr(t,end-.34+Math.min(n,6)*.015,.22),q=smooth(p);if(out==="blur"){foc=Math.min(foc,1-q);x.translate(0,-q*size*.1)}else{x.globalAlpha*=1-q;if(out==="up")x.translate(0,-q*size*.8);if(out==="down")x.translate(0,q*size*.8)}}
   if(foc<.995){const k0=x.globalAlpha,bl=(1-foc)*size*.3;if(foc>.002){x.globalAlpha=k0*clamp(foc*1.7);soft(x,tx,lx+e.x,by,e.a?ac:col,bl);x.globalAlpha=k0*clamp((foc-.55)/.45);if(foc>.55)x.fillText(tx,lx+e.x,by)}}else x.fillText(tx,lx+e.x,by);
   x.restore();n++})});
 return {x:x0,y:y-size*.55,w:mw,h:(L.length-1)*lh+size*1.1}}

const SCR=[];                                         // запасні полотна, щоб не створювати нові щокадру
function scr(i,w,h){let c=SCR[i];if(!c||c.width!==w||c.height!==h)c=SCR[i]=mk(w,h);const x=c.getContext("2d");x.setTransform(1,0,0,1,0,0);x.globalAlpha=1;x.globalCompositeOperation="source-over";noSh(x);x.clearRect(0,0,w,h);return [c,x]}

// ── розкладка: де заголовок, де вміст, для кожного формату. Числа сторіс зняті з макета Figma ──
function layout(F,S){const W=F.w,H=F.h,tall=H/W;
 if(tall>1.5)return {tx:W/2,tw:W*.86,ty:522,sy:726,k:1,fy:H-165,r:{x:194,y:1018,w:1783,h:2497}};
 if(tall>1.1)return {tx:W/2,tw:W*.88,ty:285,sy:460,k:.92,fy:H-85,r:{x:150,y:600,w:W-300,h:H-600-(S.foot?190:110)}};
 if(tall>.8)return {tx:W/2,tw:W*.88,ty:215,sy:372,k:.84,fy:H-70,r:{x:150,y:490,w:W-300,h:H-490-(S.foot?160:90)}};
 const u=W/3840;return {tx:W*.27,tw:W*.42,ty:H*.44,sy:H*.44+200*u,k:u,fy:H-150*u,r:{x:W*.53,y:H*.07,w:W*.42,h:H*.86},side:true}}

// ── тло ──
function drawBg(x,S,W,H,t){const c=S.c,T=t??2.4;x.fillStyle=c.bg;x.fillRect(0,0,W,H);
 if(S.bg.k==="grad"){const a=(S.bg.ang??160)*Math.PI/180,l=Math.abs(W*Math.sin(a))+Math.abs(H*Math.cos(a)),dx=Math.sin(a)*l/2,dy=-Math.cos(a)*l/2,g=x.createLinearGradient(W/2-dx,H/2-dy,W/2+dx,H/2+dy);
  g.addColorStop(0,c.bg);g.addColorStop(1,c.bg2);x.fillStyle=g;x.fillRect(0,0,W,H)}
 else if(S.bg.k==="glow"){const g=x.createRadialGradient(W/2,H*.62,0,W/2,H*.62,Math.max(W,H)*.6);g.addColorStop(0,c.bg2);g.addColorStop(1,rgba(c.bg2,0));x.fillStyle=g;x.fillRect(0,0,W,H)}
 else if(S.bg.k==="blobs"){[[.2,.2,.7,c.bg2],[.85,.35,.6,c.ac],[.3,.85,.75,c.ac2||c.bg2],[.9,.95,.5,c.bg2]].forEach(([a,b,r,k],i)=>{const cx=W*(a+Math.sin(T*.5+i*2)*.12),cy=H*(b+Math.cos(T*.4+i)*.07),R=Math.max(W,H*.6)*r,g=x.createRadialGradient(cx,cy,0,cx,cy,R);g.addColorStop(0,rgba(k,.75));g.addColorStop(1,rgba(k,0));x.fillStyle=g;x.fillRect(0,0,W,H)})}
 else if(S.bg.k==="img"){const im=img(S.bg.src);if(im){const z=1+(S.an.float&&t!==null?t*.012:0);x.save();x.translate(W/2,H/2);x.scale(z,z);x.translate(-W/2,-H/2);pic(x,im,0,0,W,H,true);x.restore();if(S.bg.dim){x.fillStyle=rgba(c.bg,S.bg.dim/100);x.fillRect(0,0,W,H)}}}
 const ink=rgba(c.title,.09);x.strokeStyle=x.fillStyle=ink;x.lineWidth=5;
 if(S.bg.pat==="dots"){for(let a=60;a<W;a+=120)for(let b=60;b<H;b+=120){x.beginPath();x.arc(a,b,9,0,7);x.fill()}}
 else if(S.bg.pat==="grid"){x.beginPath();for(let a=0;a<W;a+=180){x.moveTo(a,0);x.lineTo(a,H)}for(let b=0;b<H;b+=180){x.moveTo(0,b);x.lineTo(W,b)}x.stroke()}
 else if(S.bg.pat==="lines"){x.lineWidth=60;x.beginPath();for(let a=-H;a<W+H;a+=200){x.moveTo(a,0);x.lineTo(a+H,H)}x.stroke()}
 else if(S.bg.pat==="rings"){const m=Math.max(W,H),off=t===null?0:(t*120)%260;for(let r=130+off;r<m;r+=260){x.globalAlpha=clamp(1.3-r/m);x.beginPath();x.arc(W/2,H*.6,r,0,7);x.stroke()}x.globalAlpha=1}}

// ── частинки поверх усього ──
function drawFx(x,S,W,H,t){const k=S.fx;if(!k||k==="none")return;const T=t??3.3,n=k==="conf"?110:80,C=[S.c.ac,S.c.ac2||S.c.bg2,"#FDD501","#2FC26E","#3D8BFF"];
 for(let i=0;i<n;i++){const v=mix(.07,.2,rnd(i+9)),y=((rnd(i)+T*v)%1.1-.05)*H,a=(rnd(i+50)+Math.sin(T*1.3+i)*.018)*W,s=mix(9,30,rnd(i+77));x.save();x.translate(a,y);
  if(k==="snow"){x.globalAlpha=mix(.4,1,rnd(i+3));x.fillStyle=lum(S.c.bg)>.8?"#b9d3ee":"#fff";x.beginPath();x.arc(0,0,s*.7,0,7);x.fill()}
  else if(k==="conf"){x.rotate(T*3*(rnd(i+4)-.5)+i);x.scale(1,Math.cos(T*4+i));x.fillStyle=C[i%5];x.fillRect(-s*.7,-s*.4,s*1.5,s*.9)}
  else{const b=.5+.5*Math.sin(T*3+i*2.1);x.globalAlpha=b;x.fillStyle=S.c.ac2||S.c.ac;x.translate(0,rnd(i+31)*H-y);x.beginPath();for(let j=0;j<8;j++){const r=j%2?s*.25:s*1.3,g=j*Math.PI/4;x.lineTo(Math.cos(g)*r,Math.sin(g)*r)}x.fill()}
  x.restore()}}

// ── лого магазину в кружечку ──
function shopLogo(x,store,cx,cy,r,ring){const s=shop(store),im=img(s[2]);x.save();if(ring){x.beginPath();x.arc(cx,cy,r*1.12,0,7);x.fillStyle=ring;x.fill()}
 x.beginPath();x.arc(cx,cy,r,0,7);x.fillStyle=im?"#fff":s[1];x.fill();x.clip();
 if(im)pic(x,im,cx-r,cy-r,r*2,r*2,true);else{x.fillStyle=onC(s[1]);x.font=fnt(r*1.05,700,"Google Sans");x.textAlign="center";x.textBaseline="middle";x.fillText(s[0][0]||"?",cx,cy+r*.06)}
 x.restore()}
const photo=(p,S)=>S.cards.cut?cut(p.image):img(p.image);
const priceAt=(p,t,d,S)=>{if(!S.an.count||t===null||p.old_price==null)return p.new_price;const q=eo(pr(t,d,.9));return q>=1?p.new_price:Math.round(mix(p.old_price,p.new_price,q))};

// ── картка товару. База 750×995, як у макеті; без товару лишаються порожні смужки ──
function drawCard(x,S,p,a,b,w,o){const u=w/750,c=S.c,k=S.cards,h=995*u,{t=null,d=0,n=0,active}=o;
 x.save();if(k.sh)shadow(x,"rgba(20,24,50,.16)",50*u,18*u);const shc=p&&k.tint?shop(p.store)[1]:null;fr(x,a,b,w,h,(k.r??86)*u,shc||c.card);noSh(x);
 if(active){x.lineWidth=12;x.strokeStyle="#2F6BFF";x.stroke()}
 const ink=shc?onC(shc):c.ctext,px=a+49*u,py=b+61*u,pw=652*u,ph=600*u;
 fr(x,px,py,pw,ph,Math.max(20,(k.r??86)*.73)*u,c.photo);
 if(!p){fr(x,px,b+724*u,pw,60*u,30*u,c.photo);fr(x,a+409*u,b+828*u,280*u,60*u,30*u,c.photo);x.restore();return}
 x.save();x.clip();const im=photo(p,S);if(im)pic(x,im,px+26*u,py+26*u,pw-52*u,ph-52*u);else{x.fillStyle=rgba(c.ctext,.25);x.font=fnt(150*u,600,S.font);x.textAlign="center";x.textBaseline="middle";x.fillText(imgState(p.image)==="bad"||!p.image?"🛍":"…",px+pw/2,py+ph/2)}x.restore();
 if(k.disc&&p.discount){const s="−"+p.discount+"%",z=S.an.pulse&&t!==null?1+.07*Math.sin(t*5+n):1;x.font=fnt(58*u,700,S.font);const bw=x.measureText(s).width+56*u;x.save();x.translate(px+20*u+bw/2,py+66*u);x.scale(z,z);fr(x,-bw/2,-46*u,bw,92*u,46*u,c.badge);x.fillStyle=onC(c.badge);x.textAlign="center";x.textBaseline="middle";x.fillText(s,0,4*u);x.restore()}
 if(k.store)shopLogo(x,p.store,px+pw-72*u,py+72*u,52*u,rgba("#000000",.07));
 if(k.name){x.font=fnt(48*u,500,S.font);x.fillStyle=ink;x.textAlign="left";x.textBaseline="alphabetic";lines(x,(p.name||"").replace(/\*/g,""),pw-8*u,2).forEach((l,i)=>l.L.forEach(e=>x.fillText(e.s,px+4*u+e.x,b+(724+i*56)*u)))}
 const plus=k.plus,ry=b+900*u,rx=a+w-49*u-(plus?112*u:4*u);x.textBaseline="alphabetic";
 if(k.price){const s=uah(priceAt(p,t,d+.35,S))+" ₴";x.font=fnt(84*u,700,S.font);x.fillStyle=shc?ink:p.old_price?c.price:ink;x.textAlign="right";x.fillText(s,rx,ry+28*u);
  const sw=x.measureText(s).width;if(k.old&&p.old_price){x.font=fnt(48*u,500,S.font);const o2=uah(p.old_price)+" ₴",ow=x.measureText(o2).width;if(ow+sw+30*u<rx-px){x.fillStyle=rgba(shc?ink:c.ctext,.5);x.textAlign="left";x.fillText(o2,px+4*u,ry+22*u);x.fillRect(px+2*u,ry+4*u,ow+6*u,5*u)}}}
 if(plus){const q=o.tapped||0,z=o.press?.85:1,R=46*u*z,cx=a+w-49*u-46*u,cy=ry;x.beginPath();x.arc(cx,cy,R,0,7);x.fillStyle=q?c.price:c.don;x.fill();x.strokeStyle=x.fillStyle=onC(q?c.price:c.don);x.lineWidth=9*u;x.lineCap="round";x.lineJoin="round";x.beginPath();if(q){x.moveTo(cx-18*u,cy);x.lineTo(cx-4*u,cy+15*u);x.lineTo(cx+20*u,cy-15*u)}else{x.moveTo(cx-20*u,cy);x.lineTo(cx+20*u,cy);x.moveTo(cx,cy-20*u);x.lineTo(cx,cy+20*u)}x.stroke()}
 x.restore()}
// поява картки n у момент t
function enter(x,S,t,n,cx,cy,h){const an=S.an.cards;if(t===null||an==="none")return;const sp=S.an.spd,p=pr(t,(.45+n*.13)/sp,.65/sp);x.globalAlpha*=clamp(p*2);
 if(an==="up")x.translate(0,(1-eo(p))*h*.6);
 else if(an==="side")x.translate((n%2?1:-1)*(1-eo(p))*h*.9,0);
 else{x.translate(cx,cy);if(an==="pop"){const k=mix(.4,1,eb(p));x.scale(k,k)}else if(an==="flip")x.scale(Math.max(.001,eb(p)),1);else if(an==="spin"){x.rotate((1-eo(p))*-.7);const k=mix(.3,1,eo(p));x.scale(k,k)}x.translate(-cx,-cy)}}

// ── док ──
function drawDock(x,S,a,b,w,h,t,cart,force=-1){const D=S.dock,c=S.c,n=D.items.length,k=h/246;if(!n&&!D.on)return;
 x.save();if(D.st==="glass"){shadow(x,"rgba(20,24,50,.22)",60*k,20*k);fr(x,a,b,w,h,h/2,rgba(c.dock,.72));noSh(x);const g=x.createLinearGradient(0,b,0,b+h);g.addColorStop(0,"rgba(255,255,255,.75)");g.addColorStop(.5,"rgba(255,255,255,.08)");g.addColorStop(1,"rgba(255,255,255,.4)");x.strokeStyle=g;x.lineWidth=5*k;rr(x,a+2,b+2,w-4,h-4,h/2);x.stroke()}
 else{if(D.st==="sh")shadow(x,"rgba(20,24,50,.2)",60*k,20*k);fr(x,a,b,w,h,h/2,c.dock)}noSh(x);
 const pad=40*k,cw=(w-pad*2)/Math.max(1,n),is=100*k*(D.size||100)/100;let act=force>=0?force:D.act;
 const tour=force<0&&S.an.dock==="tour"&&t!==null&&n>1,q=tour?Math.max(0,t-1.2)/.95:0,i0=tour?(D.act+Math.floor(q))%n:act;let pos=i0;if(tour){act=i0;const f=q%1,nx=(i0+1)%n;if(f>.72){const e=eio((f-.72)/.28);pos=mix(i0,nx,e);if(e>.5)act=nx}}
 if(D.pill&&act>=0&&n){const pw=Math.min(cw*.94,240*k),ph=h-44*k;fr(x,a+pad+(pos+.5)*cw-pw/2,b+22*k,pw,ph,ph/2,rgba(c.don,.12))}
 D.items.forEach((key,i)=>{const on=i===act,cx=a+pad+(i+.5)*cw,col=on?c.don:c.dic;let cy=b+h/2-(D.lab?24*k:0),z=on?1.06:1;
  if(t!==null){if(S.an.dock==="pop"){z*=eb(pr(t,(.7+i*.09)/S.an.spd,.5/S.an.spd))}else if(S.an.dock==="wave")cy-=Math.max(0,Math.sin(t*3.2-i*.6))*20*k}
  if(z<=0)return;const im=icon(key,col,on);icon(key,c.don,true);icon(key,c.dic,false);if(im)x.drawImage(im,cx-is*z/2,cy-is*z/2,is*z,is*z);
  if(D.lab){x.font=fnt(36*k,on?700:500,S.font);x.fillStyle=col;x.textAlign="center";x.textBaseline="alphabetic";x.fillText(ell(x,(ICO[key]||[""])[0],cw-6*k),cx,b+h-44*k)}
  const bd=key==="cart"?(cart||(D.badge?3:0)):0;if(bd){const bx=cx+is*.42,by=cy-is*.4;x.beginPath();x.arc(bx,by,31*k,0,7);x.fillStyle=c.badge;x.fill();x.fillStyle=onC(c.badge);x.font=fnt(40*k,700,S.font);x.textAlign="center";x.textBaseline="middle";x.fillText(bd,bx,by+3*k)}});
 x.restore()}

// ── дотики: кільце, як у прикладах Вані. З'являється велике, стискається в мить натискання, їде за свайпом і розходиться, коли палець відпустили ──
const tcEnd=g=>g.t+(g.k==="swipe"||g.k==="hold"?g.d||.5:g.k==="dbl"?.42:.13);
const swK=(g,t)=>eio(clamp((t-g.t-.05)/Math.max(.1,(g.d||.5)-.05)));
function ring(x,cx,cy,R,hole,a,T){if(a<=0||R<=0)return;x.save();x.globalAlpha*=a;x.translate(cx,cy);const c=T.c||"#8f909f";
 if(T.st==="hand"){x.font=`${R*2.2}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;x.textAlign="center";x.textBaseline="top";x.fillStyle="#000";x.fillText("👆",R*.12,-R*.25);x.restore();return}
 const O=Math.PI*2;x.beginPath();x.arc(0,0,R,0,O);if(T.st!=="dot"){x.moveTo(R*hole,0);x.arc(0,0,R*hole,0,O)}x.fillStyle=rgba(c,T.st==="dot"?.5:.62);x.fill("evenodd");if(T.st==="dot"){x.lineWidth=R*.07;x.strokeStyle="rgba(255,255,255,.85)";x.stroke()}x.restore()}
// один натиск у момент t: T0 — натиснули, T1 — відпустили
function press(x,cx,cy,u,t,T0,T1,T){const B=200*u,Q=125*u;if(t<T0-.32||t>T1+.32)return;
 if(t<T0){const p=clamp((t-T0+.32)/.2),q=smooth(clamp((t-T0+.09)/.09));ring(x,cx,cy,mix(mix(B*.72,B,eo(p)),Q,q),mix(mix(.86,.5,p),.47,q),p,T)}
 else if(t<=T1)ring(x,cx,cy,Q,.47,1,T);else{const p=eo((t-T1)/.32);ring(x,cx,cy,mix(Q,Q*1.35,p),mix(.47,.94,p),1-p,T)}}
function drawTouch(x,S,W,H,t,hit,edit){const T=S.tc;if(!T||!T.list.length)return;const u=W/2165*(H>W?1:.5)*(T.s||100)/100;
 T.list.forEach((g,i)=>{const ax=g.x*W,ay=g.y*H,bx=(g.x2??g.x)*W,by=(g.y2??g.y)*H;
  if(t===null){if(!T.still&&!edit)return;const sw=g.k==="swipe";
   if(sw){x.save();x.strokeStyle=rgba(T.c||"#b9bac4",.7);x.lineWidth=16*u;x.lineCap="round";x.setLineDash([2*u,44*u]);x.beginPath();x.moveTo(ax,ay);x.lineTo(bx,by);x.stroke();x.restore();ring(x,bx,by,125*u,.9,.7,T.st==="hand"?{...T,st:"ring"}:T);if(edit)hit.push({id:`tc:${i}:1`,x:bx-125*u,y:by-125*u,w:250*u,h:250*u})}
   ring(x,ax,ay,125*u,.47,1,T);if(edit){x.save();x.fillStyle="#2F6BFF";x.beginPath();x.arc(ax,ay,44*u,0,7);x.fill();x.fillStyle="#fff";x.font=fnt(56*u,700,"Google Sans");x.textAlign="center";x.textBaseline="middle";x.fillText(i+1,ax,ay+4*u);x.restore();hit.push({id:`tc:${i}:0`,x:ax-125*u,y:ay-125*u,w:250*u,h:250*u})}return}
  if(g.k==="dbl"){t<g.t+.24?press(x,ax,ay,u,t,g.t,g.t+.09,T):press(x,ax,ay,u,Math.max(t,g.t+.24),g.t+.33,g.t+.42,T);return}
  const q=g.k==="swipe"?swK(g,t):0;press(x,mix(ax,bx,q),mix(ay,by,q),u,t,g.t,tcEnd(g),T)})}
// на скільки свайпи вгору-вниз прогортали вміст телефона (одиниці телефона), з інерцією після відпускання
function swipeOff(S,t,H,s){if(t===null||!S.tc||S.tc.link===false)return 0;let o=0;for(const g of S.tc.list)if(g.k==="swipe"&&t>g.t){const dy=(g.y-(g.y2??g.y))*H/s;if(Math.abs(dy)<60)continue;o=Math.max(0,o+dy*(swK(g,t)+.55*eo(clamp((t-tcEnd(g))/.7))))}return o}

// ── телефон: свої одиниці, ширина корпусу 1783, як у макеті ──
const PW=1783,PFULL=3720;
function phoneGeo(S,R){const cut=S.phone.cut,Lh=cut==="none"?PFULL:2497,s=Math.min(R.w/PW,R.h/Lh)*(S.phone.scale||100)/100,w=PW*s,h=Lh*s;
 return {s,Lh,x:R.x+(R.w-w)/2,y:cut==="top"?R.y+R.h-h:cut==="bottom"?R.y+(R.h>h?(R.h-h)/2:0):R.y+(R.h-h)/2,w,h}}
// усі місця карток на екрані (з урахуванням гортання)
function cardSlots(S,Lh,t,so=0){const n=S.cards.cols||2,g=43*(n>2?.7:1),cw=(1543-g*(n-1))/n,ch=995*cw/750,pit=ch+g,cut=S.phone.cut,bot=(cut==="bottom"?PFULL:Lh)-(S.dock.on?566:160),head=cut==="top"?0:S.phone.head?600:290,
 vis=cut==="top"?Math.max(1,Math.round(2077/pit)):Math.max(1,Math.ceil((bot-head)/pit)),off=so+(t===null?0:Math.max(0,t-1.1)*(S.an.scroll||0)*9),rows0=Math.ceil(off/pit),out=[];
 const cnt=Math.max(S.products.length,1),shift=off;
 // рядки зверху вниз; під час гортання вміст іде вгору, а товари повторюються по колу
 for(let r=cut==="top"&&!off?0:-1;r<vis+rows0+1;r++){const y=(cut==="top"?bot-(vis-r)*pit+g:head+r*pit)-shift;if(y>Lh||y+ch<(cut==="top"?0:head-ch))continue;if(r<0)continue;if(!off&&r>=vis)continue;
  for(let c=0;c<n;c++){const k=r*n+c;out.push({k,i:off||S.an.scroll&&t!==null?k%Math.max(cnt,n*vis):k,x:120+c*(cw+g),y,w:cw,h:ch})}}
 return out}
function drawPhone(x,S,R,t,hit,W,H,PX){const G=phoneGeo(S,R),P=S.phone,c=S.c,D=S.pos.phone||[0,0],Lh=G.Lh,cut=P.cut;
 const [L,l]=scr(PX.lv,PX.w,PX.h),sp=S.an.spd;let ox=G.x+D[0]*W,oy=G.y+D[1]*H;const sx=PX.w/W,sy=PX.h/H;
 hit.push({id:"phone",x:ox,y:oy,w:G.w,h:G.h});
 l.save();l.scale(sx,sy);l.translate(ox,oy);l.scale(G.s,G.s);l.save();l.beginPath();l.rect(-20,-20,PW+40,Lh+40);l.clip();
 const by=cut==="top"?Lh-PFULL:0,fw=P.frame??50,ri=348-fw;
 if(P.on){fr(l,0,by,PW,PFULL,348,c.frame);l.save();rr(l,fw,by+fw,PW-fw*2,PFULL-fw*2,ri);l.clip()}
 l.fillStyle=c.screen;if(P.on)l.fillRect(0,by,PW,PFULL);
 const ink=c.ctext,taps=[];let cart=0,press=-1,fin=null;const so=v=>swipeOff(S,v,H,G.s),slots=P.shot?[]:cardSlots(S,Lh,t,so(t));let dact=-1;
 // натиски з вкладки «Дотики» справді щось роблять: перемикають док, додають товар
 if(t!==null&&S.tc)S.tc.list.forEach(g=>{if(g.k==="swipe"||t<g.t)return;const lx=(g.x*W-ox)/G.s,ly=(g.y*H-oy)/G.s,db=Lh-484;
  if(S.dock.on&&cut!=="bottom"&&ly>db&&ly<db+246&&lx>112&&lx<1671){const n=S.dock.items.length;if(n)dact=Math.max(0,Math.min(n-1,Math.floor((lx-152)/(1479/n))));return}
  const c=P.shot?null:cardSlots(S,Lh,g.t,so(g.t)).find(q=>lx>q.x&&lx<q.x+q.w&&ly>q.y&&ly<q.y+q.h);if(!c||!S.products[c.i])return;if(t<g.t+.22)press=c.k;if(S.cards.plus){taps.push(c.k);cart++}});
 if(S.an.tap&&t!==null){const T0=1.7,q=(t-T0)/1.250,vis=slots.filter(s=>s.y>(cut==="top"?500:0)&&s.y+s.h<Lh-(S.dock.on?380:60)&&S.products[s.i]);
  const at=k=>{const s=vis.length?vis[k%vis.length]:null;return s?{s,x:s.x+s.w*(S.cards.plus?.873:.5),y:s.y+s.h*(S.cards.plus?.905:.4)}:null};
  const max=S.an.scroll?1e9:vis.length,k=Math.floor(q);if(q>-.6&&vis.length){const f=q-k,A=at(Math.max(0,Math.min(k,max-1))),B=at(Math.max(0,Math.min(k+1,max-1))),e=eio(clamp((f-.35)/.6));const from=k<0?{x:PW/2,y:Lh}:A;fin={x:mix(from.x,(k<0?at(0):B).x,e),y:mix(from.y,(k<0?at(0):B).y,e),z:k>=0&&k<max&&f<.2?.72:1,a:clamp((q+.6)*3)};if(k>=0&&k<max&&f<.2)press=A.s.k}
  if(q>=0){cart=Math.min(Math.floor(q)+1,max);for(let i=0;i<cart&&i<99;i++){const a=at(i);if(a&&!S.an.scroll)taps.push(a.s.k)}}}
 slots.forEach((s,j)=>{const p=S.products[s.i];l.save();enter(l,S,t,Math.min(j,9),s.x+s.w/2,s.y+s.h/2,s.h);if(press===s.k){l.translate(s.x+s.w/2,s.y+s.h/2);l.scale(.965,.965);l.translate(-s.x-s.w/2,-s.y-s.h/2)}drawCard(l,S,p,s.x,s.y,s.w,{t,d:(.45+Math.min(j,9)*.13)/sp,n:j,press:press===s.k,tapped:taps.includes(s.k)||press===s.k});l.restore();
  if(!p||t===null)hit.push({id:"card:"+s.i,x:ox+s.x*G.s,y:oy+s.y*G.s,w:s.w*G.s,h:s.h*G.s})});
 if(P.shot){const im=img(P.shot),sw=PW-fw*2,sh=PFULL-fw*2;if(im){const h=Math.max(1,sw*im.naturalHeight/im.naturalWidth);l.drawImage(im,fw,by+fw-Math.min(so(t)+(t===null?0:Math.max(0,t-1.1)*(S.an.scroll||0)*9),Math.max(0,h-sh)),sw,h)}}
 if(cut!=="top"&&!P.shot){const g=l.createLinearGradient(0,0,0,P.head?600:290);g.addColorStop(0,c.screen);g.addColorStop(.88,c.screen);g.addColorStop(1,rgba(c.screen,0));l.fillStyle=g;l.fillRect(0,0,PW,P.head?600:290);
  l.fillStyle=ink;l.font=fnt(76,600,S.font);l.textBaseline="middle";l.textAlign="center";l.fillText("9:41",300,175);fr(l,PW/2-260,110,520,140,70,c.frame);
  [0,1,2,3].forEach(i=>fr(l,1350+i*22,195-i*13,14,13+i*13,4,ink));rr(l,1470,145,120,60,18);l.lineWidth=7;l.strokeStyle=rgba(ink,.4);l.stroke();fr(l,1480,155,88,40,10,ink);fr(l,1596,165,9,20,4,rgba(ink,.4));
  if(P.head){const lg=img("/icons/icon-512.png");l.save();rr(l,120,320,190,190,48);l.clip();if(lg)l.drawImage(lg,120,320,190,190);l.restore();fr(l,345,320,1318,190,95,c.card);const si=icon("search",c.dic,0);if(si)l.drawImage(si,400,365,100,100);l.fillStyle=rgba(ink,.5);l.font=fnt(70,500,S.font);l.textAlign="left";l.fillText(P.q||"Пошук знижок",530,418)}}
 const db=(cut==="bottom"?PFULL:Lh)-484;
 if(S.dock.on&&cut!=="bottom"&&!P.shot){{const g=l.createLinearGradient(0,db-150,0,db+160);g.addColorStop(0,rgba(c.screen,0));g.addColorStop(1,c.screen);if(S.an.scroll||so(t)||cut==="none"){l.fillStyle=g;l.fillRect(0,db-150,PW,700)}}
  const q=S.an.dock==="up"&&t!==null?1-eb(pr(t,.8/sp,.7/sp)):0;l.save();l.translate(0,q*620);drawDock(l,S,112,db,1559,246,t,cart,dact);l.restore();hit.push({id:"dock",x:ox+112*G.s,y:oy+db*G.s,w:1559*G.s,h:246*G.s})}
 if(cut!=="bottom"&&P.bar&&P.on)fr(l,(PW-700)/2,Lh-107,700,30,15,c.frame===c.screen?ink:lum(c.screen)>.5?"#000":"#fff");
 if(fin)ring(l,fin.x,fin.y,fin.z<1?95:118,.47,fin.a,S.tc||{});
 if(P.on)l.restore();l.restore();                      // маску накладаємо вже без обрізки, інакше на її краю лишається волосинка
 if(cut!=="none"&&P.fade){const f=652*P.fade/100,g=cut==="top"?l.createLinearGradient(0,0,0,f):l.createLinearGradient(0,Lh,0,Lh-f);g.addColorStop(0,"rgba(0,0,0,0)");g.addColorStop(1,"#000");l.globalCompositeOperation="destination-in";l.fillStyle=g;l.fillRect(-1e4,-1e4,3e4,3e4);l.globalCompositeOperation="source-over"}
 l.restore();
 // рух телефона цілком
 x.save();if(t!==null){const a=S.an.phone,p=pr(t,.1/sp,.95/sp),e=eo(p),cx=ox+G.w/2,cy=oy+G.h/2;
  if(a==="up")x.translate(0,(1-e)*(H-oy+60));else if(a==="fade")x.globalAlpha=e;else if(a!=="none"){x.translate(cx,cy);if(a==="zoom"){const k=mix(.5,1,eb(p));x.scale(k,k);x.globalAlpha=clamp(p*2)}else if(a==="swing"){x.translate(0,(1-e)*H);x.rotate((1-eb(p))*.35)}else if(a==="turn"){x.scale(Math.max(.02,Math.cos((1-e)*1.5)),1);x.globalAlpha=clamp(p*2)}x.translate(-cx,-cy)}
  if(S.an.float)x.translate(0,Math.sin(t*1.7)*16)}
 if(P.rot){const cx=ox+G.w/2,cy=oy+G.h/2;x.translate(cx,cy);x.rotate(P.rot*Math.PI/180);x.translate(-cx,-cy)}
 if(P.on&&P.sh&&cut==="none")shadow(x,"rgba(10,14,40,.35)",130,50);
 x.drawImage(L,0,0,W,H);x.restore()}

// ── інші види вмісту ──
const V={};
V.phone=drawPhone;
V.grid=(x,S,R,t,hit)=>{const n=S.cards.cols||2,N=Math.max(S.products.length,n*2),rows=Math.ceil(N/n),g=43,D=S.pos.phone||[0,0];let w=(R.w-g*(n-1))/n;w=Math.min(w,((R.h-g*(rows-1))/rows)*750/995)*(S.phone.scale||100)/100;const h=w*995/750,x0=R.x+(R.w-w*n-g*(n-1))/2+D[0]*R.W,y0=R.y+Math.max(0,(R.h-h*rows-g*(rows-1))/2)+D[1]*R.H;
 hit.push({id:"phone",x:x0,y:y0,w:w*n+g*(n-1),h:h*rows+g*(rows-1)});
 for(let i=0;i<N;i++){const a=x0+(i%n)*(w+g),b=y0+Math.floor(i/n)*(h+g),fl=S.an.float&&t!==null?Math.sin(t*1.8+i)*9:0;x.save();enter(x,S,t,i,a+w/2,b+h/2,h);x.translate(0,fl);drawCard(x,S,S.products[i],a,b,w,{t,d:(.45+i*.13)/S.an.spd,n:i});x.restore();hit.push({id:"card:"+i,x:a,y:b,w,h})}};
V.hero=(x,S,R,t,hit)=>{const L=S.products,N=Math.max(1,L.length),per=Math.max(1.6,(S.dur-.6)/N),i=t===null?(S.hero||0)%N:Math.min(N-1,Math.floor(t/per)),tt=t===null?null:t-i*per,p=L[i],c=S.c,D=S.pos.phone||[0,0],k=(S.phone.scale||100)/100;
 const s=Math.min(R.w*.86,R.h*.62)*k,cx=R.x+R.w/2+D[0]*R.W,u=s/1500,tot=s+(p?640:300)*u,y0=R.y+(R.h-tot)/2+D[1]*R.H,q=pr(tt,.15,.7),out=t!==null&&i<N-1?pr(tt,per-.3,.3):0;hit.push({id:"phone",x:cx-s/2,y:y0,w:s,h:tot});hit.push({id:"card:"+i,x:cx-s/2,y:y0,w:s,h:s});
 x.save();x.globalAlpha=clamp(q*2)*(1-out);x.translate(out*-R.w*.3,0);x.save();x.translate(cx,y0+s/2);const z=mix(.6,1,eb(q));x.scale(z,z);if(S.an.float&&t!==null){x.rotate(Math.sin(t*1.3)*.018);x.translate(0,Math.sin(t*1.7)*12)}
 if(!S.cards.bare){if(S.cards.sh)shadow(x,"rgba(20,24,50,.2)",110*u,40*u);fr(x,-s/2,-s/2,s,s,(S.cards.r??86)*2*u,p&&S.cards.tint?shop(p.store)[1]:c.card);noSh(x);const m=70*u;fr(x,-s/2+m,-s/2+m,s-2*m,s-2*m,(S.cards.r??86)*1.5*u,c.photo)}
 const im=p&&photo(p,S);if(im){const m=(S.cards.bare?0:130)*u;pic(x,im,-s/2+m,-s/2+m,s-2*m,s-2*m)}
 if(p&&S.cards.disc&&p.discount){const Z=eb(pr(tt,.7,.5))*(S.an.pulse&&t!==null?1+.05*Math.sin(t*5):1);x.save();x.translate(s*.4,-s*.4);x.rotate(.18);x.scale(Z,Z);burst(x,0,0,235*u,c.badge);x.fillStyle=onC(c.badge);x.font=fnt(150*u,800,S.font);x.textAlign="center";x.textBaseline="middle";x.fillText("−"+p.discount+"%",0,8*u);x.restore()}
 if(p&&S.cards.store)shopLogo(x,p.store,-s*.4,-s*.4,105*u,"rgba(0,0,0,.07)");x.restore();
 if(p){const y=y0+s+130*u;if(S.cards.name)words(x,{s:(p.name||"").replace(/\*/g,""),cx,y:y-30*u,w:R.w*.95,size:84*u,wt:600,f:S.font,col:c.title,an:S.an.title==="none"?"none":"words",d:.4,sp:1.5,max:2},tt);
  if(S.cards.price){const y2=y+330*u,q2=eb(pr(tt,.6,.5)),s1=uah(priceAt(p,tt,.8,S))+" ₴";x.font=fnt(230*u,800,S.font);const w1=x.measureText(uah(p.new_price)+" ₴").width;x.font=fnt(110*u,500,S.font);const s2=S.cards.old&&p.old_price?uah(p.old_price)+" ₴":"",w2=s2?x.measureText(s2).width+60*u:0,a=cx-(w1+w2)/2;x.save();x.translate(cx,y2);x.scale(q2,q2);x.translate(-cx,-y2);x.textAlign="left";x.textBaseline="alphabetic";if(s2){x.fillStyle=c.sub;x.fillText(s2,a,y2);x.fillRect(a-6*u,y2-42*u,w2-48*u,10*u)}x.fillStyle=c.hprice||c.title;x.font=fnt(230*u,800,S.font);x.fillText(s1,a+w2,y2);x.restore()}}
 x.restore()};
V.list=(x,S,R,t,hit)=>{const N=Math.max(4,Math.min(9,S.products.length)),c=S.c,g=34,k=(S.phone.scale||100)/100,D=S.pos.phone||[0,0],h=Math.min((R.h-g*(N-1))/N,400)*k,w=R.w*k,x0=R.x+(R.w-w)/2+D[0]*R.W,y0=R.y+(R.h-h*N-g*(N-1))/2+D[1]*R.H,u=h/400;hit.push({id:"phone",x:x0,y:y0,w,h:h*N+g*(N-1)});
 for(let i=0;i<N;i++){const p=S.products[i],y=y0+i*(h+g);hit.push({id:"card:"+i,x:x0,y,w,h});x.save();enter(x,S,t,i,x0+w/2,y+h/2,h);if(S.cards.sh)shadow(x,"rgba(20,24,50,.14)",40*u,12*u);const sc=p&&S.cards.tint?shop(p.store)[1]:null;fr(x,x0,y,w,h,(S.cards.r??86)*u,sc||c.card);noSh(x);const ink=sc?onC(sc):c.ctext,m=40*u,s=h-2*m;fr(x,x0+m,y+m,s,s,60*u,c.photo);
  if(!p){fr(x,x0+h+20*u,y+110*u,w*.4,60*u,30*u,c.photo);fr(x,x0+h+20*u,y+220*u,w*.25,60*u,30*u,c.photo);x.restore();continue}
  const im=photo(p,S);if(im)pic(x,im,x0+m*1.5,y+m*1.5,s-m,s-m);x.textBaseline="middle";x.textAlign="right";x.font=fnt(118*u,700,S.font);const ps=uah(priceAt(p,t,.6+i*.13,S))+" ₴",pw=x.measureText(uah(p.new_price)+" ₴").width,two=S.cards.old&&p.old_price;x.fillStyle=sc?ink:p.old_price?c.price:ink;const rx=x0+w-60*u;if(S.cards.price)x.fillText(ps,rx,y+h*(two?.4:.5));
  if(two){x.font=fnt(58*u,500,S.font);x.fillStyle=rgba(ink,.5);const o=uah(p.old_price)+" ₴",ow=x.measureText(o).width;x.fillText(o,rx,y+h*.7);x.fillRect(rx-ow-4*u,y+h*.7-4*u,ow+8*u,6*u)}
  const nx=x0+h+20*u,nw=rx-pw-60*u-nx;x.fillStyle=ink;x.font=fnt(62*u,600,S.font);x.textAlign="left";x.textBaseline="alphabetic";const NL=lines(x,(p.name||"").replace(/\*/g,""),nw,2);if(S.cards.name)NL.forEach((l,j)=>l.L.forEach(e=>x.fillText(e.s,nx+e.x,y+(NL.length>1?125:160)*u+j*72*u)));
  if(S.cards.store){shopLogo(x,p.store,nx+36*u,y+295*u,36*u);x.font=fnt(50*u,500,S.font);x.fillStyle=rgba(ink,.6);x.fillText(shop(p.store)[0],nx+90*u,y+312*u);if(S.cards.disc&&p.discount){const a=nx+115*u+x.measureText(shop(p.store)[0]).width,s="−"+p.discount+"%";x.font=fnt(48*u,700,S.font);const bw=x.measureText(s).width+44*u;fr(x,a,y+258*u,bw,74*u,37*u,c.badge);x.fillStyle=onC(c.badge);x.fillText(s,a+22*u,y+312*u)}}
  x.restore()}};
V.radar=(x,S,R,t,hit)=>{const c=S.c,k=(S.phone.scale||100)/100,D=S.pos.phone||[0,0],r=Math.min(R.w,R.h)/2*k*(R.h>R.w*1.1?1.03:.92),cx=R.x+R.w/2+D[0]*R.W,cy=R.y+R.h/2+D[1]*R.H,T=t??1.1,q=eo(pr(t,.1,.9)),A=T*1.5;hit.push({id:"phone",x:cx-r,y:cy-r,w:2*r,h:2*r});
 x.save();x.translate(cx,cy);x.scale(q,q);x.lineWidth=5;for(let i=1;i<=4;i++){x.beginPath();x.arc(0,0,r*i/4,0,7);x.fillStyle=rgba(c.ac,.05);x.fill();x.strokeStyle=rgba(c.ac,.35);x.stroke()}
 const g=x.createConicGradient(A,0,0);g.addColorStop(0,rgba(c.ac,0));g.addColorStop(.75,rgba(c.ac,0));g.addColorStop(1,rgba(c.ac,.55));x.beginPath();x.arc(0,0,r,0,7);x.fillStyle=g;x.fill();x.rotate(A);x.strokeStyle=c.ac;x.lineWidth=9;x.beginPath();x.moveTo(0,0);x.lineTo(r,0);x.stroke();x.restore();
 const N=Math.min(12,S.products.length)||8,br=r*(N>8?.165:.2);for(let i=0;i<N;i++){const p=S.products[i],inner=i%3===2,an=i*2.399+.5,rd=r*(inner?.5:.83),a=cx+Math.cos(an)*rd,b=cy+Math.sin(an)*rd,z=eb(pr(t,(.6+i*.16)/S.an.spd,.5));hit.push({id:"card:"+i,x:a-br,y:b-br,w:br*2,h:br*2});if(z<=0)continue;
  const ping=((A-an)%6.283+6.283)%6.283;x.save();x.translate(a,b);const zz=z*(1+(t!==null?.12*Math.exp(-ping*2.5):0));x.scale(zz,zz);shadow(x,"rgba(0,0,0,.25)",50,14);x.beginPath();x.arc(0,0,br,0,7);x.fillStyle=c.photo;x.fill();noSh(x);x.lineWidth=12;x.strokeStyle=p?shop(p.store)[1]:c.card;x.stroke();
  if(p){const im=photo(p,S);if(im){x.save();x.beginPath();x.arc(0,0,br*.94,0,7);x.clip();pic(x,im,-br*.72,-br*.72,br*1.440,br*1.440);x.restore()}
   if(S.cards.disc&&p.discount){const s="−"+p.discount+"%";x.font=fnt(br*.34,700,S.font);const w=x.measureText(s).width+br*.3;fr(x,br*.95-w*.75,-br*1.050,w,br*.5,br*.25,c.badge);x.fillStyle=onC(c.badge);x.textAlign="center";x.textBaseline="middle";x.fillText(s,br*.95-w*.25,-br*.78)}
   if(S.cards.price){const s=uah(p.new_price)+" ₴";x.font=fnt(br*.32,700,S.font);const w=x.measureText(s).width+br*.34;fr(x,-w/2,br*.72,w,br*.48,br*.24,c.don);x.fillStyle=onC(c.don);x.textAlign="center";x.textBaseline="middle";x.fillText(s,0,br*.975)}}x.restore()}
 const lg=img("/icons/icon-512.png"),ls=r*.16;x.save();x.translate(cx,cy);x.scale(q,q);rr(x,-ls,-ls,ls*2,ls*2,ls*.5);x.clip();if(lg)x.drawImage(lg,-ls,-ls,ls*2,ls*2);x.restore()};
V.logo=(x,S,R,t,hit)=>{const c=S.c,k=(S.phone.scale||100)/100,D=S.pos.phone||[0,0],cx=R.x+R.w/2+D[0]*R.W,s=Math.min(R.w,R.h)*.4*k,qr=S.phone.qr,tot=s+(qr?s*1.250:0),y0=R.y+(R.h-tot)/2+D[1]*R.H,z=eb(pr(t,.1,.7)),lg=img("/icons/icon-512.png");hit.push({id:"phone",x:cx-s/2,y:y0,w:s,h:tot});
 x.save();x.translate(cx,y0+s/2);if(t!==null){for(let i=0;i<3;i++){const f=(t*.5+i/3)%1;x.globalAlpha=(1-f)*.5*clamp(z);x.strokeStyle=c.ac;x.lineWidth=10;rr(x,-s/2*(1+f),-s/2*(1+f),s*(1+f),s*(1+f),s*.24*(1+f));x.stroke()}x.globalAlpha=1}x.scale(z,z);shadow(x,"rgba(0,0,0,.25)",90,30);fr(x,-s/2,-s/2,s,s,s*.24,"#fff");noSh(x);x.clip();if(lg)x.drawImage(lg,-s/2,-s/2,s,s);x.restore();
 if(qr){const q=eb(pr(t,.6,.6)),b=s*.95;x.save();x.translate(cx,y0+s*1.250+b/2);x.scale(q,q);fr(x,-b/2,-b/2,b,b,b*.1,"#fff");drawQR(x,-b*.4,-b*.4,b*.8);x.restore()}};
function drawQR(x,a,b,s){const n=QR.length,m=s/n;x.fillStyle="#000";QR.forEach((r,j)=>{for(let i=0;i<n;i++)if(r[i]==="1")x.fillRect(a+i*m,b+j*m,m+.6,m+.6)})}
function burst(x,a,b,r,col){x.fillStyle=col;x.beginPath();for(let i=0;i<32;i++){const q=i*Math.PI/16,R=i%2?r*.86:r;x.lineTo(a+Math.cos(q)*R,b+Math.sin(q)*R)}x.closePath();x.fill()}

// ── наліпки: x, y — частка кадру, s — розмір у %, r — кут ──
function drawSt(x,S,e,W,H,t,hit,i){const u=Math.min(W,H)/2165*(e.s||100)/100,cx=e.x*W,cy=e.y*H,c=e.c||S.c.badge,tc=e.tc||onC(c),f=e.f||S.font;let w=300*u,h=300*u;
 const m=(s,sz,wt)=>{x.font=fnt(sz*u,wt,f);return x.measureText(s).width};
 if(e.k==="text"){w=m(e.txt,120,700);h=150*u}else if(e.k==="pill"){w=m(e.txt,84,700)+130*u;h=170*u}else if(e.k==="burst"){w=h=480*u}else if(e.k==="img"){const im=img(e.src);w=700*u;h=im?w*im.naturalHeight/im.naturalWidth:w}
 else if(e.k==="qr"){w=h=520*u}else if(e.k==="arrow"){w=360*u;h=300*u}else if(e.k==="site"){w=m("naradari.vercel.app",84,700)+290*u;h=200*u}
 hit.push({id:"st:"+i,x:cx-w/2,y:cy-h/2,w,h,r:e.r||0});
 x.save();x.translate(cx,cy);if(t!==null){const q=pr(t,.8+i*.15,.45);if(q<=0){x.restore();return}const z=eb(q)*(e.an==="pulse"?1+.07*Math.sin(t*5):1);x.scale(z,z);if(e.an==="swing")x.rotate(Math.sin(t*3)*.1);if(e.an==="float")x.translate(0,Math.sin(t*2.2)*24*u);if(e.an==="spin")x.rotate(t*.7)}
 x.rotate((e.r||0)*Math.PI/180);x.textAlign="center";x.textBaseline="middle";
 if(e.k==="text"){x.font=fnt(120*u,700,f);x.fillStyle=c;x.fillText(e.txt,0,6*u)}
 else if(e.k==="pill"){fr(x,-w/2,-h/2,w,h,h/2,c);x.font=fnt(84*u,700,f);x.fillStyle=tc;x.fillText(e.txt,0,6*u)}
 else if(e.k==="burst"){burst(x,0,0,240*u,c);let sz=130;while(sz>40&&m(e.txt,sz,800)>390*u)sz-=6;x.font=fnt(sz*u,800,f);x.fillStyle=tc;x.fillText(e.txt,0,8*u)}
 else if(e.k==="emoji"){x.font=`${260*u}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;x.fillStyle="#000";x.fillText(e.txt,0,14*u)}
 else if(e.k==="img"){const im=img(e.src);if(im){rr(x,-w/2,-h/2,w,h,(e.rad||0)*u);x.clip();pic(x,im,-w/2,-h/2,w,h)}}
 else if(e.k==="shop")shopLogo(x,e.txt,0,0,140*u,"rgba(0,0,0,.08)");
 else if(e.k==="qr"){fr(x,-w/2,-w/2,w,w,56*u,"#fff");drawQR(x,-w*.4,-w*.4,w*.8)}
 else if(e.k==="arrow"){x.strokeStyle=c;x.lineWidth=30*u;x.lineCap=x.lineJoin="round";x.beginPath();x.moveTo(-150*u,-110*u);x.quadraticCurveTo(130*u,-130*u,110*u,110*u);x.moveTo(30*u,40*u);x.lineTo(110*u,120*u);x.lineTo(170*u,20*u);x.stroke()}
 else if(e.k==="site"){fr(x,-w/2,-h/2,w,h,h/2,c);const lg=img("/icons/icon-512.png");x.save();rr(x,-w/2+34*u,-66*u,132*u,132*u,36*u);x.clip();if(lg)x.drawImage(lg,-w/2+34*u,-66*u,132*u,132*u);x.restore();x.font=fnt(84*u,700,f);x.textAlign="left";x.fillStyle=tc;x.fillText("naradari.vercel.app",-w/2+200*u,6*u)}
 x.restore()}

// ── сцена цілком. x уже розтягнутий на W×H; PX — справжній розмір полотна ──
function drawScene(x,F,S,t,PX,hit=[]){const W=F.w,H=F.h,L=layout(F,S),c=S.c,R={...L.r,W,H};x.save();drawBg(x,S,W,H,t);
 const E=PX.last?null:S.dur,P=k=>S.pos[k]||[0,0],T=S.an.title,sp=S.an.spd,solo=S.view==="logo"&&!L.side,ts=148*L.k*(S.ts||100)/100,ss=100*L.k*(S.ss||100)/100;
 if(S.view!=="none"){if(S.view==="phone")drawPhone(x,S,R,t,hit,W,H,PX);else V[S.view](x,S,R,t,hit)}
 const al=S.al||"center",tx=L.tx;let ty=L.ty,extra=0;x.font=fnt(ts,S.wt||700,S.font);const n=lines(x,S.title,L.tw).length;
 if(L.side){ty-=(n-1)*ts*.58;extra=(n-1)*ts*.58}else if(n>1){const up=Math.min((n-1)*ts*.58,ty-ts*.9);ty-=up;extra=(n-1)*ts*1.16-up}
 const a=words(x,{s:S.title,cx:tx+P("title")[0]*W,y:ty+P("title")[1]*H,w:L.tw,size:ts,wt:S.wt||700,f:S.font,col:c.title,ac:c.ac,ac2:c.ac2,al,an:T,d:.1,sp,end:E,out:S.an.out},t);if(a&&S.title)hit.push({id:"title",...a});
 const b=words(x,{s:S.sub,cx:tx+P("sub")[0]*W,y:L.sy+extra+P("sub")[1]*H,w:L.tw,size:ss,wt:500,f:S.font,col:c.sub,ac:c.ac,ac2:c.ac2,al,an:T==="type"?"up":T,d:.45/sp,sp,end:E,out:S.an.out},t);if(b&&S.sub)hit.push({id:"sub",...b});
 if(S.foot){const s=66*L.k*(S.fs||100)/100,fx=tx+P("foot")[0]*W,fy=L.fy+P("foot")[1]*H,q=eo(pr(t,.9,.6));x.font=fnt(s,600,S.font);const tw=x.measureText(S.foot).width,lw=S.logo?s*1.7:0,w=tw+lw,x0=fx-w/2;x.save();x.globalAlpha=q;x.translate(0,(1-q)*60);
  if(S.logo){const lg=img("/icons/icon-512.png");x.save();rr(x,x0,fy-s*.65,s*1.3,s*1.3,s*.36);x.clip();if(lg)x.drawImage(lg,x0,fy-s*.65,s*1.3,s*1.3);x.restore()}
  x.fillStyle=c.title;x.textAlign="left";x.textBaseline="middle";x.fillText(S.foot,x0+lw,fy+s*.05);x.restore();hit.push({id:"foot",x:x0,y:fy-s*.7,w,h:s*1.4})}
 S.st.forEach((e,i)=>drawSt(x,S,e,W,H,t,hit,i));drawFx(x,S,W,H,t);drawTouch(x,S,W,H,t,hit,PX.edit);x.restore();return hit}

// ── кадр усього ролика в момент T: сцени по черзі й переходи між ними ──
const TR=.6;
const total=P=>P.scenes.reduce((a,s)=>a+s.dur,0);
function sceneAt(P,T){let a=0;for(let i=0;i<P.scenes.length;i++){const d=P.scenes[i].dur;if(T<a+d||i===P.scenes.length-1)return {i,t:T-a,a};a+=d}}
function paint(cv,P,i,t,lv=0,edit=false){const F=FMT[P.fmt],x=cv.getContext("2d");x.setTransform(cv.width/F.w,0,0,cv.height/F.h,0,0);x.globalAlpha=1;return drawScene(x,F,P.scenes[i],t,{w:cv.width,h:cv.height,lv,edit,last:i===P.scenes.length-1})}
function frame(cv,P,T){const {i,t}=sceneAt(P,T),S=P.scenes[i],w=cv.width,h=cv.height;
 if(!i||t>=TR||!S.tr||S.tr==="none")return paint(cv,P,i,t,0);
 const [A]=scr(2,w,h),[B]=scr(3,w,h);paint(A,P,i-1,P.scenes[i-1].dur+t,0);paint(B,P,i,t,1);
 const x=cv.getContext("2d"),q=eio(t/TR);x.setTransform(1,0,0,1,0,0);x.globalAlpha=1;x.fillStyle="#000";x.fillRect(0,0,w,h);
 const D=(c,a,b)=>x.drawImage(c,Math.round(a),Math.round(b));
 if(S.tr==="slide"){D(A,-q*w,0);D(B,(1-q)*w,0)}else if(S.tr==="up"){D(A,0,-q*h);D(B,0,(1-q)*h)}
 else if(S.tr==="cover"){D(A,0,-q*h*.25);x.fillStyle=`rgba(0,0,0,${q*.4})`;x.fillRect(0,0,w,h);D(B,0,(1-q)*h)}
 else if(S.tr==="zoom"){const k=1+q*1.5;x.drawImage(A,(w-w*k)/2,(h-h*k)/2,w*k,h*k);x.globalAlpha=clamp(q*1.6-.3);const m=mix(.7,1,q);x.fillStyle=S.c.bg;x.fillRect(0,0,w,h);x.drawImage(B,(w-w*m)/2,(h-h*m)/2,w*m,h*m)}
 else if(S.tr==="circle"){D(A,0,0);        // коло з м'яким краєм розходиться від останнього дотику попередньої сцени
  const L=(P.scenes[i-1].tc||{}).list||[],g=L.length?L.reduce((a,b)=>b.t>a.t?b:a):null,cx=(g?g.x2??g.x:.5)*w,cy=(g?g.y2??g.y:.5)*h,sf=w*.09,R=q*(Math.max(Math.hypot(cx,cy),Math.hypot(w-cx,cy),Math.hypot(cx,h-cy),Math.hypot(w-cx,h-cy))+sf)+1,b=B.getContext("2d"),G=b.createRadialGradient(cx,cy,Math.max(0,R-sf),cx,cy,R);
  G.addColorStop(0,"#000");G.addColorStop(1,"rgba(0,0,0,0)");b.setTransform(1,0,0,1,0,0);b.globalAlpha=1;b.globalCompositeOperation="destination-in";b.fillStyle=G;b.fillRect(0,0,w,h);b.globalCompositeOperation="source-over";D(B,0,0)}
 else if(S.tr==="blur"){const z=(c,p)=>{const k=Math.max(.012,1/(1+p*46)),[m,y]=scr(8,Math.ceil(w*k),Math.ceil(h*k));y.imageSmoothingQuality="high";y.drawImage(c,0,0,m.width,m.height);x.imageSmoothingEnabled=true;x.imageSmoothingQuality="high";const al=x.globalAlpha,sx=w/m.width,n=p>.005?9:1;for(let j=0;j<n;j++){const a=j*2.4,r=j?Math.sqrt(j/9)*1.5*sx:0;x.globalAlpha=al/(al*j+1);const e=n>1?1.6*sx:0;x.drawImage(m,Math.cos(a)*r-e,Math.sin(a)*r-e,w+2*e,h+2*e)}x.globalAlpha=al};z(A,q);x.globalAlpha=smooth(q);z(B,1-q);if(q>.97)D(B,0,0)}
 else if(S.tr==="bars"){D(A,0,0);const n=6;x.save();x.beginPath();for(let j=0;j<n;j++){const e=eio(clamp(t/TR*1.6-j*.1)),bh=h*e;x.rect(j*w/n,j%2?0:h-bh,Math.ceil(w/n)+1,bh)}x.clip();D(B,0,0);x.restore()}
 else{D(A,0,0);x.globalAlpha=q;D(B,0,0)}
 x.globalAlpha=1}
