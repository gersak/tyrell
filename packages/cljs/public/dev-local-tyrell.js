// Dev only (registered by the docs site when it isn't a PRODUCTION build; not
// copied to docs/). The templates load tyrell-components from the CDN, so they
// would miss unreleased fixes: this service worker answers those requests with
// this checkout's build instead.
const LOCAL = {
  "css/tyrell.css": "/css/tyrell.css",
  "css/tyrell-theme.css": "/css/tyrell-theme.css",
  "dist/tyrell.js": "/tyrell/tyrell.js",
};
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const m = e.request.url.match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/tyrell-components@[^/]+\/(.+)$/);
  if (m && LOCAL[m[1]]) e.respondWith(fetch(LOCAL[m[1]], { cache: "no-store" }));
});
