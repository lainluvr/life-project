// Life Login alerts: runs on the phone when a push arrives, even with the app closed.
// The push itself is empty. The words come from the plan the app saved on this phone, so the
// alert server never learns what is on the list.
const DBN = "lifeLoginNow";
function db(mode, fn){
  return new Promise((res, rej)=>{
    const r = indexedDB.open(DBN, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("k");
    r.onerror = () => rej(r.error);
    r.onsuccess = () => { const d = r.result, tx = d.transaction("k", mode), q = fn(tx.objectStore("k"));
      tx.oncomplete = () => { d.close(); res(q && q.result); }; tx.onerror = () => { d.close(); rej(tx.error); }; };
  });
}
const pad = n => String(n).padStart(2, "0");
const dayStr = d => d.getFullYear() + "-" + pad(d.getMonth()+1) + "-" + pad(d.getDate());
const nth = n => n + (n%100>=11 && n%100<=13 ? "th" : ["th","st","nd","rd"][n%10] || "th");

// plans: {"YYYY-MM-DD":[{k, r, from, ic, t, s}]} (undone things only), asked: {key: times already asked today}
// Calories (r 0) always win. Everything else drops down the list a little each time it's asked, so it rotates.
function pickNag(plans, day, hour, asked){
  if(!plans) return {title:"👉 Life Login", body:"Open it and do the next thing.", left:null, key:null};
  const list = plans[day] || plans.later || [], open = list.filter(x=>x.from<=hour);
  if(!open.length) return {title:"✅ All clear", body: list.length ? "Nothing due right now. Keep it up." : "Everything's done today.", left:list.length, key:null};
  const score = x => x.r===0 ? -1 : x.r + 2*(asked[x.k]||0);
  const it = open.slice().sort((a,b)=>score(a)-score(b) || a.from-b.from)[0], n = (asked[it.k]||0) + 1;
  const ask = hour>=23 ? "Last call for today." : n===1 ? "Do it now." : n===2 ? "Still not done. Get up and do it." : `${nth(n)} time asking. No more later. Go.`;
  return {title:`${it.ic} ${it.t}`, body:`${it.s ? it.s + ". " : ""}${ask}${open.length>1 ? ` ${open.length-1} more after this.` : ""}`, left:open.length, key:it.k};
}

async function nag(){
  const now = new Date(), day = dayStr(now);
  let plans = null, a = null;
  try{ plans = await db("readonly", s=>s.get("plans")); a = await db("readonly", s=>s.get("asked")); }catch(e){}
  if(!a || a.day!==day) a = {day, n:{}};
  const p = pickNag(plans, day, now.getHours(), a.n);
  if(p.key){ a.n[p.key] = (a.n[p.key]||0) + 1; try{ await db("readwrite", s=>s.put(a, "asked")); }catch(e){} }
  try{ (await self.registration.getNotifications()).forEach(n=>n.close()); }catch(e){}
  try{ if(p.left!=null && self.navigator.setAppBadge) await (p.left ? self.navigator.setAppBadge(p.left) : self.navigator.clearAppBadge()); }catch(e){}
  await self.registration.showNotification(p.title, {body:p.body, icon:"apple-touch-icon.png", data:{key:p.key}});
}
async function openApp(key){
  const wins = await self.clients.matchAll({type:"window", includeUncontrolled:true});
  if(wins.length){ const w = wins[0]; w.postMessage({type:"now", key}); return w.focus(); }
  return self.clients.openWindow("./#now=" + encodeURIComponent(key||""));
}
self.addEventListener("install", ()=>self.skipWaiting());
self.addEventListener("activate", e=>e.waitUntil(self.clients.claim()));
self.addEventListener("push", e=>e.waitUntil(nag()));
self.addEventListener("notificationclick", e=>{ e.notification.close(); e.waitUntil(openApp(e.notification.data && e.notification.data.key)); });
