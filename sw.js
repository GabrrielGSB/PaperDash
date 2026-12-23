const CACHE_NAME = "paperdash-pwa-v285";
// Cache separado e opt-in do motor ngspice WASM: sobrevive às atualizações do app
// e NUNCA entra no PRECACHE_ASSETS. Só é gravado por downloadWasmForOffline() (js/spice-studio.js).
const SPICE_WASM_CACHE = "paperdash-spice-wasm-v1";
const SPICE_WASM_CACHE_PREFIX = "paperdash-spice-wasm-";
const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./manifest.webmanifest",
  "./js/tutorial-data.js",
  "./js/app.js",
  "./js/library-explorer.js",
  "./js/pdf-viewer.js",
  "./js/board-editor.js",
  "./js/kanban-board.js",
  "./js/model3d-studio.js",
  "./js/model3d/viewport.js",
  "./js/model3d/tools.js",
  "./js/model3d/sketch.js",
  "./js/model3d/parts.js",
  "./js/model3d/hover.js",
  "./js/model3d/arrow.js",
  "./js/model3d/marquee.js",
  "./js/model3d/joints.js",
  "./js/model3d/clipboard.js",
  "./js/model3d/drawing.js",
  "./js/model3d/materials.js",
  "./js/model3d/collab3d.js",
  "./js/model3d/radial-config.js",
  "./js/model3d/images.js",
  "./js/model3d/refimages.js",
  "./js/model3d/boxselect.js",
  "./js/model3d/measures.js",
  "./js/model3d/refine.js",
  "./js/model3d/constraints.js",
  "./js/model3d/dimensions.js",
  "./js/model3d/extrude.js",
  "./js/model3d/history.js",
  "./js/model3d/revolve.js",
  "./js/model3d/steppreview.js",
  "./vendor/planegcs/index.js",
  "./vendor/planegcs/sketch/gcs_wrapper.js",
  "./vendor/planegcs/sketch/sketch_index.js",
  "./vendor/planegcs/sketch/sketch_primitive.js",
  "./vendor/planegcs/sketch/emsc_vectors.js",
  "./vendor/planegcs/sketch/geom_params.js",
  "./vendor/planegcs/planegcs_dist/constraints.js",
  "./vendor/planegcs/planegcs_dist/constraint_param_index.js",
  "./vendor/planegcs/planegcs_dist/enums.js",
  "./vendor/planegcs/planegcs_dist/id.js",
  "./vendor/planegcs/planegcs_dist/planegcs.js",
  "./vendor/planegcs/planegcs_dist/planegcs.wasm",
  "./js/model3d/ruler.js",
  "./js/model3d/exporters.js",
  "./js/model3d/viewcube.js",
  "./js/model3d/files-window.js",
  "./js/model3d/kernel-worker.js",
  "./js/markdown-studio.js",
  "./js/latex-studio.js",
  "./js/gdrive-sync.js",
  "./js/folder-sync.js",
  "./js/collab.js",
  "./js/music-player.js",
  "./js/board-editor/board-arrows.js",
  "./js/board-editor/board-cad.js",
  "./js/board-editor/board-clipboard.js",
  "./js/board-editor/board-cpp-adapter.js",
  "./js/board-editor/board-model3d.js",
  "./js/board-editor/board-cpp-defs.js",
  "./js/board-editor/board-cpp-eval.js",
  "./js/board-editor/board-cpp-loop-blocks.js",
  "./js/board-editor/board-cpp-map.js",
  "./js/board-editor/board-cpp-math.js",
  "./js/board-editor/board-cpp-menus.js",
  "./js/board-editor/board-cpp-render.js",
  "./js/board-editor/board-cpp-runner.js",
  "./js/board-editor/board-cpp-set.js",
  "./js/board-editor/board-cpp-ternary.js",
  "./js/board-editor/board-cpp-vector.js",
  "./js/board-editor/board-custom-shapes.js",
  "./js/board-editor/board-radial-editor.js",
  "./js/board-editor/board-radial-menu.js",
  "./js/cpp-studio.js",
  "./js/spice-studio.js",
  "./js/spice/spice-design-editor.js",
  "./js/spice/spice-engine-adapter.js",
  "./js/spice/spice-engine-bridge.js",
  "./js/spice/spice-engine-ideal.js",
  "./js/spice/spice-engine-wasm.js",
  "./js/spice/spice-examples-explorer.js",
  "./js/spice/spice-json-io.js",
  "./js/spice/spice-model-code-editor.js",
  "./js/spice/spice-models-explorer.js",
  "./js/spice/spice-models.js",
  "./js/spice/spice-netlist-editor.js",
  "./js/spice/spice-netlist-gen.js",
  "./js/spice/spice-raw-parser.js",
  "./js/spice/spice-report.js",
  "./js/spice/spice-schematic.js",
  "./js/spice/spice-symbols.js",
  "./js/spice/spice-templates.js",
  "./js/spice/spice-utils.js",
  "./js/spice/spice-waveforms.js",
  "./js/spice/spice-worker.js",
  "./js/study-modules.js",
  "./js/typing-rise.js",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512-maskable.png",
  "./icons/icon-512.png",
  "./vendor/tailwind.min.css",
  "./vendor/fonts/font-1.woff2",
  "./vendor/fonts/font-10.woff2",
  "./vendor/fonts/font-11.woff2",
  "./vendor/fonts/font-12.woff2",
  "./vendor/fonts/font-13.woff2",
  "./vendor/fonts/font-2.woff2",
  "./vendor/fonts/font-3.woff2",
  "./vendor/fonts/font-4.woff2",
  "./vendor/fonts/font-5.woff2",
  "./vendor/fonts/font-6.woff2",
  "./vendor/fonts/font-7.woff2",
  "./vendor/fonts/font-8.woff2",
  "./vendor/fonts/font-9.woff2",
  "./vendor/fonts/fonts.css",
  "./vendor/dompurify/purify.min.js",
  "./vendor/html2canvas/html2canvas.min.js",
  "./vendor/katex/katex.min.css",
  "./vendor/katex/katex.min.js",
  "./vendor/katex/fonts/KaTeX_AMS-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Italic.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2",
  "./vendor/katex/fonts/KaTeX_Math-Italic.woff2",
  "./vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2",
  "./vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Script-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size1-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size2-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size3-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size4-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2",
  "./vendor/marked/marked.min.js",
  "./vendor/mermaid/mermaid.min.js",
  "./vendor/pdfjs/pdf.min.js",
  "./vendor/pdfjs/pdf.worker.min.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(
        PRECACHE_ASSETS.map((asset) => cache.add(new Request(asset, { cache: "reload" })))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && !k.startsWith(SPICE_WASM_CACHE_PREFIX))
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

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

  // ngspice WASM: Cache-First no cache opt-in; sem cache hit vai à rede e NÃO grava automaticamente
  if (url.pathname.includes("/vendor/ngspice-wasm/")) {
    event.respondWith(
      caches.open(SPICE_WASM_CACHE)
        .then((cache) => cache.match(req, { ignoreSearch: true }))
        .then((cached) => cached || fetch(req))
        .catch(() => new Response("Offline", { status: 503, statusText: "Offline" }))
    );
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
