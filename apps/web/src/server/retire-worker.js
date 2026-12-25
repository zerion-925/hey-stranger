// The previous site cached its app shell for every navigation on this origin.
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

async function retire() {
  await self.registration.unregister();
  const windows = await self.clients.matchAll({ type: "window" });
  const discovery = "/.well-known/openid-configuration";
  const stale = windows.filter((client) => {
    const { pathname } = new URL(client.url);
    return pathname === discovery || pathname === `${discovery}/`;
  });
  await Promise.allSettled(stale.map((client) => client.navigate(client.url)));
}

self.addEventListener("activate", (event) => {
  event.waitUntil(retire());
});
