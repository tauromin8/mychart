// 閉じている間に届いた通知を出す。画面のファイルは覚えない(古い版が残らないように)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { /* 中身が読めなくても知らせは出す */ }
  e.waitUntil(self.registration.showNotification(d.title || 'マイチャート', { body: d.body || 'アラートが届きました', tag: d.tag, icon: 'icon.png', timestamp: d.at ? d.at * 1000 : undefined, data: 1 }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(w => (w[0] ? w[0].focus() : self.clients.openWindow('./'))));
});
