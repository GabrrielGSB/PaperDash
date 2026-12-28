/* =========================================================================
   SPICE Studio — spice-studio-ui.js
   Partes da tela que não dependem do estado: avisos da barra de baixo, a animação e o
   lugar das janelas soltas, a janela de importar JSON e o botão da Lousa.
   Exposto em window.SpiceStudioUi.
========================================================================= */
(function () {
  "use strict";

  const { readPrefs } = window.SpiceStudioData;

  function setEngineStatus(text, tone) {
    const el = document.getElementById("spice-engine-status");
    if (!el) return;
    el.textContent = text;
    el.dataset.tone = tone || "idle";
  }

  function showFallbackBanner(message) {
    const box = document.getElementById("spice-fallback-banner");
    const msg = document.getElementById("spice-fallback-msg");
    if (!box || !msg) return;
    msg.textContent = message;
    box.classList.remove("hidden");
  }

  function hideFallbackBanner() {
    document.getElementById("spice-fallback-banner")?.classList.add("hidden");
  }

  function makeEditorReadOnly() {
    const ta = document.querySelector("#spice-pane-netlist textarea");
    if (ta) {
      ta.readOnly = true;
      ta.title = "Somente leitura — gerado automaticamente a partir do esquemático";
    }
  }

  // As listas do app têm um desenho próprio, que só percebe uma troca feita por código se for avisado
  function setSelect(sel, value) {
    if (!sel) return;
    sel.value = value;
    if (sel._pdTrigger && typeof refreshCustomSelect === "function") refreshCustomSelect(sel);
  }

  function syncTitleInput(title) {
    const inp = document.getElementById("spice-sim-title-inp");
    if (inp && document.activeElement !== inp) {
      inp.value = String(title || "Novo Circuito");
    }
  }

  // Posição e tamanho ficam guardados, cada uma na sua preferência
  const PANEL_WINS = {
    waveforms: { id: "spice-wf-win", open: "waveformsOpen", pref: "waveformsWin", w: 760, h: 460, right: true },
    log: { id: "spice-log-win", open: "logOpen", pref: "logWin", w: 520, h: 400, right: false },
    netlistText: { id: "spice-netlist-win", open: "netlistOpen", pref: "netlistWin", w: 560, h: 420, right: false },
    arduinoCode: { id: "spice-arduino-win", open: "arduinoOpen", pref: "arduinoWin", w: 620, h: 560, right: false },
    registers: { id: "spice-registers-win", open: "registersOpen", pref: "registersWin", w: 640, h: 540, right: true },
    memory: { id: "spice-memory-win", open: "memoryOpen", pref: "memoryWin", w: 680, h: 540, right: true }
  };

  // Os botões de uma janela. No celular, os do canto do esquemático dão lugar às abas de baixo
  const panelButtons = (name) => (name === "netlistText" ? [document.getElementById("spice-netlist-toggle-btn")] : [...document.querySelectorAll(`[data-spice-rtoggle="${name}"], [data-spice-mtab="${name}"]`)]);

  // A janela cresce a partir do botão ou encolhe até ele. No meio do caminho, parte de onde estiver
  function flyPanel(win, buttons, closing) {
    const running = win._fly?.some(a => a.playState !== "finished");
    const now = running ? (({ transform, opacity }) => ({ transform, opacity }))(getComputedStyle(win)) : null;
    win._fly?.forEach(a => a.cancel());
    win._fly = null;
    win.style.pointerEvents = closing ? "none" : "";
    const done = () => {
      win._fly?.forEach(a => a.cancel());
      win._fly = null;
      win.style.pointerEvents = "";
      if (closing) win.classList.add("hidden");
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
    const btn = buttons.find(b => b?.offsetWidth);
    const r = win.getBoundingClientRect(), b = btn?.getBoundingClientRect() || r;
    const atButton = `translate(${b.left + b.width / 2 - r.left - r.width / 2}px, ${b.top + b.height / 2 - r.top - r.height / 2}px) scale(${btn ? Math.min(1, b.width / r.width).toFixed(3) : 0.9})`;
    const move = win.animate([{ transform: now?.transform || (closing ? "none" : atButton) }, { transform: closing ? atButton : "none" }],
      { duration: closing ? 300 : 420, easing: closing ? "cubic-bezier(0.5, 0, 0.75, 0)" : "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" });
    // A transparência dura pouco, só junto do botão: enquanto ela muda, o vidro da janela fica sem desfoque
    const fade = win.animate([{ opacity: now?.opacity ?? (closing ? 1 : 0) }, { opacity: closing ? 0 : 1 }],
      { duration: closing ? 90 : 120, delay: closing ? 210 : 0, fill: "forwards" });
    win._fly = [move, fade];
    move.onfinish = done;
  }

  function placePanelWindow(win, { pref, w: w0, h: h0, right }) {
    const saved = readPrefs()[pref], W = window.innerWidth, H = window.innerHeight;
    const w = Math.min(saved?.w || w0, W - 16), h = Math.min(saved?.h || h0, H - 16);
    // Sempre ao alcance, mesmo que a tela tenha diminuído
    const x = Math.min(Math.max(0, saved?.x ?? (right ? W - w - 32 : 32)), W - 80), y = Math.min(Math.max(0, saved?.y ?? Math.max(90, H - h - 110)), H - 40);
    Object.assign(win.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  }

  function closeImportJsonModal() {
    const modal = document.getElementById("spice-json-modal");
    if (!modal) return;
    modal.classList.add("hidden");
    modal.style.display = "none";
  }

  function openImportJsonModal() {
    const modal = document.getElementById("spice-json-modal");
    const msg = document.getElementById("spice-json-msg");
    const ta = document.getElementById("spice-json-textarea");
    if (!modal || !ta) return;
    if (msg) msg.textContent = "";
    modal.classList.remove("hidden");
    modal.style.display = "flex";
    ta.focus();
  }

  function getBoardNavArrow() {
    const boardBtn = document.querySelector('#desktop-nav [data-nav-tab-id="lousa"]');
    const spiceBtn = document.querySelector('#desktop-nav [data-nav-tab-id="spice"]');
    if (boardBtn && spiceBtn) {
      const bRect = boardBtn.getBoundingClientRect();
      const sRect = spiceBtn.getBoundingClientRect();
      if (bRect.height > 0 && sRect.height > 0 && bRect.top !== sRect.top) {
        return bRect.top < sRect.top ? "↑" : "↓";
      }
    }
    if (typeof window.getOrderedModules === "function") {
      const ordered = window.getOrderedModules();
      const bIdx = ordered.findIndex(m => m.id === "lousa");
      const sIdx = ordered.findIndex(m => m.id === "spice");
      if (bIdx >= 0 && sIdx >= 0 && bIdx !== sIdx) {
        return bIdx < sIdx ? "↑" : "↓";
      }
    }
    return "↑";
  }

  function updateSendBoardButtonArrow() {
    const btn = document.getElementById("spice-send-board-btn");
    if (!btn) return;
    // Lousa oculta nas configurações: a opção fica apagada, com um traço no lugar da seta
    const off = window.isNavTabHidden?.("lousa");
    btn.textContent = `${off ? "—" : getBoardNavArrow()} Lousa`;
    btn.setAttribute("aria-disabled", String(!!off));
    btn.title = off ? "A Lousa está oculta. Ative-a em Configurações para enviar." : "Enviar cópia do esquemático para a Lousa";
  }

  window.SpiceStudioUi = {
    setEngineStatus, showFallbackBanner, hideFallbackBanner, makeEditorReadOnly, setSelect, syncTitleInput, PANEL_WINS,
    panelButtons, flyPanel, placePanelWindow, closeImportJsonModal, openImportJsonModal, getBoardNavArrow,
    updateSendBoardButtonArrow
  };
})();
