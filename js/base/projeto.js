/* Projeto aberto: a quem pertence cada conteúdo, abrir, trocar, criar em branco e excluir.
   O backup está em backup.js. */

/* ---- Conteúdo por projeto ---- */
// Os módulos leem o banco e o projeto aberto pelo window (const não vira propriedade dele)
window.DB = DB;
window.APP = APP;

// APP.scopeId é o projeto aberto. Modelos, gráficos, Markdown, LaTeX e circuitos pertencem a um projeto.
// O que já existia solto fica com o primeiro projeto aberto depois desta mudança ("legacy owner").
const LEGACY_OWNER_KEY = "paperdash-legacy-owner";

function projectRef(paperId = APP.scopeId) {
  return paperId ? `paper:${paperId}` : null;
}

function legacyProjectRef() {
  return projectRef(localStorage.getItem(LEGACY_OWNER_KEY) || APP.scopeId);
}

// Chave do localStorage do projeto aberto
function projectKey(base, paperId = APP.scopeId) {
  if (!paperId) return base;
  const key = `${base}:${paperId}`;
  if (localStorage.getItem(LEGACY_OWNER_KEY) === paperId && localStorage.getItem(key) === null) {
    const old = localStorage.getItem(base);
    if (old !== null) {
      localStorage.removeItem(base);
      try { localStorage.setItem(key, old); } catch (_) { localStorage.setItem(base, old); return base; }
    }
  }
  return key;
}

// Registros do banco que são do projeto; os sem dono são adotados antes
async function projectRecords(all, save, ref = projectRef()) {
  const loose = legacyProjectRef();
  for (const record of all || []) {
    if ((!record.paper_ref || record.paper_ref === "global") && loose) {
      record.paper_ref = loose;
      await save(record);
    }
  }
  return (all || []).filter(r => !loose || r.paper_ref === ref);
}

async function switchProjectScope(paperId) {
  const next = paperId || null;
  if ((APP.scopeId || null) === next) return;
  if (typeof rememberProjectTab === "function") await rememberProjectTab();
  await leaveProjectModules();
  await window.AutoBackup?.beforeSwitch(); // última cópia do que sai, se o salvamento automático estiver ligado
  APP.scopeId = next;
  if (next && !localStorage.getItem(LEGACY_OWNER_KEY)) localStorage.setItem(LEGACY_OWNER_KEY, next);
  enterProjectModules();
}

function newBlankPaper(paperId, title = "Novo Projeto") {
  return {
    schema_version: "1.0",
    type: "init",
    _isBlankProject: true,
    paper_id: paperId,
    meta: {
      title,
      authors: [],
      year: new Date().getFullYear(),
      venue: "Projeto em branco",
      tags: [],
      has_code: false,
      has_dataset: false,
      reproducibility: { notes: "" }
    },
    overview: {
      tldr: "",
      problem: "",
      core_idea: "",
      contributions: [],
      assumptions: [],
      limitations: []
    },
    glossary: [],
    sections: [],
    technical_vault: [],
    results: {
      setup: "",
      comparisons: [],
      critical_takeaway: ""
    },
    flashcards: [],
    qa_log: []
  };
}

async function createBlankProject({ quiet = false } = {}) {
  const paperId = `projeto-${Date.now().toString(36)}`;
  const blankPaper = newBlankPaper(paperId);
  const userState = defaultUserState(paperId);
  if (DB.available) {
    try {
      await DB.savePaper(blankPaper);
      await DB.saveUserState(userState);
    } catch (err) {
      console.warn("Erro ao salvar projeto em branco:", err);
    }
  }

  APP.pdfSplitOpen = false;
  if (APP.activeTab === "pdf") {
    APP.activeTab = APP.lastStudyTab || "visao-geral";
  }
  await loadPaperById(paperId);
  if (!quiet) showToast("Novo projeto em branco criado. Dê duplo clique no título para renomear.", "success");
}

// A Biblioteca é uma janela de arquivos (js/componentes/arquivos/library-explorer.js).
function openLibraryModal() {
  return LibraryExplorer.show();
}

async function selectPaperFromLibrary(paperId) {
  if (typeof rememberProjectTab === "function") await rememberProjectTab();
  if (APP.activeTab === "pdf") APP.activeTab = "visao-geral";
  await loadPaperById(paperId);
}

// Reaplica a visibilidade do cabeçalho, do cronômetro e o último módulo aberto conforme o projeto
function applyProjectBarsVisibility() {
  if (typeof applyStopwatchVisibility === "function") applyStopwatchVisibility();
  if (typeof applyHeaderActionsVisibility === "function") applyHeaderActionsVisibility();
  if (typeof restoreProjectTab === "function") restoreProjectTab();
  if (typeof ensureVisibleActiveTab === "function") ensureVisibleActiveTab();
  const modal = document.getElementById("app-settings-modal");
  if (modal && !modal.classList.contains("hidden") && typeof renderAppSettingsOptions === "function") {
    renderAppSettingsOptions();
  }
}

// Leva a visibilidade das barras e o último módulo de um projeto em branco substituído por um JSON importado
function copyProjectBarPrefs(fromState, toState) {
  if (!fromState || !toState) return false;
  let changed = false;
  if (!toState.last_tab && typeof fromState.last_tab === "string" && fromState.last_tab !== "armazenamento") {
    toState.last_tab = fromState.last_tab;
    changed = true;
  }
  if (!Array.isArray(toState.hidden_nav_tabs) && Array.isArray(fromState.hidden_nav_tabs)) {
    toState.hidden_nav_tabs = [...fromState.hidden_nav_tabs];
    changed = true;
  }
  if (fromState.header_actions && typeof fromState.header_actions === "object" && !Array.isArray(fromState.header_actions)) {
    const target = toState.header_actions && typeof toState.header_actions === "object" && !Array.isArray(toState.header_actions)
      ? toState.header_actions
      : {};
    let copied = false;
    for (const [k, v] of Object.entries(fromState.header_actions)) {
      if (typeof v === "boolean" && typeof target[k] !== "boolean") {
        target[k] = v;
        copied = true;
      }
    }
    if (copied) {
      toState.header_actions = target;
      changed = true;
    }
  }
  return changed;
}

function setEmptyWorkspace() {
  APP.currentPaper = null;
  APP.currentUserState = null;
  localStorage.removeItem("paperdash-last-paper");
  loadBootModulesData();
  applyProjectBarsVisibility();
  renderHeader();
  renderNavigation();
  renderActiveModule();
  if (window.LibraryExplorer) LibraryExplorer.refresh();
}

function confirmDeletePaper(paperId, title) {
  const confirmText = document.getElementById("confirm-modal-text");
  const baseText = `Tem certeza que deseja excluir "${title}" deste dispositivo? Vai junto tudo o que é dele: anotações, lousas, quadro, modelos 3D, gráficos, circuitos, documentos do Markdown e projetos LaTeX.`, end = " Não dá para desfazer.";
  confirmText.textContent = baseText + end;
  ProjectContent.all().then(async (parts) => {
    const warnings = (await Promise.all(parts.map(part => part.warning?.(paperId)))).filter(Boolean);
    if (warnings.length && confirmText.textContent === baseText + end) confirmText.textContent = `${baseText} Isso inclui ${new Intl.ListFormat("pt-BR").format(warnings)}.${end}`;
  }).catch(console.warn);
  const btn = document.getElementById("confirm-modal-btn");
  btn.onclick = async () => {
    try { await deleteProjectContent(paperId); } catch (e) { console.warn(e); }
    if (DB.available) {
      await DB.deletePaper(paperId);
      await DB.deleteUserState(paperId);
      closeModal("confirm-modal");
      const remaining = await DB.getAllPapers();
      if (remaining.length) {
        await loadPaperById(remaining[0].paper_id);
      } else {
        await createBlankProject({ quiet: true });
      }
    } else {
      closeModal("confirm-modal");
      setEmptyWorkspace();
    }
    openLibraryModal();
  };
  openModal("confirm-modal");
}

function isUntouchedProject(paper) {
  return !!paper?._isBlankProject && APP.overviewEdit?.paperId !== paper.paper_id && !paper.sections?.length && !paper.overview?.tldr && !paper.glossary?.length;
}

function buildEmptyStateHTML() {
  const blank = !!APP.currentPaper;
  return `
    <div class="min-h-[62vh] flex items-center justify-center">
      <div class="max-w-md w-full text-center p-8 rounded-3xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 shadow-sm space-y-5">
        <div class="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center">
          <svg class="w-7 h-7" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
          </svg>
        </div>
        <div class="space-y-1.5">
          <h2 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white">${blank ? "Projeto em branco" : "Nenhum documento carregado"}</h2>
          <p class="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            ${blank ? "Use os módulos à vontade." : "A interface está vazia e pronta para uso."} Importe um arquivo JSON, carregue um PDF ou abra o tutorial interativo para conhecer todos os módulos.
          </p>
        </div>
        <div class="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-2.5 pt-1">
          <button onclick="openImportModal()" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
            Importar JSON
          </button>
          <button onclick="loadTutorial()" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">
            Abrir Tutorial
          </button>
          ${blank ? `<button onclick="startOverviewEdit('tldr')" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">Escrever a Visão Geral</button>` : ""}
          <button onclick="switchTab('pdf')" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
            Carregar PDF
          </button>
        </div>
      </div>
    </div>
  `;
}

async function loadPaperById(paperId) {
  const paper = await DB.getPaper(paperId);
  if (!paper) return;
  let state = await DB.getUserState(paperId);
  if (!state) {
    state = defaultUserState(paperId);
    await DB.saveUserState(state);
  }
  await switchProjectScope(paperId);
  APP.currentPaper = normalizePaper(paper);
  APP.currentUserState = normalizeUserState(state);
  loadStopwatchFromCurrentContext();
  applyProjectBarsVisibility();
  localStorage.setItem("paperdash-last-paper", paperId);
  if (window.LibraryExplorer) LibraryExplorer.refresh();
  await loadBootModulesData();
  renderHeader();
  renderNavigation();
  renderActiveModule();
}
