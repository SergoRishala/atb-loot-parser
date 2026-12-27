// Сповіщення застосунку «На радарі» (cast.py). Сторінки й запити не перехоплює: сайт завжди свіжий із сервера.
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("push",e=>{let d={};try{d=e.data.json()}catch(x){}
 e.waitUntil(self.registration.showNotification(d.title||"На радарі",{body:d.body||"Для тебе є повідомлення",icon:"/icons/icon-192.png",badge:"/icons/icon-192.png",tag:"m"+(d.id||""),lang:"uk"}))});
// відкриваємо сайт: саме повідомлення там покаже guest.js
self.addEventListener("notificationclick",e=>{e.notification.close();
 e.waitUntil((async()=>{const L=await self.clients.matchAll({type:"window",includeUncontrolled:true}),c=L.find(x=>new URL(x.url).pathname==="/");
  if(c){try{await c.focus();c.postMessage("msg");return}catch(x){}}
  await self.clients.openWindow("/")})())});
