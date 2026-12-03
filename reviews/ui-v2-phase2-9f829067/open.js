(async () => {
  const invite = new URLSearchParams(location.hash.slice(1)).get('invite');
  if (!invite) return;
  const status = document.getElementById('status');
  try {
    if (!navigator.serviceWorker || !crypto.subtle || typeof DecompressionStream !== 'function') throw Error('browser');
    if (!/^[A-Za-z0-9_-]{32}$/.test(invite)) throw Error('invite');
    status.textContent = '正在打开本轮评审画卷…';
    const encrypted = await fetch('./vault.enc', {credentials:'omit'});
    if (!encrypted.ok) throw Error('fetch');
    const packed = new Uint8Array(await encrypted.arrayBuffer());
    if (new TextDecoder().decode(packed.subarray(0,4)) !== 'UIV2') throw Error('version');
    const secret = await crypto.subtle.importKey('raw',new TextEncoder().encode(invite),'PBKDF2',false,['deriveKey']);
    const aes = await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:packed.subarray(4,20),iterations:210000},secret,{name:'AES-GCM',length:256},false,['decrypt']);
    const zipped = await crypto.subtle.decrypt({name:'AES-GCM',iv:packed.subarray(20,32)},aes,packed.subarray(32));
    const files = await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
    const entries = new Map(files.map(([path,mime,data])=>[path,{mime,body:Uint8Array.from(atob(data),c=>c.charCodeAt(0))}]));
    const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map(n=>n.toString(16).padStart(2,'0')).join('');
    navigator.serviceWorker.addEventListener('message', event => {
      const q=event.data,port=event.ports[0];
      if (!port || q?.kind!=='review-asset') return;
      const item = q.nonce===nonce && entries.get(q.path);
      port.postMessage(item ? {mime:item.mime,body:item.body} : null);
      port.close();
    });
    await navigator.serviceWorker.register('./sw.js',{scope:'./'});
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
    const channel = new MessageChannel();
    const identity = new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('worker')),10000);
      channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data)};
    });
    navigator.serviceWorker.controller.postMessage('review-client-id',[channel.port2]);
    const owner = await identity;
    const frame = document.getElementById('review');
    const address = new URL('./session/'+owner+'/'+nonce+'/preview/index.html',location.href);
    const params = new URLSearchParams(location.search);
    for (const [key,value] of Object.entries({screen:'S03',device:'mobile',variant:'vista'})) {
      if (!params.has(key) && (key!=='variant'||params.get('screen')==='S03')) params.set(key,value);
    }
    address.search = params.toString();
    frame.src = address.href;
    frame.hidden = false;
    document.getElementById('gate').hidden = true;
  } catch(error) {
    status.textContent = error.message==='browser'?'请用支持 JavaScript 和 Service Worker 的浏览器打开完整链接。':'画卷未能解锁，请重新打开完整邀请链接，或刷新后重试。';
  }
})();
