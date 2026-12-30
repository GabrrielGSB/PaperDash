// Interface dos tutoriais: linha do tempo no rodapé (como num editor de vídeo), balões e
// marcações na tela. A gravação e a reprodução ficam em tutorial-engine.js.
(function () {
  "use strict";
  const core = window.PaperDashTourCore;
  if (!core) return;
  const { node, button, plan, save, describe } = core;
  // Desenhos, tempos e estilo que não dependem do que está aberto: em linha-do-tempo/, carregados antes deste arquivo
  const { mountStyle } = window.PaperDashTimelineStyle;
  const { HAND, icon, POP_ICON, TYPE_ICON, shape, outline, symbol, MARK_ICONS, speedControl, hideHint, hint, markAt } = window.PaperDashTimelineDrawing;
  const { MIN, round, tempo, startOf, riseSpan, typingEnd, balloonValue, scaleStep, rollSegment, rollStep } = window.PaperDashTimelineTimes;
  const KINDS = { seta: "Seta", circulo: "Círculo", retangulo: "Retângulo", destaque: "Destaque" };
  const ZOOM_SPEED = 0.003; // quanto menor, mais largo o gesto para o mesmo zoom
  const PLACE = "paperdash-tour-window"; // posição e tamanho da janela, escolhidos pelo usuário
  const store = core.copy?.real || localStorage; // vale também dentro da cópia temporária

  let dock = null, bar, tracks, mini, layer, bubble;
  let selected = null, mark = null; // passo e marcação em edição
  let moving = null; // elemento sendo levado para outro lugar: { step, name } (name "step" = o passo)
  const HOLD = 250; // segurar este tempo, sem mexer, pega o elemento para mudar a ordem
  let gate = null; // clique exigido selecionado
  let part = null; // o que do passo está selecionado: "step", "delay", "mover", "acao" ou "balao"
  const NARROW = 18; // abaixo desta largura o símbolo não cabe no trecho
  let viewTime = null; // instante do passo sob a agulha; null = mostrar tudo do passo
  let zoom = 100; // pixels por segundo
  let folded = false, bubbleKey = "", marksKey = "";
  let shown = -1; // passo mostrado pela agulha, para redesenhar quando muda
  const BALL = 52;
  let ball = false, morphing = false, ballPlace = null; // janela recolhida numa bolinha

  // Movimento reduzido: o resultado é o mesmo, só sem o caminho
  const still = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const rolling = () => !!core.playing && !core.playing.paused;
  const idle = () => !core.recording && !rolling();
  // Só apaga se o último clique foi no tutorial: clicando no app, o Delete volta a ser dele
  let onTour = false;
  window.addEventListener("pointerdown", (e) => { if (e.isTrusted) onTour = !!e.target.closest?.("[data-tour-ui]"); }, true);
  const canDelete = () => !!dock && !ball && idle() && onTour && core.steps.includes(selected) && (!!mark || !!part);

  function removeStep(step) {
    core.stop(); // a sessão guarda como desfazer cada passo pela posição
    const i = core.steps.indexOf(step);
    core.steps.splice(i, 1);
    // O seguinte fica selecionado, para apagar vários em sequência
    selected = core.steps[Math.min(i, core.steps.length - 1)] || null;
    mark = null;
    part = "step";
    viewTime = null;
    save();
    refresh();
  }

  function removeMark(step, chosen) {
    step.marcas.splice(step.marcas.indexOf(chosen), 1);
    mark = null;
    save();
    refresh();
  }

  // Ctrl+C e Ctrl+V: a marcação selecionada, com cor, grossura, brilho, tamanho e duração
  let copied = null;
  const canCopy = () => !!dock && !ball && idle() && onTour && !!selected?.marcas?.includes(mark);
  const canPaste = () => !!dock && !ball && idle() && onTour && !!copied && core.steps.length > 0;

  function copyMark() {
    if (canCopy()) copied = JSON.stringify(mark);
  }

  function pasteMark() {
    if (!canPaste()) return;
    closeEditor(true);
    const step = selected || core.steps[0];
    const added = JSON.parse(copied);
    // No instante da agulha; sem ela, no mesmo instante da original
    if (viewTime !== null) added.ini = round(viewTime);
    // Sobre outra igual, a cópia sai um pouco de lado, para dar para ver
    const covers = (m) => m.tipo === added.tipo && Math.abs(m.x - added.x) < 0.005 && Math.abs(m.y - added.y) < 0.005;
    while ((step.marcas || []).some(covers) && added.x < 0.95) {
      const dx = 24 / innerWidth, dy = 24 / innerHeight;
      added.x += dx; added.x2 += dx; added.y += dy; added.y2 += dy;
    }
    (step.marcas || (step.marcas = [])).push(added);
    select(step, added);
    save();
    refresh();
  }

  function deleteSelected() {
    if (!canDelete()) return;
    closeEditor(false);
    if (selected.marcas?.includes(mark)) removeMark(selected, mark);
    else if (part === "balao") {
      delete selected.fala;
      part = null;
      save();
      refresh();
    } else if (part === "step") removeStep(selected);
    else if (part === "exigir" && selected.exigencias?.includes(gate)) {
      selected.exigencias.splice(selected.exigencias.indexOf(gate), 1);
      part = gate = null;
      save();
      refresh();
    }
    else {
      // Parte do cursor: a duração zera e o trecho some. "Tempos automáticos" o traz de volta
      const times = tempo(selected);
      times[part] = 0;
      times.apagados = [...new Set([...(times.apagados || []), part])];
      part = null;
      save();
      refresh();
    }
  }
  const current = () => selected;
  const px = (ms) => (ms / 1000) * zoom;

  // Arrasto: avisa o deslocamento em pixels desde o começo
  function track(e, move, end) {
    e.preventDefault();
    e.stopPropagation();
    const x = e.clientX, y = e.clientY;
    // Só o mouse de verdade: os cliques do tutorial não podem soltar nem puxar o que se arrasta
    const onMove = (ev) => { if (ev.isTrusted) move(ev.clientX - x, ev.clientY - y, ev); };
    const onUp = (ev) => {
      if (!ev.isTrusted) return;
      // A posição onde o botão soltou pode não ter vindo num movimento
      if (ev.type === "pointerup") onMove(ev);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      save();
      end?.();
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
  }

  // ---------- Janela ----------
  // Sem escolha do usuário, encostada embaixo na largura toda. Sempre cabe na tela
  function geometry() {
    let g = null;
    try { g = JSON.parse(store.getItem(PLACE)); } catch (_) {}
    g = g || { x: 0, y: innerHeight - 290, w: innerWidth, h: 290 };
    const w = Math.min(Math.max(g.w, 520), innerWidth), h = Math.min(Math.max(g.h, 190), innerHeight);
    return { x: Math.min(Math.max(g.x, 0), innerWidth - w), y: Math.min(Math.max(g.y, 0), innerHeight - h), w, h };
  }

  // O botão do menu superior, se estiver à vista: é para ele que a janela se recolhe
  function homeButton() {
    const b = document.getElementById("header-tutorial-btn");
    return b && !b.classList.contains("hidden") && b.getClientRects().length ? b : null;
  }

  // Com a janela aberta o botão some (ela "é" ele); volta ao fechar ou recolher
  function markHome() {
    const b = document.getElementById("header-tutorial-btn");
    if (b) b.style.visibility = dock && !ball ? "hidden" : "";
  }

  // Primeira abertura pelo botão: a janela sai dele
  function emerge() {
    if (!dock || ball || !homeButton()) return;
    ball = true;
    dock.classList.add("morph", "becoming", "ball", "tucked");
    toggleBall();
  }

  function ballSpot(from) {
    const spot = ballPlace || { x: from.right - BALL, y: from.bottom - BALL };
    return { x: Math.min(Math.max(spot.x, 4), innerWidth - BALL - 8), y: Math.min(Math.max(spot.y, 4), innerHeight - BALL - 8) };
  }

  // A própria janela encolhe até o botão (ou a bolinha), ganhando a cor e o ícone no caminho, e
  // volta do mesmo jeito. Forma, lugar e cor mudam juntos, numa só animação
  async function toggleBall() {
    if (!dock || morphing) return;
    morphing = true;
    const el = dock, home = homeButton();
    const gone = () => dock !== el; // fecharam a janela no meio do caminho: close() já arrumou tudo
    const collapsing = !ball;
    const box = (r, radius) => ({ left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", borderRadius: radius });
    const tint = (color) => (home ? {} : { backgroundColor: color }); // só a bolinha é roxa
    dress(home);
    const small = () => {
      if (home) return { ...box(home.getBoundingClientRect(), getComputedStyle(home).borderRadius), boxShadow: getComputedStyle(home).boxShadow };
      const spot = ballSpot(el.getBoundingClientRect());
      return { ...box({ ...spot, left: spot.x, top: spot.y, width: BALL, height: BALL }, "50%"), ...tint("#4f46e5") };
    };
    const big = () => ({ ...box(el.getBoundingClientRect(), "26px"), boxShadow: getComputedStyle(el).boxShadow, ...tint("rgba(148,163,184,.22)") });
    const play = (frames, options) => (still() ? null : el.animate(frames, options).finished.catch(() => {}));
    const morph = (from, to) => play([from, to], { duration: 460, easing: "cubic-bezier(.34,1.18,.4,1)" });

    if (collapsing) {
      const from = big(), to = small();
      el.classList.add("morph", "becoming"); // o conteúdo some e o ícone surge enquanto ela encolhe
      if (home) home.style.visibility = "hidden"; // a janela chega no lugar dele
      else el.style.backgroundImage = "none";
      ball = true;
      overlays();
      await morph(from, to);
      if (gone()) return;
      el.classList.add("ball");
      layout();
      el.style.backgroundImage = "";
      if (home) {
        // Entrega o lugar ao botão de verdade sem piscar
        home.style.visibility = "";
        await play([{ ...to, opacity: 1 }, { ...to, opacity: 0 }], { duration: 140 });
        if (gone()) return;
        el.classList.add("tucked");
      }
    } else {
      const tucked = el.classList.contains("tucked");
      const from = tucked && home ? small() : { ...box(el.getBoundingClientRect(), "50%"), ...tint("#4f46e5") };
      ball = false;
      el.classList.remove("ball", "tucked");
      el.classList.add("becoming");
      if (!home) el.style.backgroundImage = "none";
      layout();
      const to = big();
      if (home) home.style.visibility = "hidden";
      requestAnimationFrame(() => el.classList.remove("becoming")); // o ícone se apaga no caminho
      await morph(from, to);
      if (gone()) return;
      el.style.backgroundImage = "";
      el.classList.remove("morph");
      redraw();
    }
    morphing = false;
    markHome();
  }

  // Veste o ícone da transição como o botão do menu superior (ou, sem ele, como a bolinha)
  function dress(home) {
    const orb = dock.querySelector(".pdt-orb");
    if (!orb) return;
    dock.classList.toggle("home", !!home);
    if (!orb.dataset.plain) orb.dataset.plain = orb.innerHTML;
    const look = home && getComputedStyle(home);
    orb.style.background = look ? look.background : "";
    orb.style.border = look ? look.border : "";
    orb.style.color = look ? look.color : "";
    orb.innerHTML = home ? home.innerHTML : orb.dataset.plain;
  }

  function makeOrb() {
    const orb = node("div", "pdt-orb");
    orb.title = "Abrir o tutorial (T)";
    orb.innerHTML = '<svg width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 9l5 3-5 3z" fill="currentColor"/></svg>';
    // Arrastar move a bolinha; um clique sem arrastar a abre
    orb.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const from = dock.getBoundingClientRect();
      let moved = false;
      track(e, (dx, dy) => {
        if (!moved && Math.hypot(dx, dy) < 5) return;
        moved = true;
        ballPlace = { x: from.left + dx, y: from.top + dy };
        layout();
      }, () => { if (!moved) toggleBall(); });
    });
    return orb;
  }

  function layout(g = geometry()) {
    if (ball) {
      const spot = ballSpot({ right: g.x + g.w, bottom: g.y + g.h });
      Object.assign(dock.style, { left: spot.x + "px", top: spot.y + "px", width: BALL + "px", height: BALL + "px" });
      return;
    }
    const small = dock.classList.contains("small");
    Object.assign(dock.style, { left: g.x + "px", top: g.y + "px", width: g.w + "px", height: small ? "" : g.h + "px" });
    // Encolhida, fica junto da borda da tela mais próxima
    if (small && g.y + g.h / 2 > innerHeight / 2) dock.style.top = g.y + g.h - dock.offsetHeight + "px";
  }

  const redraw = () => { bubbleKey = ""; overlays(); };

  // `sides` diz quais bordas acompanham o mouse; sem nenhuma, a janela inteira se move
  function reshape(e, sides) {
    if (e.button !== 0) return;
    const from = geometry();
    // Encolhida, a altura guardada não muda ao mover
    let next = from;
    track(e, (dx, dy) => {
      const g = { ...from };
      if (!sides) { g.x += dx; g.y += dy; }
      if (sides.includes("e")) g.w = Math.min(from.w + dx, innerWidth - from.x);
      if (sides.includes("s")) g.h = Math.min(from.h + dy, innerHeight - from.y);
      if (sides.includes("w")) { g.w = Math.min(Math.max(from.w - dx, 520), from.x + from.w); g.x = from.x + from.w - g.w; }
      if (sides.includes("n")) { g.h = Math.min(Math.max(from.h - dy, 190), from.y + from.h); g.y = from.y + from.h - g.h; }
      store.setItem(PLACE, JSON.stringify(g));
      next = geometry();
      layout(next);
      redraw();
    }, () => { store.setItem(PLACE, JSON.stringify(next)); });
  }

  function makeHandles() {
    return ["n", "s", "e", "w", "ne", "nw", "se", "sw"].map((sides) => {
      const handle = node("div", "pdt-size pdt-" + sides);
      handle.addEventListener("pointerdown", (e) => reshape(e, sides));
      return handle;
    });
  }

  function restorePlace() {
    store.removeItem(PLACE);
    layout();
    redraw();
  }

  // ---------- Balão ----------
  function placeBubble(step) {
    const at = step.balao;
    bubble.style.left = at ? at.x * Math.max(0, innerWidth - bubble.offsetWidth) + "px" : "50%";
    bubble.style.top = at ? at.y * Math.max(0, innerHeight - bubble.offsetHeight) + "px" : "auto";
    // Na posição padrão o balão fica acima da janela, quando ela está na metade de baixo
    const top = dock?.getBoundingClientRect().top || 0;
    bubble.style.bottom = at ? "auto" : (top > innerHeight / 2 ? innerHeight - top + 12 : 32) + "px";
    bubble.style.transform = at ? "none" : "translateX(-50%)";
  }

  // O texto (Markdown) é escrito no próprio balão, que cresce junto: nunca rola
  let writing = null; // passo cujo balão está sendo escrito

  function write(step) {
    closeEditor(true);
    stopWriting();
    select(step, null, "balao");
    viewTime = null;
    refresh();
    if (!bubble.classList.contains("on")) return;
    writing = step;
    raise(1);
    letters = [];
    bubble.contentEditable = "plaintext-only";
    bubble.classList.add("writing");
    bubble.textContent = step.fala;
    bubble.focus();
    getSelection()?.selectAllChildren(bubble);
  }

  function stopWriting() {
    const step = writing;
    if (!step) return;
    writing = null;
    bubble.contentEditable = "false";
    bubble.classList.remove("writing");
    getSelection()?.removeAllRanges();
    if (!step.fala?.trim()) delete step.fala;
    save();
    bubbleKey = "";
    refresh();
  }

  // Clicar fora do balão termina a escrita
  window.addEventListener("pointerdown", (e) => { if (e.isTrusted && writing && !bubble.contains(e.target)) stopWriting(); }, true);

  let lift = null; // animação de surgimento, parada e posicionada pela agulha
  let letters = []; // [visível, escondido, texto inteiro] de cada trecho, para escrever aos poucos

  // O balão sai da própria tela: começa como um pedaço dela, chato e sem sombra, e se eleva. `rise`
  // vai de 0 a 1; como depende só do instante, vale para frente e para trás
  function raise(rise) {
    if (rise >= 1 || !bubble.animate || still()) {
      lift?.cancel();
      lift = null;
      return;
    }
    if (!lift) {
      lift = bubble.animate([
        { offset: 0, opacity: 0, boxShadow: "none", borderRadius: "3px", translate: "5px 5px", scale: ".97", color: "transparent", textShadow: "none" },
        { offset: 0.2, opacity: 1, color: "transparent" },
        { offset: 0.6, color: "transparent" },
      ], { duration: 1000, fill: "both", easing: "cubic-bezier(.34,1.3,.5,1)" });
      lift.pause();
    }
    lift.currentTime = Math.max(0, rise) * 1000;
  }

  // Separa cada trecho de texto em escrito e por escrever. O que falta continua ocupando lugar, e o
  // balão já nasce do tamanho final, como nos diálogos de RPG
  function prepareLetters(on) {
    letters = [];
    if (!on || !document.createTreeWalker) return;
    const walker = document.createTreeWalker(bubble, 4);
    const texts = [];
    while (walker.nextNode()) if (walker.currentNode.textContent.trim()) texts.push(walker.currentNode);
    texts.forEach((text) => {
      const shownPart = document.createElement("span"), rest = document.createElement("span");
      rest.style.visibility = "hidden";
      rest.textContent = text.textContent;
      text.replaceWith(shownPart, rest);
      letters.push([shownPart, rest, rest.textContent]);
    });
  }

  function typeUpTo(fraction) {
    let left = Math.round(fraction * letters.reduce((sum, l) => sum + l[2].length, 0));
    letters.forEach(([shownPart, rest, full]) => {
      const n = Math.max(0, Math.min(full.length, left));
      left -= n;
      if (shownPart.textContent.length === n) return;
      shownPart.textContent = full.slice(0, n);
      rest.textContent = full.slice(n);
    });
  }

  function mountBubble() {
    bubble = node("div", "pdt-bubble");
    bubble.dataset.tourUi = "";
    bubble.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      // Escrevendo, o mouse seleciona texto em vez de arrastar
      if (writing || e.button !== 0 || !bubble.classList.contains("editable")) return;
      const step = current();
      const from = bubble.getBoundingClientRect();
      const share = (value, space) => (space > 0 ? Math.min(1, Math.max(0, value / space)) : 0);
      let moved = false;
      track(e, (dx, dy) => {
        if (!moved && Math.hypot(dx, dy) < 4) return; // um clique não tira o balão da posição padrão
        moved = true;
        step.balao = { x: share(from.left + dx, innerWidth - bubble.offsetWidth), y: share(from.top + dy, innerHeight - bubble.offsetHeight) };
        placeBubble(step);
      });
    });
    bubble.addEventListener("click", (e) => { e.stopPropagation(); if (e.target.closest?.("a")) e.preventDefault(); });
    bubble.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      const step = current();
      if (!writing && step?.fala && bubble.classList.contains("editable")) write(step);
    });
    bubble.addEventListener("contextmenu", (e) => {
      const step = current();
      if (writing || !step?.fala || !bubble.classList.contains("editable")) return;
      e.preventDefault();
      e.stopPropagation();
      closeEditor(true);
      select(step, null, "balao");
      refresh();
      reveal();
      const change = (apply) => { apply(); save(); bubbleKey = ""; overlays(); };
      window.PaperDashColorMenu?.open(e.clientX, e.clientY, { items: [
        { id: "surgir", label: "Animação de surgir e sumir", html: POP_ICON, active: step.balaoAnim !== false,
          run: (on) => change(() => { step.balaoAnim = on ? undefined : false; }) },
        { id: "digitar", label: "Escrever letra a letra", html: TYPE_ICON, active: !!step.balaoDigita,
          run: (on) => change(() => { step.balaoDigita = on || undefined; }) },
      ] });
    });
    bubble.addEventListener("input", () => {
      if (!writing) return;
      writing.fala = bubble.innerText.replace(/\n$/, "");
      save();
    });
    // Enter quebra a linha; Esc ou Ctrl+Enter terminam
    bubble.addEventListener("keydown", (e) => {
      if (!writing) return;
      e.stopPropagation();
      if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        stopWriting();
      }
    });
    bubble.addEventListener("blur", () => stopWriting());
    document.body.appendChild(bubble);
  }

  function showBubble(step, visible, editable, rise = 1, typed = 1) {
    if (writing) return; // não redesenhar por cima do que está sendo digitado
    const text = visible ? step.fala : "";
    bubble.classList.toggle("editable", !!text && editable);
    bubble.classList.toggle("on", !!text);
    if (!text) return raise(1); // sem isso a animação parada continuaria mostrando o balão
    const key = text + JSON.stringify(step.balao) + editable + !!step.balaoDigita;
    if (key !== bubbleKey) {
      bubbleKey = key;
      raise(1); // a animação é refeita a partir do visual atual
      if (window.marked && window.DOMPurify) bubble.innerHTML = window.DOMPurify.sanitize(window.marked.parse(text, { breaks: true }));
      else bubble.textContent = text;
      prepareLetters(step.balaoDigita);
      placeBubble(step);
    }
    typeUpTo(typed);
    raise(rise);
  }

  // Quanto do surgimento de uma marcação já aconteceu no instante `time` (null: toda pronta)
  function arrival(m, time) {
    // A marcação selecionada aparece pronta, para dar para vê-la enquanto se ajusta
    if (time === null || still() || (m === mark && !rolling())) return 1;
    const span = Math.min(900, m.dur * 0.45);
    // No fim a marcação se desfaz, voltando pelo mesmo caminho
    const left = m.ini + m.dur - time;
    const p = Math.min(1, Math.max(0, Math.min(time - m.ini, left) / span));
    return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  }

  // O escurecimento vem das bordas da tela e se fecha sobre a área destacada: o buraco começa maior
  // que a tela e encolhe até ela, com a frente esfumada
  function dim(spots, time) {
    const full = spots.some((m) => arrival(m, time) >= 1);
    const mix = (from, to, p) => from + (to - from) * p;
    let soft = 0, veil = 0;
    const holes = spots.map((m) => {
      const p = arrival(m, time);
      // Com outro destaque já fechado, um novo só se abre no lugar, sem clarear a tela
      if (full && p < 1) return { d: outline(m).d, opacity: p };
      veil = Math.max(veil, p);
      soft = Math.max(soft, 60 * (1 - p));
      if (p >= 1) return { d: outline(m).d, opacity: 1 };
      const pad = 160;
      const box = { ...m,
        x: mix(-pad / innerWidth, Math.min(m.x, m.x2), p), y: mix(-pad / innerHeight, Math.min(m.y, m.y2), p),
        x2: mix(1 + pad / innerWidth, Math.max(m.x, m.x2), p), y2: mix(1 + pad / innerHeight, Math.max(m.y, m.y2), p) };
      return { d: outline(box).d, opacity: 1 };
    });
    const area = { x: 0, y: 0, width: innerWidth, height: innerHeight };
    const defs = shape("defs", {}, layer);
    const blur = shape("filter", { id: "pdt-soft", filterUnits: "userSpaceOnUse", x: -300, y: -300, width: innerWidth + 600, height: innerHeight + 600 }, defs);
    shape("feGaussianBlur", { stdDeviation: soft }, blur);
    const mask = shape("mask", { id: "pdt-spot", maskUnits: "userSpaceOnUse", ...area }, defs);
    shape("rect", { ...area, fill: "#fff" }, mask);
    const cut = shape("g", soft ? { filter: "url(#pdt-soft)" } : {}, mask);
    holes.forEach((h) => shape("path", { d: h.d, fill: "#000", opacity: h.opacity }, cut));
    shape("rect", { ...area, fill: "rgba(2,6,23,.62)", opacity: full ? 1 : Math.min(1, veil * 1.6), mask: "url(#pdt-spot)" }, layer);
  }

  function showMarks(step, list, editable, time = null) {
    const key = list.length ? JSON.stringify(list) + editable + (mark && list.indexOf(mark)) + innerWidth + "x" + innerHeight + list.map((m) => arrival(m, time).toFixed(3)) : "";
    if (key === marksKey) return;
    marksKey = key;
    layer.replaceChildren();
    // O escurecimento vem primeiro, para não cobrir as outras marcações
    const spots = list.filter((m) => m.tipo === "destaque");
    if (spots.length) dim(spots, time);
    list.forEach((m) => {
      const g = shape("g", {}, layer);
      const p = arrival(m, time);
      const full = outline(m);
      // A seta cresce da cauda até a ponta
      const o = m.tipo === "seta" && p < 1 ? outline({ ...m, x2: m.x + (m.x2 - m.x) * p, y2: m.y + (m.y2 - m.y) * p }) : full;
      const color = m.tipo === "destaque" && !m.corDefinida ? "#c4b5fd" : m.cor || "#f43f5e";
      const thick = m.espessura || (m.tipo === "destaque" ? 2 : 5);
      if (m.brilho) {
        g.setAttribute("class", "pdt-glow");
        g.style.setProperty("--glow", color);
      }
      const line = shape("path", { d: o.d, fill: "none", stroke: color, "stroke-width": thick, "stroke-linecap": "round" }, g);
      if (p < 1) {
        // O contorno vai sendo traçado; no destaque, só aparece quando o escurecimento chega
        if (m.tipo === "destaque") line.setAttribute("opacity", Math.max(0, p * 3 - 2));
        else if (m.tipo !== "seta") Object.entries({ pathLength: 1, "stroke-dasharray": 1, "stroke-dashoffset": 1 - p }).forEach(([k, v]) => line.setAttribute(k, v));
        // A seta vai de invisível a sólida junto com o crescimento (e o contrário ao sumir)
        if (m.tipo === "seta") g.setAttribute("opacity", p);
        else if (p <= 0) g.setAttribute("opacity", 0);
      }
      if (m.tipo === "seta") {
        const a = Math.atan2(o.y2 - o.y1, o.x2 - o.x1);
        const head = 10 + thick * 2; // a ponta cresce junto com a linha
        const tip = (turn) => `${o.x2 - head * Math.cos(a + turn)} ${o.y2 - head * Math.sin(a + turn)}`;
        shape("path", { d: `M${tip(0.45)}L${o.x2} ${o.y2}L${tip(-0.45)}`, fill: "none", stroke: color, "stroke-width": thick, "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
      }
      if (!editable) return;
      // Botão direito: menu circular com a cor e o brilho
      const menu = (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeEditor(true);
        select(step, m);
        refresh();
        reveal();
        const change = (apply) => { apply(); save(); overlays(); };
        window.PaperDashColorMenu?.open(e.clientX, e.clientY, {
          color, glow: !!m.brilho, width: thick,
          onWidth: (value) => change(() => { m.espessura = value; }),
          onColor: (value) => change(() => { m.cor = value; m.corDefinida = true; }),
          onGlow: (on) => change(() => { m.brilho = on || undefined; }),
        });
      };
      g.addEventListener("contextmenu", menu);
      const grab = (el, ends) => el.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        // Selecionar na tela seleciona também na linha do tempo
        closeEditor(true); // a caixa de outro elemento não continua aberta
        select(step, m);
        refresh();
        reveal();
        const from = { x: m.x, y: m.y, x2: m.x2, y2: m.y2 };
        track(e, (dx, dy) => {
          ends.forEach((end) => { m["x" + end] = from["x" + end] + dx / innerWidth; m["y" + end] = from["y" + end] + dy / innerHeight; });
          overlays();
        });
      });
      grab(shape("path", { d: full.d, fill: "none", stroke: "transparent", "stroke-width": 18, "pointer-events": "stroke", cursor: "move" }, g), ["", "2"]);
      [["", full.x1, full.y1], ["2", full.x2, full.y2]].forEach(([end, cx, cy]) => {
        grab(shape("circle", { cx, cy, r: 7, fill: m === mark ? color : "#fff", stroke: color, "stroke-width": 2, "pointer-events": "all", cursor: "crosshair" }, g), [end]);
      });
    });
  }

  // Rola as faixas até o trecho selecionado, se ele estiver fora de vista
  function reveal() {
    const el = tracks.querySelector(".pdt-clip.on"), view = tracks.querySelector(".pdt-scroll");
    if (!el || !view) return;
    const a = el.getBoundingClientRect(), side = view.getBoundingClientRect(), box = tracks.getBoundingClientRect();
    if (a.right < side.left + 20 || a.left > side.right - 20) view.scrollLeft += a.left - side.left - 60;
    if (a.top < box.top || a.bottom > box.bottom) tracks.scrollTop += a.top - box.top - 20;
  }

  let preview = null, previewOf = ""; // tecla da exigência selecionada, para mover e redimensionar

  function syncKey() {
    const g = dock && !ball && !rolling() && !core.recording && part === "exigir" && selected?.exigencias?.includes(gate) && gate.tecla ? gate : null;
    const id = g ? g.tecla + selected.exigencias.indexOf(g) + core.steps.indexOf(selected) : "";
    if (id === previewOf) return;
    preview?.remove();
    preview = g ? core.keycap(g) : null;
    previewOf = id;
  }

  function overlays() {
    if (!bubble) return;
    syncKey();
    const step = current(), run = core.playing;
    dock?.classList.toggle("live", !!core.recording);
    if (!step || core.recording || (ball && !rolling())) {
      showBubble({}, false);
      showMarks(null, [], false);
      return;
    }
    const time = viewTime;
    const { balao } = plan(step);
    const during = (ini, dur) => time === null || (time >= ini && time < ini + dur);
    let rise = 1, typed = 1;
    if (balao && time !== null) {
      const local = time - balao.ini;
      const span = riseSpan(step, balao.dur);
      if (span) rise = Math.min(1, Math.max(0, Math.min(local, balao.dur - local) / span));
      // A escrita vai do começo do balão até o ponto marcado; o resto do tempo ele fica completo
      if (step.balaoDigita) typed = Math.min(1, Math.max(0, local / Math.max(1, typingEnd(step, balao.dur))));
    }
    showBubble(step, !!balao && during(balao.ini, balao.dur), !rolling(), rise, typed);
    showMarks(step, (step.marcas || []).filter((m) => during(m.ini, m.dur)), !rolling(), time);
  }

  // Balão do passo selecionado (sem seleção, o primeiro): cria, ou abre o texto se já existe
  function balloonButton() {
    let dragged = false;
    const b = symbol("", "Balão: clique, ou arraste até o ponto da tela", () => {
      if (dragged) return;
      const step = current() || core.steps[0];
      if (step.fala) write(step);
      else addBalloon(step);
    });
    b.innerHTML = '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M21 11.500a8 8 0 01-11.600 7.100L4 20l1.400-4.600A8 8 0 1121 11.500z"/></svg>';
    b.disabled = rolling() || !core.steps.length;
    b.addEventListener("pointerdown", (e) => {
      dragged = false;
      if (e.button === 0 && !b.disabled) dragBalloon(e, () => { dragged = true; });
    });
    return b;
  }

  // O balão acompanha o mouse desde que o ícone é puxado; solto sobre a janela, nada muda
  function dragBalloon(e, started) {
    const from = { x: e.clientX, y: e.clientY };
    let step = null, had = false, before, last = from;
    const share = (value, space) => (space > 0 ? Math.min(1, Math.max(0, value / space)) : 0);
    track(e, (dx, dy, ev) => {
      last = { x: ev.clientX, y: ev.clientY };
      if (!step && Math.hypot(dx, dy) < 5) return;
      if (!step) {
        started();
        closeEditor(true);
        step = current() || core.steps[0];
        had = !!step.fala;
        before = step.balao;
        if (!had) step.fala = "Texto do balão";
        select(step, null, "balao");
        viewTime = null;
        refresh();
      }
      step.balao = { x: share(last.x - bubble.offsetWidth / 2, innerWidth - bubble.offsetWidth), y: share(last.y - bubble.offsetHeight / 2, innerHeight - bubble.offsetHeight) };
      bubbleKey = "";
      overlays();
    }, () => {
      if (!step) return;
      const r = dock.getBoundingClientRect();
      const cancelled = last.x >= r.left && last.x <= r.right && last.y >= r.top && last.y <= r.bottom;
      if (cancelled) {
        step.balao = before;
        if (!had) delete step.fala;
      }
      save();
      refresh();
      if (cancelled || had) return;
      write(step); // balão novo: já pronto para escrever
    });
  }

  // Marcações vão para o passo selecionado (sem seleção, o primeiro), no instante da agulha
  function markButtons() {
    return Object.entries(KINDS).map(([tipo, label]) => {
      let dragged = false;
      const b = symbol("", `${label}: clique, ou arraste até o ponto da tela`, () => { if (!dragged) newMark(tipo); });
      b.addEventListener("pointerdown", (e) => {
        dragged = false;
        if (e.button === 0 && !b.disabled) dragMark(e, tipo, () => { dragged = true; });
      });
      b.innerHTML = `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">${MARK_ICONS[tipo]}</svg>`;
      b.disabled = rolling() || !core.steps.length;
      return b;
    });
  }

  function newMark(tipo) {
    closeEditor(true);
    const step = current() || core.steps[0];
    select(step);
    return addMark(step, tipo);
  }

  // A marcação nasce assim que o ícone é puxado e acompanha o mouse; solta sobre a janela, é descartada
  function dragMark(e, tipo, started) {
    const from = { x: e.clientX, y: e.clientY };
    let added = null, last = from;
    track(e, (dx, dy, ev) => {
      last = { x: ev.clientX, y: ev.clientY };
      if (!added && Math.hypot(dx, dy) < 5) return;
      if (!added) {
        started();
        added = newMark(tipo);
      }
      Object.assign(added, markAt(tipo, last.x, last.y));
      overlays();
    }, () => {
      if (!added) return;
      const r = dock.getBoundingClientRect();
      if (last.x >= r.left && last.x <= r.right && last.y >= r.top && last.y <= r.bottom) removeMark(selected, added);
      else refresh();
    });
  }

  // Recolher as faixas e abri-las de novo: o conteúdo sai, a janela muda de altura e o outro surge
  let folding = false;
  async function fold() {
    if (folding || morphing) return;
    folding = true;
    const content = () => dock.querySelector(folded ? ".pdt-mini" : ".pdt-body");
    const el = dock;
    const move = (node, frames, options) => (node?.animate && !still() ? node.animate(frames, options).finished.catch(() => {}) : null);
    await move(content(), [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(10px)" }], { duration: 140, easing: "ease-in" });
    if (el !== dock) { folding = false; return; }
    const from = el.getBoundingClientRect();
    folded = !folded;
    refresh();
    const to = el.getBoundingClientRect();
    const grow = { duration: 380, easing: "cubic-bezier(.34,1.18,.4,1)" };
    move(dock.querySelector(".pdt-fold svg"), [{ transform: `rotate(${folded ? -180 : 180}deg)` }, { transform: "none" }], grow);
    move(content(), [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], grow);
    await move(el, [{ top: from.top + "px", height: from.height + "px" }, { top: to.top + "px", height: to.height + "px" }], grow);
    folding = false;
  }

  function foldButton() {
    const b = symbol("", folded ? "Abrir as faixas" : "Recolher as faixas", fold, "pdt-fold");
    b.innerHTML = `<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="${folded ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"}"/></svg>`;
    return b;
  }

  // ---------- Barra ----------
  function renderBar() {
    const steps = core.steps;
    const run = core.playing;
    const rec = core.recording ? symbol("■", "Parar gravação", core.record, "rec") : symbol("●", "Gravar", core.record, "record");
    rec.disabled = !!run;
    if (watching()) rec.hidden = true;
    const play = symbol(rolling() ? "❚❚" : "▶", rolling() ? "Pausar (Espaço)" : "Reproduzir (Espaço)", playPause);
    const first = symbol("⏮", "Voltar ao início", rewind);
    const finish = symbol("■", "Encerrar reprodução", end);
    play.disabled = first.disabled = core.recording || !steps.length;
    finish.disabled = !run;
    const items = [rec, first, play, finish];
    // Recolhida, só ficam os controles da reprodução (e os de abrir e fechar a janela)
    if (!core.recording && !folded) items.push(node("span", "pdt-sep"), balloonButton(), ...markButtons(), gateButton());
    items.push(speedControl());

    const status = node("span", "pdt-status");
    const i = run ? run.index : steps.length - 1;
    if ((run || core.recording) && steps[i]) status.textContent = `${run ? "▶" : "● Gravando"} ${i + 1}/${steps.length}: ${describe(steps[i])}`;
    else if (core.recording) status.textContent = "● Gravando";
    items.push(status);

    if (!core.recording) {
      // Seta saindo da bandeja exporta o roteiro; entrando, importa
      const files = [["Exportar roteiro", core.exportScript, "M12 15V4M8 8l4-4 4 4"], ["Importar roteiro", core.importScript, "M12 4v11M8 11l4 4 4-4"]].map(([name, run, arrow]) => {
        const b = symbol("", name, run);
        b.innerHTML = `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="${arrow}M4 15v4a1 1 0 001 1h14a1 1 0 001-1v-4"/></svg>`;
        return b;
      });
      files.forEach((b) => { b.disabled = rolling(); });
      // Criando um tutorial da biblioteca, ele já é salvo sozinho
      if (!folded && !core.authoring) items.push(...files);
      if (!watching()) items.push(foldButton());
    }
    if (core.authoring) {
      const done = button("Concluir", core.finishAuthoring, "pdt-done");
      done.title = "Salvar o tutorial e fechar";
      const cancel = button("Cancelar", core.cancelAuthoring);
      cancel.title = core.authoring.isNew ? "Descartar este tutorial novo" : "Fechar sem concluir";
      items.push(done, cancel);
    }
    const exit = button("", core.close, "pdt-close");
    exit.setAttribute("aria-label", "Fechar"); // sem dica ao passar o mouse
    exit.innerHTML = '<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>';
    items.push(exit);
    const move = node("span", "pdt-move", "⠿");
    move.title = "Arraste para mover (duplo clique: posição padrão)";
    bar.replaceChildren(move, ...items);
  }

  // Trecho da linha do tempo. O primeiro clique seleciona; só o selecionado ganha a borda que
  // muda a duração (`edge` à direita, `start` à esquerda). `body` é o arrasto pelo meio
  function clip(row, ini, dur, className, label, { body, edge, start, pick, on, top, width, reorder, value } = {}) {
    const el = node("div", "pdt-clip " + className + (on ? " on" : ""), label);
    el.style.left = px(ini) + "px";
    el.style.width = (width ?? Math.max(2, px(dur))) + "px";
    if (top !== undefined) el.style.top = top + "px";
    el.title = label ? `${(dur / 1000).toFixed(2)} s` : "";
    const drag = (handler) => (e) => {
      if (e.button !== 0) return;
      hideHint();
      if (reorder) return press(e, el, handler, pick, reorder, value);
      pick?.();
      if (!handler) {
        e.stopPropagation();
        refresh();
        if (value) openEditor(value);
        return;
      }
      const apply = handler();
      let moved = false;
      track(e, (dx) => {
        if (!moved && Math.abs(dx) <= 3) return;
        moved = true;
        apply((dx / zoom) * 1000);
        renderTracks();
        overlays();
      }, () => {
        refresh();
        if (!moved && value) openEditor(value);
      });
    };
    el.addEventListener("pointerdown", drag(body));
    [[start, "pdt-edge left"], [edge, "pdt-edge"]].forEach(([handler, name]) => {
      if (!handler || !on) return;
      const handle = node("i", name);
      handle.addEventListener("pointerdown", drag(handler));
      el.appendChild(handle);
    });
    row.appendChild(el);
    return el;
  }

  // Arrastar logo de início redimensiona (se o trecho deixa); segurar antes leva o elemento junto
  // com o mouse para outra posição
  function press(e, el, handler, pick, reorder, value) {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const look = { background: style.backgroundColor, color: style.color, borderColor: style.borderColor, width: box.width + "px", height: box.height + "px", lineHeight: style.lineHeight };
    const face = el.cloneNode(true);
    face.querySelectorAll(".pdt-edge").forEach((n) => n.remove());
    const grip = { x: e.clientX - box.left, y: e.clientY - box.top };
    let last = { x: e.clientX, y: e.clientY }, mode = null, apply = null, ghost = null, drop = null;
    const lift = () => {
      mode = "move";
      ghost = node("div", face.className + " pdt-ghost");
      ghost.dataset.tourUi = "";
      ghost.innerHTML = face.innerHTML;
      Object.assign(ghost.style, look);
      document.body.appendChild(ghost);
      moving = reorder.what;
      renderTracks();
      carry();
    };
    // O elemento segue o mouse; um traço mostra onde ele vai cair
    const carry = () => {
      ghost.style.left = last.x - grip.x + "px";
      ghost.style.top = last.y - grip.y + "px";
      const sheet = tracks.querySelector(".pdt-sheet");
      drop = reorder.at(((last.x - sheet.getBoundingClientRect().left) / zoom) * 1000);
      sheet.querySelector(".pdt-insert")?.remove();
      const line = node("span", "pdt-insert");
      line.style.left = px(drop.time) + "px";
      sheet.appendChild(line);
    };
    pick?.();
    refresh();
    const timer = setTimeout(() => { if (!mode) lift(); }, HOLD);
    track(e, (dx, dy, ev) => {
      last = { x: ev.clientX, y: ev.clientY };
      if (!mode && Math.hypot(dx, dy) > 3) {
        clearTimeout(timer);
        if (handler) { mode = "size"; apply = handler(); } else lift();
      }
      if (mode === "size") { apply((dx / zoom) * 1000); renderTracks(); overlays(); }
      if (mode === "move") carry();
    }, () => {
      clearTimeout(timer);
      ghost?.remove();
      moving = null;
      if (mode === "move") drop.apply();
      refresh();
      // Só um clique, sem arrastar nem segurar
      if (!mode && value) openEditor(value);
    });
  }

  // Onde o passo cai se for solto no instante `time`
  function placeStep(step) {
    return (time) => {
      const others = core.steps.filter((s) => s !== step);
      let sum = 0, index = 0, edge = 0;
      core.steps.forEach((s) => {
        const length = plan(s).total;
        if (s !== step && sum + length / 2 < time) { index++; edge = sum + length; }
        sum += length;
      });
      return { time: edge, apply() {
        if (core.steps.indexOf(step) === index) return;
        core.stop(); // a sessão guarda como desfazer cada passo pela posição
        core.steps.splice(0, core.steps.length, ...others.slice(0, index), step, ...others.slice(index));
        viewTime = null;
        save();
      } };
    };
  }

  // Onde uma parte do cursor cai, entre as outras do mesmo passo
  function placePart(step, name) {
    return (time) => {
      const plano = plan(step);
      const from = startOf(core.steps.indexOf(step));
      const order = plano.order.filter((n) => n !== name);
      let index = order.filter((n) => from + plano.at[n] + plano[n] / 2 < time).length;
      // O clique não pode vir antes de o cursor chegar
      if (name === "mover") index = Math.min(index, order.indexOf("acao"));
      if (name === "acao") index = Math.max(index, order.indexOf("mover") + 1);
      const next = [...order.slice(0, index), name, ...order.slice(index)];
      const before = order.slice(0, index).reduce((sum, n) => sum + plano[n], 0);
      return { time: from + before + (next.join() !== plano.order.join() && plano.at[name] < before ? plano[name] : 0), apply() {
        if (next.join() === plano.order.join()) return;
        tempo(step).ordem = next;
        save();
      } };
    };
  }

  // Caixa sobre o elemento clicado: o tempo dele em segundos e, conforme o elemento, o texto do
  // balão, a cor da marcação ou o que dá para acrescentar ao passo
  let editor = null;

  function closeEditor(apply) {
    if (!editor) return;
    const { box, input, value, start } = editor;
    let { dirty } = editor;
    editor = null;
    box.remove();
    const seconds = Number(input.value.trim().replace(",", "."));
    if (apply && input.value !== start && input.value.trim() && seconds >= 0) {
      value.set(Math.round(seconds * 1000));
      dirty = true;
    }
    if (!dirty) return;
    if (value.kind === "balao" && !value.step.fala?.trim()) delete value.step.fala;
    save();
    refresh();
  }

  function addBalloon(step) {
    closeEditor(true);
    step.fala = "Texto do balão";
    save();
    write(step);
  }

  function extras(value, box) {
    if (value.kind === "gate") {
      const chosen = node("div", "pdt-time-row");
      const set = value.gate.alvo || value.gate.tecla;
      chosen.append(node("span", "", set ? `Exige: ${value.gate.nome}` : "Nada escolhido"));
      const change = node("div", "pdt-time-row");
      change.append(button("Escolher botão ou tecla", () => { closeEditor(false); chooseButton(value.gate); }));
      box.append(chosen, change);
      return;
    }
    const row = (...items) => {
      const line = node("div", "pdt-time-row");
      line.append(...items);
      box.appendChild(line);
    };
    if (value.kind === "balao") {
      const { step } = value;
      row(button("Posição padrão", () => { delete step.balao; editor.dirty = true; save(); bubbleKey = ""; overlays(); }));
    }
    if (value.kind === "step") {
      const { step } = value;
      row(button("Tempos automáticos", () => { closeEditor(false); delete step.tempo; save(); refresh(); }));
    }
  }

  function openEditor(value) {
    closeEditor(true);
    hideHint();
    const el = tracks.querySelector(".pdt-clip.on");
    if (!el) return;
    const box = node("div", "pdt-hint pdt-time");
    box.dataset.tourUi = "";
    const input = node("input");
    input.type = "text";
    input.inputMode = "decimal";
    input.setAttribute("aria-label", "Tempo em segundos");
    input.dataset.tourTime = ""; // nele, o Delete apaga o elemento, não o texto
    const start = (value.ms / 1000).toFixed(2).replace(".", ",");
    input.value = start;
    const time = node("div", "pdt-time-row");
    time.append(input, node("span", "", "s"));
    box.appendChild(time);
    editor = { box, input, value, start, dirty: false, text: null };
    extras(value, box);
    // Enter confirma (no texto, quebra a linha); Esc fecha
    box.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter" && e.target === input) closeEditor(true);
      else if (e.key === "Escape") closeEditor(false);
    });
    document.body.appendChild(box);
    const r = el.getBoundingClientRect(), view = tracks.getBoundingClientRect();
    // Junto da parte visível do elemento, que pode ser mais largo que a janela
    const right = Math.min(r.right, view.right) + 8, left = Math.max(r.left, view.left) - box.offsetWidth - 8;
    box.style.left = Math.max(4, right + box.offsetWidth <= innerWidth - 4 ? right : left) + "px";
    box.style.top = Math.max(4, Math.min(r.top + r.height / 2 - box.offsetHeight / 2, innerHeight - box.offsetHeight - 4)) + "px";
  }

  // Clicar em qualquer outro lugar confirma o que foi digitado
  window.addEventListener("pointerdown", (e) => { if (e.isTrusted && editor && !editor.box.contains(e.target) && !e.target.closest?.(".pdt-bubble, .pdt-marks")) closeEditor(true); }, true);

  function select(step, chosen = null, what = null) {
    if (selected !== step) viewTime = null;
    selected = step;
    mark = chosen;
    part = what;
  }

  // Puxador sobre o balão: até ele o texto está sendo escrito (parte clara), depois fica completo
  function typingSlider(el, step, dur) {
    const end = typingEnd(step, dur);
    const fill = node("i", "pdt-typed");
    fill.style.width = px(end) + "px";
    const knob = node("i", "pdt-typing");
    knob.style.left = px(end) + "px";
    knob.title = `Texto completo em ${(end / 1000).toFixed(2).replace(".", ",")} s`;
    knob.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      closeEditor(true);
      select(step, null, "balao");
      viewTime = null;
      track(e, (dx) => {
        tempo(step).balaoEscrita = Math.min(dur, Math.max(MIN, round(end + (dx / zoom) * 1000)));
        renderTracks();
        overlays();
      }, refresh);
    });
    el.append(fill, knob);
  }

  // ---------- Cliques exigidos ----------
  function chooseButton(target) {
    core.pick(({ alvo, tecla, nome }) => {
      target.alvo = alvo;
      target.tecla = tecla;
      target.nome = nome;
      save();
      refresh();
    });
  }

  // Coloca (ou leva) a exigência num instante da linha inteira
  function moveGate(target, time) {
    const total = core.steps.reduce((sum, s) => sum + plan(s).total, 0);
    let at = Math.min(Math.max(0, time), Math.max(0, total - 100));
    const step = core.steps.find((s) => { const length = plan(s).total; if (at < length) return true; at -= length; return false; }) || core.steps.at(-1);
    core.steps.forEach((s) => {
      if (s.exigencias?.includes(target)) s.exigencias.splice(s.exigencias.indexOf(target), 1);
    });
    target.at = round(at);
    (step.exigencias || (step.exigencias = [])).push(target);
    select(step, null, "exigir");
    gate = target;
  }

  function newGate(time) {
    closeEditor(true);
    const added = {};
    core.stop();
    moveGate(added, time);
    viewTime = null;
    save();
    refresh();
    chooseButton(added);
  }

  // O botão da mão: arrastado até as faixas, cai no instante sob o mouse; num clique, no da agulha
  function gateButton() {
    let dragged = false;
    const b = symbol("", "Exigir um clique ou tecla: arraste até a linha do tempo", () => {
      if (dragged) return;
      const step = current() || core.steps[0];
      newGate(startOf(core.steps.indexOf(step)) + (viewTime || 0));
    });
    b.innerHTML = `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">${HAND}</svg>`;
    b.disabled = rolling() || !core.steps.length;
    b.addEventListener("pointerdown", (e) => {
      dragged = false;
      if (e.button !== 0 || b.disabled) return;
      let time = null;
      track(e, (dx, dy, ev) => {
        if (!dragged && Math.hypot(dx, dy) < 5) return;
        dragged = true;
        const sheet = tracks.querySelector(".pdt-sheet");
        const area = tracks.getBoundingClientRect();
        sheet.querySelector(".pdt-insert")?.remove();
        const over = ev.clientX >= area.left && ev.clientX <= area.right && ev.clientY >= area.top && ev.clientY <= area.bottom;
        time = over ? Math.max(0, ((ev.clientX - sheet.getBoundingClientRect().left) / zoom) * 1000) : null;
        if (time === null) return;
        const line = node("span", "pdt-insert");
        line.style.left = px(time) + "px";
        sheet.appendChild(line);
      }, () => {
        tracks.querySelector(".pdt-insert")?.remove();
        if (time !== null) newGate(time);
      });
    });
    return b;
  }

  function renderTracks() {
    hideHint();
    const steps = core.steps;
    const total = steps.reduce((sum, s) => sum + plan(s).total, 0);
    const lanes = Math.max(1, ...steps.map((s) => s.marcas?.length || 0));
    const rows = ["ruler", "steps", "cursor", "talk", "marks", "gates"].map((name) => node("div", "pdt-row-track " + name));
    const [ruler, blocks, cursorRow, talk, marks, gateRow] = rows;
    marks.style.height = lanes * 18 + 4 + "px";

    const every = zoom >= 80 ? 1 : zoom >= 40 ? 2 : 5;
    for (let s = 0; s * 1000 <= total + 2000; s += every) {
      const tick = node("span", "pdt-tick", s + "s");
      tick.style.left = px(s * 1000) + "px";
      ruler.appendChild(tick);
    }

    let offset = 0;
    steps.forEach((step, i) => {
      const time = plan(step);
      const chosen = (what) => step === current() && part === what;
      const lifted = moving?.step === step ? " moving" : "";
      clip(blocks, offset, time.total, "step" + (step === current() && !chosen("step") ? " here" : "") + (moving?.name === "step" ? lifted : ""), `${i + 1}. ${describe(step)}`, {
        on: chosen("step"),
        value: { kind: "step", step, ms: time.total, set: (ms) => scaleStep(step)(ms - plan(step).total) },
        reorder: { what: { step, name: "step" }, at: placeStep(step) },
        pick: () => { select(step, null, "step"); viewTime = null; },
        edge: () => scaleStep(step),
        start: () => rollStep(step),
      });

      // Faixa do cursor: espera, movimento, ação e pausa, cada uma com o seu símbolo
      let at = offset;
      const kinds = { delay: "wait", mover: "move", acao: "act" };
      time.order.forEach((name, position) => {
        const kind = kinds[name];
        const length = time[name];
        const deleted = !length && step.tempo?.apagados?.includes(name);
        if (!deleted && (name !== "mover" || step.tipo !== "tecla")) {
          const resize = () => (delta) => { tempo(step)[name] = round(length + delta); };
          const wide = px(length);
          // Um trecho zerado ainda precisa ser clicável; no fim do passo, fica antes da divisa
          const lifted = moving?.step === step && moving.name === name ? " moving" : "";
          const el = clip(cursorRow, position === time.order.length - 1 && wide < 6 ? at - (6 / zoom) * 1000 : at, length, "seg " + kind + lifted, "", {
            on: chosen(name),
            value: { ms: length, set: (ms) => { tempo(step)[name] = ms; } },
            reorder: { what: { step, name }, at: placePart(step, name) },
            width: Math.max(6, wide),
            pick: () => select(step, null, name),
            body: chosen(name) ? resize : null,
            edge: resize,
            start: () => rollSegment(step, name),
          });
          const symbolName = name === "acao" ? step.tipo : name;
          const fits = wide >= NARROW;
          if (fits) el.insertAdjacentHTML?.("afterbegin", icon(symbolName));
          hint(el, fits ? null : symbolName, length);
        }
        at += length;
      });

      if (time.balao) {
        const { ini, dur } = time.balao;
        const balloon = clip(talk, offset + ini, dur, "say", step.fala, {
          on: chosen("balao"),
          value: balloonValue(step),
          pick: () => { select(step, null, "balao"); viewTime = null; },
          body: () => (delta) => { tempo(step).balaoIni = round(ini + delta); tempo(step).balaoDur = dur; },
          edge: () => (delta) => { tempo(step).balaoDur = Math.max(MIN, round(dur + delta)); },
          // Borda esquerda: muda quando o balão aparece, com o fim parado
          start: () => (delta) => {
            const from = Math.min(Math.max(0, ini + dur - MIN), round(ini + delta));
            tempo(step).balaoIni = from;
            tempo(step).balaoDur = ini + dur - from;
          },
        });
        if (step.balaoDigita) typingSlider(balloon, step, dur);
      }

      (step.marcas || []).forEach((m, lane) => {
        const { ini, dur } = m;
        const el = clip(marks, offset + ini, dur, "seg mark", "", {
          on: m === mark,
          value: { kind: "mark", mark: m, ms: dur, set: (ms) => { m.dur = Math.max(MIN, ms); } },
          top: 2 + lane * 18,
          pick: () => { select(step, m); viewTime = null; },
          body: () => (delta) => { m.ini = round(ini + delta); },
          edge: () => (delta) => { m.dur = Math.max(MIN, round(dur + delta)); },
          // Borda esquerda: muda quando a marcação aparece, com o fim parado
          start: () => (delta) => {
            m.ini = Math.min(Math.max(0, ini + dur - MIN), round(ini + delta));
            m.dur = ini + dur - m.ini;
          },
        });
        // Como no cursor: o símbolo no trecho ou, se ele for estreito demais, na dica abaixo
        const fits = px(dur) >= NARROW;
        if (fits) el.insertAdjacentHTML?.("afterbegin", icon(m.tipo));
        hint(el, fits ? null : m.tipo, dur);
      });
      (step.exigencias || []).forEach((g) => {
        const el = clip(gateRow, offset + g.at, 0, "seg gate", "", {
          on: chosen("exigir") && gate === g,
          width: 20,
          pick: () => { select(step, null, "exigir"); gate = g; },
          value: { kind: "gate", gate: g, step, ms: g.at, set: (ms) => moveGate(g, startOf(core.steps.indexOf(step)) + ms) },
          body: () => {
            const from = startOf(core.steps.indexOf(step)) + g.at;
            return (delta) => moveGate(g, from + delta);
          },
        });
        el.style.marginLeft = "-10px"; // centrado no instante
        el.insertAdjacentHTML?.("afterbegin", `<svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">${HAND}</svg>`);
        el.title = g.tecla ? `Exige a ${g.nome}` : g.alvo ? `Exige clicar em “${g.nome}”` : "Escolha o botão ou a tecla";
      });
      offset += time.total;
      const line = node("span", "pdt-boundary");
      line.style.left = px(offset) + "px";
      blocks.appendChild(line);
    });

    const head = node("span", "pdt-head");
    const index = steps.indexOf(current());
    head.hidden = index < 0;
    if (core.playing) head.style.left = px(core.playing.T) + "px";
    else if (index >= 0) head.style.left = px(startOf(index) + (viewTime || 0)) + "px";
    head.hidden = !core.playing && index < 0;

    const sheet = node("div", "pdt-sheet");
    sheet.style.width = px(total) + 160 + "px";
    sheet.append(...rows, head);

    head.title = "Arraste para avançar ou voltar";
    // Régua, agulha e qualquer espaço vazio das faixas levam a agulha até ali
    head.addEventListener("pointerdown", startScrub);
    rows.forEach((row) => row.addEventListener("pointerdown", (e) => { if (e.target === row || row === ruler) startScrub(e); }));

    const names = node("div", "pdt-names");
    ["", "Passos", "Cursor", "Balão", "Marcas", "Cliques"].forEach((name, k) => {
      const label = node("div", "pdt-row-track " + rows[k].classList[1], name);
      label.style.height = rows[k].style.height;
      names.appendChild(label);
    });
    const scroll = tracks.querySelector(".pdt-scroll")?.scrollLeft || 0, height = tracks.scrollTop;
    const view = node("div", "pdt-scroll");
    view.appendChild(sheet);
    tracks.replaceChildren(names, view);
    view.scrollLeft = scroll;
    tracks.scrollTop = height;
    // Ctrl+roda aproxima em torno do mouse; a roda sozinha anda na linha do tempo
    view.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (!e.ctrlKey) {
        // Cada direção do gesto rola a sua; com Shift, a roda do mouse anda na linha do tempo
        const step = e.deltaMode ? 16 : 1;
        view.scrollLeft += (e.shiftKey ? e.deltaX || e.deltaY : e.deltaX) * step;
        if (!e.shiftKey) tracks.scrollTop += e.deltaY * step;
        return;
      }
      const x = e.clientX - view.getBoundingClientRect().left;
      const time = (view.scrollLeft + x) / zoom;
      // Proporcional ao gesto: a pinça do notebook manda muitos passos pequenos, e a roda, um grande
      const delta = Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 16 : 1)));
      zoom = Math.min(300, Math.max(20, zoom * Math.exp(-delta * ZOOM_SPEED)));
      renderTracks();
      tracks.querySelector(".pdt-scroll").scrollLeft = time * zoom - x;
    }, { passive: false });
    follow();
  }

  function playPause() {
    if (core.recording || !core.steps.length) return;
    if (core.playing) return core.toggle();
    // Começa de onde a agulha está
    const i = core.steps.indexOf(selected);
    core.play(Math.max(0, i), i < 0 ? 0 : viewTime || 0);
  }

  function rewind() {
    if (core.playing) {
      if (rolling()) core.toggle();
      moveHead(0);
    } else {
      select(core.steps[0]);
      viewTime = 0;
    }
    refresh();
    showHead();
  }

  // Encerrar volta o app e a agulha ao começo
  function end() {
    core.stop();
    rewind();
  }

  function showHead() {
    const head = tracks.querySelector(".pdt-head"), view = tracks.querySelector(".pdt-scroll");
    if (!head || !view) return;
    const x = parseFloat(head.style.left) || 0;
    if (x < view.scrollLeft || x > view.scrollLeft + view.clientWidth - 40) view.scrollLeft = Math.max(0, x - 60);
  }

  // Setas andam 0,1 s (1 s com Shift); Home e End vão às pontas. Só com o foco no tutorial
  const canNudge = () => !!dock && !ball && onTour && !core.recording && core.steps.length > 0;
  function nudge(key, big) {
    const total = core.steps.reduce((sum, s) => sum + plan(s).total, 0);
    const i = core.steps.indexOf(selected);
    const now = core.playing ? core.playing.T : i < 0 ? 0 : startOf(i) + (viewTime || 0);
    const to = key === "Home" ? 0 : key === "End" ? total : now + (key === "ArrowLeft" ? -1 : 1) * (big ? 1000 : 100);
    if (rolling()) core.toggle();
    if (!core.playing && !core.locked) core.play(0, 0, true);
    moveHead(to);
    refresh();
    showHead();
  }

  // Instante da linha inteira em que a agulha está
  function moveHead(T) {
    const total = core.steps.reduce((sum, s) => sum + plan(s).total, 0);
    T = Math.min(Math.max(0, T), total);
    let time = T;
    let index = core.steps.findIndex((s) => { if (time < plan(s).total) return true; time -= plan(s).total; return false; });
    if (index < 0) { index = core.steps.length - 1; time = plan(core.steps[index]).total; }
    select(core.steps[index]);
    viewTime = time;
    if (core.playing) core.seek(T);
    else {
      const head = tracks.querySelector(".pdt-head");
      if (head) { head.hidden = false; head.style.left = px(T) + "px"; }
      overlays();
    }
  }

  function startScrub(e) {
    if (e.button !== 0 || !core.steps.length || core.recording) return;
    const wasRolling = rolling();
    if (wasRolling) core.toggle();
    let x = e.clientX, moving = true;
    const move = () => {
      const sheet = tracks.querySelector(".pdt-sheet");
      moveHead(((x - sheet.getBoundingClientRect().left) / zoom) * 1000);
    };
    // Perto da borda, as faixas rolam sozinhas
    const edge = () => {
      if (!moving) return;
      const view = tracks.querySelector(".pdt-scroll");
      const box = view.getBoundingClientRect();
      const speed = x > box.right - 30 ? 12 : x < box.left + 30 ? -12 : 0;
      const before = view.scrollLeft;
      if (speed) view.scrollLeft += speed;
      if (view.scrollLeft !== before) move();
      requestAnimationFrame(edge);
    };
    if (!core.playing && !core.locked) core.play(0, 0, true);
    move();
    requestAnimationFrame(edge);
    track(e, (dx, dy, ev) => { x = ev.clientX; move(); }, () => {
      moving = false;
      if (wasRolling && core.playing?.paused) core.toggle();
      else refresh();
    });
  }

  // Leva a agulha ao instante da reprodução e rola as faixas para ela não sair de vista
  function follow() {
    const run = core.playing;
    const head = tracks.querySelector(".pdt-head"), view = tracks.querySelector(".pdt-scroll");
    if (!run || !head || !view) return;
    const x = px(run.T);
    head.hidden = false;
    head.style.left = x + "px";
    if (rolling() && (x < view.scrollLeft || x > view.scrollLeft + view.clientWidth - 40)) view.scrollLeft = Math.max(0, x - 60);
  }

  // Posição inicial de uma marcação: em volta do alvo do passo, se ele está na tela
  function addMark(step, tipo) {
    let box = null;
    try { box = document.querySelector(step.alvo?.sel)?.getBoundingClientRect(); } catch (_) {}
    if (!box?.width) box = { left: innerWidth * 0.42, top: innerHeight * 0.32, right: innerWidth * 0.56, bottom: innerHeight * 0.45 };
    const at = (x, y) => [x / innerWidth, y / innerHeight];
    let from = at(box.left - 8, box.top - 8), to = at(box.right + 8, box.bottom + 8);
    if (tipo === "seta") {
      // A seta chega pelo lado com mais espaço
      const dx = box.left > innerWidth / 2 ? -110 : 110, dy = box.top > innerHeight / 2 ? -90 : 90;
      to = at(dx > 0 ? box.right + 6 : box.left - 6, dy > 0 ? box.bottom + 6 : box.top - 6);
      from = at(to[0] * innerWidth + dx, to[1] * innerHeight + dy);
    }
    const time = plan(step);
    const added = { tipo, ini: round(viewTime || 0), dur: Math.max(1000, round(time.delay + time.mover + time.acao - (viewTime || 0))), x: from[0], y: from[1], x2: to[0], y2: to[1], cor: "#f43f5e" };
    (step.marcas || (step.marcas = [])).push(added);
    mark = added;
    save();
    refresh();
    return added;
  }

  // Gravando ou reproduzindo, a barra encolhe para não cobrir o app
  function renderMini() {
    mini.replaceChildren();
    const total = core.steps.reduce((sum, s) => sum + plan(s).total, 0) || 1;
    core.steps.forEach((step) => {
      const part = node("span", "pdt-part");
      part.style.flex = String(plan(step).total / total);
      mini.appendChild(part);
    });
    mini.appendChild(node("span", "pdt-head"));
  }

  function refresh() {
    if (!dock) return;
    if (!core.steps.includes(selected)) selected = mark = null;
    if (selected && !selected.marcas?.includes(mark)) mark = null;
    if (part === "exigir" && !selected?.exigencias?.includes(gate)) part = gate = null;
    const small = core.recording || folded;
    dock.classList.toggle("small", small);
    renderBar();
    if (small) renderMini();
    else {
      renderTracks();
      // Reproduzindo, dá para acompanhar e mover a agulha, mas não editar as faixas
      tracks.classList.toggle("locked", rolling());
    }
    layout();
    bubbleKey = "";
    marksKey = null; // null: redesenha mesmo que não reste nenhuma marcação
    overlays();
  }

  function frame() {
    const run = core.playing;
    if (run && rolling()) {
      stopWriting();
      closeEditor(true);
      selected = core.steps[run.index];
      viewTime = run.time;
      mark = part = null;
    }
    overlays();
    if (dock && run) {
      if (run.index !== shown) { shown = run.index; refresh(); }
      follow();
    }
    const head = mini?.querySelector(".pdt-head");
    if (!run || !head) return;
    const total = core.steps.reduce((sum, s) => sum + plan(s).total, 0) || 1;
    head.style.left = Math.min(100, (run.T / total) * 100) + "%";
  }

  // Quem só assiste (tutorial rodando na cópia) vê apenas os controles da reprodução
  const watching = () => !!core.copy?.active;

  function open() {
    if (watching()) folded = true;
    if (dock) return refresh();
    mountStyle();
    dock = node("div", "pdt-dock");
    dock.dataset.tourUi = "";
    bar = node("div", "pdt-bar");
    tracks = node("div", "pdt-tracks");
    mini = node("div", "pdt-mini");
    const body = node("div", "pdt-body");
    body.append(tracks);
    dock.append(bar, body, mini, ...makeHandles(), makeOrb());
    // A barra de botões move a janela (os controles continuam clicáveis)
    const movable = (e) => !e.target.closest("button, select, input, label, .pdt-speed");
    bar.addEventListener("pointerdown", (e) => { if (movable(e)) reshape(e, ""); });
    bar.addEventListener("dblclick", (e) => { if (movable(e)) restorePlace(); });
    // Cliques na barra não fecham menus nem janelas do app
    ["pointerdown", "mousedown", "click", "keydown", "wheel", "contextmenu"].forEach((t) => dock.addEventListener(t, (e) => e.stopPropagation()));
    layer = shape("svg", { class: "pdt-marks", "data-tour-ui": "" });
    document.body.append(layer, dock);
    mountBubble();
    refresh();
    markHome();
  }

  function close() {
    stopWriting();
    window.PaperDashColorMenu?.close();
    closeEditor(false);
    hideHint();
    [dock, layer, bubble].forEach((el) => el?.remove());
    preview?.remove();
    preview = null;
    previewOf = "";
    dock = layer = bubble = null;
    lift = null;
    letters = [];
    ball = morphing = false;
    markHome();
    selected = mark = null;
  }

  window.addEventListener("resize", () => {
    bubbleKey = "";
    marksKey = null; // null: redesenha mesmo que não reste nenhuma marcação
    if (!dock) return;
    layout();
    overlays();
  });
  Object.assign(core.ui, { open, close, refresh, frame, toggleBall, emerge, isOpen: () => !!dock, canDelete, deleteSelected, canCopy, copyMark, canPaste, pasteMark, playPause, canNudge, nudge });
})();
