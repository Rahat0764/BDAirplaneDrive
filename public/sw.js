const nameOfCache='tidewing-VERSION_ID'
const assets=['/','/index.html','/classic.html','/manifest.json','/192.png','/512.png',/*ASSETS*/]
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(nameOfCache).then(cache=>cache.addAll(assets)).then(()=>self.skipWaiting()))
})
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const names=await caches.keys()
 await Promise.all(names.filter(n=>n!==nameOfCache&&(n.startsWith('tidewing-')||n.startsWith('dream-flight-offline-'))).map(n=>caches.delete(n)))
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const u=new URL(event.request.url)
 if(u.origin!==location.origin||!assets.includes(u.pathname)||event.request.method!=='GET')return
 event.respondWith(caches.open(nameOfCache).then(async c=>(await c.match(u.pathname))||fetch(event.request)))
})
