/* Módulos: quais existem, quais estão baixados, como carregar e como abrir a aba de cada um.
   Nenhum módulo é citado pelo nome aqui: tudo vem do js/module-manifest.js, gerado dos modulo.json.
   O que cada módulo precisa oferecer está em js/modulos/_modelo/LEIA-ME.md. */

/* ---------------- carregar scripts ---------------- */
// Cada arquivo é carregado uma vez só, peça quem pedir; se falhar, o próximo pedido tenta de novo
const scriptLoads = new Map(); // endereço → promessa
const scriptsReady = new Set();
const scriptAddress = (src) => new URL(src, document.baseURI).href;

// inOrder: vários pedidos juntos baixam em paralelo e executam na ordem em que foram pedidos
function loadScriptOnce(src, inOrder = false) {
  const url = scriptAddress(src);
  if (!scriptLoads.has(url)) scriptLoads.set(url, new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = !inOrder;
    s.onload = () => { scriptsReady.add(url); resolve(); };
    s.onerror = () => { scriptLoads.delete(url); s.remove(); reject(new Error(`Falha ao carregar ${src}`)); };
    document.head.appendChild(s);
  }));
  return scriptLoads.get(url);
}
window.loadScriptOnce = loadScriptOnce;

/* ---------------- registro ---------------- */
// Abas da barra lateral, na ordem padrão: { id, module, label, short, icon, needsPaper }
const MODULES = window.PAPERDASH_MODULE_MANIFEST.tabs.filter((tab) => !tab.hidden);

const allModules = () => [...ModuleState.manifest.core.modules, ...ModuleState.manifest.modules, ...ModuleState.manifest.extras];
const moduleById = (id) => allModules().find((m) => m.id === id);
const tabById = (id) => ModuleState.manifest.tabs.find((tab) => tab.id === id);
const moduleOfTab = (id) => moduleById(tabById(id)?.module);
// O objeto que o módulo expõe no window, se já foi carregado
const studioOf = (module) => (module?.global ? window[module.global] : undefined);
const isModuleLoaded = (module) => module.scripts.every((src) => scriptsReady.has(scriptAddress(src))) && !!studioOf(module);

// O cache com os arquivos de um módulo baixado. Se o id mudou, o de antes vale até a atualização terminar
const isCacheOf = (module) => (name) => [module.id, module.formerId].some((id) => id && name.startsWith(`paperdash-module-${id}-v`));

// Baixado = existe o cache do módulo. Sem o service worker (ou antes dele separar os módulos),
// tudo conta como baixado. Módulo já carregado continua utilizável até recarregar a página
const ModuleState = {
  removed: new Set(),
  loaded: {}, // id → função que diz se o módulo está carregado nesta sessão
  get manifest() { return window.PAPERDASH_MODULE_MANIFEST; },
  async refresh() {
    if (!("caches" in window) || !this.manifest) return;
    const keys = await caches.keys();
    // Antes de a instalação terminar, vale a escolha das boas-vindas: o que não foi marcado não está baixado
    let choice = null;
    if (!keys.includes("paperdash-modules-managed")) {
      if (keys.includes("paperdash-welcome-choice")) choice = await (await caches.open("paperdash-welcome-choice")).match("./welcome-choice").then((r) => r?.json()).catch(() => null);
      if (!choice) return this.removed.clear();
    }
    this.removed.clear();
    for (const module of this.manifest.modules) {
      if (!keys.some(isCacheOf(module)) && !choice?.includes(module.id)) this.removed.add(module.id);
    }
  },
  // Quem chega pelo link de uma sala abre o módulo dela mesmo sem o ter baixado: os arquivos vêm do servidor da sala
  invited: ((query) => (query.has("room") ? "lousa" : query.has("room3d") ? "model3d" : null))(new URLSearchParams(location.search)),
  // Aceita o id do módulo ou o de uma aba dele
  canOpen(id) {
    const module = moduleById(id) || moduleOfTab(id);
    const own = module?.id || id;
    return own === this.invited || !this.removed.has(own) || !!(module && isModuleLoaded(module));
  }
};
for (const module of ModuleState.manifest.modules) ModuleState.loaded[module.id] = () => isModuleLoaded(module);
window.ModuleState = ModuleState;

/* ---------------- carregar módulos ---------------- */
// A parte de cada módulo que cuida do projeto e do backup vem sempre, até a de um módulo não baixado: sem ela, o
// backup sairia sem os dados dele
const loadStartupScripts = () => Promise.all(allModules().flatMap((m) => m.startup).map((src) => loadScriptOnce(src, true)));

// Lousa e Quadro trabalham desde a abertura: são carregados antes dos dados, se estiverem baixados
async function loadBootModules() {
  const warn = (error) => console.warn("Não carregou:", error.message);
  const startup = loadStartupScripts().catch(warn);
  const wanted = ModuleState.manifest.modules.filter((m) => m.boot && ModuleState.canOpen(m.id));
  await Promise.all(wanted.flatMap((m) => m.scripts).map((src) => loadScriptOnce(src, true).catch(warn)));
  await startup;
}

// Relê os dados do projeto aberto nos módulos que trabalham desde a abertura
async function loadBootModulesData() {
  for (const module of ModuleState.manifest.modules) if (module.boot) await studioOf(module)?.loadForCurrentContext?.();
}

const moduleLoads = new Map();
// Carrega o módulo, se preciso, e devolve o objeto dele
function loadModule(id) {
  const module = moduleById(id);
  if (!module || !ModuleState.canOpen(id)) return Promise.reject(new Error(`O módulo ${module?.label || id} não está baixado.`));
  if (!moduleLoads.has(id)) moduleLoads.set(id, (async () => {
    const late = module.boot && !isModuleLoaded(module); // não veio na abertura
    for (const src of module.scripts) await loadScriptOnce(src);
    const studio = studioOf(module);
    if (!studio) throw new Error(`${module.global} não inicializado.`);
    if (late) await studio.loadForCurrentContext?.();
    return studio;
  })().catch((error) => { moduleLoads.delete(id); throw error; }));
  return moduleLoads.get(id);
}

// Bibliotecas grandes (libAssets) dos módulos marcados nas boas-vindas: baixadas em segundo plano, depois de o núcleo
// estar guardado, para uma conexão lenta não derrubar a instalação. Se for interrompido, continua na próxima abertura
async function fetchChosenLibraries() {
  const KEY = "paperdash-welcome-libs", ids = JSON.parse(localStorage.getItem(KEY) || "[]");
  if (!ids.length) return;
  await navigator.serviceWorker.ready;
  await ModuleState.refresh();
  for (const module of ModuleState.manifest.modules.filter((m) => m.libCache && ids.includes(m.id))) {
    for (const asset of module.libAssets) {
      if (ModuleState.removed.has(module.id)) break; // excluído em Armazenamento no meio do caminho
      const cache = await caches.open(module.libCache);
      if (await cache.match(asset)) continue;
      const response = await fetch(asset);
      if (!response.ok) throw new Error(`${asset}: ${response.status}`);
      const body = await response.blob();
      if (!ModuleState.removed.has(module.id)) await cache.put(asset, new Response(body, { headers: response.headers }));
    }
  }
  localStorage.removeItem(KEY);
}

/* ---------------- abrir a aba ---------------- */
function loadStorageModule() {
  return loadModule("armazenamento").catch((e) => {
    showToast("Não foi possível abrir o Armazenamento.", "error");
    throw e;
  });
}

function showMissingModule(main, id) {
  loadStorageModule().then((storage) => { if (APP.activeTab === id && !ModuleState.canOpen(id)) storage.renderMissing(main, id); }, () => {});
}

function renderActiveModule() {
  const main = document.getElementById("main-content"), id = APP.activeTab, tab = tabById(id), module = moduleOfTab(id);
  if (!module) return;
  window.PDFonts?.apply(); // a fonte é a do módulo da aba
  syncPdfLayout();
  if (!ModuleState.canOpen(id)) return showMissingModule(main, id);
  if (module.ownPanel) return; // desenha no painel dele, que o syncPdfLayout já mostrou
  if (tab.needsPaper && !APP.currentPaper) {
    main.innerHTML = buildEmptyStateHTML();
    return;
  }
  if (isModuleLoaded(module)) return studioOf(module).renderWorkspace(id);
  // O aviso só aparece se demorar: um módulo que carrega na hora não pisca nada na tela
  main.innerHTML = "";
  const wait = setTimeout(() => {
    if (APP.activeTab === id) showModuleStatus(main, "info", `Carregando ${tab.label}...`);
  }, 150);
  loadModule(module.id).then((studio) => {
    clearTimeout(wait);
    if (APP.activeTab === id) studio.renderWorkspace(id);
  }).catch((error) => {
    clearTimeout(wait);
    console.error(error);
    if (APP.activeTab === id) showModuleStatus(main, "error", `Não foi possível carregar o módulo ${tab.label}.`);
  });
}

// O cartão dos avisos, no meio do que está à vista da área do módulo
function showModuleStatus(main, kind, text) {
  const top = Math.max(main.getBoundingClientRect?.().top || 0, 0);
  const icon = kind === "error"
    ? '<svg fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>'
    : '<span class="module-spin"></span>';
  main.innerHTML = `
    <div class="module-loading" style="min-height:${Math.max(160, window.innerHeight - top * 2)}px">
      <div class="toast-card is-${kind}" role="${kind === "error" ? "alert" : "status"}">
        <span class="toast-icon">${icon}</span>
        <span class="toast-text">${escapeHtml(text)}</span>
      </div>
    </div>`;
}

/* ---------------- troca de projeto ---------------- */
// Grava o que os módulos têm pendente (ainda no projeto atual). only: ids, se não forem todos
async function leaveProjectModules(only) {
  for (const module of ModuleState.manifest.modules) {
    if (only && !only.includes(module.id)) continue;
    try { await studioOf(module)?.leaveProject?.(); } catch (err) { console.warn("Aviso ao trocar de projeto:", err); }
  }
}

// Esquece o que está em memória; cada módulo relê o projeto atual ao ser desenhado
function enterProjectModules(only) {
  for (const module of ModuleState.manifest.modules) {
    if (only && !only.includes(module.id)) continue;
    try { studioOf(module)?.enterProject?.(); } catch (err) { console.warn("Aviso ao trocar de projeto:", err); }
  }
}
