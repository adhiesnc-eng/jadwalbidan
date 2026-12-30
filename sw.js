const CACHE_VERSION = "v5";
const CACHE_NAME = `pkm-jadwal-bidan-${CACHE_VERSION}`;

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./bidkor.html",
  "./admin-lisensi.html",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png"
];

const EXTERNAL_CDN_HOSTS = [
  "cdn.tailwindcss.com",
  "cdnjs.cloudflare.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      for (const asset of CORE_ASSETS) {
        try {
          await cache.add(asset);
        } catch (err) {
          console.warn("[SW] Gagal pre-cache aset:", asset, err);
        }
      }
      await self.skipWaiting();
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith("pkm-jadwal-bidan-") && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Jangan intersep request Firestore / Google APIs / Firebase Auth
  if (
    url.hostname.includes("firestore.googleapis.com") ||
    url.hostname.includes("identitytoolkit.googleapis.com") ||
    url.hostname.includes("securetoken.googleapis.com") ||
    url.hostname.includes("firebaseio.com") ||
    url.hostname.includes("firebasestorage.googleapis.com")
  ) {
    return;
  }

  // Navigasi halaman (HTML): utamakan network lalu fallback ke cache
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((cached) => cached || caches.match("./index.html"))
        )
    );
    return;
  }

  // Aset statis lokal di origin yang sama: cache-first + perbarui di latar belakang
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() => null);

        return (
          cached ||
          networkFetch.then(
            (res) =>
              res ||
              new Response("Konten tidak tersedia secara offline.", {
                status: 503,
                statusText: "Service Unavailable",
                headers: { "Content-Type": "text/plain; charset=utf-8" }
              })
          )
        );
      })
    );
    return;
  }

  // CDN statis (Tailwind, XLSX, html2canvas, Google Fonts): cache-first + update latar belakang
  if (EXTERNAL_CDN_HOSTS.some((host) => url.hostname.includes(host))) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && (res.status === 200 || res.type === "opaque")) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() => null);

        return cached || networkFetch.then((res) => res || Response.error());
      })
    );
  }
});
