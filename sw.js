importScripts("./js/module-manifest.js");
const MANIFEST = self.PAPERDASH_MODULE_MANIFEST;
// Cache do núcleo (suba o número a cada mudança) e um cache por módulo baixável, só de quem foi baixado
const CACHE_NAME = "paperdash-pwa-v958";
const MODULE_PREFIX = "paperdash-module-";
// Existe depois que o app passou a separar os módulos: sem ele, nada é tratado como "não baixado"
const MARKER = "paperdash-modules-managed";
// Ferramentas marcadas nas boas-vindas (boas-vindas.html); apagado na ativação, com os outros caches antigos
const CHOICE_CACHE = "paperdash-welcome-choice";
// Cache separado e opt-in do motor ngspice WASM: sobrevive às atualizações do app
// e NUNCA entra no precache. Só é gravado quando o usuário baixa o motor.
const SPICE_WASM_CACHE = "paperdash-spice-wasm-v1";
const SPICE_WASM_CACHE_PREFIX = "paperdash-spice-wasm-";
// O mesmo para os modelos que tiram o fundo de imagens na Lousa e o motor deles (js/modulos/lousa/edicao/board-bg-models.js)
const BG_AI_CACHE = "paperdash-bg-ai-v1";
const BG_AI_CACHE_PREFIX = "paperdash-bg-ai-";
// Bibliotecas 3D (grandes e raramente mudam): cache próprio, que NÃO é apagado a cada versão do app
const LIB_CACHE = "paperdash-3d-v1";
const PRECACHE_ASSETS = MANIFEST.core.assets.concat(MANIFEST.shared, ...MANIFEST.extras.map((e) => e.assets));
const absolute = (asset) => new URL(asset, self.location).pathname;
const OWNER = new Map();
MANIFEST.modules.forEach((module) => module.assets.concat(module.libAssets || []).forEach((asset) => OWNER.set(absolute(asset), module)));

// O cache de um módulo baixado, com o id de hoje ou o de antes (formerId)
const isCacheOf = (module) => (key) => [module.id, module.formerId].some((id) => id && key.startsWith(`${MODULE_PREFIX}${id}-v`));
const moduleCacheOf = (keys, module) => keys.find((k) => k.startsWith(`${MODULE_PREFIX}${module.id}-v`)) || keys.find(isCacheOf(module));
const fresh = (asset) => new Request(asset, { cache: "reload" });

// Guarda um módulo inteiro; `fallback` aproveita a cópia que uma versão anterior já tinha
async function fillModule(module, fallback) {
  const cache = await caches.open(`${MODULE_PREFIX}${module.id}-v${MANIFEST.version}`);
  for (const asset of module.assets) {
    const response = await fetch(fresh(asset)).then((r) => (r.ok ? r : null), () => null);
    const kept = response || (fallback && await caches.match(asset));
    if (kept) await cache.put(asset, kept);
  }
  if (!module.libCache) return;
  const libs = await caches.open(module.libCache);
  for (const asset of module.libAssets) {
    if (await libs.match(asset)) continue;
    const old = fallback && await caches.match(asset);
    if (old) await libs.put(asset, old);
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const firstInstall = !keys.includes(MARKER) && !keys.some((k) => k.startsWith("paperdash-pwa-") && k !== CACHE_NAME);
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(PRECACHE_ASSETS.map((asset) => cache.add(fresh(asset))));
    // Instalação nova: só vêm os módulos marcados nas boas-vindas. Quem não passou por elas (abriu um link) recebe os leves
    if (firstInstall) {
      const choice = keys.includes(CHOICE_CACHE) && await (await caches.open(CHOICE_CACHE)).match("./welcome-choice").then((r) => r?.json()).catch(() => null);
      for (const module of MANIFEST.modules.filter((m) => (choice ? choice.includes(m.id) || choice.includes(m.formerId) : m.light))) await fillModule(module);
    }
    // Não há atualização por módulo: os baixados são atualizados junto com o app
    for (const module of MANIFEST.modules.filter((m) => moduleCacheOf(keys, m))) await fillModule(module, true);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    let keys = await caches.keys();
    if (!keys.includes(MARKER)) {
      // Quem vinha do cache único tinha tudo: continua tendo, agora separado por módulo
      const old = keys.filter((k) => k.startsWith("paperdash-pwa-") && k !== CACHE_NAME);
      for (const module of MANIFEST.modules) {
        const had = await Promise.all(old.map(async (k) => (await caches.open(k)).match(module.assets[0])));
        if (had.some(Boolean)) await fillModule(module, true);
      }
      await caches.open(MARKER);
      keys = await caches.keys();
    }
    // Versões antigas de módulo já substituídas
    for (const module of MANIFEST.modules) {
      const current = `${MODULE_PREFIX}${module.id}-v${MANIFEST.version}`;
      if (keys.includes(current)) await Promise.all(keys.filter((k) => isCacheOf(module)(k) && k !== current).map((k) => caches.delete(k)));
    }
    await Promise.all(keys
      .filter((k) => k !== CACHE_NAME && k !== LIB_CACHE && k !== MARKER && !k.startsWith(MODULE_PREFIX) && !k.startsWith(SPICE_WASM_CACHE_PREFIX) && !k.startsWith(BG_AI_CACHE_PREFIX))
      .map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Arquivo de um módulo: só é guardado se o módulo está baixado (senão excluir não liberaria nada).
// Código do app vem da rede primeiro; bibliotecas, do cache primeiro
async function moduleResponse(req, url, module) {
  const keys = await caches.keys();
  const name = moduleCacheOf(keys, module);
  const lib = module.libAssets?.some((a) => absolute(a) === url.pathname);
  const target = name ? await caches.open(lib ? module.libCache : name) : null;
  const cached = () => (target ? target.match(req, { ignoreSearch: true }) : caches.match(req, { ignoreSearch: true }));
  if (lib || url.pathname.includes("/vendor/")) {
    const hit = await cached();
    if (hit) return hit;
  }
  try {
    const response = await fetch(req);
    if (response.ok && target) target.put(req, response.clone());
    return response;
  } catch (e) {
    return (await cached()) || new Response("Offline", { status: 503, statusText: "Offline" });
  }
}

function isAppShellRequest(req, url) {
  if (req.mode === "navigate") return true;
  const p = url.pathname || "";
  if (p.endsWith("/") || p.endsWith(".html") || p.endsWith(".webmanifest")) return true;
  if ((p.endsWith(".js") || p.endsWith(".css")) && !p.includes("/vendor/")) return true;
  return false;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // A API do servidor local e o visualizador 3D (eletronica-3d) nunca vêm do cache do Service Worker
  if (url.pathname.includes("/api/") || url.pathname.includes("/eletronica-3d/")) return;

  // Motores opt-in: Cache-First no cache de cada um; sem cache hit vai à rede e NÃO grava automaticamente
  const engineCache = url.pathname.includes("/vendor/ngspice-wasm/") ? SPICE_WASM_CACHE : url.pathname.includes("/vendor/onnxruntime-web/") ? BG_AI_CACHE : null;
  if (engineCache) {
    event.respondWith(
      caches.open(engineCache)
        .then((cache) => cache.match(req, { ignoreSearch: true }))
        .then((cached) => cached || fetch(req))
        .catch(() => new Response("Offline", { status: 503, statusText: "Offline" }))
    );
    return;
  }

  const owner = OWNER.get(url.pathname);
  if (owner) {
    event.respondWith(moduleResponse(req, url, owner));
    return;
  }

  // HTML/JS/CSS do app: Network-First para evitar versões antigas presas no GitHub Pages, com fallback offline no cache
  if (isAppShellRequest(req, url)) {
    event.respondWith(
      fetch(req).then((networkRes) => {
        if (networkRes && networkRes.ok) {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return networkRes;
      }).catch(() => {
        return caches.match(req, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          if (req.mode === "navigate") return caches.match("./index.html");
          return new Response("Offline", { status: 503, statusText: "Offline" });
        });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;

      return fetch(req).then((networkRes) => {
        if (networkRes && networkRes.ok) {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return networkRes;
      }).catch(() => {
        if (req.mode === "navigate") {
          return caches.match("./index.html");
        }
        return new Response("Offline", { status: 503, statusText: "Offline" });
      });
    })
  );
});
