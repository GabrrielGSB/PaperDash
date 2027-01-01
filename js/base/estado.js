/* Estado do app na memória (APP), progresso de cada documento e bibliotecas carregadas só quando preciso. */

const APP = {
  currentPaper: null,
  currentUserState: null,
  activeTab: "visao-geral",
  overviewEdit: null,
  showMermaidCode: false,
  glossarySearch: "",
  glossaryKind: "all",
  glossaryHideDetails: false,
  glossaryShowArchived: false,
  glossaryGroup: "all",
  glossaryGroupModalEditId: null,
  glossaryGroupModalSelectedIds: new Set(),
  vaultKind: "all",
  vaultSection: "all",
  vaultModes: {},
  vaultHideDetails: false,
  resultsSearch: "",
  activeStudySubtab: "flashcards",
  fcLevel: "all",
  fcStatus: "all",
  fcShowArchived: false,
  fcRevealed: {},
  qaSearch: "",
  qaSection: "all",
  openSections: {},
  openDeepDives: {},
  editingSectionId: null,
  editingGlossaryId: null,
  glossaryEditSelectedGroupIds: new Set(),
  editingVaultId: null,
  vaultEditActiveField: "vault-edit-intuition",
  vaultEditSelectedGlossaryIds: new Set(),
  vaultEditProofSteps: [],
  editingFlashcardId: null,
  flashcardEditActiveField: "flashcard-edit-question",
  sectionEditActiveField: "section-edit-summary",
  highlightVaultId: null,
  noteSaveTimers: {},
  sidebarCollapsed: false,
  headerCollapsed: false,
  pdfSplitOpen: false,
  splitOrientation: "horizontal",
  splitRatio: 50,
  lastStudyTab: "visao-geral",
  currentPdfRecord: null,
  pdfZoom: 1.0,
  pdfFitWidth: true,
  pdfViewMode: "scroll",
  pdfAnnotsSidebarOpen: false,
  pdfAnnotsSidebarCollapsed: false,
  pdfSearchQuery: "",
  pdfMarkMode: false,
  pdfMarkTool: "text",
  pdfDrawStyle: "highlighter",
  pdfHighlighterWidth: 14,
  pdfPenWidth: 2.4,
  pdfLaserWidth: 3.5,
  pdfHighlightColor: "yellow",
  currentPdfAnnotations: [],
  pendingPdfSelection: null,
  editingHighlightId: null,
  editingHighlightColor: "yellow",
  boardMemory: {},
  kanbanMemory: {},
  spiceCircuitMemory: {},
  spiceModelMemory: {},
  model3dMemory: {},
  graphMemory: {},
  graphPresetMemory: {},
  graphStyleMemory: {},
  progressAnim: {
    rafId: null,
    paperId: null,
    currentPct: 0,
    leadPct: 0,
    targetPct: 0,
    understood: 0,
    total: 0
  }
};

const VENDORS = { mermaid: "./vendor/mermaid/mermaid.min.js", html2canvas: "./vendor/html2canvas/html2canvas.min.js" };
const vendorLoads = {};
function ensureVendor(name) {
  if (window[name]) return Promise.resolve();
  return (vendorLoads[name] ||= loadScriptOnce(VENDORS[name]).catch(() => { delete vendorLoads[name]; }));
}
window.ensureVendor = ensureVendor;

function defaultUserState(paperId) {
  return {
    paper_id: paperId,
    section_status: {},
    section_notes: {},
    flashcard_progress: {},
    archived_flashcards: {},
    archived_glossary: {},
    glossary_groups: [],
    glossary_item_groups: {},
    section_highlights: [],
    stopwatch_seconds: 0
  };
}

// Estado antigo ou incompleto: o que falta ou veio com outro tipo ganha o vazio, sem mexer no resto
function normalizeUserState(state) {
  for (const [key, empty] of Object.entries(defaultUserState(state.paper_id))) {
    if (!empty || typeof empty !== "object") continue;
    const value = state[key];
    const fits = Array.isArray(empty) ? Array.isArray(value) : !!value && typeof value === "object" && !Array.isArray(value);
    if (!fits) state[key] = empty;
  }
  return state;
}

// O aviso de falha sai uma vez só, até uma gravação dar certo: o cronômetro grava a cada poucos segundos
let saveFailureWarned = false;

function warnSaveFailure(error) {
  console.warn(error);
  if (!saveFailureWarned) showToast("Não foi possível gravar neste aparelho: a mudança vale só enquanto o app estiver aberto.", "error");
  saveFailureWarned = true;
}

// As duas gravações dizem se deram certo, para quem chama não anunciar sucesso depois do aviso de erro
async function persistUserState(state) {
  if (!DB.available) return true;
  try {
    await DB.saveUserState(state);
    saveFailureWarned = false;
    return true;
  } catch (e) {
    warnSaveFailure(e);
    return false;
  }
}

async function persistPaper(paper) {
  if (!DB.available) return true;
  try {
    await DB.savePaper(paper);
    saveFailureWarned = false;
    return true;
  } catch (e) {
    warnSaveFailure(e);
    return false;
  }
}
