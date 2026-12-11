const CACHE="dcs-shell-v6";
const APP_SCOPE=new URL(self.registration.scope).pathname;
self.addEventListener("install",event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([APP_SCOPE,`${APP_SCOPE}manifest.webmanifest`,`${APP_SCOPE}dcs-app-icon.png`])).then(()=>self.skipWaiting()))});
self.addEventListener("activate",event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",event=>{if(event.request.method!=="GET"||new URL(event.request.url).origin!==location.origin)return;if(event.request.mode==="navigate"){event.respondWith(fetch(event.request).then(response=>{const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));return response}).catch(()=>caches.match(event.request).then(hit=>hit||caches.match(APP_SCOPE))));return}event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy))}return response}))) });
self.addEventListener("push", event => {
  let data = { title: "Alerta de administración", body: "Tienes un nuevo aviso operativo.", tag: "staff-alert", alert_mode: "both" };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch { /* Show the default alert if the payload cannot be read. */ }
  const options = {
    body: data.body,
    tag: data.tag,
    icon: `${APP_SCOPE}dcs-app-icon.png`,
    badge: `${APP_SCOPE}dcs-app-icon.png`,
    data: { url: APP_SCOPE },
  };
  if (data.alert_mode === "vibration") options.silent = true;
  if (data.alert_mode === "both") options.vibrate = [260, 120, 260, 120, 520];
  event.waitUntil(self.registration.showNotification(data.title, options));
});
self.addEventListener("notificationclick",event=>{event.notification.close();event.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(windows=>{const existing=windows.find(client=>new URL(client.url).pathname.startsWith(APP_SCOPE));if(existing)return existing.focus();return clients.openWindow(APP_SCOPE)}))});
