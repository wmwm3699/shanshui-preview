const scope = new URL(self.registration.scope);
const virtualPath = scope.pathname + 'session/';
self.addEventListener('install', e => e.waitUntil(self.skipWaiting()));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('message', event => {
  if (event.data === 'review-client-id' && event.ports[0]) event.ports[0].postMessage(event.source.id);
});

async function asset(request, path) {
  const [clientId, nonce, ...pieces] = path.split('/');
  if (request.method !== 'GET' || !/^[a-f0-9-]{36}$/.test(clientId) || !/^[a-f0-9]{32}$/.test(nonce))
    return new Response('', {status:404});
  const owner = await self.clients.get(clientId);
  if (!owner || ![scope.pathname, scope.pathname+'index.html'].includes(new URL(owner.url).pathname))
    return new Response('请从原评审邀请重新打开。', {status:410});
  const channel = new MessageChannel();
  let timer;
  try {
    const reply = new Promise(resolve => {
      timer = setTimeout(() => resolve(null), 10000);
      channel.port1.onmessage = e => resolve(e.data);
    });
    owner.postMessage({kind:'review-asset',nonce,path:pieces.join('/')},[channel.port2]);
    const item = await reply;
    if (!item) return new Response('', {status:404});
    return new Response(item.body, {headers:{
      'Content-Type':item.mime, 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
      'Referrer-Policy':'no-referrer', 'X-Robots-Tag':'noindex, nofollow',
      'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'"
    }});
  } finally { clearTimeout(timer); channel.port1.close(); }
}
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin === scope.origin && url.pathname.startsWith(virtualPath))
    event.respondWith(asset(event.request, url.pathname.slice(virtualPath.length)));
});
