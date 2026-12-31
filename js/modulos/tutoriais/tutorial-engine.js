// Tutoriais (protótipo): grava as ações do usuário e as reproduz com um mouse automático.
// Atalhos: Alt+Shift+G grava/para, Alt+Shift+P reproduz, Esc encerra a reprodução.
// Carregado antes dos outros scripts para ouvir os eventos primeiro.
(function () {
  "use strict";

  const STORE = "paperdash-tour-v1";
  const POINTER = 9999; // ponteiro do mouse automático
  const UI = "[data-tour-ui]";
  const PRESSABLE = 'button, a[href], label, input, select, textarea, summary, [role="button"], [role="menuitem"], [role="tab"], [onclick], [data-tour]';
  // O roteiro fica sempre no armazenamento de verdade, mesmo dentro da cópia temporária
  const copy = window.PaperDashCopy;
  const storage = copy?.real || localStorage;
  const IMPORTED = "paperdash-tour-imported"; // tutorial vindo de arquivo: reproduz numa cópia
  const OWN = "paperdash-tour-own"; // o roteiro da própria pessoa, posto de lado enquanto há um importado
  const RUNNING = "paperdash-tour-running"; // uma cópia foi aberta: o importado sai assim que se voltar
  const PREFS = "paperdash-tour-prefs", BACK = "paperdash-tour-back", AT = "paperdash-tour-at";
  const imported = () => storage.getItem(IMPORTED) === "1";
  // Só aparência e disposição: nada de conteúdo nem de credenciais
  const PREF_KEYS = /^paperdash[-_](theme|hidden-nav-tabs|nav-tab-order|sidebar-collapsed|header-|show-|lousa-(?!formas|subfluxos)|module-state|radial-menu-config|board-)/; // as duas últimas: tutoriais antigos

  const AUTHOR = "paperdash-tour-file"; // tutorial da biblioteca que está sendo criado ou editado
  let steps = load();
  let recording = false, playing = null;
  let gesture = null, lastClick = null, restTimer = 0, lastEnd = 0;

  function load() {
    try { return JSON.parse(storage.getItem(STORE)) || []; } catch (_) { return []; }
  }
  function save() {
    try { storage.setItem(STORE, JSON.stringify(steps)); } catch (_) { toast("Sem espaço para salvar o roteiro.", "error"); }
    persist();
  }

  // ---------- Arquivo do tutorial em criação ----------
  const authoring = () => {
    try { return JSON.parse(storage.getItem(AUTHOR)); } catch (_) { return null; }
  };
  let pending = 0;

  // Salva o tutorial no IndexedDB, pouco depois de cada mudança
  function persist() {
    clearTimeout(pending);
    if (authoring() && !imported() && !copy?.active) pending = setTimeout(flush, 900);
  }

  async function fileData() {
    let snapshot = null;
    try { snapshot = (await files("readonly", (store) => store.get("own"))) || null; } catch (_) {}
    return { paperdash_tutorial: 1, steps, copy: snapshot, prefs: currentPrefs() };
  }

  async function flush() {
    clearTimeout(pending);
    const file = authoring();
    if (!file) return;
    try {
      await window.PaperDashTutorials.api.send("save", { path: file.path, data: await fileData() });
    } catch (error) { toast(error.message, "error"); }
  }

  function currentPrefs() {
    const prefs = {};
    Object.keys(storage).filter((k) => PREF_KEYS.test(k)).forEach((k) => { prefs[k] = storage.getItem(k); });
    return prefs;
  }

  // Cópia do documento como ele está ao começar a gravar: é sobre ela que quem assistir verá o tutorial
  async function keepSnapshot() {
    try {
      const result = await window.buildPaperBackupPayload?.(null, { allowNoPaper: true, library: false });
      await files("readwrite", (store) => (result ? store.put(result.payload, "own") : store.delete("own")));
    } catch (error) { console.error(error); }
  }

  async function startAuthoring(file, list, snapshot) {
    forget();
    stopPlay();
    await files("readwrite", (store) => (snapshot ? store.put(snapshot, "own") : store.delete("own")));
    storage.setItem(AUTHOR, JSON.stringify(file));
    steps = list;
    storage.setItem(STORE, JSON.stringify(steps));
    open();
  }

  function endAuthoring() {
    clearTimeout(pending);
    if (recording) toggleRecord();
    stopPlay();
    storage.removeItem(AUTHOR);
    files("readwrite", (store) => store.delete("own")).catch(() => {});
    steps = [];
    storage.setItem(STORE, "[]");
    ui.close();
  }

  async function finishAuthoring() {
    if (recording) toggleRecord();
    await flush();
    endAuthoring();
    toast("Tutorial salvo.", "success");
  }

  // Cancelar um tutorial novo apaga o arquivo dele; ao editar, só fecha
  async function cancelAuthoring() {
    const file = authoring();
    endAuthoring();
    if (!file?.isNew) return;
    try { await window.PaperDashTutorials.api.send("delete", { path: file.path }); }
    catch (error) { toast(error.message, "error"); }
  }

  // Assistir a um tutorial da biblioteca: igual a um importado, numa cópia que some no fim
  async function runTutorial(data) {
    if (copy?.active) return;
    await files("readwrite", (store) => (data.copy ? store.put(data.copy, "copy") : store.delete("copy")));
    if (!imported()) storage.setItem(OWN, JSON.stringify(steps));
    const prefs = Object.fromEntries(Object.entries(data.prefs || {}).filter(([k, v]) => PREF_KEYS.test(k) && typeof v === "string"));
    storage.setItem(PREFS, JSON.stringify(prefs));
    storage.setItem(IMPORTED, "1");
    steps = PaperDashNames.steps(data.steps);
    storage.setItem(STORE, JSON.stringify(steps));
    enterCopy(0, 0);
  }

  // ---------- Identificar elementos ----------
  const esc = (s) => CSS.escape(s);
  const unique = (s) => { try { return document.querySelectorAll(s).length === 1; } catch (_) { return false; } };

  function selectorOf(el) {
    if (!el || el === document.documentElement) return "html";
    if (el === document.body) return "body";
    const tag = esc(el.localName);
    if (el.dataset?.tour) return `[data-tour="${esc(el.dataset.tour)}"]`;
    // Ids com número longo costumam ser gerados a cada vez
    if (el.id && !/\d{4,}/.test(el.id) && unique("#" + esc(el.id))) return "#" + esc(el.id);
    for (const name of ["aria-label", "title", "data-action", "data-tool", "data-mode", "data-tab", "data-id", "data-header-action-id", "name", "onclick", "placeholder"]) {
      const value = el.getAttribute(name);
      if (!value || value.length > 120) continue;
      const s = `${tag}[${name}="${esc(value)}"]`;
      if (unique(s)) return s;
    }
    const parent = el.parentElement;
    if (!parent) return tag;
    const same = [...parent.children].filter((c) => c.localName === el.localName);
    return `${selectorOf(parent)} > ${tag}` + (same.length > 1 ? `:nth-of-type(${same.indexOf(el) + 1})` : "");
  }

  const textOf = (el) => (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40);

  // Elemento + posição dentro dele (fração da largura e da altura)
  function anchor(el, x, y) {
    // Um contêiner clicável grande (ex.: o fundo de uma janela) não serve de referência
    const near = el.closest(PRESSABLE);
    const box = near?.getBoundingClientRect();
    const base = near && (near.matches("button, input, select, textarea") || (box.width <= 420 && box.height <= 160)) ? near : el;
    const r = base.getBoundingClientRect();
    const a = { sel: selectorOf(base), tag: base.localName, fx: r.width ? (x - r.left) / r.width : 0.5, fy: r.height ? (y - r.top) / r.height : 0.5 };
    if (base.matches("button, a, summary, label, [role]")) a.texto = textOf(base);
    return a;
  }

  // ---------- Gravação ----------
  const fromUI = (e) => !!e.target?.closest?.(UI);
  const capturing = (e) => recording && e.isTrusted && !fromUI(e);
  const mods = (e) => ({ ctrl: e.ctrlKey || undefined, shift: e.shiftKey || undefined, alt: e.altKey || undefined, meta: e.metaKey || undefined });
  const isTextField = (el) => el?.isContentEditable || el?.localName === "textarea" ||
    (el?.localName === "input" && !/^(checkbox|radio|button|submit|range|color|file)$/.test(el.type));

  function push(step) {
    const now = Date.now();
    step.espera = lastEnd ? Math.min(3000, Math.max(0, now - lastEnd - (step.dur || 0))) : 0;
    lastEnd = now;
    steps.push(step);
    save();
    ui.refresh();
    return step;
  }

  function onDown(e) {
    if (!capturing(e) || !(e.target instanceof Element)) return;
    clearTimeout(restTimer);
    const a = anchor(e.target, e.clientX, e.clientY);
    gesture = { a, button: e.button, x: e.clientX, y: e.clientY, t: Date.now(), path: [[0, 0, 0]], m: mods(e) };
  }

  function onMove(e) {
    if (!capturing(e)) return;
    if (gesture) {
      const t = Date.now() - gesture.t, last = gesture.path[gesture.path.length - 1];
      if (t - last[2] >= 30) gesture.path.push([Math.round(e.clientX - gesture.x), Math.round(e.clientY - gesture.y), t]);
      return;
    }
    // Mouse parado sobre algo: menus que abrem ao pairar precisam deste passo
    clearTimeout(restTimer);
    const { target, clientX, clientY } = e;
    restTimer = setTimeout(() => {
      if (!recording || !target.isConnected || !(target instanceof Element) || !target.closest(PRESSABLE)) return;
      const a = anchor(target, clientX, clientY);
      const prev = steps[steps.length - 1];
      if (prev?.alvo?.sel !== a.sel) push({ tipo: "pairar", alvo: a, dur: 700 });
    }, 700);
  }

  function onUp(e) {
    if (!capturing(e) || !gesture) return;
    finishGesture(e.clientX, e.clientY);
  }

  function finishGesture(x, y) {
    const g = gesture;
    gesture = null;
    if (!g) return;
    const dur = Date.now() - g.t;
    const dx = Math.round(x - g.x), dy = Math.round(y - g.y);
    const base = { alvo: g.a, botao: g.button, mods: g.m, dur };
    if (Math.hypot(dx, dy) > 6) {
      g.path.push([dx, dy, dur]);
      push({ tipo: "arrastar", ...base, caminho: g.path });
    } else {
      lastClick = push({ tipo: "clicar", ...base, segura: dur > 350 ? dur : undefined });
    }
  }

  function onDblClick(e) {
    if (capturing(e) && lastClick) { lastClick.duplo = true; save(); }
  }

  // Arrastar e soltar nativo (cartões, biblioteca): o navegador cancela o ponteiro
  function onDragStart(e) {
    if (!capturing(e) || !gesture) return;
    gesture.dnd = true;
  }
  function onDrop(e) {
    if (!capturing(e) || !gesture?.dnd || !(e.target instanceof Element)) return;
    const g = gesture;
    gesture = null;
    push({ tipo: "soltar", alvo: g.a, destino: anchor(e.target, e.clientX, e.clientY), dur: Date.now() - g.t });
  }
  function onCancel(e) {
    // Sem arrastar nativo, o cancelamento encerra o gesto
    if (capturing(e) && gesture && !gesture.dnd) setTimeout(() => { if (gesture && !gesture.dnd) gesture = null; }, 0);
  }

  function onInput(e) {
    const el = e.target;
    if (!capturing(e) || !(el instanceof Element)) return;
    if (/^(checkbox|radio|file|password)$/.test(el.type || "")) return;
    const value = el.isContentEditable ? el.innerText : el.value;
    const sel = selectorOf(el);
    const prev = steps[steps.length - 1];
    if (prev?.tipo === "valor" && prev.alvo.sel === sel) {
      prev.valor = value;
      lastEnd = Date.now();
      save();
      ui.refresh();
    } else push({ tipo: "valor", alvo: { sel, fx: 0.5, fy: 0.5 }, valor: value });
  }

  function onKey(e) {
    if (carried && e.isTrusted && e.key === "Delete") {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === "keydown" && !e.repeat) carried.remove();
      return;
    }
    // Escolhendo o que será exigido: a tecla apertada é a escolha, e não faz mais nada
    if (picking && e.isTrusted && !/^(Shift|Control|Alt|Meta)$/.test(e.key)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type !== "keydown") return;
      const done = picking;
      picking = null;
      if (e.key !== "Escape") done({ tecla: e.key, nome: "tecla " + keyName(e.key) });
      return;
    }
    // Esperando um clique ou uma tecla: nenhuma outra tecla funciona (Esc encerra)
    const gate = playing && !playing.paused && playing.gate;
    if (gate && e.isTrusted && (e.key !== "Escape" || gate.g.tecla === "Escape")) {
      if (sameKey(e.key, gate.g.tecla)) {
        // A tecla exigida vai para o app, mas não para os atalhos do tutorial
        if (e.type === "keydown" && !e.repeat) setTimeout(passGate, 0);
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    // Capturando com o conta-gotas, o Esc é só dele; com o × à mostra na janelinha, só desarma
    if (e.key === "Escape" && (window.ColorPicker?._capture || window.ColorPicker?._armed)) return;
    // Delete numa cor capturada apaga a cor, não o que está selecionado na linha do tempo
    if (e.key === "Delete" && e.target.closest?.("#pdt-color-menu, .kb-color-popover")) return;
    // Esc fecha o menu de cores antes de qualquer outra coisa
    if (e.key === "Escape" && window.PaperDashColorMenu?.isOpen()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      window.PaperDashColorMenu.escape();
      return;
    }
    if (e.altKey && e.shiftKey && (e.code === "KeyG" || e.code === "KeyP")) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === "keydown" && !e.repeat) e.code === "KeyG" ? requestRecord() : requestPlay(0);
      return;
    }
    // T recolhe ou abre a janela do tutorial; a tecla não vai para o app nem para o roteiro
    if (e.isTrusted && e.key?.toLowerCase() === "t" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && ui.isOpen?.() && !isTextField(e.target)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === "keydown" && !e.repeat) ui.toggleBall();
      return;
    }
    // Delete apaga o que está selecionado na linha do tempo
    // Copiar e colar marcações; sem uma selecionada, o atalho segue para o app
    const shortcut = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key?.toLowerCase();
    if (e.isTrusted && !isTextField(e.target) && ((shortcut === "c" && ui.canCopy?.()) || (shortcut === "v" && ui.canPaste?.()))) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === "keydown" && !e.repeat) shortcut === "c" ? ui.copyMark() : ui.pasteMark();
      return;
    }
    // Na caixa de tempo o Delete também apaga o elemento (o texto se apaga com Backspace)
    if (e.isTrusted && e.key === "Delete" && (!isTextField(e.target) || e.target.dataset?.tourTime !== undefined) && ui.canDelete?.()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === "keydown" && !e.repeat) ui.deleteSelected();
      return;
    }
    if (e.isTrusted && /^(ArrowLeft|ArrowRight|Home|End)$/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey && !isTextField(e.target) && ui.canNudge?.()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === "keydown") ui.nudge(e.key, e.shiftKey);
      return;
    }
    // Espaço toca e pausa, como num editor de vídeo
    if (e.isTrusted && e.key === " " && !recording && !isTextField(e.target) && ui.isOpen?.()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === "keydown" && !e.repeat) ui.playPause();
      return;
    }
    if (playing && e.isTrusted && !fromUI(e)) {
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); if (e.type === "keydown") stopPlay(); return; }
      return block(e);
    }
    if (!capturing(e) || e.repeat) return;
    const modifier = /^(Shift|Control|Alt|Meta)$/.test(e.key);
    // Soltar só importa para os modificadores (ícones que mudam com Shift/Ctrl)
    if (e.type === "keyup" && !(modifier && steps.some((s) => s.tipo === "tecla" && !s.solta && s.key === e.key))) return;
    // Em campos de texto, o que vale é o texto resultante (passo "valor")
    if (isTextField(e.target) && !e.ctrlKey && !e.metaKey && (modifier || e.key.length === 1 || /^(Backspace|Delete|Arrow|Home|End|Dead)/.test(e.key))) return;
    push({ tipo: "tecla", solta: e.type === "keyup" || undefined, key: e.key, code: e.code, mods: mods(e) });
  }

  function onWheel(e) {
    if (playing) return block(e);
    if (!capturing(e) || !(e.target instanceof Element)) return;
    const a = anchor(e.target, e.clientX, e.clientY);
    const prev = steps[steps.length - 1];
    if (prev?.tipo === "rolar" && prev.alvo.sel === a.sel && Date.now() - lastEnd < 400 && !!prev.mods.ctrl === e.ctrlKey) {
      prev.dx += e.deltaX;
      prev.dy += e.deltaY;
      prev.vezes++;
      lastEnd = Date.now();
      save();
    } else push({ tipo: "rolar", alvo: a, dx: e.deltaX, dy: e.deltaY, vezes: 1, mods: mods(e) });
  }

  // Durante a reprodução o mouse de verdade não mexe no app
  function block(e) {
    if (!playing || playing.paused || !e.isTrusted || fromUI(e)) return;
    // Esperando um clique, só o botão exigido responde
    if (playing.gate && e.target instanceof Node && find(playing.gate.g.alvo)?.contains(e.target)) return;
    e.stopImmediatePropagation();
    if (e.cancelable) e.preventDefault();
  }

  const listen = (type, fn) => window.addEventListener(type, fn, { capture: true, passive: false });

  // Escolher um botão do app (para exigir o clique nele): o clique só aponta, não age
  let picking = null, picked = null;
  function pick(done) {
    picking = done;
    picked = null;
    toast("Clique no botão ou aperte a tecla que será exigida (Esc cancela).");
  }
  const KEY_NAMES = { ArrowRight: "→", ArrowLeft: "←", ArrowUp: "↑", ArrowDown: "↓", " ": "Espaço" };
  const keyName = (key) => KEY_NAMES[key] || (key.length === 1 ? key.toUpperCase() : key);
  const sameKey = (a, b) => !!b && a?.toLowerCase() === b.toLowerCase();
  ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach((type) => listen(type, (e) => {
    if (!picking || !e.isTrusted || fromUI(e) || !(e.target instanceof Element)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (type === "pointerdown") {
      const el = e.target.closest(PRESSABLE) || e.target;
      picked = { alvo: anchor(el, e.clientX, e.clientY), nome: (el.getAttribute("aria-label") || el.title || textOf(el) || el.localName).slice(0, 40) };
    }
    if (type === "click" && picked) {
      const done = picking;
      picking = null;
      done(picked);
    }
  }));

  // O clique no botão exigido passa para o app e libera o tempo
  listen("click", (e) => {
    const gate = playing?.gate;
    if (!gate || !e.isTrusted || !(e.target instanceof Node) || !find(gate.g.alvo)?.contains(e.target)) return;
    setTimeout(passGate, 0); // depois de o app tratar o clique
  });
  const handlers = { pointerdown: onDown, pointermove: onMove, pointerup: onUp, dblclick: onDblClick, dragstart: onDragStart, drop: onDrop, pointercancel: onCancel };
  Object.entries(handlers).forEach(([type, fn]) => listen(type, (e) => (playing && !recording ? block(e) : fn(e))));
  ["mousedown", "mouseup", "mousemove", "mouseover", "mouseout", "mouseenter", "mouseleave", "pointerover", "pointerout", "pointerenter", "pointerleave", "click", "contextmenu", "touchstart"].forEach((type) => listen(type, block));
  listen("input", onInput);
  listen("keydown", onKey);
  listen("keyup", onKey);
  listen("wheel", onWheel);

  function toggleRecord() {
    if (playing) return;
    if (recording) {
      recording = false;
      clearTimeout(restTimer);
      // Tira os modificadores apertados para o próprio atalho de parar
      while (steps.length && steps[steps.length - 1].tipo === "tecla" && /^(Shift|Alt|Control)$/.test(steps[steps.length - 1].key)) steps.pop();
      save();
      gesture = null;
      toast(`Gravação encerrada: ${steps.length} passos.`, "success");
    } else {
      steps = [];
      lastEnd = 0;
      lastClick = null;
      recording = true;
      save();
      toast("Gravando. Use o PaperDash normalmente.");
    }
    open();
  }

  // Com o projeto de exemplo, gravar e reproduzir partem sempre do mesmo estado zerado
  function requestRecord() {
    if (copy?.active) return toast("Saia da reprodução para gravar.");
    if (playing) stopPlay();
    if (!recording) forget();
    if (!recording && authoring()) return keepSnapshot().then(toggleRecord);
    toggleRecord();
  }
  function requestPlay(from = 0, time = 0, paused = false) {
    if (playing) return;
    if (recording) toggleRecord();
    if (!steps.length) return toast("Nenhum passo gravado ainda.");
    // Tutorial importado: a reprodução acontece numa cópia, nunca no trabalho da pessoa
    if (imported() && copy && !copy.active) return enterCopy(from, time);
    play(from, time, paused);
  }

  // ---------- Cópia temporária ----------
  function files(mode, run) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("paperdash-tour-files", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("files");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("files", mode);
        const op = run(tx.objectStore("files"));
        tx.oncomplete = () => { db.close(); resolve(op.result); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
    });
  }

  // Um tutorial importado não fica guardado: apaga o arquivo, a marca e devolve o roteiro da pessoa
  function forget() {
    if (!imported()) return;
    [IMPORTED, PREFS, RUNNING].forEach((k) => storage.removeItem(k));
    files("readwrite", (store) => store.delete("copy")).catch(() => {});
    try { steps = JSON.parse(storage.getItem(OWN)) || []; } catch (_) { steps = []; }
    storage.removeItem(OWN);
    save();
    ui.refresh();
  }

  function enterCopy(from, time) {
    storage.setItem(RUNNING, "1");
    sessionStorage.setItem(AT, JSON.stringify({ from, time, speed: rate }));
    sessionStorage.setItem(BACK, (typeof APP !== "undefined" && APP.activeTab) || "");
    copy.enter();
  }

  // Ao abrir a página: na cópia, carrega o conteúdo do tutorial e reproduz; na volta, reabre a aba
  async function resume() {
    if (!copy) return;
    if (!copy.active) {
      // Voltando de uma reprodução (ou a aba foi fechada no meio): nada do importado fica
      if (storage.getItem(RUNNING)) forget();
      const tab = sessionStorage.getItem(BACK);
      sessionStorage.removeItem(BACK);
      if (tab) setTimeout(() => window.switchTab?.(tab), 800);
      return;
    }
    let at = null;
    try { at = JSON.parse(sessionStorage.getItem(AT)); } catch (_) {}
    await sleep(900); // o app terminar de abrir
    try {
      const snapshot = await files("readonly", (store) => store.get("copy"));
      if (snapshot) {
        await window.restoreBackupPayload(snapshot);
        if (snapshot.paper_data) await window.loadPaperById(snapshot.paper_data.paper_id);
      }
    } catch (error) {
      console.error(error);
      toast("Não consegui montar a cópia do tutorial.", "error");
      return setTimeout(() => copy.exit(), 2500);
    }
    open();
    rate = at?.speed || 1;
    await sleep(900);
    play(at?.from || 0, at?.time || 0);
  }
  window.addEventListener("load", resume);

  // Terminou ou foi encerrado: a cópia é apagada e a pessoa volta para onde estava
  function leaveCopy(delay = 0) {
    if (copy?.active) setTimeout(() => copy.exit(), delay);
  }


  // ---------- Reprodução ----------
  // Como num editor de vídeo: tudo é função do instante T da linha do tempo. Avançar executa as
  // ações que a agulha cruza; voltar as desfaz, na ordem inversa. Nada é esperado nem recarregado
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let rate = 1;

  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

  function find(a) {
    if (!a) return null;
    let el = null;
    try { el = document.querySelector(a.sel); } catch (_) {}
    if (a.texto && (!el || textOf(el) !== a.texto)) {
      const same = [...document.querySelectorAll(a.tag)].filter((n) => textOf(n) === a.texto && visible(n));
      if (same.length === 1) el = same[0];
    }
    return el && visible(el) ? el : null;
  }

  const inside = (el, a) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width * a.fx, y: r.top + r.height * a.fy }; };

  function pointOf(el, a) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) el.scrollIntoView({ block: "center", inline: "center" });
    return inside(el, a);
  }

  // O elemento sob o cursor, desde que faça parte do alvo
  function hit(el, p) {
    const top = document.elementFromPoint(p.x, p.y);
    return top && el.contains(top) && !top.closest(UI) ? top : el;
  }

  function init(p, extra) {
    return { bubbles: true, cancelable: true, composed: true, view: window, clientX: p.x, clientY: p.y, screenX: p.x, screenY: p.y, ...extra };
  }
  const keysOf = (m = {}) => ({ ctrlKey: !!m.ctrl, shiftKey: !!m.shift, altKey: !!m.alt, metaKey: !!m.meta });

  function pointer(el, type, p, extra) {
    const bubbles = !/enter|leave/.test(type);
    return el.dispatchEvent(new PointerEvent(type, init(p, { pointerId: POINTER, pointerType: "mouse", isPrimary: true, bubbles, ...extra })));
  }
  function mouse(el, type, p, extra) {
    const bubbles = !/enter|leave/.test(type);
    return el.dispatchEvent(new MouseEvent(type, init(p, { bubbles, ...extra })));
  }

  const chain = (el) => { const list = []; for (; el; el = el.parentElement) list.push(el); return list; };

  // Move o cursor e avisa o app, incluindo entrar e sair dos elementos
  function moveTo(p, extra = {}) {
    const run = playing;
    run.pos = p;
    cursor.style.transform = `translate(${p.x}px, ${p.y}px)`;
    const under = run.captured?.isConnected ? run.captured : document.elementsFromPoint(p.x, p.y).find((n) => !n.closest(UI));
    if (!under) return;
    const before = run.over;
    if (before !== under) {
      const olds = chain(before), news = chain(under);
      if (before?.isConnected) {
        pointer(before, "pointerout", p, { relatedTarget: under });
        mouse(before, "mouseout", p, { relatedTarget: under });
      }
      olds.filter((n) => !news.includes(n)).forEach((n) => { pointer(n, "pointerleave", p); mouse(n, "mouseleave", p); });
      pointer(under, "pointerover", p, { relatedTarget: before });
      mouse(under, "mouseover", p, { relatedTarget: before });
      news.filter((n) => !olds.includes(n)).reverse().forEach((n) => { pointer(n, "pointerenter", p); mouse(n, "mouseenter", p); });
      run.over = under;
    }
    pointer(under, "pointermove", p, { button: -1, ...extra });
    mouse(under, "mousemove", p, extra);
  }

  function ripple(p) {
    const dot = node("div", "pdt-ripple");
    dot.style.left = p.x + "px";
    dot.style.top = p.y + "px";
    document.body.appendChild(dot);
    setTimeout(() => dot.remove(), 500);
  }

  function down(el, p, button, m) {
    const extra = { button, buttons: button === 2 ? 2 : button === 1 ? 4 : 1, ...keysOf(m) };
    const allowed = pointer(el, "pointerdown", p, extra);
    const mouseAllowed = allowed ? mouse(el, "mousedown", p, { ...extra, detail: 1 }) : true;
    if (allowed && mouseAllowed && button === 0) {
      const focusable = el.closest('input, textarea, select, button, a[href], [tabindex], [contenteditable="true"]');
      if (focusable) focusable.focus({ preventScroll: true });
      else document.activeElement?.blur?.();
    }
    return { allowed, extra };
  }

  function up(el, p, { allowed, extra }) {
    pointer(el, "pointerup", p, { ...extra, buttons: 0 });
    if (allowed) mouse(el, "mouseup", p, { ...extra, buttons: 0, detail: 1 });
  }

  function setNative(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function key(step) {
    const el = document.activeElement || document.body;
    const e = new KeyboardEvent(step.solta ? "keyup" : "keydown", { bubbles: true, cancelable: true, composed: true, key: step.key, code: step.code, ...keysOf(step.mods) });
    const allowed = el.dispatchEvent(e);
    if (allowed && !step.solta && step.key === "Enter" && el.matches("button, a[href]")) el.click();
  }

  // ---------- Desfazer ----------
  const MARKED = '[aria-selected="true"],[aria-pressed="true"],[aria-current]:not([aria-current="false"]),[data-active="true"],.active,.is-active';
  const anchorOf = (el) => ({ sel: selectorOf(el), tag: el.localName, texto: textOf(el) || undefined });

  // O irmão que estava escolhido (aba, filtro) antes de clicar em `el`
  function chosenSibling(el) {
    const group = [...(el.parentElement?.children || [])].filter((n) => n.localName === el.localName);
    if (group.length < 2) return null;
    let chosen = group.find((n) => n.matches(MARKED));
    if (!chosen && group.length > 2) {
      const odd = group.filter((n) => group.filter((m) => m.className === n.className).length === 1);
      if (odd.length === 1) chosen = odd[0];
    }
    return chosen && chosen !== el ? anchorOf(chosen) : null;
  }

  const modals = () => [...document.querySelectorAll('[id$="-modal"]')].map((m) => [m, !m.classList.contains("hidden")]);

  // Fotografa o que um passo pode mudar na tela e devolve como voltar
  function snapshot(el) {
    const self = el ? anchorOf(el) : null;
    const dark = document.documentElement.classList.contains("dark");
    const windows = modals();
    const chosen = el ? chosenSibling(el) : null;
    const state = () => el && [el.getAttribute("aria-expanded"), el.getAttribute("aria-label")].join();
    const before = state();
    const details = el?.closest("summary")?.parentElement;
    const opened = details?.open;
    const scrolls = [document.scrollingElement, ...chain(el)].filter(Boolean).map((n) => [n, n.scrollTop, n.scrollLeft]);
    return () => {
      let done = false;
      if (document.documentElement.classList.contains("dark") !== dark) { window.toggleTheme?.(); done = true; }
      windows.forEach(([m, open]) => {
        if (open === !m.classList.contains("hidden")) return;
        m.classList.toggle("hidden", !open);
        m.classList.toggle("flex", open);
        done = true;
      });
      if (details) { details.open = opened; done = true; }
      if (!done && chosen) { const old = find(chosen); if (old) { old.click(); done = true; } }
      if (!done && self && el.isConnected && state() !== before) el.click();
      scrolls.forEach(([n, top, left]) => { n.scrollTop = top; n.scrollLeft = left; });
    };
  }

  // ---------- Ações: cada uma avança (0 a 1), termina e se desfaz ----------
  function begin(step, el, quiet) {
    if (step.tipo === "tecla") {
      const restore = snapshot(document.activeElement);
      return { progress() {}, end: () => key(step), cancel() {}, undo: restore };
    }
    const p = pointOf(el, step.alvo);
    const restore = snapshot(el);
    moveTo(p); // toda ação sai de onde o cursor está: ele vai ao ponto antes de ela acontecer
    const none = { p, progress() {}, end() {}, cancel: restore, undo: restore };
    if (step.tipo === "clicar") {
      const target = hit(el, p);
      const button = step.botao || 0;
      const press = down(target, p, button, step.mods);
      if (!quiet) ripple(p);
      return { ...none,
        end() {
          const at = playing.captured?.isConnected ? playing.captured : target.isConnected ? hit(el, p) : document.elementFromPoint(p.x, p.y);
          playing.captured = null;
          if (!at) return;
          up(at, p, press);
          const extra = { ...press.extra, buttons: 0 };
          if (button === 2) mouse(at, "contextmenu", p, extra);
          else if (button === 0 && at.isConnected) mouse(at, "click", p, { ...extra, detail: 1 });
          else mouse(at, "auxclick", p, extra);
          if (step.duplo) mouse(at, "dblclick", p, { detail: 2, ...keysOf(step.mods) });
        },
        cancel() { if (target.isConnected) up(target, p, press); playing.captured = null; restore(); },
      };
    }
    if (step.tipo === "arrastar") {
      const path = step.caminho;
      const total = path[path.length - 1][2] || 300;
      const at = (k) => {
        const t = k * total;
        let i = 1;
        while (i < path.length - 1 && path[i][2] < t) i++;
        const a = path[i - 1], b = path[i];
        const f = b[2] > a[2] ? Math.min(1, Math.max(0, (t - a[2]) / (b[2] - a[2]))) : 1;
        return { x: p.x + a[0] + (b[0] - a[0]) * f, y: p.y + a[1] + (b[1] - a[1]) * f };
      };
      const target = hit(el, p);
      moveTo(p);
      let press = down(target, p, step.botao || 0, step.mods);
      const release = () => {
        const here = playing.pos;
        up(playing.captured?.isConnected ? playing.captured : document.elementFromPoint(here.x, here.y) || target, here, press);
        playing.captured = null;
      };
      return { p, end: release,
        progress(k) { moveTo(at(k), { ...press.extra, button: -1 }); },
        cancel() { this.progress(0); release(); restore(); },
        // Desfazer um arrasto é arrastar de volta
        undo() {
          if (!target.isConnected) return restore();
          moveTo(at(1));
          press = down(target, at(1), step.botao || 0, step.mods);
          for (let k = 0.9; k >= -0.001; k -= 0.1) this.progress(Math.max(0, k));
          release();
          restore();
        },
      };
    }
    if (step.tipo === "soltar") {
      return { ...none, end() {
        const dest = find(step.destino);
        if (!dest) return;
        const data = new DataTransfer();
        const send = (to, type, at) => to.dispatchEvent(new DragEvent(type, init(at, { dataTransfer: data })));
        const source = hit(el, p);
        send(source, "dragstart", p);
        const q = pointOf(dest, step.destino), target = hit(dest, q);
        moveTo(q);
        this.p = q;
        ["dragenter", "dragover", "drop"].forEach((type) => send(target, type, q));
        if (source.isConnected) send(source, "dragend", q);
      } };
    }
    if (step.tipo === "valor") {
      el.focus({ preventScroll: true });
      if (el.isContentEditable) {
        const old = el.innerText;
        const write = (text) => { document.getSelection().selectAllChildren(el); el.focus(); document.execCommand(text ? "insertText" : "delete", false, text); };
        return { p, progress() {}, end: () => write(step.valor), cancel() {}, undo: () => write(old) };
      }
      const old = el.value;
      const typed = isTextField(el) && !/^(number|date|time)$/.test(el.type || "") && step.valor.startsWith(old);
      const set = (value) => { if (el.value !== value) setNative(el, value); };
      const undo = () => { set(old); el.dispatchEvent(new Event("change", { bubbles: true })); };
      return { p, undo, cancel: undo,
        progress(k) { if (typed) set(step.valor.slice(0, old.length + Math.floor(k * (step.valor.length - old.length)))); },
        end() { set(step.valor); el.dispatchEvent(new Event("change", { bubbles: true })); },
      };
    }
    if (step.tipo === "rolar") {
      let sent = 0;
      const scroll = (part) => {
        const target = hit(el, p);
        const e = new WheelEvent("wheel", init(p, { deltaX: step.dx * part, deltaY: step.dy * part, ...keysOf(step.mods) }));
        // A rolagem sintética não rola sozinha
        if (target.dispatchEvent(e) && !e.ctrlKey) {
          const box = chain(target).find((c) => c.scrollHeight > c.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(c).overflowY));
          (box || document.scrollingElement).scrollBy(step.dx * part, step.dy * part);
        }
      };
      const progress = (k) => { if (Math.abs(k - sent) > 0.04 || k === 1 || k === 0) { if (k !== sent) scroll(k - sent); sent = k; } };
      const back = () => { progress(0); restore(); };
      return { p, progress, end: () => progress(1), cancel: back, undo: back };
    }
    return none; // pairar
  }

  // ---------- Relógio ----------
  // Quanto dura cada parte de um passo (ms). O que o usuário não ajustou sai da gravação
  function plan(step) {
    const t = step.tempo || {};
    const reading = step.fala ? Math.max(1500, step.fala.length * 50) : 0;
    const path = step.caminho;
    const auto = { clicar: step.segura || 90, arrastar: path?.[path.length - 1][2] || 300, soltar: 600,
      valor: Math.min(4000, Math.max(90, String(step.valor ?? "").length * 45)), rolar: Math.min(step.vezes || 1, 20) * 30, pairar: 700, tecla: 150 }[step.tipo] || 100;
    // Um só trecho de espera. Roteiros antigos tinham "antes" e "depois": somam
    const waiting = reading || Math.min(step.espera ?? 300, 1500) + 150;
    const delay = t.delay ?? (t.antes ?? waiting) + (t.depois ?? 0);
    const mover = step.tipo === "tecla" ? 0 : t.mover ?? 600;
    const acao = t.acao ?? auto;
    const balao = step.fala ? { ini: t.balaoIni ?? 0, dur: t.balaoDur ?? delay + mover + acao } : null;
    const ends = (step.marcas || []).map((m) => m.ini + m.dur).concat((step.exigencias || []).map((g) => g.at + 100));
    // Ordem das partes do cursor (o usuário pode trocar) e onde cada uma começa dentro do passo
    const parts = { delay, mover, acao };
    const saved = [...new Set((t.ordem || []).map((n) => (n === "antes" ? "delay" : n)))].filter((n) => n in parts);
    const order = saved.length === 3 ? saved : Object.keys(parts);
    const at = {};
    order.reduce((sum, name) => { at[name] = sum; return sum + parts[name]; }, 0);
    return { delay, mover, acao, order, at, balao, total: Math.max(delay + mover + acao, balao ? balao.ini + balao.dur : 0, ...ends) };
  }

  // Onde cada passo começa e onde a ação dele acontece, em tempo da linha inteira
  function schedule() {
    let at = 0;
    const list = steps.map((step) => {
      const time = plan(step);
      const item = { start: at, act: at + time.at.acao, end: at + time.at.acao + time.acao, time };
      at += time.total;
      return item;
    });
    return { list, total: at };
  }

  function locate(T) {
    const { list, total } = schedule();
    let i = list.length - 1;
    while (i > 0 && list[i].start > T) i--;
    return { index: Math.max(0, i), time: T - (list[i]?.start || 0), total };
  }

  // ---------- Cliques exigidos ----------
  // A tecla na tela: arraste para mover; a bolinha do canto, a roda ou a pinça mudam o tamanho. Posição e
  // tamanho ficam na exigência (proporcionais à janela). Só o estilo muda: a animação segue sem reiniciar
  function placeKey(el, g) {
    const at = g.aviso || {};
    el.style.setProperty("--s", (at.s || 112) + "px");
    if (at.x === undefined) return;
    el.style.translate = "none";
    el.style.left = at.x * Math.max(0, innerWidth - el.offsetWidth) + "px";
    el.style.top = at.y * Math.max(0, innerHeight - el.offsetHeight) + "px";
  }

  function keycap(g) {
    mountStyle();
    const el = node("div", "pdt-keycap", keyName(g.tecla));
    el.dataset.tourUi = "";
    el.setAttribute("aria-label", g.nome);
    const handle = node("i", "pdt-key-size");
    el.appendChild(handle);
    const share = (value, space) => (space > 0 ? Math.min(1, Math.max(0, value / space)) : 0);
    const resize = (size) => {
      g.aviso = { ...g.aviso, s: Math.round(Math.min(360, Math.max(16, size))) };
      placeKey(el, g);
    };
    // Um clique pega a tecla, que passa a seguir o mouse; o clique seguinte a deixa ali
    let carry = null, shield = null;
    // Enquanto se mexe na tecla, uma película invisível fica por cima da página: o mouse nunca passa
    // "para o app" (que o ignoraria durante a espera) nem seleciona o texto de baixo
    const cover = (cursor, onDown) => {
      shield = node("div", "pdt-shield");
      shield.dataset.tourUi = "";
      shield.style.cursor = cursor;
      shield.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onDown?.();
      });
      document.body.appendChild(shield);
      window.getSelection?.()?.removeAllRanges();
    };
    const uncover = () => {
      shield?.remove();
      shield = null;
    };
    const follow = (ev) => {
      if (!ev.isTrusted) return;
      if (!el.isConnected) return drop();
      g.aviso = { ...g.aviso, x: share(ev.clientX - el.offsetWidth / 2, innerWidth - el.offsetWidth), y: share(ev.clientY - el.offsetHeight / 2, innerHeight - el.offsetHeight) };
      placeKey(el, g);
    };
    function drop() {
      window.removeEventListener("pointermove", follow, true);
      carry = carried = null;
      uncover();
      el.classList.remove("carried");
      save();
    }
    el.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      if (e.button !== 0) return;
      e.preventDefault();
      if (carry) return drop();
      if (e.target !== handle) {
        carry = true;
        el.classList.add("carried");
        cover("grabbing", drop);
        carried = { remove: () => { drop(); el.remove(); removeGate(g); } };
        window.addEventListener("pointermove", follow, true);
        follow(e);
        return;
      }
      const from = { x: e.clientX, y: e.clientY }, size = g.aviso?.s || 112;
      cover("nwse-resize");
      const move = (ev) => {
        if (ev.isTrusted) resize(size + Math.max(ev.clientX - from.x, ev.clientY - from.y));
      };
      const end = (ev) => {
        if (!ev.isTrusted) return;
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", end, true);
        window.removeEventListener("pointercancel", end, true);
        uncover();
        save();
      };
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", end, true);
      window.addEventListener("pointercancel", end, true);
    });
    el.addEventListener("wheel", (e) => {
      e.preventDefault(); // sem isso a pinça daria zoom na página
      e.stopPropagation();
      const delta = Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 16 : 1)));
      resize((g.aviso?.s || 112) * Math.exp(-delta * 0.003));
      save();
    }, { passive: false });
    el.addEventListener("click", (e) => e.stopPropagation());
    document.body.appendChild(el);
    placeKey(el, g);
    return el;
  }
  const gates = () => schedule().list.flatMap((item, i) => (steps[i].exigencias || []).map((g) => ({ g, i, time: item.start + g.at })))
    .sort((a, b) => a.time - b.time);

  let ring = null;
  let carried = null; // tecla do aviso presa ao mouse: Delete apaga a exigência dela

  function removeGate(g) {
    steps.forEach((step) => {
      const i = step.exigencias?.indexOf(g) ?? -1;
      if (i >= 0) step.exigencias.splice(i, 1);
    });
    if (playing?.gate?.g === g) {
      playing.gate = null;
      hideRing();
    }
    save();
    ui.refresh();
    toast("Exigência apagada.");
  }

  function hideRing() {
    ring?.remove();
    ring = null;
  }

  function openGate(run, hit) {
    const step = steps[hit.i], el = find(hit.g.alvo);
    // Se o passo ia clicar no mesmo botão, o clique da pessoa vale pelo automático
    const same = hit.g.tecla ? step.tipo === "tecla" && !step.solta && sameKey(step.key, hit.g.tecla) : step.tipo === "clicar" && !!el && find(step.alvo) === el;
    const substitute = same && run.done.length <= hit.i && hit.time <= schedule().list[hit.i].act;
    run.gate = { ...hit, substitute, restore: el ? snapshot(el) : () => {}, missing: 0 };
    if (!hit.g.tecla) toast(`Clique em “${hit.g.nome}” para continuar.`); // a tecla já se mostra sozinha
    ui.refresh();
  }

  // Anel em volta do botão exigido; se ele não estiver na tela, desiste depois de um tempo
  function watchGate(run, dt) {
    if (run.gate.g.tecla) {
      // Sem botão para marcar: a própria tecla aparece na tela, sendo apertada
      if (!ring) {
        ring = keycap(run.gate.g);
      }
      return;
    }
    const el = find(run.gate.g.alvo);
    if (!el) {
      hideRing();
      run.gate.missing += dt;
      if (run.gate.missing < 5000) return;
      toast(`Não encontrei “${run.gate.g.nome}”; seguindo sem o clique.`, "error");
      run.cleared = run.gate.g;
      run.gate = null;
      return;
    }
    if (!ring) {
      ring = node("div", "pdt-gate");
      ring.dataset.tourUi = "";
      document.body.appendChild(ring);
    }
    const r = el.getBoundingClientRect();
    Object.assign(ring.style, { left: r.left - 5 + "px", top: r.top - 5 + "px", width: r.width + 10 + "px", height: r.height + 10 + "px" });
  }

  function passGate() {
    const run = playing;
    if (!run?.gate) return;
    const { g, i, time, substitute, restore } = run.gate;
    run.gate = null;
    run.cleared = g;
    hideRing();
    if (substitute && run.done.length === i && !run.live) {
      run.done.push({ undo: restore, cancel() {} });
      run.points[i] = run.pos;
      run.T = schedule().list[i].end;
    } else run.T = time + 1;
    run.paused = false;
    ui.refresh();
  }

  // Leva o app ao estado do instante T. `dt`: tempo real passado, para esperar o que ainda não apareceu
  function sync(dt = 0) {
    const run = playing;
    if (run.busy) return; // as ações disparam eventos: não reentrar no meio de uma
    run.busy = true;
    try { apply(run, dt); } finally { run.busy = false; }
  }

  function apply(run, dt) {
    const { list } = schedule();
    // Voltou: desfaz a ação em andamento e as concluídas que ficaram à frente da agulha
    if (run.live && run.T < list[run.done.length].act) { run.live.cancel(); run.live = null; }
    while (run.done.length && run.T < list[run.done.length - 1].end) {
      if (run.live) { run.live.cancel(); run.live = null; }
      run.done.pop().undo();
    }
    // Avançou: executa o que a agulha cruzou
    while (run.done.length < steps.length && run.T >= list[run.done.length].act) {
      if (run.gate?.substitute && run.done.length === run.gate.i) return;
      const i = run.done.length, step = steps[i], { act, end, time } = list[i];
      if (!run.live) {
        const el = step.tipo === "tecla" ? null : find(step.alvo);
        if (step.tipo !== "tecla" && !el) {
          // Ainda não está na tela: a agulha espera. Arrastada até depois, o passo é pulado
          if (!run.paused) run.T = act;
          run.waiting += dt;
          if (run.waiting < (run.paused ? 600 : 5000)) return;
          run.waiting = 0;
          if (!run.paused) {
            run.paused = true;
            toast(`Passo ${i + 1}: não encontrei “${step.alvo.texto || step.alvo.sel}”.`, "error");
            ui.refresh();
            return;
          }
          run.done.push({ undo() {} });
          continue;
        }
        run.waiting = 0;
        run.live = begin(step, el, run.T >= end + 100);
        if (run.live.p) run.points[i] = run.live.p;
      }
      if (run.T < end) { run.live.progress((run.T - act) / (time.acao || 1)); return; }
      run.live.progress(1);
      run.live.end();
      if (run.live.p) run.points[i] = run.live.p;
      run.done.push(run.live);
      run.live = null;
    }
  }

  // O cursor é função de T: sai do alvo anterior e chega no do passo atual
  function place() {
    const run = playing;
    if (run.live && steps[run.done.length]?.tipo === "arrastar") return;
    const { list } = schedule();
    const { index, time } = locate(run.T);
    const point = (j) => {
      const step = steps[j];
      if (!step?.alvo) return null;
      const acted = j < run.done.length || (run.live && j === run.done.length);
      const el = acted && run.points[j] ? null : find(step.alvo);
      const p = el ? inside(el, step.alvo) : run.points[j];
      if (!p) return null;
      // Depois de um arrasto, o cursor fica onde ele terminou
      const last = step.tipo === "arrastar" && j < run.done.length ? step.caminho[step.caminho.length - 1] : null;
      return last ? { x: (run.points[j] || p).x + last[0], y: (run.points[j] || p).y + last[1] } : p;
    };
    let from = null;
    for (let j = index - 1; j >= 0 && !from; j--) from = point(j);
    from = from || run.home;
    const { mover, at } = list[index].time;
    const k = mover ? Math.min(1, Math.max(0, (time - at.mover) / mover)) : time >= at.mover ? 1 : 0;
    const to = k > 0 ? point(index) || from : from;
    const s = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    const p = { x: from.x + (to.x - from.x) * s, y: from.y + (to.y - from.y) * s };
    if (Math.abs(p.x - run.pos.x) > 0.3 || Math.abs(p.y - run.pos.y) > 0.3) moveTo(p);
  }

  // setPointerCapture não aceita um ponteiro que não existe: imitado durante a reprodução
  function patchCapture() {
    const proto = Element.prototype;
    const original = { set: proto.setPointerCapture, release: proto.releasePointerCapture, has: proto.hasPointerCapture };
    proto.setPointerCapture = function (id) {
      if (id === POINTER && playing) playing.captured = this;
      else original.set.call(this, id);
    };
    proto.releasePointerCapture = function (id) {
      if (id === POINTER) { if (playing) playing.captured = null; }
      else original.release.call(this, id);
    };
    proto.hasPointerCapture = function (id) {
      return id === POINTER ? playing?.captured === this : original.has.call(this, id);
    };
    return () => Object.assign(proto, { setPointerCapture: original.set, releasePointerCapture: original.release, hasPointerCapture: original.has });
  }

  // Abre uma sessão no passo `from`, `time` ms dentro dele. Pausada, o app continua usável
  function play(from = 0, time = 0, paused = false) {
    if (playing) return;
    if (recording) toggleRecord();
    if (!steps.length) return toast("Nenhum passo gravado ainda.");
    open();
    const home = { x: innerWidth / 2, y: innerHeight / 2 };
    const run = playing = { paused, T: 0, home, pos: { ...home }, over: null, captured: null, done: [], live: null, points: [], waiting: 0,
      get index() { return locate(this.T).index; },
      get time() { return locate(this.T).time; } };
    run.unpatch = patchCapture();
    document.activeElement?.blur?.();
    cursor = node("div", "pdt-cursor");
    cursor.dataset.tourUi = "";
    cursor.innerHTML = '<svg width="22" height="26" viewBox="0 0 22 26"><path d="M2 2v19l5-4.5 3.2 7.5 3.8-1.6-3.2-7.4h7z" fill="#fff" stroke="#111827" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    cursor.style.transform = `translate(${run.pos.x}px, ${run.pos.y}px)`;
    document.body.append(cursor);
    let last = performance.now();
    const tick = (now) => {
      if (playing !== run) return;
      const dt = Math.min(100, Math.max(0, now - last));
      last = now;
      const { total } = locate(run.T);
      if (!run.paused && !run.gate) {
        const next = Math.min(total, run.T + dt * rate);
        const hit = gates().find((x) => x.time >= run.T - 0.5 && x.time <= next && x.g !== run.cleared && (x.g.alvo || x.g.tecla));
        run.T = hit ? hit.time : next;
        if (hit) openGate(run, hit);
      }
      try {
        sync(dt);
        if (!run.paused) place();
        if (run.gate) watchGate(run, dt);
      } catch (error) {
        console.error(error);
        run.paused = true;
        toast(`Passo ${run.index + 1}: ${error.message}`, "error");
        ui.refresh();
      }
      if (!run.paused && run.T >= total) {
        run.paused = true;
        toast("Reprodução concluída.", "success");
        leaveCopy(3000);
        ui.refresh();
      }
      ui.frame();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const start = schedule();
    seek((start.list[from]?.start || 0) + time);
    ui.refresh();
  }

  // Leva a agulha a um instante, já mostrando o resultado
  function seek(T) {
    const run = playing;
    if (!run) return;
    run.T = Math.min(Math.max(0, T), schedule().total);
    run.waiting = 0;
    run.gate = run.cleared = null;
    hideRing();
    sync();
    place();
    ui.frame();
  }

  function toggle() {
    const run = playing;
    if (!run) return;
    // No fim, tocar de novo começa do zero
    if (run.paused && run.T >= schedule().total) seek(0);
    run.paused = !run.paused;
    run.waiting = 0;
    ui.refresh();
  }

  // Encerrar volta o app ao começo do tutorial
  function stopPlay() {
    if (copy?.active) return leaveCopy(); // encerrar apaga a cópia: não há o que desfazer
    const run = playing;
    if (!run) return;
    run.paused = true;
    try { seek(0); } catch (error) { console.error(error); }
    playing = null;
    run.unpatch();
    cursor.remove();
    ui.refresh();
  }

  // ---------- Interface (tutorial-timeline.js) ----------
  let cursor = null;
  const ui = { open() {}, close() {}, refresh() {}, frame() {} };

  function node(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text) n.textContent = text;
    return n;
  }

  function button(label, onClick, className = "") {
    const b = node("button", className, label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  // Os mesmos avisos do app (parte de baixo da tela)
  function toast(message, type = "info") {
    window.showToast?.(message, type);
  }

  function mountStyle() {
    if (document.getElementById("pdt-style")) return;
    const style = node("style");
    style.id = "pdt-style";
    style.textContent = `
      .pdt-cursor{position:fixed;left:-2px;top:-2px;z-index:2147483647;pointer-events:none;filter:drop-shadow(0 2px 4px rgba(0,0,0,.5))}
      .pdt-gate{position:fixed;z-index:2147482998;border:3px solid #facc15;border-radius:14px;pointer-events:none;animation:pdt-gate 1.1s ease-in-out infinite alternate}
      @keyframes pdt-gate{from{box-shadow:0 0 4px #facc15}to{box-shadow:0 0 18px #facc15,0 0 30px rgba(250,204,21,.6)}}
      .pdt-keycap{--s:112px;--glint:#fff;--side:#94a3b8;--cast:rgba(15,23,42,.4);--down:0px;position:fixed;left:50%;top:28px;translate:-50% 0;z-index:2147482998;width:max-content;min-width:calc(var(--s) * 1.07);height:var(--s);box-sizing:border-box;padding:0 calc(var(--s) * .27);display:flex;align-items:center;justify-content:center;white-space:nowrap;cursor:move;touch-action:none;user-select:none;
        border-radius:calc(var(--s) * .2);border:max(1px,min(2px,calc(var(--s) * .04))) solid #cbd5e1;background:linear-gradient(160deg,#fff,#e2e8f0);color:#0f172a;font-family:Inter,system-ui,sans-serif;font-weight:700;font-size:calc(var(--s) * .71);line-height:1;animation:pdt-key 2s infinite;
        box-shadow:inset 0 2px 0 var(--glint),0 calc(var(--s) * .11) 0 var(--side),0 calc(var(--s) * .2) calc(var(--s) * .3) var(--cast)}
      .dark .pdt-keycap{--glint:rgba(255,255,255,.15);--side:#0f172a;--cast:rgba(0,0,0,.6);border-color:#475569;background:linear-gradient(160deg,#334155,#1e293b);color:#f8fafc}
      .pdt-key-size{position:absolute;right:-6px;bottom:-6px;width:clamp(8px,calc(var(--s) * .4),20px);height:clamp(8px,calc(var(--s) * .4),20px);box-sizing:border-box;border-radius:50%;background:#8b5cf6;border:2px solid #fff;cursor:nwse-resize;opacity:0;transition:opacity .15s}
      .pdt-keycap:hover .pdt-key-size{opacity:1}
      .pdt-keycap.carried{cursor:grabbing;outline:3px dashed #8b5cf6;outline-offset:5px}
      .pdt-keycap.carried .pdt-key-size{display:none}
      .pdt-shield{position:fixed;inset:0;z-index:2147482997;user-select:none;touch-action:none}
      /* Como uma tecla de verdade: o topo desce e a lateral encurta na mesma medida, então a base fica
         parada. Os três quadros declaram a sombra, para ela não mudar sozinha entre um aperto e outro */
      @keyframes pdt-key{
        0%,70%,100%{transform:translateY(0);box-shadow:inset 0 2px 0 var(--glint),0 calc(var(--s) * .11) 0 var(--side),0 calc(var(--s) * .2) calc(var(--s) * .3) var(--cast);animation-timing-function:cubic-bezier(.4,0,.6,1)}
        76%,84%{transform:translateY(calc(var(--s) * .09));box-shadow:inset 0 2px 0 var(--glint),0 calc(var(--s) * .02) 0 var(--side),0 calc(var(--s) * .11) calc(var(--s) * .18) var(--cast);animation-timing-function:cubic-bezier(.3,0,.3,1)}
      }
      .pdt-ripple{position:fixed;z-index:2147483646;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:2px solid #a78bfa;pointer-events:none;animation:pdt-ripple .5s ease-out forwards}
      @keyframes pdt-ripple{from{transform:scale(.2);opacity:1}to{transform:scale(1.3);opacity:0}}
      /* Vidro como o da janela do tutorial, com espessura e sombra: parece saltar da tela */
      .pdt-bubble{position:fixed;width:max-content;left:50%;transform:translateX(-50%);box-sizing:border-box;z-index:2147483645;max-width:min(520px,90vw);padding:14px 20px;border-radius:22px;
        color:#0f172a;border:2px solid rgba(100,116,139,.4);background:linear-gradient(155deg,rgba(255,255,255,.3),rgba(226,232,240,.12));
        -webkit-backdrop-filter:blur(5px) saturate(1.5);backdrop-filter:blur(5px) saturate(1.5);text-shadow:0 0 4px rgba(255,255,255,.95);
        box-shadow:inset 1px 1px 1px rgba(255,255,255,.85),inset -2px -3px 7px rgba(15,23,42,.14),1px 1px 0 rgba(100,116,139,.45),2px 2px 0 rgba(100,116,139,.42),3px 3px 0 rgba(100,116,139,.39),4px 4px 0 rgba(100,116,139,.36),5px 5px 0 rgba(100,116,139,.33),18px 26px 46px rgba(15,23,42,.42),4px 8px 16px rgba(15,23,42,.25);
        font:14px/1.45 Inter,system-ui,sans-serif}
      .dark .pdt-bubble{color:#f8fafc;border-color:rgba(203,213,225,.2);background:linear-gradient(155deg,rgba(30,42,74,.3),rgba(15,23,42,.14) 55%,rgba(10,15,31,.24));text-shadow:0 0 4px rgba(2,6,23,.95);
        box-shadow:inset 1px 1px 1px rgba(255,255,255,.18),inset -2px -3px 7px rgba(0,0,0,.35),1px 1px 0 rgba(148,163,184,.3),2px 2px 0 rgba(148,163,184,.27),3px 3px 0 rgba(148,163,184,.24),4px 4px 0 rgba(148,163,184,.21),5px 5px 0 rgba(148,163,184,.18),18px 28px 50px rgba(0,0,0,.65),4px 8px 16px rgba(0,0,0,.45)}
      .pdt-bubble{bottom:32px;pointer-events:none;opacity:0}
      .pdt-bubble.on{opacity:1}
      .pdt-bubble.editable{pointer-events:auto;cursor:move;user-select:none;touch-action:none}
      .pdt-bubble>*{margin:0 0 8px}
      .pdt-bubble>:last-child{margin-bottom:0}
      .pdt-bubble h1{font-size:20px;font-weight:700}
      .pdt-bubble h2{font-size:17px;font-weight:700}
      .pdt-bubble h3{font-size:15px;font-weight:700}
      .pdt-bubble ul{list-style:disc;padding-left:20px}
      .pdt-bubble ol{list-style:decimal;padding-left:20px}
      .pdt-bubble a{color:#4f46e5;text-decoration:underline}
      .dark .pdt-bubble a{color:#c4b5fd}
      .pdt-bubble code{background:rgba(100,116,139,.22);border-radius:6px;padding:1px 5px;font:12px ui-monospace,monospace}
      .pdt-bubble pre{background:rgba(100,116,139,.18);border-radius:10px;padding:8px;white-space:pre-wrap}
      .pdt-bubble pre code{padding:0}
      .pdt-bubble blockquote{border-left:3px solid #8b5cf6;padding-left:10px;opacity:.85}
      .pdt-bubble th,.pdt-bubble td{border:1px solid rgba(100,116,139,.45);padding:3px 8px}
      .pdt-bubble img{max-width:100%}`;
    document.head.appendChild(style);
  }

  function describe(step) {
    if (step.tipo === "tecla") {
      const m = step.mods || {};
      const combo = [m.ctrl && "Ctrl", m.shift && "Shift", m.alt && "Alt"].filter((n) => n && !step.key.startsWith(n === "Ctrl" ? "Control" : n));
      return `${step.solta ? "Soltar" : "Tecla"} ${[...combo, step.key === " " ? "Espaço" : step.key].join("+")}`;
    }
    const name = step.alvo.texto || step.alvo.sel.split(" > ").pop();
    const verb = { clicar: step.duplo ? "Duplo clique" : step.botao === 2 ? "Botão direito" : step.segura ? "Segurar" : "Clicar",
      arrastar: "Arrastar", soltar: "Arrastar e soltar", valor: `Digitar “${String(step.valor).slice(0, 20)}” em`, rolar: "Rolar", pairar: "Pairar" }[step.tipo];
    return `${verb} ${name}`;
  }

  // O arquivo leva o roteiro, uma cópia do documento atual e a aparência: quem importar assiste sobre ela
  async function exportScript() {
    let snapshot = null;
    try {
      if (imported()) snapshot = await files("readonly", (store) => store.get("copy"));
      else if (authoring()) snapshot = (await fileData()).copy;
      if (!imported() && !snapshot) snapshot = (await window.buildPaperBackupPayload?.(null, { allowNoPaper: true, library: false }))?.payload || null;
    } catch (error) {
      console.error(error);
      return toast("Não consegui copiar o documento atual; nada foi exportado.", "error");
    }
    let prefs = {};
    if (imported()) {
      try { prefs = JSON.parse(storage.getItem(PREFS)) || {}; } catch (_) {}
    } else Object.keys(storage).filter((k) => PREF_KEYS.test(k)).forEach((k) => { prefs[k] = storage.getItem(k); });
    const file = { paperdash_tutorial: 1, steps, copy: snapshot, prefs };
    toast("Tutorial exportado com uma cópia do documento atual.", "success");
    const link = node("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 1)], { type: "application/json" }));
    link.download = "tutorial-paperdash.json";
    link.dataset.tourUi = "";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function importScript() {
    const input = node("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", async () => {
      try {
        const data = JSON.parse(await input.files[0].text());
        // Arquivos antigos eram só a lista de passos
        const list = Array.isArray(data) ? data : data?.paperdash_tutorial ? data.steps : null;
        if (!Array.isArray(list) || !list.every((s) => s && typeof s.tipo === "string")) throw new Error();
        stopPlay();
        if (data.copy) {
          await files("readwrite", (store) => store.put(data.copy, "copy"));
          if (!imported()) storage.setItem(OWN, JSON.stringify(steps));
          const prefs = Object.fromEntries(Object.entries(data.prefs || {}).filter(([k, v]) => PREF_KEYS.test(k) && typeof v === "string"));
          storage.setItem(PREFS, JSON.stringify(prefs));
          storage.setItem(IMPORTED, "1");
          toast("Tutorial importado: o play roda numa cópia, sem mexer no seu trabalho.", "success");
        } else forget();
        steps = PaperDashNames.steps(list);
        save();
        ui.refresh();
      } catch (_) { toast("Este arquivo não é um roteiro de tutorial.", "error"); }
    });
    input.click();
  }

  function open() {
    mountStyle();
    ui.open();
  }

  function close() {
    stopPlay();
    if (recording) toggleRecord();
    ui.close();
    if (copy?.active) leaveCopy();
    else forget();
  }

  // Botão do menu superior: abre a janela saindo dele; já aberta, recolhe ou traz de volta
  function toggleWindow() {
    // Sem um tutorial em criação, o botão mostra os tutoriais salvos
    if (!authoring() && !recording && !ui.isOpen?.() && window.PaperDashTutorials) return window.PaperDashTutorials.window.toggle();
    const was = ui.isOpen?.();
    open();
    was ? ui.toggleBall() : ui.emerge?.();
  }
  window.PaperDashTour = { open, toggle: toggleWindow, run: runTutorial,
    create: (path) => startAuthoring({ path, isNew: true }, [], null),
    edit: (path, data) => startAuthoring({ path }, data.steps || [], data.copy || null), record: requestRecord, play: requestPlay, stop: stopPlay };
  // Ponte para a linha do tempo
  window.PaperDashTourCore = {
    ui, plan, save, describe, node, button, copy, finishAuthoring, cancelAuthoring,
    get authoring() { return authoring(); },
    // Sem a cópia aberta, um tutorial importado só pode ser visto, nunca executado
    get locked() { return imported() && !!copy && !copy.active; },
    get steps() { return steps; },
    get recording() { return recording; },
    get playing() { return playing; },
    get rate() { return rate; },
    set rate(v) { rate = v; },
    record: requestRecord, play: requestPlay, seek, toggle, pick, keycap, stop: stopPlay, close, exportScript, importScript,
  };
})();
