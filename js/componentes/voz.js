/* Voz (PaperVoice): escreve falando em qualquer campo de texto e dispara ações do app por frases gravadas.
   Um componente só para o app inteiro. Quem quiser um microfone na tela põe um botão com data-voice-btn e, se for de um
   campo certo, data-voice-target="<id do campo>". Usa o reconhecimento do próprio navegador: no modo comum o áudio vai
   para o serviço dele e precisa de internet; onde houver processLocally, dá para reconhecer no aparelho. */
(function () {
  "use strict";

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  // No Opera a API existe e o microfone é liberado, mas nada é transcrito: vale como sem suporte
  const SUPPORTED = !!Recognition && !/\bOPR\/|\bOpera\b/.test(navigator.userAgent);
  const LOCAL = SUPPORTED && "processLocally" in (Recognition.prototype || {});
  const ANDROID = /Android/i.test(navigator.userAgent);
  const NO_SUPPORT = "Este navegador não reconhece voz. Use Chrome, Edge ou Safari.";
  const NO_FIELD = "Clique num campo de texto primeiro.";
  const BTN = "[data-voice-btn]";
  const Gestures = window.PaperGestures; // js/componentes/gestos.js: grava e repete o que a pessoa faz na tela
  const OWN = `.pd-voice-win, .pd-voice-menu, .pd-voice-bubble, .pd-btn-help, ${BTN}`; // o que é nosso não vira passo

  const MODES = { continuo: "Contínuo", segurar: "Apertar e segurar", toque: "Toque (para no silêncio)", frase: "Frase única" };
  const LANGS = [
    ["pt-BR", "Português (Brasil)"], ["pt-PT", "Português (Portugal)"], ["en-US", "English (US)"], ["en-GB", "English (UK)"],
    ["es-ES", "Español"], ["fr-FR", "Français"], ["de-DE", "Deutsch"], ["it-IT", "Italiano"], ["ja-JP", "日本語"], ["", "Automático (navegador)"]
  ];
  const DEFAULTS = { modo: "continuo", idioma: "pt-BR", interim: "texto", local: "0", silencio: "2500", capitalizar: "1", "tecla-ativa": "0", tecla: "", "tecla-nome": "" };

  const store = {
    get(key) {
      try { return localStorage.getItem(`paperdash-voz-${key}`) ?? DEFAULTS[key]; } catch (e) { return DEFAULTS[key]; }
    },
    set(key, value) {
      try { localStorage.setItem(`paperdash-voz-${key}`, String(value)); } catch (e) { /* sem espaço ou bloqueado: vale só agora */ }
    }
  };

  const settings = () => ({
    modo: MODES[store.get("modo")] ? store.get("modo") : "continuo",
    idioma: store.get("idioma"),
    interim: ["texto", "bolha", "off"].includes(store.get("interim")) ? store.get("interim") : "texto",
    local: LOCAL && store.get("local") === "1",
    silencio: Math.min(10000, Math.max(800, parseInt(store.get("silencio"), 10) || 2500)),
    capitalizar: store.get("capitalizar") !== "0",
    teclaAtiva: store.get("tecla-ativa") === "1",
    tecla: store.get("tecla"),
    teclaNome: store.get("tecla-nome") || store.get("tecla")
  });

  const toast = (msg, kind = "info") => { if (typeof showToast === "function") showToast(msg, kind); };
  const { shown } = Gestures;

  /* ==================== campo que recebe o texto ==================== */

  const isField = (el) => !!el && !el.disabled && !el.readOnly &&
    (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && ["text", "search", "url", "tel"].includes(el.type)));
  const isEditable = (el) => isField(el) || (!!el && !!el.isContentEditable);

  let lastFocused = null;
  const touched = new WeakSet(); // campos em que a pessoa já esteve: neles, o cursor no começo é escolha dela

  document.addEventListener("focusin", (e) => {
    if (!isEditable(e.target)) return;
    lastFocused = e.target;
    touched.add(e.target);
    if (S && S.want && e.target !== S.target) followFocus(e.target);
  });

  // O campo do botão ou o último em que a pessoa clicou; null se nenhum estiver na tela
  function resolveTarget(btn) {
    const id = btn?.dataset?.voiceTarget;
    const wanted = id ? document.getElementById(id) : null;
    return [wanted, lastFocused, document.activeElement].find((el) => isEditable(el) && shown(el)) || null;
  }

  /* ==================== a sessão ==================== */

  let S = null; // sessão aberta; ver start()
  const listening = () => !!S && S.want;

  // O que está sendo ouvido entra como um trecho (segStart, segLen) que cada resultado novo substitui, até a frase fechar
  function anchor() {
    const el = S.target;
    S.anchored = true;
    S.live = "";
    S.hasInterim = false;
    if (isField(el)) {
      let from = el.selectionStart ?? el.value.length, to = el.selectionEnd ?? from;
      if (!touched.has(el) && to === 0) from = to = el.value.length;
      S.segStart = from;
      S.segLen = to - from; // a seleção é substituída pelo que for dito
      S.original = S.segText = el.value.slice(from, to);
      return;
    }
    const sel = getSelection();
    if (sel.rangeCount && el.contains(sel.anchorNode)) S.range = sel.getRangeAt(0).cloneRange();
    else {
      S.range = document.createRange();
      S.range.selectNodeContents(el);
      S.range.collapse(false);
    }
    S.original = S.range.toString();
  }

  // O texto mudou por fora (outra pessoa na sala, por exemplo): recomeça no cursor, sem apagar o que não é nosso
  function recheckAnchor() {
    const el = S.target;
    if (el.value.slice(S.segStart, S.segStart + S.segLen) === S.segText && S.segStart <= el.value.length) return;
    S.segStart = Math.min(el.selectionEnd ?? el.value.length, el.value.length);
    S.segLen = 0;
    S.segText = S.original = "";
  }

  function attach(el) {
    S.detach?.();
    S.detach = null;
    S.target = el;
    S.anchored = false;
    S.hasInterim = false;
    S.segStart = S.segLen = 0;
    S.segText = S.original = "";
    S.range = null;
    if (!el) return;
    // Digitar ou clicar no campo encerra o ditado: o que já foi ouvido fica
    const onKey = (e) => { if (!["Shift", "Control", "Alt", "AltGraph", "Meta", "Escape"].includes(e.key)) interrupt(); };
    el.addEventListener("keydown", onKey);
    el.addEventListener("pointerdown", interrupt);
    S.detach = () => {
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("pointerdown", interrupt);
    };
  }

  // A pessoa foi para outro campo: o que ela disse até aqui fica no anterior, e o resto vai para o novo
  function followFocus(el) {
    const said = S.live;
    settle(true);
    if (said) S.fired = plain(said);
    attach(el);
  }

  function replaceSegment(text) {
    const el = S.target;
    if (!el || !el.isConnected) return;
    if (!S.anchored) anchor();
    if (!isField(el)) return replaceRange(el, text);

    recheckAnchor();
    const before = el.value.length - S.segLen;
    if (!text && !S.segLen) return;
    const active = document.activeElement;
    const elsewhere = active !== el && isEditable(active); // já está escrevendo em outro campo: não rouba o foco
    let typed = false;
    if (!elsewhere) {
      el.focus({ preventScroll: true });
      el.setSelectionRange(S.segStart, S.segStart + S.segLen);
      // O caminho da digitação: os editores reagem e o Ctrl+Z continua funcionando
      typed = text ? document.execCommand("insertText", false, text) : document.execCommand("delete", false);
    }
    if (!typed) {
      el.setRangeText(text, S.segStart, S.segStart + S.segLen, "end");
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    }
    S.segLen = Math.max(0, el.value.length - before); // o campo pode ter limite de tamanho
    S.segText = el.value.slice(S.segStart, S.segStart + S.segLen);
    if (!elsewhere) el.setSelectionRange(S.segStart, S.segStart + S.segLen); // o provisório fica destacado
  }

  function replaceRange(el, text) {
    const sel = getSelection(), start = S.range.startContainer, at = S.range.startOffset;
    el.focus({ preventScroll: true });
    sel.removeAllRanges();
    sel.addRange(S.range);
    if (text) document.execCommand("insertText", false, text);
    else if (!S.range.collapsed) document.execCommand("delete", false);
    if (!sel.rangeCount) return;
    const end = sel.getRangeAt(0), next = document.createRange();
    try {
      next.setStart(start, at);
      next.setEnd(end.endContainer, end.endOffset);
    } catch (e) { next.setStart(end.endContainer, end.endOffset); }
    S.range = next;
    sel.removeAllRanges();
    sel.addRange(next);
  }

  // O provisório vira texto comum, e o cursor vai para o fim dele
  function commitSegment() {
    if (!S.target || !S.anchored) return;
    if (isField(S.target)) {
      S.segStart += S.segLen;
      S.segLen = 0;
      if (document.activeElement === S.target) S.target.setSelectionRange(S.segStart, S.segStart);
    } else if (S.range) {
      S.range.collapse(false);
      if (document.activeElement === S.target) {
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(S.range);
      }
    }
    S.segText = S.original = "";
    S.hasInterim = false;
  }

  // Tira o provisório e devolve o que estava selecionado
  function restoreSegment() {
    if (S.hasInterim) replaceSegment(S.original);
    S.hasInterim = false;
  }

  // Espaços e maiúscula conforme o que há em volta. A pontuação é a do reconhecedor
  function fit(text, final) {
    let t = text.replace(/\s+/g, " ").trim();
    if (!t || !S.target) return "";
    if (!S.anchored) anchor();
    const field = isField(S.target);
    let before = "", after = "";
    if (field) {
      recheckAnchor();
      before = S.target.value.slice(0, S.segStart);
      after = S.target.value.slice(S.segStart + S.segLen, S.segStart + S.segLen + 1);
    } else {
      const lead = document.createRange();
      lead.selectNodeContents(S.target);
      lead.setEnd(S.range.startContainer, S.range.startOffset);
      before = lead.toString();
    }
    const last = before.replace(/[^\S\n]+$/, "").slice(-1);
    if (settings().capitalizar && (!last || ".!?…\n".includes(last))) t = t.charAt(0).toUpperCase() + t.slice(1);
    if (before && !/[\s([{“"'‘]$/.test(before) && !/^[.,;:!?…)]/.test(t)) t = ` ${t}`;
    if (final && !/^[\s.,;:!?…)\]]/.test(after)) t += " ";
    return t;
  }

  function put(text, final) {
    const t = fit(text, final);
    if (!t) return restoreSegment();
    replaceSegment(t);
    commitSegment();
  }

  function applyFinal(text, others = []) {
    clearPending();
    S.live = "";
    hideBubble();
    if (S.fired) { // o comando já rodou com o provisório: só entra o que veio depois dele
      const rest = afterPhrase(text, S.fired);
      S.fired = "";
      return put(rest, true);
    }
    const hit = Commands.match([text, ...others]);
    if (!hit) return put(text, true);
    restoreSegment();
    S.commandAt = Date.now();
    Commands.run(hit.command);
  }

  function applyInterim(text) {
    S.live = text;
    clearTimeout(S.matchTimer);
    let visible = text, held = false;
    if (S.fired) visible = afterPhrase(text, S.fired);
    else {
      const hit = Commands.match([text]);
      // Espera um instante: "abrir" pode ser o começo de "abrir o menu"
      if (hit) S.matchTimer = setTimeout(() => fireInterim(hit), 450);
      held = Commands.mayBecome(text);
    }
    S.shown = { text: visible, held };
    if (!S.frame) S.frame = requestAnimationFrame(drawInterim); // vários resultados no mesmo quadro viram um só
  }

  function drawInterim() {
    if (!S) return;
    S.frame = 0;
    const { text, held } = S.shown || {};
    S.shown = null;
    if (!text?.trim()) return hideBubble();
    // Começo de comando, faixa escolhida ou nenhum campo: aparece fora do documento
    if (held || !S.target || settings().interim === "bolha") {
      restoreSegment();
      return showBubble(text.trim());
    }
    hideBubble();
    const t = fit(text, false);
    if (!t) return;
    replaceSegment(t);
    S.hasInterim = true;
  }

  function fireInterim(hit) {
    if (!S) return;
    clearPending();
    hideBubble();
    restoreSegment();
    S.live = "";
    S.fired = hit.phrase;
    S.commandAt = Date.now();
    Commands.run(hit.command);
    if (S && S.mode === "frase") stop();
  }

  function clearPending() {
    if (S.frame) cancelAnimationFrame(S.frame);
    clearTimeout(S.matchTimer);
    S.frame = 0;
    S.shown = null;
  }

  // Fecha o que ainda era provisório. `typed`: foi interrompido por digitação ou clique; não vira comando nem ganha espaço no fim
  function settle(typed) {
    clearPending();
    const text = S.live;
    S.live = "";
    if (text && typed) put(S.fired ? afterPhrase(text, S.fired) : text, false);
    else if (text) applyFinal(text);
    hideBubble();
  }

  /* ==================== faixa do texto provisório ==================== */

  let bubble = null, bubbleTimer = 0;
  function showBubble(text) {
    clearTimeout(bubbleTimer);
    if (!bubble) {
      bubble = document.createElement("div");
      bubble.className = "pd-voice-bubble";
      bubble.setAttribute("aria-live", "polite");
      bubble.innerHTML = '<span class="pd-voice-dot"></span><span class="pd-voice-said"></span>';
      document.body.appendChild(bubble);
    }
    bubble.querySelector(".pd-voice-said").textContent = text;
    // Com o teclado do celular aberto, fica logo acima dele
    const view = window.visualViewport;
    bubble.style.setProperty("--pd-voice-lift", `${view ? Math.max(0, Math.round(innerHeight - view.height - view.offsetTop)) : 0}px`);
    bubble.classList.add("show");
  }
  function hideBubble() { bubble?.classList.remove("show"); }
  function flashBubble(text) {
    showBubble(text);
    bubbleTimer = setTimeout(hideBubble, 1400);
  }

  /* ==================== reconhecedor ==================== */

  const ERRORS = {
    "not-allowed": "Permita o microfone para ditar.",
    "audio-capture": "Nenhum microfone encontrado.",
    "language-not-supported": "Este navegador não reconhece o idioma escolhido. Troque nas Configurações.",
    "service-not-allowed": "O serviço de voz deste navegador não está disponível."
  };

  function spawn() {
    const cfg = settings(), session = S, rec = new Recognition();
    let done = 0; // quantos resultados deste reconhecedor já fecharam
    S.rec = rec;
    S.idle = false;
    rec.lang = cfg.idioma || navigator.language;
    rec.interimResults = cfg.interim !== "off";
    // No Android ligar isto não faz ouvir por mais tempo e pode repetir frases; quem continua é o reinício, em onend
    rec.continuous = S.mode !== "frase" && !ANDROID;
    rec.maxAlternatives = Commands.any() ? 3 : 1;
    const local = cfg.local && !S.localFailed;
    if (local) try { rec.processLocally = true; } catch (e) { /* segue pelo serviço */ }
    const mine = () => S === session && S.rec === rec;

    rec.onresult = (e) => {
      if (!mine()) return;
      S.restarts = 0;
      S.lastActivity = Date.now();
      if (S.target && !S.target.isConnected) lostTarget();
      if (!mine()) return;
      while (done < e.results.length && e.results[done].isFinal) {
        const options = Array.from(e.results[done++], (option) => option.transcript);
        applyFinal(options[0], options.slice(1));
        if (!mine()) return;
        if (S.mode === "frase") return stop();
      }
      let interim = "";
      for (let i = done; i < e.results.length; i++) interim += e.results[i][0].transcript;
      if (interim.trim()) applyInterim(interim);
    };

    rec.onerror = (e) => {
      if (!mine() || e.error === "aborted") return;
      if (e.error === "no-speech") {
        if (S.mode === "frase") S.want = false;
        return;
      }
      if (local && ["service-not-allowed", "language-not-supported"].includes(e.error)) {
        S.localFailed = true; // sem o pacote do idioma: onend recomeça pelo serviço
        toast("Reconhecimento no aparelho indisponível; usando o serviço do navegador.");
        return;
      }
      toast(e.error === "network"
        ? (navigator.onLine ? "O serviço de voz deste navegador não respondeu. Tente Chrome ou Edge." : "Sem internet: o ditado precisa de conexão neste navegador.")
        : ERRORS[e.error] || "O ditado parou por um erro do navegador.", "error");
      stop();
    };

    rec.onend = () => {
      if (!mine()) return;
      settle(); // o navegador pode parar sem fechar a última frase
      if (!mine()) return;
      S.fired = "";
      if (!S.want || S.mode === "frase" || (S.mode === "segurar" && !S.held)) return finish();
      S.idle = true;
      const wait = Math.min(200 * 2 ** S.restarts++, 2000);
      S.restartTimer = setTimeout(() => { if (S === session && S.want) spawn(); }, wait);
    };

    try { rec.start(); } catch (e) {
      toast("Não foi possível iniciar o microfone.", "error");
      finish();
    }
  }

  // Sempre dentro do gesto da pessoa: nada de await antes do rec.start()
  function start(target, mode, held = false) {
    if (!SUPPORTED) return sayLater(NO_SUPPORT, "error");
    if (!isEditable(target)) target = null;
    // Sem campo, só vale a pena ouvir se houver comando para disparar
    if (!target && !Commands.any()) return sayLater(NO_FIELD);
    if (S) {
      const old = S.rec;
      finish();
      try { old?.abort(); } catch (e) { /* já parou */ }
    }
    S = {
      target: null, mode: MODES[mode] ? mode : settings().modo, held, want: true, rec: null, idle: false, localFailed: false,
      anchored: false, segStart: 0, segLen: 0, segText: "", original: "", range: null, hasInterim: false,
      live: "", shown: null, fired: "", frame: 0, matchTimer: 0, commandAt: 0, restarts: 0, restartTimer: 0, lastActivity: Date.now(), detach: null
    };
    attach(target);
    if (target) anchor();
    S.watch = setInterval(watch, 400);
    spawn();
    syncButtons();
    return listening();
  }

  function watch() {
    if (!listening()) return;
    syncButtons(); // os editores redesenham a barra: o botão novo precisa nascer aceso
    if (S.target && !S.target.isConnected) lostTarget();
    else if (S.mode === "toque" && Date.now() - S.lastActivity > settings().silencio) stop();
  }

  // O campo saiu da tela. Se foi um comando que mudou de tela, continua ouvindo comandos; senão, encerra
  function lostTarget() {
    if (Commands.running() || Date.now() - S.commandAt < 3000) {
      clearPending();
      S.live = "";
      attach(null);
    } else interrupt();
  }

  // Para de ouvir; a última frase ainda pode chegar
  function stop() {
    if (!S) return;
    const session = S;
    S.want = false;
    clearTimeout(S.restartTimer);
    if (S.idle) return finish(); // entre um reinício e outro não há reconhecedor para avisar que parou
    try { S.rec?.stop(); } catch (e) { return finish(); }
    setTimeout(() => { if (S === session && !S.want) finish(); }, 1500); // se o navegador não avisar que parou
    syncButtons();
  }

  // Para na hora: nada mais entra no texto
  function interrupt() {
    if (!S) return;
    const { rec } = S;
    settle(true);
    finish();
    try { rec?.abort(); } catch (e) { /* já parou */ }
  }

  function finish() {
    if (!S) return;
    const session = S;
    S.want = false;
    settle();
    if (S !== session) return;
    if (S.target?.isConnected && S.hasInterim) commitSegment();
    clearTimeout(S.restartTimer);
    clearInterval(S.watch);
    S.detach?.();
    S = null;
    syncButtons();
  }

  function toggle(target) {
    if (listening()) return stop();
    start(target || resolveTarget());
  }

  /* ==================== botões ==================== */

  function syncButtons() {
    const on = listening(), busy = Commands.running();
    const label = !SUPPORTED ? "Ditado por voz indisponível neste navegador"
      : on ? "Parar ditado" : `Ditar por voz (${MODES[settings().modo].toLowerCase()})`;
    document.querySelectorAll(BTN).forEach((btn) => {
      btn.classList.toggle("is-listening", on);
      btn.classList.toggle("is-running", busy);
      btn.classList.toggle("is-unsupported", !SUPPORTED);
      if (btn.getAttribute("aria-pressed") !== String(on)) btn.setAttribute("aria-pressed", String(on));
      if (btn.getAttribute("aria-label") !== label) btn.setAttribute("aria-label", label);
      // Os do menu superior não usam o nome flutuante (js/componentes/header-help.js)
      if (!btn.dataset.headerActionId && btn.title !== label) btn.title = label;
    });
  }
  document.addEventListener("pointerover", (e) => { if (e.target.closest?.(BTN)) syncButtons(); });

  // O aviso do primeiro clique espera: num clique duplo, a janela de comandos abre sem ele
  let sayTimer = 0;
  function sayLater(msg, kind) {
    clearTimeout(sayTimer);
    sayTimer = setTimeout(() => toast(msg, kind), 380);
    return false;
  }

  let press = null, lastTap = 0;
  document.addEventListener("pointerdown", (e) => {
    const btn = e.target.closest?.(BTN);
    if (!btn || e.button !== 0) return;
    e.preventDefault(); // não tira o foco nem a seleção do campo
    closeModeMenu();
    const p = press = { btn, id: e.pointerId, x: e.clientX, y: e.clientY, at: Date.now(), target: resolveTarget(btn), moved: false, menu: false, touch: e.pointerType !== "mouse", hold: settings().modo === "segurar" };
    if (p.hold) {
      if (!listening()) start(p.target, "segurar", true);
    } else if (p.touch) {
      p.timer = setTimeout(() => {
        if (press !== p || p.moved) return;
        p.menu = true;
        openModeMenu(btn);
      }, 600);
    }
  });
  document.addEventListener("pointermove", (e) => {
    // Arrastando o botão pelo menu superior
    if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) >= 6) press.moved = true;
  });
  function release(e) {
    if (!press || e.pointerId !== press.id) return;
    const p = press;
    press = null;
    clearTimeout(p.timer);
    if (p.hold && S) {
      S.held = false;
      if (S.mode === "segurar") stop();
    }
    if (p.menu || p.moved || e.type === "pointercancel") return;
    const now = Date.now(), quick = now - p.at < 250, double = quick && now - lastTap < 400;
    lastTap = quick && !double ? now : 0;
    if (double && p.btn.dataset.headerActionId) {
      clearTimeout(sayTimer);
      if (listening()) stop();
      return Win.open(p.btn);
    }
    if (p.hold) return;
    if (listening()) stop();
    else start(p.target);
  }
  document.addEventListener("pointerup", release);
  document.addEventListener("pointercancel", release);

  document.addEventListener("click", (e) => { // Enter ou Espaço no botão
    const btn = e.target.closest?.(BTN);
    if (btn && e.detail === 0) toggle(resolveTarget(btn));
  });

  document.addEventListener("contextmenu", (e) => {
    const btn = e.target.closest?.(BTN);
    if (!btn) return;
    e.preventDefault();
    if (press?.touch) { // o toque longo do Android chega aqui: no modo segurar, ele é falar
      if (press.hold || press.menu) return;
      press.menu = true;
    }
    openModeMenu(btn);
  });

  function openModeMenu(btn) {
    closeModeMenu();
    const menu = document.createElement("div"), current = settings().modo, key = btn.dataset.headerActionId;
    menu.className = "pd-voice-menu";
    menu.setAttribute("role", "menu");
    menu.innerHTML = Object.entries(MODES).map(([value, label]) =>
      `<button type="button" role="menuitemradio" aria-checked="${value === current}" data-voice-mode="${value}">${label}</button>`).join("") +
      `<hr><button type="button" role="menuitem" data-voice-do="comandos">Comandos de voz</button>` +
      (key && window.HeaderHelp?.enabled() ? '<button type="button" role="menuitem" data-voice-do="ajuda">Como usar</button>' : "");
    document.body.appendChild(menu);
    const r = btn.getBoundingClientRect(), below = r.bottom + 6;
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, below + menu.offsetHeight > innerHeight - 8 ? r.top - menu.offsetHeight - 6 : below)}px`;
    menu.addEventListener("pointerdown", (e) => e.preventDefault()); // o campo continua em foco
    menu.addEventListener("click", (e) => {
      const item = e.target.closest("button");
      if (!item) return;
      closeModeMenu();
      if (item.dataset.voiceMode) {
        setSetting("modo", item.dataset.voiceMode);
        toast(`Modo de ditado: ${MODES[item.dataset.voiceMode].toLowerCase()}.`);
      } else if (item.dataset.voiceDo === "ajuda") window.HeaderHelp.open(key, r.left, r.bottom);
      else Win.open(btn);
    });
  }
  const closeModeMenu = () => document.querySelector(".pd-voice-menu")?.remove();
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest?.(".pd-voice-menu")) closeModeMenu(); }, true);

  document.addEventListener("visibilitychange", () => { if (document.hidden && listening()) stop(); });

  /* ==================== teclado ==================== */

  let assigning = false, keyHeld = false;
  const swallow = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  // Na window e na captura: chega antes dos módulos e das outras janelas
  window.addEventListener("keydown", (e) => {
    if (assigning && !shown(settingsBox())) assigning = false; // fecharam as Configurações no meio
    if (assigning) {
      swallow(e);
      return assignKey(e);
    }
    // Depois de gravar: Ctrl+Enter ou Shift+Enter salva. O Enter sozinho começa outra frase
    if (e.key === "Enter" && (e.ctrlKey || e.shiftKey || e.metaKey) && !e.altKey && Win.editing()) {
      swallow(e);
      if (!e.repeat) Win.save();
      return;
    }
    if (e.key === "Escape") {
      if (Win.editing() && document.querySelector("#pd-select-popover:not(.hidden)")) return; // a lista de IDs aberta: o Esc fecha só ela
      // Uma coisa por vez, da mais urgente para a menos
      const step = [
        [Commands.running(), Commands.cancel],
        [Win.recording(), Win.cancelRecording],
        [document.querySelector(".pd-voice-menu"), closeModeMenu],
        [listening(), stop],
        [Win.editing(), () => { if (!e.repeat) Win.discard(); }], // segurar o Esc que cancelou a gravação não descarta também o comando
        [Win.focused(), Win.close]
      ].find(([when]) => when);
      if (!step) return;
      swallow(e);
      return step[1]();
    }
    const cfg = settings();
    if (!cfg.teclaAtiva || !cfg.tecla || e.code !== cfg.tecla) return;
    if ((e.ctrlKey && !/^Control/.test(e.code)) || (e.altKey && !/^Alt/.test(e.code)) || (e.metaKey && !/^Meta/.test(e.code))) return;
    swallow(e); // a tecla de falar não digita
    if (e.repeat || keyHeld || listening()) return;
    keyHeld = true;
    start(resolveTarget(), "segurar", true);
  }, true);

  function releaseKey() {
    if (!keyHeld) return;
    keyHeld = false;
    if (!S || S.mode !== "segurar") return;
    S.held = false;
    stop();
  }
  window.addEventListener("keyup", (e) => {
    if (!keyHeld || e.code !== settings().tecla) return;
    swallow(e);
    releaseKey();
  }, true);
  window.addEventListener("blur", releaseKey);

  function assignKey(e) {
    if (e.repeat) return;
    if (e.key === "Escape") assigning = false;
    else if (!e.code) return;
    else if (/^(Enter|NumpadEnter|Tab|Space|Backspace|Delete)$/.test(e.code)) return toast("Essa tecla faz falta para escrever. Escolha outra, como F9.", "warning");
    else {
      assigning = false;
      store.set("tecla", e.code);
      store.set("tecla-nome", e.key.length === 1 ? e.key.toUpperCase() : e.key === "Dead" ? e.code : e.code.replace(/^(Control|Shift|Alt|Meta)(Left|Right)$/, (_, key, side) => `${key === "Control" ? "Ctrl" : key} ${side === "Left" ? "esquerdo" : "direito"}`));
      store.set("tecla-ativa", "1");
    }
    redrawSettings();
  }

  /* ==================== comandos ==================== */

  const COMMANDS_KEY = "comandos";
  const MAX_STEPS = 40;
  const STEP_GAP = 300;     // entre um passo e outro, para a tela acompanhar
  const STEP_PATIENCE = 2000; // quanto esperar pelo item do passo seguinte (um módulo pode estar abrindo)

  // Só letras e números, sem acento nem maiúscula: é assim que as frases são comparadas
  const plain = (text) => String(text ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

  // O que foi dito depois da frase do comando ("" se o texto não começa por ela)
  function afterPhrase(text, phrase) {
    const words = text.trim().split(/\s+/);
    for (let n = 1; n <= words.length; n++) if (plain(words.slice(0, n).join(" ")) === phrase) return words.slice(n).join(" ").replace(/^[.,;:!?…\s]+/, "");
    return "";
  }

  // Os IDs que os passos criam ou usam
  const namesIn = (steps) => steps.flatMap((s) => [...(Array.isArray(s.cria) ? s.cria : []).map((c) => c?.nome), s.elemento, s.fim?.elemento])
    .filter((n) => typeof n === "string" && n && !n.startsWith("@"));

  /* ---------- IDs dos elementos ----------
     E1, E2…: quem cria um elemento registra o ID, e os outros comandos o acham por ele. Guarda o código de quem tem cada ID agora.
     O ID vale para todos os comandos; rodar de novo o que cria E1 faz de E1 o elemento novo */
  const Names = (() => {
    const read = () => { try { return JSON.parse(store.get("elementos") || "{}") || {}; } catch (e) { return {}; } };
    const write = (map) => store.set("elementos", JSON.stringify(map));
    const used = () => new Set([...Commands.read().flatMap((c) => namesIn(c.acoes)), ...namesIn(Win.draftSteps())]);
    return {
      list() { // [{ nome, rotulo }], na ordem dos números
        const map = read();
        return [...new Set([...Object.keys(map), ...used()])].filter((n) => !n.startsWith("@")).sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true })).map((nome) => ({ nome, rotulo: map[nome]?.rotulo || "" }));
      },
      nameOf(id, label = "") {
        const map = read(), had = Object.keys(map).find((n) => !n.startsWith("@") && map[n].id === id);
        if (had) return had;
        const taken = new Set([...Object.keys(map), ...used()]);
        let n = 1;
        while (taken.has(`E${n}`)) n++;
        write({ ...map, [`E${n}`]: { id, rotulo: label } });
        return `E${n}`;
      },
      idOf(name) {
        if (name === "@selecionado") return Gestures.selectedNow();
        return read()[name]?.id || null;
      },
      set(name, id) {
        const map = read();
        write({ ...map, [name]: { ...map[name], id }, "@ultimo": { id } });
      },
      rename(from, to) {
        const map = read(), change = (steps) => {
          for (const s of steps) {
            for (const c of s.cria || []) if (c.nome === from) c.nome = to;
            for (const at of [s, s.fim]) if (at?.elemento === from) at.elemento = to;
          }
        };
        const commands = Commands.read();
        for (const c of commands) change(c.acoes);
        change(Win.draftSteps());
        if (map[from]) { map[to] = map[from]; delete map[from]; }
        write(map);
        Commands.write(commands);
      },
      // IDs que nenhum comando usa mais
      clean() {
        const map = read(), keep = used();
        write(Object.fromEntries(Object.entries(map).filter(([n]) => n.startsWith("@") || keep.has(n))));
      }
    };
  })();
  Gestures.useNames(Names);

  const Commands = (() => {
    let run = null; // execução em andamento: { command, step, done, cancelled, wake }

    function read() {
      let list = [];
      try { list = JSON.parse(store.get(COMMANDS_KEY) || "[]"); } catch (e) { /* ilegível: começa vazio */ }
      return clean(list);
    }
    // A lista guardada (ou a de um backup) no formato de agora
    function clean(list) {
      return (Array.isArray(list) ? list : []).filter((c) => c && typeof c === "object").map((c, i) => {
        // Antes das sequências, o comando guardava uma ação só, em `acao`
        const { acao, ...rest } = c;
        const steps = Array.isArray(c.acoes) ? c.acoes : acao ? [acao] : [];
        return {
          ...rest,
          id: String(c.id ?? `c${i}`),
          frases: (Array.isArray(c.frases) ? c.frases : [c.frases]).filter((f) => typeof f === "string" && f.trim()),
          acoes: steps.filter((s) => s && (typeof s.seletor === "string" || s.tipo === "tecla")),
          ligado: c.ligado !== false
        };
      }).filter((c) => c.acoes.length);
    }
    const write = (list) => store.set(COMMANDS_KEY, JSON.stringify(list));
    const enabled = () => read().filter((c) => c.ligado);

    // A fala inteira precisa ser a frase: "abrir o menu" no meio de um texto não dispara nada
    function match(texts) {
      const said = texts.map(plain).filter(Boolean), commands = enabled();
      for (const text of said) for (const command of commands) if (command.frases.some((f) => plain(f) === text)) return { command, phrase: text };
      return null;
    }
    function mayBecome(text) {
      const said = plain(text);
      return !!said && enabled().some((c) => c.frases.some((f) => plain(f).startsWith(said)));
    }

    const pause = (ms) => new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      run.wake = () => { clearTimeout(timer); resolve(); };
    });

    // Espera uma pergunta aberta na tela ser respondida e, depois do primeiro passo, o item aparecer. Devolve { el, p } ou null
    async function locate(step, patience) {
      let until = Date.now() + patience;
      while (!run.cancelled) {
        const found = seek(step), ask = document.getElementById("confirm-modal");
        const asking = shown(ask) && !ask.contains(found?.el);
        Gestures.setBlocked(!asking); // para a pessoa poder responder
        if (found && !asking) return found;
        if (asking) until = Date.now() + Math.max(patience, STEP_GAP);
        else if (Date.now() >= until) return lastResort(step);
        await pause(80);
      }
      return null;
    }

    function seek(step) {
      if (step.elemento && step.em !== "tecla") {
        if (step.elemento === "@ponto") return Gestures.reserveOf(step, OWN);
        const id = Names.idOf(step.elemento);
        return id ? Gestures.placeOf(step, id, OWN) : null;
      }
      const el = step.seletor ? Gestures.find(step, OWN) : null;
      return el && { el };
    }
    // O elemento do ID foi apagado, ou ainda não foi criado
    function lastResort(step) {
      if (!step.elemento || step.em === "tecla" || step.elemento === "@ponto" || Gestures.everything().has(Names.idOf(step.elemento))) return null;
      if (step.em === "selecao") { // uma cor, por exemplo: vale para o que estiver selecionado
        const el = Gestures.selectedNow() && Gestures.find(step, OWN);
        return el ? { el } : null;
      }
      const near = step.em === "dom" || step.em === "desenho" ? Gestures.reserveOf(step, OWN) : null;
      if (near && !step.elemento.startsWith("@")) Names.set(step.elemento, near.id); // daqui em diante, é ele
      return near;
    }

    // Liga os IDs de um passo ao que ele acabou de criar
    async function bindBorn(step, before, since) {
      if (!step.cria?.length) return;
      const until = Date.now() + 1500;
      let born = [];
      while (!run.cancelled) {
        born = Gestures.bornSince(before, since);
        if (born.length >= step.cria.length || Date.now() >= until) break;
        await pause(60);
      }
      for (const made of step.cria) {
        const at = born.findIndex((x) => (x.attr || "") === (made.attr || ""));
        if (at >= 0) Names.set(made.nome, born.splice(at, 1)[0].id);
      }
    }
    // Comando gravado antes dos IDs: aprende ao rodar o que cada passo cria
    function learn(step, before, since) {
      const born = step.cria ? [] : Gestures.bornSince(before, since);
      if (!born.length || born.length > 8) return false;
      step.cria = born.map((x) => ({ nome: Names.nameOf(x.id, x.label), rotulo: x.label, ...(x.attr && { attr: x.attr }) }));
      return true;
    }

    function keepLearned(command) {
      const list = read(), at = list.findIndex((c) => c.id === command.id);
      if (at >= 0) {
        list[at].acoes = command.acoes;
        write(list);
      }
      Win.refresh();
    }

    async function execute(command) {
      if (run) return false; // o mesmo comando de novo não empilha outra execução
      const steps = command.acoes, many = steps.length > 1;
      const mine = run = { command, step: 0, done: 0, cancelled: false, wake: null };
      const say = () => { syncButtons(); Win.paintRun(); };
      say();
      let failed = "", learned = false, before = null, since = 0;
      Gestures.begin(OWN);
      try {
        for (let i = 0; i < steps.length; i++) {
          mine.step = i;
          say();
          if (i) await pause(Math.max(STEP_GAP, steps[i].pausa || 0));
          const step = steps[i], loose = step.tipo === "tecla" || step.tipo === "texto"; // valem mesmo sem o item embaixo
          if (i) learned = learn(steps[i - 1], before, since) || learned;
          const { el = null, p = null } = await locate(step, (!step.seletor && !step.elemento) || !i ? 0 : loose ? 600 : Math.max(STEP_PATIENCE, (step.espera || 0) * 1.5)) || {};
          if (mine.cancelled) {
            failed = many ? `Sequência parada no passo ${i + 1}. O que já foi feito não é desfeito.` : "Comando cancelado.";
            break;
          }
          if (step.em === "tecla" && !Gestures.selectElement(Names.idOf(step.elemento))) {
            failed = `O elemento ${Gestures.ID_NAMES[step.elemento] || step.elemento} não existe agora.`;
            break;
          }
          before = Gestures.everything();
          since = Date.now();
          const name = step.elemento && step.em !== "selecao" ? Gestures.ID_NAMES[step.elemento] || `${step.elemento}${step.rotulo ? ` (${step.rotulo})` : ""}` : step.rotulo || (step.area ? "a área do passo" : "o item"), off = el && !step.area && Gestures.isOff(el);
          if ((!el && !loose) || off || await Gestures.perform(step, el, p)) {
            const why = off ? "está desativado" : "não está na tela";
            failed = many ? `Sequência parada no passo ${i + 1}: “${name}” ${why}.` : `“${name}” ${why} agora. Nada foi feito.`;
            break;
          }
          mine.done = i + 1;
          await bindBorn(step, before, since);
        }
      } catch (e) {
        console.error("Comando de voz:", e);
        failed = `O comando parou no passo ${mine.step + 1} por um erro.`;
      }
      Gestures.end(failed ? null : steps.at(-1));
      run = null;
      say();
      const done = steps[mine.done - 1];
      setTimeout(() => {
        if (done) learned = learn(done, before, since) || learned;
        if (learned) keepLearned(command);
      }, 450);
      if (failed) toast(failed, mine.cancelled ? "info" : "error");
      else flashBubble(`Comando: ${command.frases[0] || "teste"}`); // na faixa: um aviso apagaria o que a ação mostrou
      return !failed;
    }

    return {
      read, clean, write, match, mayBecome, run: execute,
      any: () => enabled().length > 0,
      running: () => !!run,
      state: () => run,
      cancel() {
        if (!run) return;
        run.cancelled = true;
        run.wake?.();
      }
    };
  })();

  /* ==================== janela de comandos ==================== */

  const Win = (() => {
    const esc = (text) => escapeHtml(String(text ?? ""));
    const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const ICONS = {
      gear: icon('<path d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><circle cx="12" cy="12" r="3"/>'),
      record: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.500" fill="none" stroke="currentColor" stroke-width="1.800"/><circle cx="12" cy="12" r="6" fill="currentColor"/></svg>',
      // O sinal de gravar com um mais recortado dentro
      more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.700"/><path fill="currentColor" fill-rule="evenodd" d="M12 4.800a7.200 7.200 0 1 0 0 14.400 7.200 7.200 0 1 0 0-14.400zM11 8.200h2V11h2.800v2H13v2.800h-2V13H8.200v-2H11z"/></svg>',
      save: icon('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>'),
      stop: icon('<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>'), cancel: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
      mic: icon('<path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M8.500 21h7"/>'), up: icon('<path d="M6 14l6-6 6 6"/>'), down: icon('<path d="M6 10l6 6 6-6"/>'),
      again: icon('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor"/>'),
      play: icon('<path d="M8 5l11 7-11 7z" fill="currentColor"/>'), edit: icon('<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>'),
      trash: icon('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')
    };
    let win = null, body = null, bar = null;
    let draft = null;  // comando em edição: { id, frases (texto, uma por linha), acoes, ligado }
    let rec = null;    // gravação: { kind: "one" | "seq", index (passo regravado), backup (passos antes), from }

    /* ---------- lugar e tamanho ---------- */
    // Sem mexer nas quinas, a janela tem só o tamanho do que mostra: cresce com a lista até MAX_H e daí em diante rola.
    // Redimensionada pela pessoa (`fixo`), fica como ela deixou. Clique duplo numa quina volta ao automático
    const MIN_W = 292, MIN_H = 90, MAX_H = 460;
    const between = (value, min, max) => Math.max(min, Math.min(max, value));
    function saved() {
      try { return JSON.parse(store.get("janela") || "null") || {}; } catch (e) { return {}; }
    }
    const autoWidth = () => (draft ? 340 : Commands.read().length ? 300 : MIN_W);

    function place() {
      if (!win || win.hidden) return;
      const at = saved(), num = (value, or) => (Number.isFinite(value) ? value : or), fixed = !!at.fixo;
      const w = between(fixed ? num(at.w, 300) : autoWidth(), MIN_W, innerWidth - 16);
      const btn = document.getElementById("header-voice-btn"), r = shown(btn) ? btn.getBoundingClientRect() : { left: innerWidth - w - 16, bottom: 64 };
      // Do lado direito da tela, é a borda direita que fica parada quando a largura muda
      const wide = num(at.w, w), left = num(at.x, r.left), x = left + wide / 2 > innerWidth / 2 && Number.isFinite(at.x) ? left + wide - w : left;
      win.style.width = rec ? "" : `${Math.round(w)}px`;
      win.style.height = fixed && !rec ? `${Math.round(between(num(at.h, 300), MIN_H, innerHeight - 16))}px` : "";
      win.style.maxHeight = `${Math.round(fixed ? innerHeight - 16 : Math.min(MAX_H, innerHeight - 16))}px`;
      fitPhrases();
      const width = win.offsetWidth || w, height = win.offsetHeight || MIN_H;
      // Gravando, sobra só o cantinho da direita, no lugar em que a janela estava
      win.style.left = `${Math.round(between(rec ? x + w - width : x, 8, Math.max(8, innerWidth - width - 8)))}px`;
      win.style.top = `${Math.round(between(num(at.y, r.bottom + 10), 8, Math.max(8, innerHeight - height - 8)))}px`;
    }

    // O campo das frases tem a altura do texto: uma linha no começo, e mais uma a cada linha que ele ocupa
    function fitPhrases() {
      const field = body?.querySelector("[data-frases]");
      if (!field) return;
      field.style.height = "auto";
      const edges = field.offsetHeight - field.clientHeight;
      field.style.height = `${field.scrollHeight + edges}px`;
    }

    // move(retângulo do começo, dx, dy) devolve o novo. size: muda o tamanho, e não só o lugar
    function dragFrom(handle, move, size = false) {
      handle.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || e.target.closest("button")) return;
        e.preventDefault();
        const r = win.getBoundingClientRect(), first = { x: r.left, y: r.top, w: r.width, h: r.height }, small = !!rec;
        let now = first;
        const px = (value) => `${Math.round(value)}px`;
        const onMove = (ev) => {
          if (ev.pointerId !== e.pointerId) return;
          now = move(first, ev.clientX - e.clientX, ev.clientY - e.clientY);
          Object.assign(win.style, { left: px(now.x), top: px(now.y), ...(size && { width: px(now.w), height: px(now.h), maxHeight: px(innerHeight - 16) }) });
          if (size) fitPhrases();
        };
        const onEnd = (ev) => {
          if (ev.pointerId !== e.pointerId) return;
          window.removeEventListener("pointermove", onMove, true);
          window.removeEventListener("pointerup", onEnd, true);
          window.removeEventListener("pointercancel", onEnd, true);
          if (now === first || small) return; // gravando, o lugar da janela não muda
          store.set("janela", JSON.stringify({ x: Math.round(now.x), y: Math.round(now.y), w: Math.round(now.w), h: Math.round(now.h), ...((size || saved().fixo) && { fixo: true }) }));
        };
        window.addEventListener("pointermove", onMove, true);
        window.addEventListener("pointerup", onEnd, true);
        window.addEventListener("pointercancel", onEnd, true);
      });
    }
    function autoSize() {
      const { fixo, ...at } = saved();
      store.set("janela", JSON.stringify(at));
      place();
    }

    let anchorBtn = null;
    function originRect() {
      const el = shown(anchorBtn) ? anchorBtn : document.getElementById("header-voice-btn");
      if (!shown(el)) return null;
      const r = el.getBoundingClientRect();
      return r.width && r.height ? r : null;
    }

    let activeAnim = null;

    // A janela cresce a partir do botão de voz e volta para ele ao fechar (como nas Configurações)
    function animateWin(closing) {
      if (!win || !win.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return null;
      win.getAnimations?.().forEach((a) => a.cancel());
      const box = win.getBoundingClientRect();
      const r = originRect();
      const small = (r && box.width && box.height)
        ? {
            transform: `translate(${r.left + r.width / 2 - (box.left + box.width / 2)}px, ${r.top + r.height / 2 - (box.top + box.height / 2)}px) scale(${r.width / box.width}, ${r.height / box.height})`,
            opacity: 0
          }
        : { transform: "scale(0.94) translateY(-8px)", opacity: 0 };
      const full = { transform: "none", opacity: 1 };
      const timing = {
        duration: closing ? 260 : 340,
        easing: closing ? "cubic-bezier(0.5, 0, 0.75, 0)" : "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: closing ? "forwards" : "none"
      };
      win.classList.add("is-animating");
      const anim = win.animate(closing ? [full, small] : [small, full], timing);
      activeAnim = anim;
      const cleanup = () => {
        if (activeAnim === anim) {
          activeAnim = null;
          win?.classList.remove("is-animating");
        }
      };
      anim.finished.then(cleanup, cleanup);
      return anim;
    }

    function open(anchor = null) {
      const wasOpen = !!win && !win.hidden && win.dataset.closing !== "1";
      if (!win) {
        win = document.createElement("section");
        win.className = "pd-voice-win";
        win.setAttribute("role", "dialog");
        win.setAttribute("aria-label", "Comandos de voz");
        win.innerHTML = `<header class="pd-voice-head">${ICONS.mic}<b>Comandos de voz</b>
            <button type="button" class="pd-voice-icon is-record" data-do="gravar" title="Gravar uma sequência de ações" aria-label="Gravar uma sequência de ações">${ICONS.record}</button>
            <button type="button" class="pd-voice-icon" data-do="config" title="Configurações do ditado" aria-label="Configurações do ditado">${ICONS.gear}</button>
            <button type="button" class="files-win-close" data-do="fechar" title="Fechar" aria-label="Fechar"></button></header>
          <div class="pd-voice-runbar" hidden><span></span><button type="button" class="pd-voice-act is-stop" data-do="parar-execucao">Parar</button></div>
          <div class="pd-voice-body"></div>
          <footer class="pd-voice-foot"></footer>
          <div class="pd-voice-mini" role="status" aria-label="Gravando. Esc cancela"><span class="pd-voice-live">${ICONS.record}</span>${small("parar", "Parar de gravar", ICONS.stop)}${small("cancelar-gravacao", "Cancelar a gravação (Esc)", ICONS.cancel)}</div>
          <div class="pd-voice-grip is-left" aria-hidden="true"></div><div class="pd-voice-grip" aria-hidden="true"></div>`;
        body = win.querySelector(".pd-voice-body");
        bar = win.querySelector(".pd-voice-runbar");
        document.body.appendChild(win);
        win.addEventListener("click", onClick);
        win.addEventListener("change", onChange);
        win.addEventListener("input", (e) => {
          if (!draft || !e.target.matches("[data-frases]")) return;
          draft.frases = e.target.value;
          place(); // o campo cresce com o texto, e a janela com ele
        });
        const carry = (r, dx, dy) => ({ ...r, x: between(r.x + dx, 8, innerWidth - r.w - 8), y: between(r.y + dy, 8, innerHeight - r.h - 8) });
        dragFrom(win.querySelector(".pd-voice-head"), carry);
        dragFrom(win.querySelector(".pd-voice-mini"), carry);
        const [left, right] = win.querySelectorAll(".pd-voice-grip"), tall = (r, dy) => between(r.h + dy, MIN_H, innerHeight - r.y - 8);
        dragFrom(right, (r, dx, dy) => ({ ...r, w: between(r.w + dx, MIN_W, innerWidth - r.x - 8), h: tall(r, dy) }), true);
        dragFrom(left, (r, dx, dy) => { const w = between(r.w - dx, MIN_W, r.x + r.w - 8); return { ...r, x: r.x + r.w - w, w, h: tall(r, dy) }; }, true);
        for (const grip of [left, right]) grip.addEventListener("dblclick", autoSize);
        window.addEventListener("resize", place);
      }
      anchorBtn = anchor || document.getElementById("header-voice-btn");
      delete win.dataset.closing;
      win.style.pointerEvents = "";
      win.hidden = false;
      draw();
      if (!wasOpen) animateWin(false);
    }
    function close() {
      if (!win || win.hidden || win.dataset.closing === "1") return;
      if (rec) stopRecorder();
      rec = draft = null;
      const anim = animateWin(true);
      if (!anim) {
        win.hidden = true;
        return;
      }
      win.dataset.closing = "1";
      win.style.pointerEvents = "none";
      const done = () => {
        if (win.dataset.closing !== "1") return;
        delete win.dataset.closing;
        win.style.pointerEvents = "";
        win.getAnimations?.().forEach((a) => a.cancel());
        win.hidden = true;
      };
      anim.finished.then(done, done);
    }

    /* ---------- desenho ---------- */
    const button = (what, label, extra = "", kind = "") => `<button type="button" class="pd-voice-act ${kind}" data-do="${what}" ${extra}>${label}</button>`;
    const small = (what, label, svg, extra = "") => `<button type="button" class="pd-voice-icon" data-do="${what}" title="${label}" aria-label="${label}" ${extra}>${svg}</button>`;
    const said = (step) => {
      const { verb, name } = Gestures.describe(step);
      return `${esc(verb)} ${name ? `“${esc(name)}”` : "um ponto da tela"}${step.contexto ? ` <small>${esc(step.contexto)}</small>` : ""}`;
    };
    const brief = (step) => {
      const { verb, name } = Gestures.describe(step), makes = (step.cria || []).map((c) => c.nome).join(", ");
      return esc(`${verb === "Clique em" && name ? name : `${verb} ${name || "um ponto"}`}${step.em === "selecao" ? ` em ${Gestures.ID_NAMES[step.elemento] || step.elemento}` : ""}${makes ? ` → ${makes}` : ""}`);
    };
    // O que o passo cria, com o ID que se pode trocar, e o elemento sobre o qual ele age, que se escolhe na lista
    const usesElement = (step) => !!step.elemento || !!step.conteudo || (!!step.parte && !step.elemento);
    function idsOf(step, i, editable) {
      const made = (step.cria || []).map((c) => (editable
        ? `<label class="pd-voice-id is-new" title="ID do elemento que este passo cria. Use-o em outros comandos">Cria <input data-nome="${esc(c.nome)}" value="${esc(c.nome)}" maxlength="24" size="${Math.max(3, c.nome.length)}" aria-label="ID do elemento criado"></label>`
        : `<span class="pd-voice-id is-new">Cria <b>${esc(c.nome)}</b></span>`));
      if (!usesElement(step)) return made.join("");
      const now = step.elemento || "";
      if (!editable) return made.join("") + (now ? `<span class="pd-voice-id">Em <b>${esc(Gestures.ID_NAMES[now] || now)}</b></span>` : "");
      const special = Object.entries(Gestures.ID_NAMES).filter(([key]) => key !== "@ponto" || step.reserva);
      const options = [...(now ? [] : [["", "o mesmo de quando gravei"]]), ...Names.list().map(({ nome, rotulo }) => [nome, rotulo ? `${nome} · ${rotulo}` : nome]), ...special];
      return `${made.join("")}<label class="pd-voice-id">Em <select data-elemento="${i}" data-menu-min="150" aria-label="Elemento em que este passo age">${options.map(([value, name]) => `<option value="${esc(value)}"${value === now ? " selected" : ""}>${esc(name)}</option>`).join("")}</select></label>`;
    }

    function draw() {
      if (!win || win.hidden) return;
      win.classList.toggle("is-recording", !!rec);
      win.classList.toggle("is-editing", !!draft && !rec);
      win.querySelector(".pd-voice-foot").innerHTML = draft && !rec ? editButtons() : "";
      body.innerHTML = rec ? "" : draft ? editView() : listView();
      if (draft && !rec && typeof initCustomSelects === "function") initCustomSelects(body);
      paintRun();
      place();
    }

    function listView() {
      const list = Commands.read();
      return `${list.length ? `<ul class="pd-voice-list">${list.map((c) => `<li class="pd-voice-cmd${c.ligado ? "" : " is-off"}" data-id="${esc(c.id)}">
          <div class="pd-voice-cmd-top">
            <button type="button" role="switch" class="pd-voice-switch" data-do="ligar" aria-checked="${c.ligado}" aria-label="${c.ligado ? "Desligar" : "Ligar"} o comando" title="${c.ligado ? "Desligar" : "Ligar"}"></button>
            <b>${c.frases.map((f) => `“${esc(f)}”`).join(", ") || "sem frase"}</b>
            ${small("testar", "Testar agora", ICONS.play)}${small("editar", "Editar", ICONS.edit)}${small("excluir", "Excluir", ICONS.trash)}
          </div>
          <ol class="pd-voice-steps is-inline">${c.acoes.map((s, i) => `<li data-step="${i}" title="${esc(s.contexto)}">${brief(s)}</li>`).join("")}</ol></li>`).join("")}</ul>` : '<p class="pd-voice-empty">Nenhum comando ainda</p>'}`;
    }

    function stepsList(steps, editable) {
      const last = steps.length - 1;
      return `<ol class="pd-voice-steps">${steps.map((s, i) => `<li data-step="${i}"><span>${said(s)}<span class="pd-voice-ids">${idsOf(s, i, editable)}</span></span>${editable ? `<div>
          ${last ? small("subir", "Subir", ICONS.up, i ? "" : "disabled") + small("descer", "Descer", ICONS.down, i < last ? "" : "disabled") : ""}
          ${small("regravar", "Gravar de novo este passo", ICONS.again)}${last ? small("tirar", "Excluir este passo", ICONS.trash) : ""}</div>` : ""}</li>`).join("")}</ol>`;
    }

    function editView() {
      return `${draft.acoes.length ? stepsList(draft.acoes, true) : '<p class="pd-voice-empty">Nenhum passo</p>'}
        ${draft.acoes.some((s) => s.confirma) ? '<p class="pd-voice-note">Um dos passos responde a uma pergunta de confirmação. O comando vai responder sozinho, sem você ver a pergunta antes.</p>' : ""}
        <label class="pd-voice-label">Frases do comando, uma por linha
          <textarea data-frases rows="1" placeholder="abrir o menu">${esc(draft.frases)}</textarea></label>`;
    }
    // Presos à borda de baixo. O Salvar é o mesmo do editor do menu circular (.radial-ed-save-btn, em menu-circular.css)
    function editButtons() {
      const none = !draft.acoes.length;
      const edge = (what, label, svg, kind, off = false) => `<button type="button" class="${kind}" data-do="${what}" title="${label}" aria-label="${label}"${off ? " disabled" : ""}>${svg}</button>`;
      return edge("descartar", "Cancelar (Esc)", ICONS.cancel, "pd-voice-edge is-cancel") + edge("limpar", "Excluir todos os passos", ICONS.trash, "pd-voice-edge is-clear", none) + (draft.acoes.length < MAX_STEPS ? edge("mais", "Gravar mais passos", ICONS.more, "pd-voice-edge is-more") : "")
        + edge("testar-rascunho", "Testar agora", ICONS.play, "pd-voice-edge is-test", none) + edge("salvar", "Salvar (Ctrl+Enter)", ICONS.save, "radial-ed-save-btn");
    }

    // Só acende os passos: redesenhar tudo tiraria o cursor do campo das frases
    function paintRun() {
      if (!win || win.hidden) return;
      const run = Commands.state();
      if (bar.hidden !== !run) {
        bar.hidden = !run;
        place();
      }
      if (run) bar.firstElementChild.textContent = run.command.acoes.length > 1 ? `Executando o passo ${run.step + 1} de ${run.command.acoes.length}…` : "Executando…";
      win.querySelectorAll("[data-step]").forEach((li) => {
        const owner = li.closest("[data-id]")?.dataset.id ?? "rascunho", mine = run && run.command.id === owner, i = Number(li.dataset.step);
        li.classList.toggle("is-done", !!mine && i < run.done);
        const now = !!mine && i === run.step && i >= run.done;
        if (now && !li.classList.contains("is-now")) li.scrollIntoView({ block: "nearest" });
        li.classList.toggle("is-now", now);
      });
    }

    /* ---------- gravação ---------- */
    let stopGestures = null, oneTimer = 0;
    function onStep(step, again) {
      if (!rec) return;
      const steps = draft.acoes, one = rec.kind === "one";
      if (one) {
        if (rec.got && !again) return; // só a primeira ação
        steps[rec.index ?? 0] = step;
        rec.got = true;
        // Espera um instante: pode ser o primeiro clique de um clique duplo
        clearTimeout(oneTimer);
        oneTimer = setTimeout(endRecording, 550);
        return;
      }
      if (again && steps.length > rec.backup.length) steps[steps.length - 1] = step;
      else steps.push(step);
      if (steps.length >= MAX_STEPS) {
        toast(`A sequência chegou ao limite de ${MAX_STEPS} passos.`);
        return endRecording();
      }
      draw();
    }
    function startRecording(kind, index = null) {
      if (listening()) interrupt();
      if (!draft) draft = { id: `c${Date.now().toString(36)}`, frases: "", acoes: [], ligado: true, fresh: true };
      rec = { kind, index, backup: draft.acoes.slice() };
      stopGestures = Gestures.record({ own: OWN, onStep, wheel: kind === "seq", skipKey: (e) => e.key === "Escape" || (settings().teclaAtiva && e.code === settings().tecla) });
      draw();
    }
    function stopRecorder() {
      clearTimeout(oneTimer);
      const stop = stopGestures;
      stopGestures = null;
      stop?.(); // pode entregar um último passo: o texto que ainda era digitado
    }
    function endRecording() {
      if (!rec) return;
      stopRecorder();
      if (!rec) return; // o último passo já encerrou
      rec = null;
      if (!draft.acoes.length && !draft.cleared) draft = null; // tirou todos os passos e desistiu de gravar outros: as frases continuam
      Names.clean(); // os IDs de uma gravação cancelada voltam a ficar livres
      draw();
      // O próximo passo é dizer a frase. No toque, o teclado subiria sozinho e taparia a janela
      if (draft && !window.matchMedia?.("(pointer: coarse)").matches) body.querySelector("[data-frases]")?.focus({ preventScroll: true });
    }
    function discard() {
      draft = null;
      Names.clean();
      draw();
    }
    function cancelRecording() {
      if (!rec) return;
      stopRecorder();
      draft.acoes = rec.backup;
      endRecording();
    }

    /* ---------- ações dos botões ---------- */
    function save() {
      if (!draft.acoes.length) return toast("Grave pelo menos um passo para o comando.", "warning");
      const phrases = [...new Map(draft.frases.split("\n").map((f) => f.trim()).filter((f) => plain(f)).map((f) => [plain(f), f])).values()];
      if (!phrases.length) {
        toast("Escreva pelo menos uma frase para o comando.", "warning");
        return body.querySelector("[data-frases]")?.focus();
      }
      const list = Commands.read(), taken = phrases.find((f) => list.some((c) => c.id !== draft.id && c.frases.some((other) => plain(other) === plain(f))));
      if (taken) return toast(`A frase “${taken}” já dispara outro comando.`, "warning");
      const at = list.findIndex((c) => c.id === draft.id), { fresh, cleared, ...rest } = draft, command = { ...rest, frases: phrases };
      if (at >= 0) list[at] = command;
      else list.push(command);
      Commands.write(list);
      draft = null;
      Names.clean();
      draw();
      toast("Comando salvo.", "success");
    }

    function onChange(e) {
      if (!draft) return;
      if (e.target.dataset.nome) { // o ID de um elemento criado
        const from = e.target.dataset.nome, to = e.target.value.replace(/\s+/g, " ").replace(/^@+/, "").trim();
        if (!to || to === from) e.target.value = from;
        else if (Names.list().some(({ nome }) => plain(nome) === plain(to) && nome !== from)) {
          e.target.value = from;
          toast(`Já existe um elemento com o ID “${to}”.`, "warning");
        } else {
          Names.rename(from, to);
          e.target.dataset.nome = to;
          // Depois: redesenhar agora trocaria o botão em que a pessoa está clicando para sair do campo
          const same = draft;
          setTimeout(() => { if (draft === same && !rec) draw(); }, 350);
        }
      } else if (e.target.dataset.elemento !== undefined) setElement(draft.acoes[Number(e.target.dataset.elemento)], e.target.value);
    }
    function setElement(step, name) {
      if (!name) return;
      step.elemento = name;
      const known = Names.list().find((x) => x.nome === name);
      if (!step.em) { // gravado antes dos IDs: o seletor diz como ele é achado
        const mark = /^\[([\w-]+)="/.exec(step.seletor);
        step.em = step.parte ? "alca" : "dom";
        if (step.parte) step.alca = /^\[[\w-]+="[^"]*"\]/.exec(step.seletor)?.[0];
        else if (mark) step.attr = mark[1];
      }
      if (["dom", "desenho"].includes(step.em)) step.rotulo = known?.rotulo || "";
      draw();
    }

    // Excluir pede um segundo clique
    function sure(btn) {
      if (btn.classList.contains("is-sure")) return true;
      btn.classList.add("is-sure");
      btn.title = "Clique de novo para excluir";
      btn.setAttribute("aria-label", btn.title);
      return false;
    }

    function onClick(e) {
      const btn = e.target.closest("[data-do]");
      if (!btn) return;
      const what = btn.dataset.do, id = btn.closest("[data-id]")?.dataset.id, i = Number(btn.closest("[data-step]")?.dataset.step);
      const list = id ? Commands.read() : [], command = list.find((c) => c.id === id);
      const swap = (a, b) => { [draft.acoes[a], draft.acoes[b]] = [draft.acoes[b], draft.acoes[a]]; draw(); };
      const actions = {
        fechar: close,
        config: openVoiceSettings,
        "parar-execucao": Commands.cancel,
        gravar: () => startRecording("seq"),
        mais: () => startRecording("seq"),
        parar: endRecording,
        "cancelar-gravacao": cancelRecording,
        subir: () => swap(i, i - 1),
        descer: () => swap(i, i + 1),
        tirar: () => { draft.acoes.splice(i, 1); draw(); },
        regravar: () => startRecording("one", i),
        "testar-rascunho": () => Commands.run({ id: "rascunho", frases: [], acoes: draft.acoes.slice() }),
        salvar: save,
        descartar: discard,
        testar: () => Commands.run(command),
        editar: () => { draft = { ...command, frases: command.frases.join("\n"), acoes: command.acoes.slice() }; draw(); },
        ligar: () => { command.ligado = !command.ligado; Commands.write(list); draw(); },
        limpar: () => {
          if (!sure(btn)) return;
          draft.acoes = [];
          draft.cleared = true;
          Names.clean();
          draw();
          body.querySelector("[data-frases]")?.focus({ preventScroll: true });
        },
        excluir: () => {
          if (!sure(btn)) return;
          Commands.write(list.filter((c) => c !== command));
          Names.clean();
          draw();
        }
      };
      actions[what]?.();
    }

    // A lista de passos rola sozinha, e o app fecha menus e listas a qualquer rolagem: a nossa não chega a ele
    window.addEventListener("scroll", (e) => { if (win && e.target instanceof Node && win.contains(e.target)) e.stopImmediatePropagation(); }, true);

    const isOpen = () => !!win && !win.hidden && win.dataset.closing !== "1";
    return {
      open, close, paintRun, cancelRecording,
      draftSteps: () => [...(draft?.acoes || []), ...(rec?.backup || [])],
      refresh: () => { if (isOpen() && !rec && !body.contains(document.activeElement)) draw(); },
      recording: () => !!rec,
      // Editando um comando, com o teclado livre ou dentro da janela. Escrevendo em outro lugar, as teclas são de lá
      editing: () => !!draft && !rec && isOpen() && (win.contains(document.activeElement) || !document.activeElement || document.activeElement === document.body),
      discard,
      save: () => {
        if (document.activeElement?.dataset?.nome) document.activeElement.blur(); // conclui a troca do nome de um ID
        save();
      },
      focused: () => isOpen() && win.contains(document.activeElement)
    };
  })();

  /* ---------- macros no backup ---------- */
  // Restaurar só acrescenta: nenhum macro nem ID deste aparelho é apagado ou trocado
  const Backup = (() => {
    const parse = (value) => {
      if (typeof value !== "string") return value;
      try { return JSON.parse(value); } catch (e) { return null; }
    };
    const isMap = (value) => !!value && typeof value === "object" && !Array.isArray(value);
    const special = (name) => name.startsWith("@"); // @selecionado, @ponto, @ultimo: não são IDs
    const readMap = () => { const map = parse(store.get("elementos") || "{}"); return isMap(map) ? map : {}; };
    const namesOf = (command) => [...new Set(namesIn(command.acoes))];
    const phrases = (command) => command.frases.map(plain);
    // O que o passo cria fica de fora: rodar o comando aprende isso, sem que o macro mude
    const actions = (command) => JSON.stringify(command.acoes.map(({ cria, ...step }) => step));
    const signature = (command) => JSON.stringify([phrases(command).sort(), actions(command)]);
    // A mesma assinatura sem depender do nome dos IDs, para reconhecer uma cópia já importada com outros nomes
    function shape(command) {
      const order = [], token = (name) => (!name || special(name) ? name : `#${order.includes(name) ? order.indexOf(name) : order.push(name) - 1}`);
      return JSON.stringify([phrases(command).sort(), command.acoes.map(({ cria, ...step }) => ({
        ...step, ...(step.elemento && { elemento: token(step.elemento) }), ...(step.fim?.elemento && { fim: { ...step.fim, elemento: token(step.fim.elemento) } })
      }))]);
    }
    const isName = (value) => value == null || typeof value === "string";
    // Só o que dá para usar: macro sem frase, sem passo ou com ID que não é texto fica de fora
    function usable(list) {
      return Commands.clean(list).map((command) => ({
        ...command,
        acoes: command.acoes.map(({ cria, ...step }) => {
          const made = Array.isArray(cria) ? cria.filter((c) => typeof c?.nome === "string") : [];
          return made.length ? { ...step, cria: made } : step;
        })
      })).filter((command) => command.frases.length && command.acoes.every((step) => isName(step.elemento) && isName(step.fim?.elemento)));
    }
    function renamed(command, names) {
      const to = (name) => names.get(name) || name;
      return command.acoes.map((step) => ({
        ...step,
        ...(step.cria && { cria: step.cria.map((c) => ({ ...c, nome: to(c.nome) })) }),
        ...(step.elemento && { elemento: to(step.elemento) }),
        ...(step.fim?.elemento && { fim: { ...step.fim, elemento: to(step.fim.elemento) } })
      }));
    }

    function data() {
      const commands = Commands.read();
      if (!commands.length) return null;
      return { commands, elements: Object.fromEntries(Object.entries(readMap()).filter(([name]) => !special(name))) };
    }

    // Devolve { added, existing, disabled, ignored }, { unreadable: true } ou null quando não veio nada
    function restore(source) {
      const list = parse(source?.commands), map = parse(source?.elements);
      const incoming = usable(Array.isArray(list) ? list : []);
      const theirs = isMap(map) ? Object.entries(map).filter(([name, at]) => !special(name) && typeof at?.id === "string") : [];
      const result = { added: 0, existing: 0, disabled: 0, ignored: (Array.isArray(list) ? list.length : source?.commands ? 1 : 0) - incoming.length };
      if (!incoming.length && !theirs.length) return result.ignored ? result : null;

      // O que já está aqui é regravado como está; se não dá para ler, nada é escrito por cima
      const stored = store.get(COMMANDS_KEY), raw = stored ? parse(stored) : [];
      if (!Array.isArray(raw)) return { unreadable: true };
      const current = Commands.clean(raw), mine = readMap(), theirMap = Object.fromEntries(theirs);
      const used = new Set(current.flatMap(namesOf));
      const taken = new Set([...Object.keys(mine), ...used]);
      const reserved = new Set([...taken, ...theirs.map(([name]) => name), ...incoming.flatMap(namesOf)]);

      const names = new Map(); // nome no backup → nome neste aparelho
      const shared = new Set(); // IDs que um macro igual já usa aqui: são o mesmo elemento
      const fresh = [];
      for (const command of incoming) {
        const known = [...current, ...fresh];
        if (known.some((c) => c.id === command.id && signature(c) === signature(command))) {
          namesOf(command).forEach((name) => shared.add(name));
          result.existing++;
          continue;
        }
        // Vale nos dois sentidos: o daqui é cópia do que chega, ou o que chega é cópia do daqui
        const origin = (c) => c.origem || c.id;
        const copy = current.find((c) => (c.origem || command.origem) && origin(c) === origin(command) && shape(c) === shape(command));
        if (copy) {
          const here = namesOf(copy);
          namesOf(command).forEach((name, i) => { if (here[i]) names.set(name, here[i]); });
          result.existing++;
        } else if (known.some((c) => signature(c) === signature(command))) result.existing++; // mesmas frases e ações
        else fresh.push(command);
      }

      for (const name of fresh.flatMap(namesOf)) {
        if (special(name) || names.has(name)) continue;
        const id = theirMap[name]?.id;
        if (!taken.has(name) || shared.has(name) || (id && mine[name]?.id === id)) {
          names.set(name, name);
          continue;
        }
        // O nome já é de outra coisa aqui: o mesmo elemento com outro nome, ou um nome novo
        let next = id && Object.keys(mine).find((n) => !special(n) && mine[n].id === id);
        if (!next) {
          const base = /^E\d+$/.test(name) ? "E" : `${name.slice(0, 20)} `;
          let n = base === "E" ? 1 : 2;
          while (reserved.has(base + n)) n++;
          next = base + n;
          reserved.add(next);
        }
        names.set(name, next);
      }

      const ids = new Set(current.map((c) => c.id)), added = [];
      for (const command of fresh) {
        const acoes = renamed(command, names), moved = actions({ acoes }) !== actions(command);
        let id = command.id;
        for (let n = 2; ids.has(id); n++) id = `${command.id}-${n}`;
        ids.add(id);
        const entry = { ...command, id, acoes, ...((moved || id !== command.id) && { origem: command.origem || command.id }) };
        const said = phrases(entry);
        if (current.some((c) => phrases(c).some((f) => said.includes(f)) && actions(c) !== actions(entry))) {
          entry.ligado = false;
          result.disabled++;
        }
        added.push(entry);
      }
      result.added = added.length;

      const merged = { ...mine };
      for (const [name, at] of theirs) {
        const here = names.get(name) || name;
        // Um nome que um macro daqui já usa sem elemento ligado só recebe o do backup se for o mesmo
        if (!merged[here] && (!used.has(here) || shared.has(name))) merged[here] = at;
      }
      // Grava direto (store.set engole o erro): sem espaço, quem restaura precisa saber
      // Tudo ou nada: se os IDs não couberem depois dos macros, os macros voltam ao que eram
      const key = `paperdash-voz-${COMMANDS_KEY}`;
      if (added.length) localStorage.setItem(key, JSON.stringify([...raw, ...added]));
      try {
        localStorage.setItem("paperdash-voz-elementos", JSON.stringify(merged));
      } catch (err) {
        if (added.length) localStorage.setItem(key, stored || "[]");
        throw err;
      }
      Win.refresh();
      syncButtons();
      return result;
    }

    return { data, restore };
  })();

  /* ==================== configurações ==================== */

  function openVoiceSettings() {
    if (typeof openSettingsModal !== "function") return;
    openSettingsModal();
    const sec = settingsBox()?.closest("details");
    if (sec) {
      sec.open = true;
      sec.scrollIntoView({ block: "nearest" });
    }
    if (innerWidth < 900) Win.close(); // a janela cobriria as Configurações
  }
  const settingsBox = () => document.getElementById("app-voice-options");

  function redrawSettings() {
    const el = settingsBox();
    if (!el) return;
    renderSettings(el);
    if (typeof initCustomSelects === "function") initCustomSelects(el);
  }

  function setSetting(key, value) {
    if (!(key in DEFAULTS)) return;
    store.set(key, value);
    if (listening() && ["modo", "idioma", "interim", "local"].includes(key)) stop();
    syncButtons();
    // As listas não são redesenhadas: perderiam o foco
    if (["local", "capitalizar", "tecla-ativa"].includes(key)) redrawSettings();
    if (settings().local && ["local", "idioma"].includes(key)) installLanguage();
  }

  // O reconhecimento no aparelho precisa do pacote do idioma, que o navegador baixa uma vez
  async function installLanguage() {
    if (typeof Recognition.available !== "function" || typeof Recognition.install !== "function") return;
    const options = { langs: [settings().idioma || navigator.language], processLocally: true };
    try {
      const status = await Recognition.available(options);
      if (status === "available") return;
      if (status === "unavailable") return toast("Este navegador não tem este idioma para reconhecer no aparelho. O ditado usa o serviço dele.", "warning");
      toast("Preparando o idioma neste aparelho…");
      const ok = await Recognition.install(options);
      toast(ok ? "Idioma pronto para reconhecer neste aparelho." : "Não foi possível baixar o idioma. O ditado usa o serviço do navegador.", ok ? "success" : "warning");
    } catch (e) {
      toast("Não foi possível baixar o idioma. O ditado usa o serviço do navegador.", "warning");
    }
  }

  function toggleAssign() {
    assigning = !assigning;
    redrawSettings();
  }

  function renderSettings(box) {
    const card = (html) => `<div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2.5">${html}</div>`;
    const note = (text) => `<div class="text-[11px] text-slate-500 dark:text-slate-400">${text}</div>`;
    if (!SUPPORTED) {
      box.innerHTML = card(note(NO_SUPPORT));
      return;
    }
    const cfg = settings();
    const row = (label, control) => `<div class="flex items-center justify-between gap-3"><div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">${label}</div>${control}</div>`;
    const list = (key, label, options) => row(label, `<select aria-label="${label}" onchange="PaperVoice.setSetting('${key}', this.value)"
      class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-brand-500">
      ${options.map(([value, name]) => `<option value="${value}" ${String(cfg[key]) === value ? "selected" : ""}>${name}</option>`).join("")}</select>`);
    const flip = (key, on, label, text) => `<button type="button" role="switch" aria-checked="${on}" onclick="PaperVoice.setSetting('${key}', '${on ? 0 : 1}')" class="opt-toggle"><b>${label}</b><span>${text}</span></button>`;
    box.innerHTML = card(`
      ${list("modo", "Modo", Object.entries(MODES))}
      ${list("idioma", "Idioma", LANGS)}
      ${list("interim", "Texto provisório", [["texto", "No próprio texto"], ["bolha", "Numa faixa"], ["off", "Desligado"]])}
      ${list("silencio", "Parar após silêncio de", [["1500", "1,5 s"], ["2500", "2,5 s"], ["4000", "4 s"]])}
      ${flip("capitalizar", cfg.capitalizar, "Capitalizar início de frase", "Primeira letra maiúscula no começo e depois de um ponto.")}
      ${flip("tecla-ativa", cfg.teclaAtiva, "Tecla para falar", "Segure a tecla para ouvir e solte para parar. Prefira uma que não digita, como F9 ou F10.")}
      ${cfg.teclaAtiva || assigning ? row(`Tecla: ${escapeHtml(cfg.teclaNome || "nenhuma")}`, `<button type="button" onclick="PaperVoice.assignKey()"
        class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700">${assigning ? "Aperte a tecla… Esc cancela" : "Atribuir tecla"}</button>`) : ""}
      ${LOCAL ? flip("local", cfg.local, "Reconhecer no aparelho", "Baixa o idioma uma vez e dispensa o serviço do navegador.") : ""}
      ${note(cfg.local ? "O áudio é reconhecido neste aparelho. Se o idioma não estiver baixado, o ditado usa o serviço do navegador."
        : "O áudio é reconhecido pelo serviço do navegador e precisa de internet.")}`) +
      `<button type="button" class="opt-action" onclick="closeModal('app-settings-modal'); PaperVoice.openCommands()"><b>Comandos de voz</b><span>Grave o que você faz na tela e diga qual frase repete</span></button>`;
  }

  window.PaperVoice = {
    supported: SUPPORTED,
    get listening() { return listening(); },
    settings, setSetting, start, stop, toggle, renderSettings,
    assignKey: toggleAssign,
    openCommands: (btn) => Win.open(btn),
    backupData: Backup.data,
    restoreBackup: Backup.restore,
    init: syncButtons
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", syncButtons);
  else syncButtons();
})();
