// 설치용 최소 서비스워커: 캐시하지 않으므로 업데이트가 바로 반영됩니다.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',()=>{});
