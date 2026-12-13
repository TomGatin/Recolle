// Loaded by the service worker (workbox importScripts). When Recolle is
// picked in Android's share sheet, the picture arrives here as a POST; it is
// kept in a cache and the app opens on its create screen (?shared=1).
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || !url.pathname.endsWith('/share-target')) return;
  event.respondWith(
    (async () => {
      const data = await event.request.formData();
      const file = data.get('image');
      if (file && typeof file !== 'string') {
        const cache = await caches.open('recolle-share');
        await cache.put(
          new URL('./shared-image', self.registration.scope).href,
          new Response(file, { headers: { 'content-type': file.type || 'image/jpeg', 'x-name': encodeURIComponent(file.name || 'image.jpg') } }),
        );
      }
      return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
    })(),
  );
});
