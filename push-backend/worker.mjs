// Cloudflare Worker: stores only browser push subscriptions, never cleaning data.
export default { async fetch(req, env) {
 const origin = 'https://decrypt-m3.github.io';
 const headers = {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, DELETE, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Cache-Control':'no-store','Content-Type':'application/json'};
 const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
 const path=new URL(req.url).pathname;
 if(req.method==='OPTIONS') return new Response(null,{status:204,headers});
 if(path==='/admin/subscriptions' && req.method==='GET') {
   if(!env.ADMIN_TOKEN || req.headers.get('Authorization')!==`Bearer ${env.ADMIN_TOKEN}`) return reply({},401);
   const subscriptions=[]; let cursor;
   do { const page=await env.SUBSCRIPTIONS.list({prefix:'sub:',cursor}); for(const k of page.keys){const s=await env.SUBSCRIPTIONS.get(k.name,'json');if(s)subscriptions.push(s);} cursor=page.list_complete?undefined:page.cursor; } while(cursor);
   return reply(subscriptions);
 }
 if(req.headers.get('Origin')!==origin && !(env.ADMIN_TOKEN && req.headers.get('Authorization')===`Bearer ${env.ADMIN_TOKEN}`)) return reply({},403);
 if(path==='/config' && req.method==='GET') return reply({publicKey:env.VAPID_PUBLIC_KEY});
 if(path!=='/subscribe' || !['POST','DELETE'].includes(req.method)) return reply({},404);
 try {
   const raw=await req.text(); if(raw.length>8192)return reply({},413);
   const s=JSON.parse(raw), u=new URL(s.endpoint);
   const allowed=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'];
   if(u.protocol!=='https:' || u.port || u.username || u.password || !allowed.some(h=>u.hostname===h || (h==='web.push.apple.com' && u.hostname.endsWith('.'+h)))) return reply({},400);
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s.endpoint))),b=>b.toString(16).padStart(2,'0')).join('');
   if(req.method==='DELETE') await env.SUBSCRIPTIONS.delete('sub:'+hash);
   else {if(!s.keys || !/^[\w-]{80,100}$/.test(s.keys.p256dh||'') || !/^[\w-]{20,30}$/.test(s.keys.auth||''))return reply({},400); await env.SUBSCRIPTIONS.put('sub:'+hash,JSON.stringify({endpoint:s.endpoint,keys:s.keys}));}
   return reply({ok:true});
 } catch {return reply({error:'Invalid subscription or storage unavailable'},400);}
}};
