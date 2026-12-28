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

async function persistUserState(state) {
  if (!DB.available) return;
  try { await DB.saveUserState(state); } catch (e) { console.warn(e); }
}
